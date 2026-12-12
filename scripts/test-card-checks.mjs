#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { createRequire } from 'node:module'
import { checkChangedCards } from '../src/card-checks.js'
import { sourceStructure } from '../src/module-parser.js'

// Fail explicitly if the sole parser dependency was not established. No install,
// engine launch, game read, or DSH import is performed by this suite.
assert.equal(typeof createRequire(import.meta.url)('acorn').parse, 'function')
const root = await mkdtemp(join(tmpdir(), 'noname-card-checks-'))
let count = 0
const test = async (name, run) => { await run(); count++; console.log('✓ ' + name) }
const pack = (cards, cardTranslate = "foo:'牌',foo_info:'描述'", extra = '') => `export default {package:{card:{card:{${cards}},translate:{${cardTranslate}}}${extra}}}`
const codes = warnings => warnings.map(w => w.code)
async function check(before, after, options = {}) {
  await writeFile(join(root, options.file || 'extension.js'), after)
  return checkChangedCards(before, after, { folder: root, ...options })
}
try {
  await test('新增卡牌：误分区翻译与已有未引用图片', async () => {
    await mkdir(join(root, 'image'))
    await writeFile(join(root, 'image', 'foo.jpg'), 'not decoded or executed')
    const warnings = await check(pack(''), pack('foo:{type:"basic"}', '', ",character:{translate:{foo:'牌',foo_info:'描述'}}"))
    assert.equal(warnings.filter(w => w.code === 'card-translation-location').length, 2)
    assert(codes(warnings).includes('card-image-unreferenced'))
    assert(warnings.every(w => w.message.includes('卡牌')))
  })
  await test('修改卡牌，忽略未修改旧卡', async () => {
    const before = pack('foo:{type:"basic"},old:{type:"trick"}', '')
    const warnings = await check(before, before.replace('basic', 'trick'))
    assert(warnings.length > 0)
    assert(warnings.every(w => !w.cardId || w.cardId === 'foo'))
  })
  await test('无图与已有未引用图区分', async () => {
    const warnings = await check(pack(''), pack('bar:{}', "bar:'牌',bar_info:'说明'"))
    assert(codes(warnings).includes('card-image-missing'))
    assert(!codes(warnings).includes('card-image-unreferenced'))
  })
  await test('明确共享素材/别名引用不误报', async () => {
    for (const image of ["image:'ext:shared/foo.jpg'", "cardimage:'sha'", "image:`shared/foo.png`"]) {
      const warnings = await check(pack(''), pack(`foo:{${image}}`))
      assert(!warnings.some(w => w.code.startsWith('card-image-')))
    }
  })
  const own = 'ext:' + basename(root) + '/'
  const withImage = (reference, extra = '') => pack('foo:{image:' + JSON.stringify(reference) + extra + '}')
  await test('本包内的显式引用缺失时，指出目标路径及已有的同名素材', async () => {
    const warnings = await check(pack(''), withImage(own + 'image/wrong.png'))
    const issue = warnings.find(w => w.code === 'card-image-unreferenced')
    assert.equal(issue?.cardId, 'foo')
    assert.match(issue.message, /image\/wrong\.png/)
    assert.match(issue.message, /image\/foo\.jpg/)
    assert(!codes(warnings).includes('card-image-missing'))
  })
  await test('显式本包路径指向可用的普通文件，无需按卡牌 ID 改名', async () => {
    await mkdir(join(root, 'image', '共用'))
    await writeFile(join(root, 'image', '共用', '牌 面.png'), 'image fixture')
    for (const prefix of [own, 'extension/' + basename(root) + '/', './extension/' + basename(root) + '/']) {
      assert.deepEqual(await check(pack(''), withImage(prefix + 'image/共用/牌%20面.png?v=1#art')), [])
    }
  })
  await test('同名 cardimage 仍从本卡取图，目录不能冒充图片文件', async () => {
    const warnings = await check(pack(''), withImage(own + 'image/共用', ',cardimage:"foo"'))
    assert.deepEqual(codes(warnings), ['card-image-unreferenced'])
    assert.match(warnings[0].message, /image\/共用/)
  })
  await test('只变更翻译时不重查存量坏路径', async () => {
    const before = withImage(own + 'image/wrong.png')
    assert.deepEqual(await check(before, before.replace('描述', '新描述')), [])
  })
  await test('跨包、引擎路径、网络图、数据库与优先的卡牌别名不当作本包文件', async () => {
    for (const ref of ['ext:' + basename(root) + 'Extra/missing.png', 'extension/共享包/image/a.png',
      'image/card/sha.png', 'https://example.invalid/card.jpg', 'data:image/png;base64,AA==', 'db:extension-test:foo.png', 'character:caocao']) {
      assert.deepEqual(await check(pack(''), withImage(ref)), [])
    }
    assert.deepEqual(await check(pack(''), withImage(own + 'image/wrong.png', ',cardimage:"sha"')), [])
    const dynamic = await check(pack(''), withImage(own + 'image/wrong.png', ',cardimage:chooseAlias()'))
    assert.deepEqual(codes(dynamic), ['card-image-uncertain'])
  })
  await test('拒绝越界、编码分隔符和设备路径，不能将检查失败报成缺图', async () => {
    for (const suffix of ['../outside.png', '%2E%2e/secret.png', 'image/..%2Fsecret.png', 'image/%5Coutside.png',
      '/absolute.png', 'C:/external.png', 'image/name.png:stream', 'image/%00.png', 'image/bad%ZZ.jpg',
      'image/NUL.png', 'image/..\\other.png', 'deep/'.repeat(30) + 'card.jpg']) {
      const warnings = await check(pack(''), withImage(own + suffix), { assertNoLinkPath(target) {
        assert(target === root || target === join(root, 'extension.js'), '不应探测非法图片路径')
      } })
      assert.deepEqual(codes(warnings), ['card-check-incomplete'], suffix)
      assert(!warnings.some(w => w.message.includes('不应探测非法图片路径')))
    }
  })
  await test('引用经过链接目录时只提示无法核实', async () => {
    const link = join(root, 'image', 'linked')
    await symlink(join(root, 'image', '共用'), link, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      const warnings = await check(pack(''), withImage(own + 'image/linked/牌 面.png'))
      assert.deepEqual(codes(warnings), ['card-check-incomplete'])
    } finally { await rm(link, { force: true }) }
  })
  await test('true/123 翻译不能通过质量检查', async () => {
    const warnings = await check(pack(''), pack('foo:{image:"shared"}', 'foo:true,foo_info:123'))
    assert.equal(warnings.filter(w => w.code === 'card-translation-quality').length, 2)
  })
  await test('其他分区 true/123 同时提示位置与质量', async () => {
    const warnings = await check(pack(''), pack('foo:{cardimage:"sha"}', '', ',character:{translate:{foo:true,foo_info:123}}'))
    assert.equal(warnings.filter(w => w.code === 'card-translation-location').length, 2)
    assert.equal(warnings.filter(w => w.code === 'card-translation-quality').length, 2)
  })
  await test('只改同ID无关技能翻译不重报图片或旧卡', async () => {
    const before = pack('foo:{}', '', ",skill:{translate:{foo:'旧技能名',foo_info:'旧技能描述'}}")
    assert.deepEqual(await check(before, before.replace('旧技能名', '新技能名')), [])
  })
  await test('只改 card-local 翻译仅提示翻译，不重报图片', async () => {
    const warnings = await check(pack('foo:{}'), pack('foo:{}', 'foo:true,foo_info:123'))
    assert.equal(warnings.filter(w => w.code === 'card-translation-quality').length, 2)
    assert(!warnings.some(w => w.code.startsWith('card-image-')))
  })
  await test('动态图片/动态对象仅不确定，不能假称漏填', async () => {
    for (const definition of ['{image:chooseImage()}', '{...runtimeFields}', 'chooseCard()']) {
      const warnings = await check(pack(''), pack(`foo:${definition}`))
      assert(codes(warnings).includes('card-image-uncertain'))
      assert(!codes(warnings).some(code => ['card-image-missing', 'card-image-unreferenced'].includes(code)))
    }
  })
  await test('动态卡表及动态 spread 提示不确定而非假称缺项', async () => {
    for (const card of ['runtimeCards', '{...runtimeCards}']) {
      const warnings = await check(pack(''), `export default {package:{card:{card:${card},translate:{}}}}`)
      assert(codes(warnings).includes('card-check-incomplete'))
      assert(!codes(warnings).includes('card-image-missing'))
    }
  })
  await test('动态翻译不假称缺失', async () => {
    const warnings = await check(pack(''), 'export default {package:{card:{card:{foo:{image:"shared"}},translate:runtimeTranslations}}}')
    assert.equal(warnings.filter(w => w.code === 'card-translation-uncertain').length, 2)
    assert(!codes(warnings).includes('card-translation-missing'))
  })
  await test('静态 bindings、对象别名、spread 和字符串别名', async () => {
    const after = `const label='牌', description='描述'; const art={cardimage:'sha'}; const definition={...art,type:'basic'}; const cards={foo:definition}; const alias=cards; const local={foo:label,foo_info:description}; export default {package:{card:{card:{...alias},translate:{...local}}}}`
    assert.deepEqual(await check('export default {}', after), [])
  })
  await test('动态 spread 后已知字段仍可确认，前置字段不妄判', async () => {
    const after = `const d={image:'shared',...runtime}; export default {package:{card:{card:{foo:d},translate:{foo:'牌',foo_info:'说明'}}}}`
    const warnings = await check('export default {}', after)
    assert(codes(warnings).includes('card-image-uncertain'))
    assert(codes(await check('export default {}', after.replace("image:'shared',...runtime", "...runtime,image:'shared'"))).includes('card-image-uncertain'))
  })
  await test('跨文件导入导出、别名 spread，编辑源文件影响使用者', async () => {
    await writeFile(join(root, 'labels.js'), "export const label='牌'; export const description='描述';")
    await writeFile(join(root, 'bridge.js'), "export { label as title, description } from './labels.js';")
    const before = "export const definition={type:'basic'}; export const all={foo:definition};"
    const after = before.replace('basic', 'trick')
    await writeFile(join(root, 'data.js'), after)
    await writeFile(join(root, 'extension.js'), `import {all} from './data.js'; import {title,description} from './bridge.js'; export default {package:{card:{card:all,translate:{foo:title,foo_info:description}}}}`)
    const warnings = await check(before, after, { file: 'data.js' })
    assert.equal(warnings.filter(w => w.code === 'card-image-unreferenced').length, 1)
    assert(!warnings.some(w => w.code.startsWith('card-translation-')))
  })
  await test('namespace/member 导入属性与共享素材解析', async () => {
    await writeFile(join(root, 'data.js'), "export const definitions={foo:{cardimage:'sha'}}; export const labels={foo:'牌',foo_info:'描述'};")
    const after = "import * as data from './data.js'; const cards=data.definitions; export default {package:{card:{card:cards,translate:data.labels}}}"
    assert.deepEqual(await check('export default {}', after), [])
  })
  await test('Object.assign/freeze 与导出默认对象静态可解析', async () => {
    const after = "const base=Object.freeze({foo:{cardimage:'sha'}}); const labels={foo:'牌',foo_info:'描述'}; export default {package:{card:{card:Object.assign({},base),translate:labels}}}"
    assert.deepEqual(await check('export default {}', after), [])
  })
  await test('图快照 opt-in 不污染普通 sourceStructure 缓存', async () => {
    const code = pack('foo:{}')
    assert(!('cardPackages' in sourceStructure(code, { file: 'extension.js' })))
    assert.equal(sourceStructure(code, { file: 'extension.js', cardChecks: true }).cardPackages.length, 1)
  })
  await test('game.import 工厂静态提取而不执行', async () => {
    const after = "game.import('extension',function(lib,game){throw new Error('MUST NOT EXECUTE'); return {package:{card:{card:{foo:{cardimage:'sha'}},translate:{foo:'牌',foo_info:'描述'}}}}})"
    assert.deepEqual(await check('', after), [])
  })
  await test('首写空 before 与目录尚未创建也检查翻译', async () => {
    const warnings = await checkChangedCards('', pack('foo:{}', ''), { folder: join(root, 'not-created-pack') })
    assert.equal(warnings.filter(w => w.code === 'card-translation-missing').length, 2)
    assert(codes(warnings).includes('card-image-uncertain'))
    assert(!codes(warnings).includes('card-image-missing'))
  })
  await test('manual 无游戏目录以单文件静态预检', async () => {
    const warnings = await checkChangedCards('', pack('foo:{}', '', ",skill:{translate:{foo:'牌',foo_info:'说明'}}"), { folder: null })
    assert.equal(warnings.filter(w => w.code === 'card-translation-location').length, 2)
    assert(codes(warnings).includes('card-image-uncertain'))
    assert(!codes(warnings).includes('card-check-incomplete'))
  })
  await test('仅未知自定义图片字段不能掩盖未确认引用', async () => {
    for (const key of ['img', 'art', 'texture', 'imagePath']) {
      const warnings = await check(pack(''), pack(`foo:{${key}:'anything'}`))
      assert(codes(warnings).includes('card-image-uncertain'))
    }
  })
  await test('源码语法错误不阻断', async () => {
    const warnings = await check(pack(''), 'export default { BROKEN !!!')
    assert(codes(warnings).includes('card-check-incomplete'))
  })
  await test('越界/绝对编辑路径拒绝且不阻断', async () => {
    for (const file of ['../escape.js', 'x/../../escape.js', join(root, 'extension.js')]) {
      const warnings = await checkChangedCards('', pack('foo:{}'), { folder: root, file })
      assert(codes(warnings).includes('card-check-incomplete'))
    }
  })
  await test('外部路径 guard 失败转成 warning', async () => {
    const warnings = await checkChangedCards('', pack('foo:{}'), { folder: root, assertNoLinkPath() { throw new Error('guard-denied') } })
    assert.equal(warnings[0].code, 'card-check-incomplete')
    assert(warnings[0].message.includes('guard-denied'))
  })
  await test('拒绝符号链接包根和符号链接素材目录', async () => {
    const link = root + '-link'
    await symlink(root, link, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      const warnings = await checkChangedCards('', pack('foo:{}'), { folder: link })
      assert(codes(warnings).includes('card-check-incomplete'))
    } finally { await rm(link, { force: true }) }
    const imageLink = join(root, 'image-linked')
    await symlink(join(root, 'image'), imageLink, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      // loader must skip this unrelated junction, never execute or open it.
      const warnings = await check(pack(''), pack('foo:{}'))
      assert(codes(warnings).includes('card-check-incomplete'))
    } finally { await rm(imageLink, { force: true }) }
  })
  await test('实际图片目录为 junction/symlink 时拒绝跟随', async () => {
    const packRoot = join(root, 'linked-image-pack')
    await mkdir(packRoot)
    await writeFile(join(packRoot, 'extension.js'), pack('foo:{}'))
    const imageLink = join(packRoot, 'image')
    await symlink(join(root, 'image'), imageLink, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      const warnings = await checkChangedCards(pack(''), pack('foo:{}'), { folder: packRoot })
      assert(codes(warnings).includes('card-check-incomplete'))
      assert(!codes(warnings).includes('card-image-unreferenced'))
      assert(!codes(warnings).includes('card-image-missing'))
    } finally { await rm(imageLink, { force: true }) }
  })
  await test('大无关 filler 不耗尽卡牌投影预算', async () => {
    const filler = Array.from({ length: 26000 }, (_, i) => `p${i}:0`).join(',')
    const before = `export default {package:{filler:{${filler}},card:{card:{foo:{type:'basic'}},translate:{foo:true,foo_info:123}}}}`
    const warnings = await checkChangedCards(before, before.replace("type:'basic'", "type:'trick'"), { folder: null })
    assert.equal(warnings.filter(w => w.code === 'card-translation-quality').length, 2)
    assert(codes(warnings).includes('card-image-uncertain'))
  })
  await test('真正耗尽卡牌快照预算必须显式 incomplete', async () => {
    const fields = Array.from({ length: 26000 }, (_, i) => `p${i}:0`).join(',')
    const before = pack(`foo:{${fields},type:'basic'}`, 'foo:true,foo_info:123')
    const warnings = await checkChangedCards(before, before.replace("type:'basic'", "type:'trick'"), { folder: null })
    assert(codes(warnings).includes('card-check-incomplete'))
    assert(warnings.some(w => w.message.includes('预算')))
  })
  await test('不可解析 package 标识符不得静默略过', async () => {
    const warnings = await checkChangedCards('', 'export default {package:runtimePackage}', { folder: null })
    assert(codes(warnings).includes('card-check-incomplete'))
  })
  await test('对象属性写入及别名写入使图片引用不确定且参与变更键', async () => {
    for (const write of ["art.image='shared.jpg'", "alias.image='shared.jpg'", "delete art.image", 'art.image++']) {
      const before = `const art={image:'shared.jpg'};const alias=art;${write};export default {package:{card:{card:{foo:art},translate:{foo:'牌',foo_info:'描述'}}}}`
      const after = before.replace(write, write.includes('=') ? write.replace("'shared.jpg'", 'undefined') : "art.image=undefined")
      const warnings = await checkChangedCards(before, after, { folder: null })
      assert(codes(warnings).includes('card-image-uncertain'), write)
      assert(!codes(warnings).includes('card-image-missing'))
    }
  })
  await test('跨模块导入对象的属性写入被保守识别', async () => {
    await writeFile(join(root, 'mutable.js'), "export const art={image:'shared.jpg'};")
    const before = "import {art} from './mutable.js';art.image='shared.jpg';export default {package:{card:{card:{foo:art},translate:{foo:'牌',foo_info:'描述'}}}}"
    const warnings = await check(before, before.replace("art.image='shared.jpg'", 'art.image=undefined'))
    assert(codes(warnings).includes('card-image-uncertain'))
  })
  await test('已知 image 与动态 cardimage 冲突时不确定优先', async () => {
    const warnings = await checkChangedCards('', pack("foo:{image:'shared.jpg',cardimage:chooseAlias()}"), { folder: null })
    assert(codes(warnings).includes('card-image-uncertain'))
  })
  console.log(`全部通过: ${count} 项`)
} finally {
  // root is the concrete absolute directory returned by mkdtemp above.
  assert(root.startsWith(join(tmpdir(), 'noname-card-checks-')))
  await rm(root, { recursive: true, force: true })
}
