#!/usr/bin/env node
/** End-to-end advisory delivery against authored disposable packages only. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeExtension } from '../src/write.js'
import { migrateAnchors } from '../src/write.js'
import { renderExtensionWrite } from '../src/tool-output.js'
import testPaths from './fixtures/test-paths.cjs'

const root = testPaths.assertTestPath(await mkdtemp(testPaths.tempPrefix('card-write-')))
let count = 0
const test = async (name, fn) => { await fn(); count++; console.log('✓ ' + name) }
const base = { folder: 'CardFixture', style: 'module', kind: 'character', writeMode: 'auto' }
const pack = (definition = 'type:"basic"', translate = '', extra = '') => `export default {\n  name:'CardFixture',\n  package:{\n    card:{\n      card:{\n        fixture_card:{${definition}},\n      },\n      translate:{${translate}}\n    }${extra}\n  }\n};\n`
const target = join(root, 'extension', base.folder, 'extension.js')
const cardWarnings = value => value.warnings.filter(w => w.code?.startsWith('card-'))
try {
  await test('auto first-write advisories are nonblocking and independent of kind', async () => {
    const code = pack()
    const result = await writeExtension(root, { ...base, code })
    assert.equal(result.ok, true, JSON.stringify(result.errors))
    assert.equal(result.wrote, true)
    assert.equal(await readFile(target, 'utf8'), code)
    assert.equal(cardWarnings(result).filter(w => w.code === 'card-translation-missing').length, 2)
    assert(cardWarnings(result).some(w => w.code === 'card-image-uncertain'))
  })
  await test('unchanged full source does not re-report old-card warnings', async () => {
    const result = await writeExtension(root, { ...base, code: pack(), editScope: [] })
    assert.equal(result.wrote, true)
    assert.deepEqual(cardWarnings(result), [])
  })
  await test('exact edits inspect assembled code and distinguish existing unreferenced image', async () => {
    await mkdir(join(root, 'extension', base.folder, 'image'))
    await writeFile(join(root, 'extension', base.folder, 'image', 'fixture_card.png'), 'fixture only')
    const result = await writeExtension(root, { ...base, edits: [{ find: 'type:"basic"', replace: 'type:"trick"' }] })
    assert.equal(result.wrote, true)
    assert(cardWarnings(result).some(w => w.code === 'card-image-unreferenced'))
    assert((await readFile(target, 'utf8')).includes('type:"trick"'))
  })
  await test('block edits receive advisories without changing unrelated source', async () => {
    const migrated = await migrateAnchors(root, base.folder)
    assert.equal(migrated.ok, true, JSON.stringify(migrated))
    const result = await writeExtension(root, { ...base, blocks: [{ kind: 'card', id: 'fixture_card', code: 'fixture_card:{type:"delay"},' }] })
    assert.equal(result.wrote, true, JSON.stringify(result))
    assert(cardWarnings(result).some(w => w.code === 'card-image-unreferenced'))
    assert((await readFile(target, 'utf8')).includes('name:\'CardFixture\''))
  })
  await test('manual existing-package draft keeps disk unchanged but checks assembled changes', async () => {
    const before = await readFile(target, 'utf8')
    const result = await writeExtension(root, { ...base, writeMode: 'manual', edits: [{ find: 'type:"delay"', replace: 'type:"equip"' }] })
    assert.equal(result.ok, true)
    assert.equal(result.wrote, false)
    assert(result.code.includes('type:"equip"'))
    assert(cardWarnings(result).some(w => w.code === 'card-image-unreferenced'))
    assert.equal(await readFile(target, 'utf8'), before)
  })
  await test('manual generation without configured game still checks translations statically', async () => {
    const result = await writeExtension(null, { ...base, code: pack(), writeMode: 'manual' })
    assert.equal(result.ok, true)
    assert.equal(result.wrote, false)
    assert.equal(result.code, pack())
    assert.equal(cardWarnings(result).filter(w => w.code === 'card-translation-missing').length, 2)
    assert(cardWarnings(result).some(w => w.code === 'card-image-uncertain'))
  })
  await test('multifile source edits analyze card consumers rather than only edited syntax', async () => {
    const folder = 'MultiCardFixture', full = join(root, 'extension', folder)
    await mkdir(join(full, 'modules'), { recursive: true })
    await writeFile(join(full, 'extension.js'), `import cards from './modules/cards.js'; export default {name:'MultiCardFixture',package:{card:{card:cards,translate:{fixture_card:'牌',fixture_card_info:'描述'}}}};`)
    await writeFile(join(full, 'modules', 'cards.js'), 'export default {fixture_card:{type:"basic"}};')
    const result = await writeExtension(root, { ...base, folder, file: 'modules/cards.js', edits: [{ find: 'type:"basic"', replace: 'type:"trick"' }] })
    assert.equal(result.wrote, true)
    assert(cardWarnings(result).some(w => w.code === 'card-image-missing'))
    assert(!cardWarnings(result).some(w => w.code.startsWith('card-translation-')))
  })
  await test('a broken local image is reported in manual and automatic module edits, then clears after repair', async () => {
    const folder = '校图包', full = join(root, 'extension', folder), file = 'cards.js'
    const original = 'export default {fixture_card:{type:"basic",cardimage:"sha"}};'
    await mkdir(join(full, 'image'), { recursive: true })
    await writeFile(join(full, 'extension.js'), "import cards from './cards.js'; export default {name:'校图包',package:{card:{card:cards,translate:{fixture_card:'牌',fixture_card_info:'效果'}}}};")
    await writeFile(join(full, file), original)
    const broken = 'image:"extension/校图包/image/typo.png"'
    for (const writeMode of ['manual', 'auto']) {
      const result = await writeExtension(root, { ...base, folder, file, writeMode, edits: [{ find: 'cardimage:"sha"', replace: broken }] })
      assert.equal(result.ok, true)
      assert.equal(result.wrote, writeMode === 'auto')
      const warnings = cardWarnings(result)
      assert.deepEqual(warnings.map(w => w.code), ['card-image-missing'])
      assert.equal(warnings[0].cardId, 'fixture_card')
      assert.match(warnings[0].message, /image\/typo\.png/)
      const feedback = renderExtensionWrite({ folder, file, writeMode }, result).map(part => part.text).join('\n')
      assert(feedback.includes(warnings[0].message))
      assert.match(feedback, /给模型的卡牌修复反馈/)
      assert.equal(await readFile(join(full, file), 'utf8'), result.wrote ? original.replace('cardimage:"sha"', broken) : original)
    }
    await writeFile(join(full, 'image', 'real.jpg'), 'image fixture')
    const fixed = await writeExtension(root, { ...base, folder, file, edits: [{ find: broken, replace: 'image:"ext:校图包/image/real.jpg"' }] })
    assert.equal(fixed.wrote, true)
    assert.deepEqual(cardWarnings(fixed), [])
  })
  await test('manual drafts and new folders cannot confirm local image existence', async () => {
    const folder = 'DraftCard', code = pack('image:"ext:DraftCard/image/card.png"', 'fixture_card:"牌",fixture_card_info:"描述"').replace('CardFixture', folder)
    for (const game of [null, root]) {
      const result = await writeExtension(game, { ...base, folder, writeMode: 'manual', code })
      assert.equal(result.ok, true)
      assert.equal(result.wrote, false)
      assert.deepEqual(cardWarnings(result).map(w => w.code), ['card-image-uncertain'])
    }
    assert(!(await readdir(join(root, 'extension'))).includes(folder))
  })
  await test('model repair via exact edits returns a clean result and preserves shared translation', async () => {
    const folder = 'RepairFixture', code = pack('type:"basic"', '', ",character:{translate:{fixture_card:'共享名',fixture_card_info:'共享描述'}}").replace("name:'CardFixture'", "name:'RepairFixture'")
    const first = await writeExtension(root, { ...base, folder, code })
    assert.equal(first.wrote, true, JSON.stringify(first))
    const result = await writeExtension(root, { ...base, folder, edits: [
      { find: 'type:"basic"', replace: 'type:"basic",cardimage:"sha"' },
      { find: 'translate:{}', replace: 'translate:{fixture_card:"牌",fixture_card_info:"描述"}' },
    ] })
    assert.equal(result.wrote, true)
    assert.deepEqual(cardWarnings(result), [])
    const after = await readFile(join(root, 'extension', folder, 'extension.js'), 'utf8')
    assert(after.includes('共享名') && after.includes('共享描述'))
  })
  await test('shared cross-package card art is not told to become a local audio path', async () => {
    const result = await writeExtension(null, { ...base, writeMode: 'manual', code: pack('type:"basic",image:"ext:shared/foo.jpg"', 'fixture_card:"牌",fixture_card_info:"描述"') })
    assert.equal(result.ok, true)
    assert.deepEqual(cardWarnings(result), [])
    assert(result.warnings.some(w => w.message.includes('保留有意共享引用')))
    assert(!result.warnings.some(w => /应写成 ext:.*audio/.test(w.message)))
  })
  await test('generic card hints do not mandate fullskin or deck entries for generated cards', async () => {
    const result = await writeExtension(null, { ...base, kind: 'card', writeMode: 'manual', code: pack('image:"sha"', 'fixture_card:"牌",fixture_card_info:"描述"') })
    assert.equal(result.ok, true)
    assert(result.warnings.some(w => w.message.includes('不要求统一添加 fullskin')))
    assert(result.warnings.some(w => w.message.includes('仅设计上需要进入实体牌堆')))
  })
  await test('invalid metadata still rejects before directories/backups and advisory execution', async () => {
    const folder = 'InvalidMetadata'
    const result = await writeExtension(root, { ...base, folder, code: pack(), infoJson: '{broken' })
    assert.equal(result.ok, false)
    assert.equal(result.wrote, false)
    assert(!(await readdir(join(root, 'extension'))).includes(folder))
  })
  console.log('全部通过:' + count + ' 项')
} finally {
  // Revalidate the authored absolute fixture boundary immediately before removal.
  testPaths.assertTestPath(root)
  await rm(root, { recursive: true, force: true })
}
