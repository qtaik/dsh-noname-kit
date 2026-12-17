#!/usr/bin/env node
/** Card analysis regressions: authored strings only; never import/evaluate fixture source.
 * Run with NNK_TEST_ROOT set to a dedicated independent test root and
 * NNK_SOURCE_ROOT set to the source checkout. All checks use folder:null, so no
 * game directory, image inventory, CDE connection, or extension code is touched.
 * Each case catches its own assertion failure so later cases still run.
 */
import assert from 'node:assert/strict'
import testPaths from './fixtures/test-paths.cjs'

// Validate configured boundaries without creating fixtures or cleaning directories.
testPaths.testRoot()
testPaths.requiredSourceRoot()
const { checkChangedCards } = await import(testPaths.sourceUrl('src/card-checks.js'))
const { writeExtension } = await import(testPaths.sourceUrl('src/write.js'))
const { sourceStructure } = await import(testPaths.sourceUrl('src/module-parser.js'))
const check = (before, after) => checkChangedCards(before, after, { folder: null })
const translations = "{foo:'牌',foo_info:'描述'}"
const section = definition => `{card:{foo:${definition}},translate:${translations}}`
const descriptor = (definition, name = 'Audit') => `{name:${JSON.stringify(name)},package:{card:${section(definition)}}}`
const pack = (definition, prefix = '') => `${prefix}export default ${descriptor(definition)};`
const registration = (name, definition, binding = '') => `game.import('extension',function(){${binding ? `const ${binding}=${descriptor(definition, name)};return ${binding}` : `return ${descriptor(definition, name)}`};});\n`
const codes = warnings => warnings.map(w => w.code)
const describe = warnings => JSON.stringify(warnings, null, 2)
const uncertain = warnings => warnings.some(w => w.code === 'card-check-incomplete' || w.code === 'card-image-uncertain')
function noMissingTranslation(warnings) {
  assert(!warnings.some(w => ['card-translation-missing', 'card-translation-location'].includes(w.code)), describe(warnings))
}
function imageFeedback(warnings) {
  assert(warnings.some(w => w.code === 'card-check-incomplete' || w.code?.startsWith('card-image-')), 'Expected nonempty image/incomplete feedback: ' + describe(warnings))
  noMissingTranslation(warnings)
}
let passed = 0
const failures = []
async function test(label, fn) {
  try { await fn(); passed++; console.log('  PASS ' + label) }
  catch (error) { failures.push({ label, message: error.message }); console.error('  FAIL ' + label + '\n    ' + error.message) }
}

const assignedTranslations = "const t={};Object.assign(t,{foo:'牌',foo_info:'描述'});export default{name:'Manual',package:{card:{card:{foo:{type:'basic',cardimage:'sha'}},translate:t}}};"
await test('01 Object.assign translations are not asserted absent', async () => {
  noMissingTranslation(await check('', assignedTranslations))
})
await test('01 manual kind:card preserves exact source and stays nonblocking', async () => {
  // Inline module declarations must preserve the exact authored source.
  const code = assignedTranslations
  const result = await writeExtension(null, { folder: 'Manual', code, writeMode: 'manual', kind: 'card', style: 'module' })
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.wrote, false)
  assert.equal(result.code, code)
  noMissingTranslation(result.warnings.filter(w => w.code?.startsWith('card-')))
})
await test('01 control static translations plus shared art stay clean', async () => {
  assert.deepEqual(await check('', pack("{type:'basic',cardimage:'sha'}")), [])
})
await test('reading a nested event member in a character skill is not a cyclic card dependency', async () => {
  const source = `export default function () { return {name:'Example',package:{
    skill:{skill:{swap:{check(card){const owner=_status.event.player;return get.value(card,owner)}}}},
    card:{card:{},translate:{},list:[]}
  }} }`
  assert.deepEqual(await check('', source), [])
})
await test('02 nested member mutation participates in change detection', async () => {
  const before = pack('d', "const d={image:'shared'};const holder={foo:d};holder.foo.image='shared';")
  imageFeedback(await check(before, before.replace("holder.foo.image='shared'", "holder.foo.image=''")))
})
await test('02 control direct alias mutation is detected without translation noise', async () => {
  const before = pack('d', "const d={image:'shared'};const alias=d;alias.image='shared';")
  imageFeedback(await check(before, before.replace("alias.image='shared'", "alias.image=''")))
})
await test('03 unknown spread source one to two must not collapse to same snapshot', async () => {
  const before = pack('{...one}')
  const warnings = await check(before, before.replace('...one', '...two'))
  assert(uncertain(warnings), describe(warnings))
  noMissingTranslation(warnings)
})
await test('03 control identical unknown spread source is unchanged', async () => {
  assert.deepEqual(await check(pack('{...one}'), pack('{...one}')), [])
})
await test('03 control resolvable spread loses shared image', async () => {
  const before = pack('{...one}', "const one={image:'shared'};const two={};")
  imageFeedback(await check(before, before.replace('foo:{...one}', 'foo:{...two}')))
})
await test('04 mutation RHS binding change participates in change detection', async () => {
  const before = pack('d', "const art='shared';const d={};d.image=art;")
  imageFeedback(await check(before, before.replace("const art='shared'", 'const art=undefined')))
})
await test('04 control unrelated RHS-like binding change does not re-report card', async () => {
  const before = pack("{image:'shared'}", "const art='shared';")
  assert.deepEqual(await check(before, before.replace("const art='shared'", 'const art=undefined')), [])
})
await test('05 later explicit empty package overrides defaults card', async () => {
  const before = `const defaults=${descriptor('{}')};export default {...defaults,package:{card:{card:{}}}};`
  assert.deepEqual(await check(before, before.replace('foo:{}', "foo:{type:'basic'}")), [])
})
await test('05 effective defaults spread retains changed card', async () => {
  const before = `const defaults=${descriptor("{image:'shared'}")};export default {...defaults};`
  imageFeedback(await check(before, before.replace("image:'shared'", "image:''")))
})
await test('05 later dynamic descriptor spread reports uncertainty, not absent translations', async () => {
  const before = `const defaults=${descriptor("{image:'shared'}")};export default {...defaults,...runtimeOne};`
  const warnings = await check(before, before.replace('...runtimeOne', '...runtimeTwo'))
  assert(uncertain(warnings), describe(warnings))
  noMissingTranslation(warnings)
})
await test('06 named descriptor b loses art although descriptor a is unchanged', async () => {
  const before = registration('a', '{}') + registration('b', "{image:'shared'}")
  imageFeedback(await check(before, registration('b', '{}')))
})
await test('06 deleting a does not re-report unchanged surviving b', async () => {
  const before = registration('a', "{image:'shared'}") + registration('b', '{}')
  assert.deepEqual(await check(before, registration('b', '{}')), [])
})
await test('06 control reordering uniquely named descriptors is unchanged', async () => {
  const a = registration('a', '{}'), b = registration('b', "{image:'shared'}")
  assert.deepEqual(await check(a + b, b + a), [])
})
await test('07 duplicate names cannot silently pair by ordinal or name', async () => {
  const before = registration('same', '{}') + registration('same', "{image:'shared'}")
  const warnings = await check(before, registration('same', '{}'))
  assert(codes(warnings).includes('card-check-incomplete'), 'Ambiguous descriptor identity must be explicit: ' + describe(warnings))
  noMissingTranslation(warnings)
})
await test('07 duplicate name residual singleton is still ambiguous after exact match', async () => {
  const stable = registration('same', "{image:'unchanged'}")
  const before = stable + registration('same', "{image:'shared'}")
  const warnings = await check(before, stable + registration('same', '{}'))
  assert(codes(warnings).includes('card-check-incomplete'), 'Matching one unchanged duplicate does not prove the remaining identity: ' + describe(warnings))
  noMissingTranslation(warnings)
})
await test('07 control bound returned descriptor retains its stable name', async () => {
  const before = registration('a', "{image:'shared'}", 'first') + registration('b', '{}', 'second')
  assert.deepEqual(await check(before, registration('b', '{}', 'second')), [])
})
function aliasPack(length, image) {
  return pack('d0', Array.from({ length }, (_, i) => `const d${i}=${i === length - 1 ? `{image:${image}}` : `d${i + 1}`};`).join(''))
}
await test('08 forty-five-level alias truncation reports card-check-incomplete', async () => {
  // d0 -> d1 -> ... -> d45, with the only edit at the terminal d45.image.
  const warnings = await check(aliasPack(46, "'shared'"), aliasPack(46, "''"))
  assert(codes(warnings).includes('card-check-incomplete'), describe(warnings))
  noMissingTranslation(warnings)
})
await test('08 control short alias chain detects loss without incomplete', async () => {
  const warnings = await check(aliasPack(4, "'shared'"), aliasPack(4, "''"))
  imageFeedback(warnings)
  assert(!codes(warnings).includes('card-check-incomplete'), describe(warnings))
})
await test('08 control short alias chain with shared image stays clean', async () => {
  assert.deepEqual(await check('', aliasPack(4, "'shared'")), [])
})
await test('08 cyclic aliases report card-check-incomplete', async () => {
  const warnings = await check('', pack('a', 'const a=b;const b=a;'))
  assert(codes(warnings).includes('card-check-incomplete'), describe(warnings))
  noMissingTranslation(warnings)
})
await test('09 reassigned mutation RHS binding cannot silently retain old fingerprint', async () => {
  const before = pack('d', "let art='shared';art='second';const d={};d.image=art;")
  imageFeedback(await check(before, before.replace("art='second'", "art=''")))
})
await test('10 identical parsed ASTs retain separate relative import fingerprints per model', async () => {
  // parseSource caches by source text. These two modules intentionally share the
  // exact same source/AST, but ./art.js means a different module for each one.
  const card = "import {art} from './art.js';const d={};d.image=art;export default d;"
  const entry = "import foo from './a/card.js';import bar from './b/card.js';export default {name:'Audit',package:{card:{card:{foo,bar},translate:{foo:'甲',foo_info:'甲描述',bar:'乙',bar_info:'乙描述'}}}};"
  const before = new Map([
    ['extension.js', entry], ['a/card.js', card], ['b/card.js', card],
    ['a/art.js', "export const art='shared';"], ['b/art.js', "export const art='shared';"],
  ])
  const after = new Map(before).set('b/art.js', 'export const art=undefined;')
  const graph = modules => sourceStructure(entry, { file: 'extension.js', modules, allModules: true, cardChecks: true })
  const oldGraph = graph(before), newGraph = graph(after)
  assert.deepEqual(oldGraph.errors, [])
  assert.deepEqual(newGraph.errors, [])
  const field = (object, name) => object?.properties?.find(([key]) => key === name)?.[1]
  const cards = result => {
    const pkg = result.cardPackages.find(p => p.file === 'extension.js')
    assert(pkg, 'The entry descriptor must remain visible')
    const definitions = field(field(pkg.data, 'card'), 'card')
    const foo = field(definitions, 'foo'), bar = field(definitions, 'bar')
    assert(foo && bar, 'Both imported definitions must remain visible')
    return { foo, bar }
  }
  const oldCards = cards(oldGraph), newCards = cards(newGraph)
  if (oldGraph.cardCheckIncomplete || newGraph.cardCheckIncomplete) {
    console.log('    NOTE explicit global incomplete permits conservative cross-model snapshots: ' + JSON.stringify({
      oldIncomplete: oldGraph.cardCheckIncomplete, newIncomplete: newGraph.cardCheckIncomplete,
      aUnchanged: JSON.stringify(newCards.foo) === JSON.stringify(oldCards.foo),
      bChanged: JSON.stringify(newCards.bar) !== JSON.stringify(oldCards.bar),
    }))
  }
  assert.deepEqual(newCards.foo, oldCards.foo, 'Changing b/art.js must not contaminate a/card.js')
  assert.notDeepEqual(newCards.bar, oldCards.bar, 'Changing b/art.js must change b/card.js fingerprint despite its shared AST')
})
await test('11 dynamic translation spread source change retains missing-field provenance', async () => {
  const before = pack("{image:'shared'}", 'const t={...one};').replace('translate:' + translations, 'translate:t')
  const warnings = await check(before, before.replace('...one', '...two'))
  assert(codes(warnings).includes('card-translation-uncertain'), describe(warnings))
  noMissingTranslation(warnings)
  assert(!warnings.some(w => w.code?.startsWith('card-image-')), describe(warnings))
})
await test('12 object mutation dependency propagates through unknown call result', async () => {
  const before = pack('choose(art)', "const art={};art.image='shared';")
  imageFeedback(await check(before, before.replace("art.image='shared'", "art.image=''")))
})
await test('12 unrelated object mutation does not re-report an unchanged unknown card', async () => {
  const before = pack('choose(art)', "const extra={};extra.image='shared';const art={image:'shared'};")
  assert.deepEqual(await check(before, before.replace("extra.image='shared'", "extra.image=''")), [])
})
await test('control fixture function bodies are inspected statically, never executed', async () => {
  const warnings = await check('', pack("{image:'shared',content(){throw new Error('FIXTURE MUST NEVER EXECUTE')}}"))
  assert.deepEqual(warnings, [])
})

console.log(`Audit regressions: ${passed} passed, ${failures.length} failed, ${passed + failures.length} total`)
if (failures.length) {
  console.error('Failed cases: ' + failures.map(f => f.label).join('; '))
  process.exitCode = 1
}
