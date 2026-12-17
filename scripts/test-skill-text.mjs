import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import paths from './fixtures/test-paths.cjs'
import { createTask, getTask } from '../src/tasks.js'
import { resolveWriteContext } from '../src/write-context.js'
import { writeExtension } from '../src/write.js'
import { migrateCode } from '../src/blocks.js'

const home = await mkdtemp(paths.tempPrefix('skill-text-'))
const folder = '文案验证'
const file = 'character/translate.js'
const original = '  你可以将一张“红色”牌当【杀】使用。\n不可打出。  '
const note = '请注意只允许选择手牌，不能选装备区。'
const row = { name: '借锋', desc: original, textMode: 'exact', implementationNote: note }
const translations = text => 'export default { cs_a: "借锋", cs_a_info: ' + JSON.stringify(text) + ', other: "其他", other_info: "旧说明" };'
async function register(id, spec, args = {}) {
  const r = await createTask(home, { id, folder, type: 'character', skills: [spec], writeMode: 'manual', ...args })
  assert.ok(r.ok, r.error)
  return getTask(home, id)
}
function context(task, changes = {}) {
  return resolveWriteContext({ args: { folder, taskId: task.id, file, ...changes }, task, active: true }).args
}
function rejected(result) {
  assert.equal(result.ok, false)
  assert.equal(result.wrote, false)
  assert.equal(result.code, undefined)
  assert.match(result.errors[0].message, /cs_a_info.*不一致/)
  assert.ok(!result.errors[0].message.includes(note))
}

test('保留字符串实际值和长文本，不把注释拼进原文', async () => {
  const text = original + '甲'.repeat(2048) + '  '
  const task = await register('长文本', { ...row, desc: text })
  assert.equal(task.skills[0].desc, text)
  assert.equal(task.skills[0].implementationNote, note)
  const result = await writeExtension(null, context(task, { code: translations(text) }))
  assert.equal(result.ok, true)
  assert.equal(result.wrote, false)
  assert.ok(!result.code.includes(note))
  rejected(await writeExtension(null, context(task, { code: translations(text.trim()) })))
})

test('手动复制对单文件和模块化翻译都拦截改写，允许等价转义', async () => {
  const task = await register('手动', row)
  const entry = text => 'game.import("extension", function(){return {name:"文案验证",content:function(){},package:{skill:{skill:{cs_a:{}},translate:{cs_a:"借锋",cs_a_info:' + JSON.stringify(text) + '}}}}})'
  rejected(await writeExtension(null, context(task, { file: 'extension.js', code: entry(original + note) })))
  rejected(await writeExtension(null, context(task, { code: translations(original.replace('使用', '使用或打出')) })))
  const escaped = translations(original).replace('你', '\\u4f60')
  assert.equal((await writeExtension(null, context(task, { code: escaped }))).ok, true)
  const template = translations(original).replace(JSON.stringify(original), '`' + original + '`')
  rejected(await writeExtension(null, context(task, { code: template.replace('红色','黑色') })))
})

test('已有技能仅改实现时用内部 ID 保护原文，拒写发生在备份与落盘前', async () => {
  const task = await register('编辑', { ...row, name: '旧显示名', skillId: 'cs_a', textMode: 'keep', desc: '' },
    { target: { kind: 'character', id: 'hero' }, writeMode: 'auto' })
  const game = join(home, 'game')
  const dir = join(game, 'extension', folder)
  const target = join(dir, file)
  await mkdir(join(dir, 'character'), { recursive: true })
  await writeFile(target, translations(original))
  const bad = context(task, { edits: [{ find: JSON.stringify(original), replace: JSON.stringify(note) }] })
  rejected(await writeExtension(game, bad))
  assert.equal(await readFile(target, 'utf8'), translations(original))
  assert.deepEqual(await readdir(dir), ['character'])
  const good = await writeExtension(game, context(task, { edits: [{ find: '旧说明', replace: '其他说明' }] }))
  assert.equal(good.wrote, true)
  assert.equal(await readFile(target, 'utf8'), translations(original).replace('旧说明', '其他说明'))
  const revised = await register('指定替换', { ...row, skillId: 'cs_a', desc: '新原文。' }, { writeMode: 'auto' })
  const result = await writeExtension(game, context(revised, { edits: [{ find: JSON.stringify(original), replace: '"新原文。"' }] }))
  assert.equal(result.wrote, true)
  assert.ok((await readFile(target, 'utf8')).includes('新原文。'))
})

test('已有包按翻译区块修改时检查组装后的文本，未选技能保持原样', async () => {
  const task = await register('区块', { ...row, skillId: 'cs_a' })
  const game = join(home, 'indexed')
  const dir = join(game, 'extension', folder)
  await mkdir(join(dir, 'character'), { recursive: true })
  const base = migrateCode(translations('旧原文'), { file }).code
  const target = join(dir, file)
  await writeFile(target, base)
  const submit = text => writeExtension(game, context(task, { blocks: [
    { kind: 'translate', id: 'cs_a', code: 'cs_a:"借锋", cs_a_info:' + JSON.stringify(text) + ',' },
  ] }))
  rejected(await submit(note))
  const draft = await submit(original)
  assert.equal(draft.ok, true)
  assert.ok(draft.code.includes(JSON.stringify(original)) && draft.code.includes('other_info: "旧说明"'))
  assert.equal(await readFile(target, 'utf8'), base)
})

test('旧任务、同名其他包、已完成任务和拟稿都不误锁', async () => {
  const previous = await register('旧任务', { name: '借锋', desc: '麻烦帮忙设计一下' })
  const draft = await register('待拟', { ...row, desc: '', textMode: 'draft' })
  const current = await register('新原文', row)
  for (const options of [context(previous), context(draft), context(current, { folder: '其他包' }),
    context({ ...current, status: 'done' }), context(current, { taskId: undefined })]) {
    assert.equal(options.skillTexts, undefined)
    assert.equal((await writeExtension(null, { ...options, writeMode: 'manual', code: translations('拟好的文本') })).ok, true)
  }
})

test('卡牌附属技能单独核对，不拆分卡牌的验收节点', async () => {
  const task = await register('卡牌编辑', { ...row, skillId: 'cs_a' }, { title: '一张牌', type: 'card', target: { kind: 'card', id: 'test_card' } })
  assert.equal(task.skills.length, 1)
  assert.equal(task.skills[0].desc, '')
  assert.equal(task.cardSkills[0].implementationNote, note)
  rejected(await writeExtension(null, context(task, { file: 'card/translate.js', code: translations(note) })))
})

test('重名或运行时拼接的描述提示核对，不猜测 ID 或执行代码', async () => {
  const task = await register('不确定', row)
  for (const code of [
    'export default { cs_a: "借锋", cs_a_info: getDescription() };',
    'export default { cs_a:"借锋",cs_a_info:"甲",cs_b:"借锋",cs_b_info:"乙" };'
  ]) {
    const result = await writeExtension(null, context(task, { code }))
    assert.equal(result.ok, true)
    assert.ok(result.warnings.some(w => w.message.includes('无法唯一静态核对')))
  }
})
