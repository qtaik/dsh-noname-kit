#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { validateFileCode } from '../src/validate.js'
import { safeEntryFilePath, writeExtension } from '../src/write.js'

let passed = 0
async function test(label, fn) { await fn(); passed++; console.log('  ✓ ' + label) }
const folder = '校验测试'
const moduleCode = 'export const skills = { cs_a: { value: 1 } };\r\n'
const entryCode = `game.import('extension', function () { return { name: '${folder}', content: function () {}, package: { skill: { skill: {}, translate: {} } } }; });`
const entryOptions = { code: entryCode, folder, style: 'classic' }

await test('a classic character tuple supplies the same fields as an object', () => {
  const check = value => validateFileCode({ kind: 'character', code: entryCode.replace('skill: { skill: {}', 'character: { character: { hero: ' + value + ' }') })
  const missing = value => check(value).warnings.some(w => w.message.includes('通常需要 sex'))
  assert.equal(missing('["female", "wu", 3, ["first", "second"], ["img:extension/demo/image/hero.png"]]'), false)
  assert.equal(missing("['male', 'wei', 4, []]"), false)
  assert.equal(missing("['male', 'wei', 4]"), true)
  assert.equal(missing("{ sex: 'male', group: 'wei', hp: 4 }"), true)
})

const triggered = 'trigger: { player: "phaseBegin" }, content() { player.draw() }'
const suspect = entryCode.replace('skill: {}, translate: {}', `skill: { sample: { locked: true, ${triggered} } }, translate: {}`)
const asks = result => result.warnings.filter(w => w.message.includes('询问是否发动')).map(w => w.message)
const missingLoader = suspect.replace('content: function () {}, ', '')
const loaderWarnings = r => r.warnings.filter(w => w.code === 'package-loader')
await test('an inner skill handler cannot register a package without a loader in engines that require one', async () => {
  const preflight = validateFileCode({ code: missingLoader })
  const draft = await writeExtension(null, { folder, code: missingLoader, writeMode: 'manual' })
  assert.ok(preflight.ok && draft.ok && !draft.wrote)
  assert.equal(draft.code, missingLoader)
  assert.equal(loaderWarnings(draft).length, 1)
  assert.deepEqual(loaderWarnings(preflight), loaderWarnings(draft))
  assert.equal(loaderWarnings(validateFileCode({ code: suspect })).length, 0)
  assert.equal(loaderWarnings(validateFileCode({ code: missingLoader }, suspect)).length, 1)
  assert.equal(loaderWarnings(validateFileCode({ code: missingLoader + '\n' }, missingLoader)).length, 0)
})
await test('loader checks respect the actual entry object and leave custom registration alone', () => {
  const pkg = 'package: { card: { card: { example: { type: "trick" } } } }'
  const check = code => loaderWarnings(validateFileCode({ code })).length
  assert.equal(check('export default {name:"demo",' + pkg + '}'), 1)
  assert.equal(check('game.import("extension",()=>({name:"demo",' + pkg + '}))'), 1)
  for (const member of ['content() {}', '"content": load', 'precontent: register', '...hooks', '[key]: load']) {
    assert.equal(check('export default {name:"demo",' + member + ',' + pkg + '}'), 0, member)
  }
  assert.equal(check('export default {name:"demo",package:{character:{character:{}}, intro:"test"}}'), 0)
  assert.equal(check('game.import("character",()=>({name:"demo",' + pkg + '}))'), 0)
})
await test('manual draft and preflight flag a locked trigger without rewriting its effect', async () => {
  const preflight = validateFileCode({ code: suspect })
  const draft = await writeExtension(null, { folder, code: suspect, writeMode: 'manual' })
  assert.ok(preflight.ok && draft.ok && !draft.wrote)
  assert.equal(draft.code, suspect)
  assert.deepEqual(asks(preflight), asks(draft))
  assert.match(asks(draft)[0], /sample.*forced: true/)
  assert.ok(draft.ruleFacts.some(line => line.includes('locked=true')))
  assert.deepEqual(asks(validateFileCode({ code: suspect.replace('locked: true', 'forced: true') })), [])
})
await test('an explicit locked description can identify an omitted flag without matching unrelated prose', () => {
  const code = `export const skills = { a: { ${triggered} }, b: { ${triggered} }, c: { ${triggered} } }
    export const translate = { a_info: "锁定技，准备阶段摸牌。", b_info: "可获得一个锁定技。", c_info: "非锁定技。" }`
  assert.match(asks(validateFileCode({ code, file: 'skill.js' }))[0], /「a」/)
})
await test('optional, passive, custom and unresolved trigger paths are not forced', () => {
  const code = `export default {
    optional: { frequent: true, ${triggered} }, passive: { locked:true, mod: { maxHandcard() {} } },
    active: { locked:true, enable:"phaseUse", content(){} }, mandatory: { forced: true, locked:true, ${triggered} },
    custom: { locked:true, async cost() {}, ${triggered} }, silent: { locked:true, silent:true, ${triggered} },
    direct: { locked:true, direct:true, ${triggered} }, inherited: { locked:true, inherit:"parent", ${triggered} },
    spread: { ...other, locked:true, ${triggered} }, computed: { [key]: true, locked:true, ${triggered} },
    dynamic: { forced: resolveFlag(), locked:true, ${triggered} }, duplicate: { locked:true, locked:false, ${triggered} }
  }`
  const result = validateFileCode({ file: 'skill.js', code })
  assert.ok(result.ok)
  assert.deepEqual(asks(result), [])
})
await test('a locked modifier or an expressly optional trigger does not imply a mandatory activation', () => {
  const code = `export const skills = {
    passive: { mod: { maxHandcard() {} }, frequent: true, ${triggered} },
    optional: { locked:true, ${triggered} },
    mixed: { locked:true, ${triggered} }
  }
  export const translate = {
    passive_info: "锁定技，你的手牌上限加一。回合开始时，你摸一张牌。",
    optional_info: "锁定技，回合开始时，你可摸一张牌。",
    mixed_info: "锁定技，回合开始时，你摸一张牌，然后你可以弃一张牌。"
  }`
  assert.match(asks(validateFileCode({ file:'skill.js', code }))[0], /「mixed」/)
})
await test('a subskill is reviewed independently of its parent and siblings', () => {
  const code = `export const skills = { outer: { locked:true, subSkill: {
    normal: { ${triggered} }, inner: { locked:true, ${triggered} }
  } } }`
  assert.match(asks(validateFileCode({ file: 'skill.js', code }))[0], /「outer.inner」/)
})

await test('default path keeps full entry validation', () => {
  assert.equal(validateFileCode(entryOptions).ok, true)
  assert.equal(validateFileCode({ code: moduleCode }).ok, false)
})
await test('a module alias requires checking the target loader without forcing a different import', () => {
  const code = `import {game} from "noname"; export default {name:'${folder}',package:{skill:{skill:{},translate:{}}}}`
  const result = validateFileCode({ code, folder })
  assert.equal(result.ok, true)
  assert.ok(result.warnings.some(w => w.message.includes('import map')))
  assert.equal(validateFileCode({ code: code + '(', folder }).ok, false)
})
await test('a parenthesized mechanism definition does not replace the extension name', () => {
  const code = `export const nnkMechanic_test_echo = ({ id: 'test_echo', name: '回响', kind: 'shared-rule', description: '重复效果', resolve() {} });
export default { name: '${folder}', package: { skill: { skill: {}, translate: {} } } };`
  assert.equal(validateFileCode({ code, folder }).ok, true)
  assert.match(validateFileCode({ code, folder: '别的包' }).errors[0].message, new RegExp(folder))
})
for (const file of ['extension.js', './extension.js', './/extension.js', '.\\extension.js', ...(process.platform === 'win32' ? ['./EXTENSION.JS'] : [])]) {
  await test('entry alias cannot downgrade name checks: ' + file, () => {
    const result = validateFileCode({ code: moduleCode, file })
    assert.equal(result.fileType, 'entry'); assert.equal(result.ok, false)
    assert.ok(result.errors.some(item => /name/.test(item.message)))
  })
}
for (const file of ['skill.js', 'character/character.js', 'modules\\skill.js', 'modules/extension.js']) {
  await test('module needs syntax, not extension metadata: ' + file, () => {
    const result = validateFileCode({ code: moduleCode, file, style: 'classic', folder })
    assert.equal(result.ok, true); assert.equal(result.style, 'module'); assert.deepEqual(result.errors, [])
  })
}
await test('module syntax errors remain blocking', () => assert.equal(validateFileCode({ file: 'skill.js', code: 'export const x = {' }).ok, false))
await test('requested classic style cannot relax a module into sloppy script', () => assert.equal(validateFileCode({ file: 'skill.js', style: 'classic', code: 'with ({}) {}' }).ok, false))
await test('validation never runs submitted code', () => assert.equal(validateFileCode({ file: 'skill.js', code: 'throw new Error("must not execute");' }).ok, true))
for (const file of ['../extension.js', 'a/../extension.js', '/extension.js', 'D:/extension.js', 'x.js:extension.js', 'a\u0000.js', 'file.txt', 12]) {
  await test('invalid validation path rejects: ' + JSON.stringify(file), () => assert.equal(validateFileCode({ ...entryOptions, file }).ok, false))
}
await test('JSON uses JSON grammar', () => {
  const result = validateFileCode({ file: 'info.json', code: '{"name":"校验测试"}' })
  assert.equal(result.ok, true); assert.equal(result.style, 'json'); assert.equal(result.fileType, 'json')
  for (const code of ['{name:"x"}', '{"name":"x",}', '', 'export default {}']) assert.equal(validateFileCode({ file: 'info.json', code }).ok, false)
})
await test('non-string content is rejected for every file type', () => {
  for (const file of ['extension.js', 'skill.js', 'info.json']) assert.equal(validateFileCode({ file, code: {} }).ok, false)
})

const tempBase = resolve(tmpdir())
const game = await mkdtemp(join(tempBase, 'nnk-file-validation-'))
assert.ok(resolve(game).startsWith(tempBase + sep))
const packagePath = join(game, 'extension', folder)
try {
  await mkdir(join(game, 'extension'))
  await test('misplaced source is rejected without echoing it or assuming the entry path', async () => {
    for (const file of [entryCode, moduleCode, 'export const sample = "long_source_marker";'.repeat(500)]) {
      const helpful = message => message.length < 180 && message.includes('file') && message.includes('code') &&
        message.includes('extension.js') && !message.includes(file) && !message.includes('long_source_marker')
      const check = validateFileCode({ file, code: entryCode })
      assert.equal(check.ok, false)
      assert.ok(helpful(check.errors[0].message))
      await assert.rejects(writeExtension(game, { folder, file, infoJson: '{}' }), error => helpful(error.message))
      await assert.rejects(writeExtension(null, { folder, file, code: entryCode, writeMode: 'manual' }), error => helpful(error.message))
    }
    assert.equal(existsSync(packagePath), false)
  })
  await test('invalid new entry creates no package directory', async () => {
    const result = await writeExtension(game, { folder, code: moduleCode })
    assert.equal(result.wrote, false); assert.equal(existsSync(packagePath), false)
  })
  await test('manual new module returns full original bytes without creating directories', async () => {
    const result = await writeExtension(game, { folder, file: 'modules/skill.js', code: moduleCode, writeMode: 'manual', infoJson: '{"name":"校验测试"}' })
    assert.equal(result.ok, true); assert.equal(result.wrote, false); assert.equal(result.code, moduleCode)
    assert.equal(existsSync(packagePath), false)
  })
  await test('invalid metadata rejects before a first source write', async () => {
    const result = await writeExtension(game, { folder, code: entryCode, infoJson: '{bad}' })
    assert.equal(result.ok, false); assert.equal(result.wrote, false); assert.match(result.errors[0].message, /info.json/)
    assert.equal(existsSync(packagePath), false)
  })
  await test('file-aware module preflight and writer agree', async () => {
    const result = await writeExtension(game, { folder, file: 'modules/skill.js', code: moduleCode, style: 'classic' })
    assert.equal(result.ok, validateFileCode({ file: 'modules/skill.js', code: moduleCode }).ok)
    assert.equal(result.wrote, true); assert.deepEqual(await readFile(join(packagePath, 'modules/skill.js')), Buffer.from(moduleCode))
  })
  await test('file-aware entry aliases and writer agree', async () => {
    const result = await writeExtension(game, { folder, file: './/extension.js', code: moduleCode })
    assert.equal(result.ok, false); assert.equal(result.wrote, false)
    assert.equal(existsSync(join(packagePath, 'extension.js')), false)
    assert.equal(safeEntryFilePath(game, folder, './extension.js').rel, 'extension.js')
  })
  await test('JSON validation does not expand allowed write targets', async () => {
    await assert.rejects(writeExtension(game, { folder, file: 'info.json', code: '{}' }), /相对 .js/)
  })
  await test('initial entry and metadata write succeeds', async () => {
    const result = await writeExtension(game, { folder, code: entryCode, infoJson: '{"name":"校验测试","version":"1"}' })
    assert.equal(result.ok, true); assert.equal(result.wrote, true); assert.equal(result.infoWritten, true)
  })
  const beforeEntry = await readFile(join(packagePath, 'extension.js'))
  const beforeInfo = await readFile(join(packagePath, 'info.json'))
  const edit = [{ find: 'content: function () {}', replace: 'content: function () { return 1; }' }]
  await test('invalid metadata leaves existing source, info and backup state untouched', async () => {
    const result = await writeExtension(game, { folder, edits: edit, infoJson: '{"broken":}' })
    assert.equal(result.ok, false); assert.equal(result.wrote, false)
    assert.deepEqual(await readFile(join(packagePath, 'extension.js')), beforeEntry)
    assert.deepEqual(await readFile(join(packagePath, 'info.json')), beforeInfo)
    assert.equal(existsSync(join(packagePath, 'backup')), false)
  })
  await test('an invalid file argument cannot redirect edits to the default entry', async () => {
    await assert.rejects(writeExtension(game, { folder, file: moduleCode, edits: edit }), /file.*code/)
    assert.deepEqual(await readFile(join(packagePath, 'extension.js')), beforeEntry)
    assert.equal(existsSync(join(packagePath, 'backup')), false)
  })
  await test('manual existing edit leaves source and metadata untouched', async () => {
    const result = await writeExtension(game, { folder, edits: edit, writeMode: 'manual', infoJson: '{"name":"manual"}' })
    assert.equal(result.ok, true); assert.equal(result.wrote, false); assert.match(result.code, /return 1/)
    assert.deepEqual(await readFile(join(packagePath, 'extension.js')), beforeEntry)
    assert.deepEqual(await readFile(join(packagePath, 'info.json')), beforeInfo)
    assert.equal(existsSync(join(packagePath, 'backup')), false)
  })
  await test('successful edit still backs up exact old bytes and preserves other files', async () => {
    const result = await writeExtension(game, { folder, edits: edit })
    assert.equal(result.wrote, true)
    assert.deepEqual(await readFile(join(game, result.backup)), beforeEntry)
    assert.deepEqual(await readFile(join(packagePath, 'modules/skill.js')), Buffer.from(moduleCode))
    assert.deepEqual(await readFile(join(packagePath, 'info.json')), beforeInfo)
    assert.equal((await readdir(packagePath)).some(name => name.includes('.nnk-tmp-')), false)
  })
  await test('assembled skill edits identify a new prompt risk without flagging an unchanged skill', async () => {
    const file = 'modules/skills.js'
    const code = `export default { prior: { locked: true, ${triggered} }, current: { locked: true, forced: true, ${triggered} } }`
    const initial = await writeExtension(game, { folder, file, code })
    assert.ok(initial.wrote)
    assert.match(asks(initial)[0], /「prior」/)
    const changed = await writeExtension(game, { folder, file, edits: [{find:'forced: true', replace:'forced: false'}] })
    assert.ok(changed.wrote)
    assert.match(asks(changed)[0], /「current」/)
    const corrected = await writeExtension(game, { folder, file, edits: [{find:'forced: false', replace:'forced: true'}] })
    assert.ok(corrected.wrote)
    assert.deepEqual(asks(corrected), [])
    assert.equal(await readFile(join(packagePath, file), 'utf8'), code)
  })
  console.log(`全部通过:${passed} 项`)
} finally { await rm(game, { recursive: true, force: true }) }
