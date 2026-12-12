#!/usr/bin/env node
/** Static validation and controlled client timing tests. No game, profile, ACL or media writes. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { validateExtensionCode, validateFileCode, syntaxCheck } from '../src/validate.js'
import { writeExtension } from '../src/write.js'

const { parse } = createRequire(import.meta.url)('acorn')
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
const functions = new Map()
function visit(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'FunctionDeclaration') functions.set(node.id.name, node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') visit(value)
  }
}
visit(ast)
function functionText(name, expose) {
  const node = functions.get(name)
  assert.ok(node, name)
  if (!expose) return source.slice(node.start, node.end)
  const view = node.body.body.find(item => item.type === 'VariableDeclaration' && item.declarations.some(decl => decl.id.name === 'isEdit'))
  assert.ok(view, 'component view boundary')
  // Omit the view only; handlers, hooks and updater functions are the real component code.
  return source.slice(node.start, view.start) + 'return {' + expose + '};}'
}
let passed = 0
async function test(label, run) { await run(); passed++; console.log('  ✓ ' + label) }
const drain = async () => { for (let i = 0; i < 24; i++) await Promise.resolve() }
function harness(name, expose) {
  let cursor = 0
  const hooks = [], requests = [], confirms = []
  const React = {
    useState(init) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof init === 'function' ? init() : init
      return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }]
    },
    useRef(value) { return this.useState(() => ({ current: value }))[0] },
    useEffect() { cursor++ },
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
  }
  const fetch = (url, options) => new Promise((resolve, reject) => {
    requests.push({ url, options, answered: false,
      reply(body) { this.answered = true; resolve({ json: async () => body }) },
      fail() { this.answered = true; reject(new Error('network unavailable')) },
    })
  })
  const factory = new Function('React', 'fetch', 'window', [
    "var skillScopeSerial = 0;",
    functionText('h'), functionText('e'), functionText(name, expose), 'return ' + name,
  ].join('\n'))
  const component = factory(React, fetch, { confirm: message => { confirms.push(message); return false } })
  return {
    hooks, requests, confirms,
    render() { cursor = 0; return component({ prepareDispatch: () => ({ check() {}, send: async () => {} }) }) },
    request(fragment) {
      const result = requests.find(row => !row.answered && row.url.includes(fragment))
      assert.ok(result, 'pending request ' + fragment)
      return result
    },
  }
}
const expose = 'form,patch,pickExisting,pickEntry,switchMode,switchGoal,switchType,loadEntries,loadEntrySkills,submit'
function editing() {
  const h = harness('NewTaskForm', expose)
  h.render().patch({ mode: 'edit', goal: 'edit', folder: 'A', extList: ['A', 'B'] })
  return h
}
async function choose(h, folder, kind = 'character') {
  h.render().switchType(kind)
  h.render().pickExisting(folder)
  h.request('/entries?folder=' + folder).reply({ ok: true, entries: [{ id: 'hero', name: folder }] })
  await drain()
  h.render().pickEntry('hero')
  return h.request('/entry-skills?folder=' + folder)
}
for (const failure of [false, true]) {
  await test('cross-folder same ID ignores stale ' + (failure ? 'failure' : 'success'), async () => {
    const h = editing()
    const old = await choose(h, 'A')
    const latest = await choose(h, 'B')
    latest.reply({ ok: true, skills: [{ id: 'b_skill', name: 'B skill' }] })
    await drain()
    h.render().patch({ pickedSkills: [{ id: 'b_skill', note: 'keep my note' }] })
    const before = h.render().form
    if (failure) old.fail()
    else old.reply({ ok: true, skills: [{ id: 'a_skill' }] })
    await drain()
    assert.equal(h.render().form, before)
    assert.equal(before.entrySkills[0].id, 'b_skill')
    assert.equal(before.pickedSkills[0].note, 'keep my note')
  })
}
for (const switcher of ['folder', 'type', 'goal', 'mode', 'entry']) {
  for (const failure of [false, true]) {
    await test(switcher + ' round-trip invalidates old skill ' + (failure ? 'error' : 'response'), async () => {
      const h = editing()
      const old = await choose(h, 'A')
      if (switcher === 'folder') { h.render().pickExisting('B'); h.render().pickExisting('A') }
      if (switcher === 'type') { h.render().switchType('card'); h.render().switchType('character') }
      if (switcher === 'goal') { h.render().switchGoal('create'); h.render().switchGoal('edit') }
      if (switcher === 'mode') { h.render().switchMode('new'); h.render().switchMode('edit') }
      if (switcher === 'entry') { h.render().pickEntry(''); h.render().pickEntry('hero') }
      // Restore the same visible identity without issuing another request: only the token distinguishes it.
      h.render().patch({ entryId: 'hero', entrySkills: [{ id: 'current' }], pickedSkills: [{ id: 'current', note: 'preserve' }] })
      const before = h.render().form
      if (failure) old.fail()
      else old.reply({ ok: true, skills: [{ id: 'old' }] })
      await drain()
      assert.equal(h.render().form, before)
      assert.equal(before.entrySkillsLoading, switcher === 'entry')
    })
  }
}
for (const failure of [false, true]) {
  await test('entry list sequence rejects same-folder stale ' + (failure ? 'error' : 'success'), async () => {
    const h = editing()
    h.render().loadEntries('A', 'character')
    const old = h.request('/entries?folder=A')
    h.render().loadEntries('A', 'character')
    const latest = h.requests.filter(r => r.url.includes('/entries?folder=A'))[1]
    latest.reply({ ok: true, entries: [{ id: 'fresh' }] })
    await drain()
    h.render().patch({ entryId: 'fresh', pickedSkills: [{ id: 'fresh', note: 'keep' }] })
    const before = h.render().form
    if (failure) old.fail()
    else old.reply({ ok: true, entries: [{ id: 'old' }] })
    await drain()
    assert.equal(h.render().form, before)
  })
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join('')
  return node && typeof node === 'object' ? text(node.props?.children) : node == null ? '' : String(node)
}
function buttons(node, result = []) {
  if (Array.isArray(node)) node.forEach(item => buttons(item, result))
  else if (node && typeof node === 'object') {
    if (node.type === 'button') result.push(node)
    buttons(node.props?.children, result)
  }
  return result
}
for (const delivered of [false, true]) {
  await test('task image controls use delivery, not source: ' + delivered, () => {
    const h = harness('TaskListContent')
    h.render()
    const task = { id: 'fixture', folder: 'A', type: 'character', status: 'open', skills: [{ name: 'Skill', status: 'confirmed' }], image: 'E:\\work\\noname-kit-client-fixture\\legacy.png', imageSource: 'E:\\work\\noname-kit-client-fixture\\missing.png', imageFile: delivered ? 'hero.png' : '', updatedAt: 0 }
    h.hooks[0] = { ...h.hooks[0], list: [task] }
    const tree = h.render()
    const controls = buttons(tree)
    assert.equal(controls.some(node => text(node) === '📷 补图'), !delivered)
    assert.equal(text(tree).includes('缺图片'), !delivered)
    assert.equal(text(tree).includes('已交付图片: hero.png'), delivered)
    assert.equal(text(tree).includes(task.imageSource), false)
    controls.find(node => text(node) === '✅ 标记完成').props.onClick()
    assert.equal(h.confirms.length, delivered ? 0 : 1)
    if (!delivered) assert.match(h.confirms[0], /未登记图片/)
  })
}
const esm = 'const t={};export default {name:"Fixture",package:{skill:{skill:t,translate:{}}}};'
for (const prefix of ['', '/* leading */', 'const note="export default fake";']) {
  for (const style of [undefined, 'module']) {
    await test('same-line module accepted with style ' + style + ' and prefix ' + JSON.stringify(prefix), () => {
      const result = validateExtensionCode({ code: prefix + esm, style, folder: 'Fixture' })
      assert.equal(result.ok, true, JSON.stringify(result.errors))
      assert.equal(result.style, 'module')
    })
  }
}
for (const declaration of ['import "./side-effect.js";', 'export {};', 'export * from "./other.js";', 'import.meta;', 'await Promise.resolve();']) {
  await test('module-only syntax is detected: ' + declaration, () => {
    const result = validateExtensionCode({ code: 'const x=1;' + declaration + 'const pack={name:"Fixture"};' })
    assert.equal(result.ok, true, JSON.stringify(result.errors))
    assert.equal(result.style, 'module')
  })
}
for (const fake of ['"export default fake"', '`export default fake`', '/export default fake/', '"import \\"./fake.js\\""']) {
  await test('literal does not select module: ' + fake, () => {
    const result = validateExtensionCode({ code: 'const fake=' + fake + '; /* export default */ // import fake\n game.import("extension",function(){return {name:"Fixture"}});' })
    assert.equal(result.ok, true, JSON.stringify(result.errors))
    assert.equal(result.style, 'classic')
  })
}
await test('explicit classic cannot silently accept ESM', () => {
  const result = validateExtensionCode({ code: esm, style: 'classic' })
  assert.equal(result.style, 'classic'); assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => /语法错误/.test(error.message)))
})
await test('manual delivery and validation use the same entry style without writing', async () => {
  for (const style of [undefined, 'classic', 'module']) {
    const args = { folder: 'Fixture', code: esm, file: 'extension.js', style, writeMode: 'manual' }
    const verdict = validateFileCode(args)
    const draft = await writeExtension(null, args)
    assert.equal(verdict.ok, style !== 'classic')
    assert.equal(draft.ok, verdict.ok)
    assert.equal(draft.wrote, false)
  }
})
await test('explicit module never falls back to sloppy classic compilation', () => {
  const result = validateExtensionCode({ code: 'with({}){};const pack={name:"Fixture"};', style: 'module' })
  assert.equal(result.style, 'module'); assert.equal(result.ok, false)
})
await test('same-line mixed loading styles remain blocking', () => {
  const result = validateExtensionCode({ code: 'game.import("extension",()=>({name:"Fixture"}));' + esm })
  assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => /混用/.test(error.message)))
})
await test('validation and manual delivery never execute source', async () => {
  const key = '__nonameKitValidationExecuted'
  delete globalThis[key]
  const code = 'globalThis.' + key + '=true;throw new Error("do not execute");' + esm
  assert.equal(syntaxCheck(code, 'module').ok, true)
  assert.equal(validateFileCode({ code, file: 'extension.js', style: 'module', folder: 'Fixture' }).ok, true)
  const result = await writeExtension(null, { code, folder: 'Fixture', style: 'module', writeMode: 'manual' })
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.wrote, false); assert.equal(result.code, code)
  assert.equal(globalThis[key], undefined)
})
console.log('\n' + passed + ' client/validation consistency tests passed')
