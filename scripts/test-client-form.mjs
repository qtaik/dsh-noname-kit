#!/usr/bin/env node
/**
 * noname-kit 行为单测:client.js 的任务表单 NewTaskForm。
 * 运行:node scripts/test-client-form.mjs
 *
 * 异步条目与元信息请求可能乱序返回。响应必须比对当前包和条目状态，
 * 避免迟到的旧请求覆盖当前列表、读取提示或历史注意点。
 * 组件体内的局部递增序号会在重渲染时重置，不能充当跨渲染竞态守卫。
 * 同时验证已有包新增和编辑模式时，提交消息与当前目标一致。
 *
 * 从真实源码提取表单及展示组件，以迷你 React 和可控时序 fetch 桩
 * 驱动业务状态机。展示组件使用经典外观依赖；DOM、焦点与动效不在此模拟。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, '..', 'client.js'), 'utf8')
const skillRoot = join(here, '..', 'presets', 'noname-dev', 'skills', 'noname-extension-dev')
const factionReference = readFileSync(join(skillRoot, 'references', 'custom-faction.md'), 'utf8')
const videoReference = readFileSync(join(skillRoot, 'references', 'video-portrait.md'), 'utf8')

let passed = 0
function ok(cond, label) {
  assert.ok(cond, label)
  passed++
  console.log('  ✓ ' + label)
}

// ── 从源码切出函数体(花括号配对) ──────────────────────────
function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(')
  if (start < 0) throw new Error('找不到 function ' + name)
  let i = source.indexOf('{', start), depth = 0
  for (; i < source.length; i++) {
    const c = source[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return source.slice(start, i + 1) }
  }
  throw new Error('括号不配平: ' + name)
}
const parts = ['h', 'e', 'fieldLabelParts', 'splitAudioPaths', 'phoneLayout', 'PathInput', 'FormField', 'textField', 'renderRadioGroup', 'formGroup', 'prepareTaskDispatch', 'characterThumbnail', 'NewTaskForm'].map((n) => extractFunction(src, n)).join('\n')
const presentationDependencies = [
  "var appearanceBus = { value: 'classic', focusTarget: null, sub: function () { return function () {} } };",
  'var skillMotion = new Map(); var skillScopeSerial = 0;',
  "function CharacterPicker(props) { return React.createElement('picker', props) }",
  "var window = { confirm: function () { return false }, matchMedia: () => ({ matches: appearanceBus.phone }) };",
  'var document = { getElementById: function () { return null }, documentElement: { hasAttribute: () => false } };',
  "function useAppearance() { return appearanceBus.value }",
].join('\n')
const makeFactory = new Function('return function (React, fetch, console, localStorage) {\n' + presentationDependencies + '\n' + parts + '\n return { NewTaskForm, prepareTaskDispatch, appearanceBus };\n}')
const quiet = { error() {}, warn() {}, log() {} }

// ── 迷你 React:业务状态与展示组件的基础 hooks ─────────────
let cur = null, pendingEffects = []
function useStateImpl(init) {
  const inst = cur, i = inst.cursor++
  if (inst.hooks.length <= i) inst.hooks[i] = { value: typeof init === 'function' ? init() : init }
  const s = inst.hooks[i]
  return [s.value, function (v) { const n = typeof v === 'function' ? v(s.value) : v; if (n !== s.value) { s.value = n; inst.scheduled = true } }]
}
function useEffectImpl(fn, deps) {
  const inst = cur, i = inst.cursor++
  if (inst.hooks.length <= i) inst.hooks[i] = { deps: undefined, cleanup: undefined }
  const s = inst.hooks[i]
  const ch = s.deps === undefined || !deps || deps.length !== s.deps.length || deps.some((d, k) => !Object.is(d, s.deps[k]))
  if (ch) { pendingEffects.push({ slot: s, fn }); s.deps = deps ? deps.slice() : undefined }
}
let presentationId = 0
const React = {
  createElement(t, p, ...c) {
    const children = c.flat()
    if (typeof t === 'function') {
      const parent = cur
      cur = { hooks: [], cursor: 0, scheduled: false }
      try { return t(Object.assign({}, p, { children: children.length === 1 ? children[0] : children })) }
      finally { cur = parent }
    }
    return { type: t, props: Object.assign({}, p, { children }) }
  },
  cloneElement(node, props) { return { type: node.type, props: Object.assign({}, node.props, props) } },
  useRef(value) { return useStateImpl(() => ({ current: value }))[0] },
  useId() { return useStateImpl(() => 'test-ui-' + (++presentationId))[0] },
  useState: useStateImpl, useEffect: useEffectImpl,
}

// ── fetch 桩:请求悬置,由用例手动放行(模拟任意到达顺序) ────
const requests = []
let holdIds = false
function fetchStub(url, opts) {
  return new Promise((resolve) => {
    requests.push({
      url: String(url), opts, answered: false,
      reply(body) { this.answered = true; resolve({ json: () => Promise.resolve(body) }) },
    })
    if (!holdIds && !opts?.method) {
      if (url.endsWith('/tasks')) requests.at(-1).reply({ tasks: [] })
      if (url.includes('/history?folder=')) requests.at(-1).reply({ history: { tasks: [], notes: [] } })
    }
  })
}
const tick = () => new Promise((r) => setTimeout(r, 0))
async function settle() { for (let i = 0; i < 8; i++) await tick() }
const req = (pred) => requests.filter((r) => !r.answered && pred(r))[0]

// ── 渲染循环 ────────────────────────────────────────────────
let inst = null, tree = null, sent = []
const saved = new Map()
const { NewTaskForm, prepareTaskDispatch, appearanceBus } = makeFactory()(React, fetchStub, quiet, {
  getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value),
})
let preset = 'noname-dev'
const binding = {
  session: {
    projections: { faceOf: key => ({ getSnapshot: () => key === 'agentPreset' ? preset : undefined }) },
    async prompt(content) { sent.push(content[0].text) },
  },
}
const sessions = { binding: id => id === 'form-session' ? binding : undefined }
function render() {
  cur = inst; inst.cursor = 0; inst.scheduled = false
  tree = NewTaskForm({
    projectTarget: inst.projectTarget,
    taskRecords: inst.taskRecords,
    projectHeading: (type, editing) => (editing ? '编辑' : '创建') + type,
    prepareDispatch: inst.prepareDispatch || (() => prepareTaskDispatch(sessions, 'form-session')),
  })
  pendingEffects.splice(0).forEach(({ slot, fn }) => {
    slot.cleanup?.()
    slot.cleanup = fn()
  })
  return tree
}
function mount(options = {}) {
  holdIds = !!options.holdIds
  requests.length = 0; sent = []; preset = 'noname-dev'
  appearanceBus.value = options.appearance || 'classic'
  inst = { hooks: [], cursor: 0, scheduled: false, projectTarget: options.projectTarget, prepareDispatch: options.prepareDispatch }
  render()
}
function form() { return inst.hooks[0].value }
async function flush() { await settle(); for (let i = 0; i < 20 && inst.scheduled; i++) { render(); await settle() } await settle() }
function walk(node, out) {
  if (node == null || node === false) return out
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out)); return out }
  if (typeof node !== 'object') return out
  if (node.type) out.push(node)
  walk(node.props && node.props.children, out)
  return out
}
function findAll(pred) {
  const nodes = walk(tree, [])
  const names = new Map()
  // 测试按「组标题 + 选项值」查找；原生 name 现为组件作用域内共享的组名。
  // 只投影查找结果，不修改真实树或回调；正查找和“不存在”断言共用同一映射。
  for (const label of nodes.filter(n => n.type === 'label' && n.props.key != null)) {
    const input = deepKids(label).find(n => n && n.type === 'input' && n.props.type === 'radio')
    if (!input || !String(input.props.name).includes(':')) continue
    const group = String(input.props.name).slice(String(input.props.name).lastIndexOf(':') + 1)
    names.set(input, group + String(label.props.key))
  }
  return nodes.map(n => names.has(n) ? { ...n, props: { ...n.props, name: names.get(n) } } : n).filter(pred)
}
function clickRadio(name) {
  const el = findAll((n) => n.type === 'input' && n.props.type === 'radio' && n.props.name === name)[0]
  if (!el) throw new Error('找不到 radio ' + name)
  el.props.onChange()
}
/** 按 label 文本前缀找输入控件:label 的下一个兄弟节点里的 textarea/input。
 *  两种结构都吃:textField 的 div>{label,textarea},以及模式规则那种 label 与
 *  textarea 平级的裸数组。 */
const textOf = (n) => {
  if (n == null || n === false) return ''
  if (Array.isArray(n)) return n.map(textOf).join('')
  if (typeof n !== 'object') return String(n)
  return textOf(n.props && n.props.children)
}
/** 深度展平子节点(真 React 会递归展平数组,迷你 shim 只展一层——
 *  表单里 mode 规则框那种「label 与 textarea 放同一个数组字面量」的写法要靠它)。 */
function deepKids(node) {
  const out = []
  const push = (v) => {
    if (v == null || v === false) return
    if (Array.isArray(v)) { v.forEach(push); return }
    out.push(v)
  }
  push(node.props && node.props.children)
  return out
}
function fieldByLabel(prefix) {
  const linkedLabel = findAll(n => n.type === 'label' && n.props.htmlFor && textOf(n).startsWith(prefix))[0]
  if (linkedLabel) {
    const control = findAll(n => ['textarea', 'input', 'select'].includes(n.type) && n.props.id === linkedLabel.props.htmlFor)[0]
    if (control) return control
  }
  let found = null
  const rec = (node) => {
    if (found || node == null || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(rec); return }
    const kids = deepKids(node)
    if (kids.length) {
      for (let i = 0; i < kids.length && !found; i++) {
        const k = kids[i]
        if (k && k.type === 'label' && textOf(k).startsWith(prefix)) {
          for (let j = i + 1; j < kids.length; j++) {
            const cand = kids[j]
            if (cand && (cand.type === 'textarea' || cand.type === 'input')) { found = cand; break }
          }
        }
      }
    }
    if (kids) rec(kids)
  }
  rec(tree)
  if (!found) {
    const labels = walk(tree, []).filter((n) => n.type === 'label').map((n) => textOf(n).slice(0, 24))
    const errs = walk(tree, []).filter((n) => typeof (n.props && n.props.className) === 'string' && n.props.className.indexOf('nnk-err') >= 0).map((n) => textOf(n))
    throw new Error('找不到字段 ' + prefix + ';现有 label=' + JSON.stringify(labels) + (errs.length ? ';页面错误=' + JSON.stringify(errs) : ''))
  }
  return found
}
const folderSelect = () => findAll((n) => n.type === 'select' && walk(n, []).some((c) => c.type === 'option' && c.props.value === ''))[0]
const entrySelect = () => findAll((n) => n.type === 'select' && walk(n, []).some((c) => c.type === 'option' && String(c.props.value).startsWith('e-')))[0]
const submitBtn = () => findAll((n) => n.type === 'button' && n.props.className === 'nnk-submit')[0]

try {
  // ═══ 进入「编辑已有扩展包 + 目标=编辑已有」,选包 A(慢)再立刻切包 B(快) ═══
  console.log('场景 0:搭台(编辑模式 → 目标=编辑已有 → 连切两包)')
  mount({ holdIds: true })
  ok(!tree.props['data-nnk-draft'], '打开空白任务表单不阻止更新')
  clickRadio('模式edit')
  await flush()
  const folders = req((r) => r.url.endsWith('/settings?allExtensions=1'))
  assert.ok(folders, '切到编辑模式会直接读取扩展目录列表')
  assert.equal(req((r) => r.url.endsWith('/history')), undefined, '目录列表不依赖历史整表')
  folders.reply({ nonameDir: "D:\\Games\\noname", extensions: ['A', 'B'] })
  await flush()
  clickRadio('目标edit')
  await flush()
  folderSelect().props.onChange({ target: { value: 'A' } })
  await flush()
  const entriesA = req((r) => r.url.includes('/entries') && r.url.includes('folder=A'))
  folderSelect().props.onChange({ target: { value: 'B' } })
  await flush()
  const entriesB = req((r) => r.url.includes('/entries') && r.url.includes('folder=B'))
  ok(entriesA && entriesB, '两个 /entries 请求都发出(切包各自触发)')

  // ── 1) entries 竞态:B 先回,A 迟到 → 列表必须保持 B 的 ──
  console.log('场景 1:entries 先发后至')
  entriesB.reply({ ok: true, entries: [{ id: 'e-b1', name: 'B 条目一' }, { id: 'e-b2', name: 'B 条目二' }, { id: 'e-repeat', name: '同名', ambiguous: true }] })
  await flush()
  entriesA.reply({ ok: true, entries: [{ id: 'e-a1', name: 'A 条目' }] })
  await flush()
  ok(form().entryList.length === 3 && form().entryList[0].id === 'e-b1',
    '切包 B 后旧包 A 的迟到响应被丢弃(列表仍是 B 的三条)')
  const ambiguousEntry = findAll(n => n.type === 'option' && n.props.value === 'e-repeat')[0]
  ok(ambiguousEntry.props.disabled && textOf(ambiguousEntry).includes('指定文件'), '同 ID 多处定义时避免默认选中第一个文件')
  ok(form().entryLoading === false, '加载态被正确收尾(不是卡在「加载中…」)')

  // ── 2) 文件夹元信息竞态:currentInfo / notes 不被旧包覆盖 ──
  console.log('场景 2:扩展包元信息先发后至')
  for (const t of requests.filter((r) => !r.answered && r.url.endsWith('/tasks'))) t.reply({ tasks: [] })
  await flush()
  const extA = req((r) => r.url.includes('/extension?folder=A'))
  const histA = req((r) => r.url.includes('/history?folder=A'))
  const extB = req((r) => r.url.includes('/extension?folder=B'))
  const histB = req((r) => r.url.includes('/history?folder=B'))
  ok(extA && histA && extB && histB, '两个包的 extension/history 请求都发出')
  extB.reply({ code: 'game.import("extension",function(){})' })   // B：老式 game.import
  histB.reply({ folder: 'B', gameVersion: '1.11.6', history: { tasks: [], notes: ['同版经验', '旧版经验'] },
    noteEntries: [{ text: '同版经验', matches: true }, { text: '旧版经验', matches: false }], backups: [] })
  await flush()
  const infoB = form().currentInfo
  ok(String(infoB).indexOf('B') >= 0 && String(infoB).indexOf('classic') >= 0, 'B 的读取结果先落地:' + infoB)
  extA.reply({ code: 'a\nb\nc\nd\ne\n' })                          // A:6 行、module 写法,迟到
  histA.reply({ folder: 'A', gameVersion: '1.11.5', noteEntries: [{ text: 'A 的注意点', matches: true }], history: { tasks: [], notes: ['A 的注意点'] }, backups: [] })
  await flush()
  ok(form().currentInfo === infoB, '旧包 A 的迟到读取结果不覆盖新包 B 的提示')
  ok(form().notes.length === 1 && form().noteGameVersion === '1.11.6', '迟到的版本和注意点不混进当前包，只统计同版经验')

  // ── 3) 条目技能竞态:选了 b1(慢)再选 b2(快) ──
  console.log('场景 3:条目技能先发后至')
  entrySelect().props.onChange({ target: { value: 'e-b1' } })
  await flush()
  const sk1 = req((r) => r.url.includes('/entry-skills') && r.url.includes('id=e-b1'))
  entrySelect().props.onChange({ target: { value: 'e-b2' } })
  await flush()
  const sk2 = req((r) => r.url.includes('/entry-skills') && r.url.includes('id=e-b2'))
  ok(sk1 && sk2, '两次 /entry-skills 都发出')
  sk2.reply({ ok: true, skills: [{ id: 'sk-b2', name: 'B2 技能' }] })
  await flush()
  sk1.reply({ ok: true, skills: [{ id: 'sk-b1', name: 'B1 技能' }] })
  await flush()
  ok(form().entrySkills.length === 1 && form().entrySkills[0].id === 'sk-b2',
    '切条目后旧条目的迟到技能列表被丢弃')
  ok(form().entrySkillsLoading === false, '技能加载态收尾')

  // ── 4) 当前条目的响应正常更新技能列表 ──
  console.log('场景 4:正常顺序回归')
  entrySelect().props.onChange({ target: { value: 'e-b1' } })
  await flush()
  const sk1b = req((r) => r.url.includes('/entry-skills') && r.url.includes('id=e-b1'))
  sk1b.reply({ ok: true, skills: [{ id: 'sk-b1', name: 'B1 技能' }] })
  await flush()
  ok(form().entrySkills.length === 1 && form().entrySkills[0].id === 'sk-b1', '顺序正常时技能列表照常更新')
  entrySelect().props.onChange({ target: { value: '' } })   // 清空选择
  await flush()
  ok(form().entrySkills.length === 0 && form().entrySkillsLoading === false, '清空条目选择后加载态不残留')

  // ── 5) 已有包默认编辑模式 ──
  console.log('场景 5:模式类型在编辑模式的消息口径')
  clickRadio('类型mode')
  await flush()
  ok(findAll(n => n.type === 'input' && n.props.name === '目标create').length === 1, '已有包可以追加独立模式')
  ok(form().goal === 'edit', '模式类型默认编辑已有模式')
  req(r=>r.url.includes('/entries?folder=B&kind=mode')).reply({ok:true,entries:[
    {id:'e-night',name:'夜战',file:'mode/e-night.js'}, {id:'e-day',name:'日战',file:'mode/e-day.js'}
  ]})
  await flush()
  entrySelect().props.onChange({target:{value:'e-night'}})
  await flush()
  ok(!req(r=>r.url.includes('/entry-skills') && r.url.includes('id=e-night')), '模式选择不发出跨类型技能查询')
  ok(!tree.props['data-nnk-draft'], '加载已有包和模式不误报用户草稿')
  fieldByLabel('任务ID').props.onChange({ target: { value: 'probe-mode-01' } })
  await flush()
  fieldByLabel('新增或调整的规则').props.onChange({ target: { value: '雪天全场武力 -1' } })
  await flush()
  ok(tree.props['data-nnk-draft'], '未提交的模式规则阻止更新')
  submitBtn().props.onClick()
  await flush()
  const settingsReq = req((r) => r.url.endsWith('/settings'))
  if (settingsReq) settingsReq.reply({ nonameDir: 'D:\\Games\\noname' })
  await flush()
  const postTasks = req((r) => r.url.endsWith('/tasks') && r.opts && r.opts.method === 'POST')
  ok(postTasks, '提交会注册任务(POST /tasks)')
  ok(tree.props['data-nnk-draft'], '登记和投递期间继续保护表单')
  postTasks.reply({ ok: true })
  await flush()
  ok(sent.length === 1, '任务消息发给了会话')
  ok(!tree.props['data-nnk-draft'], '成功投递后保留的内容不算未保存草稿')
  ok(sent[0].includes('无名杀 1.11.6 下有 1 条注意点') && sent[0].includes('notes:true') && !/同版经验|旧版经验|A 的注意点/.test(sent[0]),
    '已有包任务提示同版经验数量，不向消息注入包内经验正文')
  const msg = sent[0] || ''
  ok(msg.indexOf('编辑已有扩展包') >= 0, '消息口径 = 编辑已有扩展包')
  ok(msg.indexOf('当前不存在') < 0, '消息不再自称「目标文件夹当前不存在」')
  ok(msg.indexOf('雪天全场武力 -1') >= 0, '用户填的规则进了消息')
  ok(msg.includes('mode:e-night') && msg.includes('mode/e-night.js') && !msg.includes('e-day') && !msg.includes('文件结构：模块化分文件'), '指定模式编辑只携带所选 ID 及对应文件')
  assert.deepEqual(JSON.parse(postTasks.opts.body).target,{kind:'mode',id:'e-night'})

  // ── 6) 回归:🆕 创建新扩展包 + 🎲 新玩法 的消息口径不变 ──
  console.log('场景 6:创建新包的模式分支没被改坏')
  holdIds = false
  clickRadio('模式new')
  await flush()
  fieldByLabel('任务ID').props.onChange({ target: { value: 'probe-mode-02' } })
  await flush()
  fieldByLabel('新扩展包名称').props.onChange({ target: { value: '测试包' } })
  await flush()
  fieldByLabel('扩展作者').props.onChange({ target: { value: '  甲、乙  ' } })
  await flush()
  fieldByLabel('扩展简介').props.onChange({ target: { value: '  第一行\n第二行  ' } })
  await flush()
  fieldByLabel('扩展版本').props.onChange({ target: { value: '  2.1-beta  ' } })
  await flush()
  fieldByLabel('一句话核心玩法').props.onChange({ target: { value: '混战大逃杀' } })
  await flush()
  fieldByLabel('玩法细节描述').props.onChange({ target: { value: '每人独立求生' } })
  await flush()
  submitBtn().props.onClick()
  await flush()
  const settingsReq2 = req((r) => r.url.endsWith('/settings'))
  if (settingsReq2) settingsReq2.reply({ nonameDir: 'D:\\Games\\noname' })
  await flush()
  const postTasks2 = req((r) => r.url.endsWith('/tasks') && r.opts && r.opts.method === 'POST')
  ok(postTasks2, '第二次提交也注册任务')
  const modeMeta = { name: '测试包', author: '甲、乙', intro: '第一行\n第二行', version: '2.1-beta' }
  assert.deepEqual(JSON.parse(postTasks2.opts.body).packageMeta, modeMeta)
  postTasks2.reply({ ok: true })
  await flush()
  const msg2 = sent[sent.length - 1] || ''
  ok(msg2.indexOf('创建全新扩展包') >= 0 && msg2.indexOf('混战大逃杀') >= 0, '新包模式分支口径不变(创建全新扩展包)')
  ok(msg2.includes(JSON.stringify(modeMeta, null, 2)), '新建模式的任务记录和发给模型的包信息一致')

  // ── 7) 请求校验依赖当前状态，跨渲染保留判断依据 ──
  console.log('场景 7:结构锁')
  const bad = []
  const lines = src.split('\n')
  lines.forEach((ln, i) => {
    if (/^\s{6}var \w*Seq\w* *= 0/.test(ln)) bad.push(i + 1 + ': ' + ln.trim())
  })
  ok(bad.length === 0, '组件体内不再有 ++seq 序号守卫(重渲染即失效的写法):' + (bad.join(' / ') || '无'))
  ok(/prev\.entryId !== entryId/.test(src), '条目技能守卫按「当前状态 vs 请求参数」判定')
  ok(/prev\.folder !== folder/.test(src), '包级响应守卫按当前包判定')

  console.log('场景 8:部分索引结果明确显示冲突，不冒称全量成功')
  mount()
  clickRadio('模式edit')
  await flush()
  req(r => r.url.endsWith('/settings?allExtensions=1')).reply({ nonameDir: 'D:/Games/noname', extensions: ['PartialPack'] })
  await flush()
  folderSelect().props.onChange({ target: { value: 'PartialPack' } })
  await flush()
  req(r => r.url.includes('/extension?folder=PartialPack')).reply({ code: 'game.import("extension",function(){})' })
  await flush()
  const packageInfo = form().currentInfo
  clickRadio('目标edit')
  await flush()
  req(r => r.url.includes('/entries?folder=PartialPack')).reply({ ok: true, entries: [{ id: 'e-partial' }] })
  await flush()
  ok(packageInfo && form().currentInfo === packageInfo, '进入编辑目标，条目列表返回后仍显示包的读取状态')
  clickRadio('类型card')
  await flush()
  req(r => r.url.includes('/entries?folder=PartialPack')).reply({ ok: false, error: '卡牌列表读取出错' })
  await flush()
  ok(form().currentInfo === packageInfo && textOf(tree).includes('卡牌列表读取出错'), '条目错误单独显示，不覆盖扩展包读取结果')
  clickRadio('目标create')
  await flush()
  ok(!textOf(tree).includes('卡牌列表读取出错'), '切回创建后不残留编辑目标的错误')
  const indexButton = () => findAll(n => n.type === 'button' && textOf(n).includes('建立区块索引'))[0]
  indexButton().props.onClick()
  await flush()
  req(r => r.url.endsWith('/blocks/migrate')).reply({ ok: true, partial: true, totalFiles: 1, totalBlocks: 702, totalInserted: 1404, filesSkipped: 0, skippedEntries: [{ file: 'extension.js', key: 'translate:fixture_shared', reason: 'duplicate-key' }, { file: 'extension.js', key: 'translate:fixture_shared', reason: 'duplicate-key' }], failed: [] })
  await flush()
  ok(form().currentInfo.startsWith('⚠️') && form().currentInfo.includes('702 个区块'), '部分索引显示警示和真实成功区块数')
  ok(form().currentInfo.includes('2 处') && form().currentInfo.includes('extension.js') && form().currentInfo.includes('translate:fixture_shared'), '显示未索引文件、定义数量和冲突键')
  ok(form().currentInfo.includes('原内容保留') && form().currentInfo.includes('唯一原文精确修改'), '提示原内容保留及可用修改方式')
  indexButton().props.onClick()
  await flush()
  req(r => r.url.endsWith('/blocks/migrate')).reply({ ok: true, totalFiles: 1, totalBlocks: 4, totalInserted: 8, filesSkipped: 0, failed: [] })
  await flush()
  ok(form().currentInfo.startsWith('✅') && !form().currentInfo.includes('未索引'), '完整迁移仍显示原成功提示')
  indexButton().props.onClick()
  await flush()
  req(r => r.url.endsWith('/blocks/migrate')).reply({ ok: true, totalFiles: 2, filesChanged: 0, totalBlocks: 4, totalInserted: 0, failed: [] })
  await flush()
  ok(form().currentInfo.includes('索引已是最新') && form().currentInfo.includes('4 个区块') && !form().currentInfo.includes('备份'), '索引无变化时保留区块数且不声称已备份')
  indexButton().props.onClick()
  await flush()
  req(r => r.url.endsWith('/blocks/migrate')).reply({ ok: false, error: '无可安全索引条目' })
  await flush()
  ok(form().currentInfo.startsWith('❌') && form().currentInfo.includes('无可安全索引条目'), '全部不可索引时仍明确失败')

  console.log('场景 9:创建武将的联机、势力和视频选项')
  const checkbox = (label) => {
    const owner = findAll(n => n.type === 'label' && textOf(n) === label)[0]
    return owner && walk(owner, []).find(n => n.type === 'input' && n.props.type === 'checkbox')
  }
  const change = async (label, value) => {
    fieldByLabel(label).props.onChange({ target: { value } })
    await flush()
  }
  const onlineSwitch = () => findAll(n => n.type === 'button' && n.props.role === 'switch' && n.props['aria-label'] === '适配联机')[0]
  const setOnline = async (checked) => {
    const control = onlineSwitch()
    assert.equal(control.props.type, 'button')
    if (control.props['aria-checked'] !== checked) control.props.onClick()
    await flush()
    assert.equal(onlineSwitch().props['aria-checked'], checked)
  }
  const toggle = async (label, checked) => {
    assert.ok(checkbox(label), '存在勾选项：' + label)
    checkbox(label).props.onChange({ target: { checked } })
    await flush()
  }
  const submitTask = async (id, { generationOnly = false, registeredSkills } = {}) => {
    await change('任务ID', id)
    const sentBefore = sent.length
    submitBtn().props.onClick()
    await flush()
    const settings = req(r => r.url.endsWith('/settings'))
    assert.ok(settings, '有效表单应读取设置；页面错误：' + form().err)
    settings.reply({ nonameDir: 'D:\\Games\\noname' })
    await flush()
    const post = req(r => r.url.endsWith('/tasks') && r.opts && r.opts.method === 'POST')
    assert.ok(post, '有效表单应登记任务')
    const body = JSON.parse(post.opts.body)
    post.reply({ ok: true, task: { generationOnly, skills: registeredSkills } })
    await flush()
    assert.equal(sent.length, sentBefore + 1, '任务消息只发送一次')
    const message = sent[sent.length - 1]
    assert.ok(message.includes('执行请求:') && message.includes('noname-extension-dev'), '表单提交保留执行授权与开发流程来源')
    assert.equal(message.split('【需求理解确认】').length - 1, 1, '各类任务共用一次确认流程')
    assert.match(message, /清单和实现.*条件.*例外.*选项.*实际完成.*等我回复「确认」/, '从核对需求到实现都按用户指定的条件处理')
    assert.ok(!/硬门禁|回答只消除歧义|仍须等待|每技能:|版本差异对照表/.test(message), '各类任务不再注入第二套确认和校验流程')
    return { body, message }
  }
  mount()
  const pickHero = async data => {
    findAll(n => n.type === 'button' && textOf(n) === '从已有武将导入')[0].props.onClick()
    await flush()
    const result = findAll(n => n.type === 'picker')[0].props.onImport(data)
    await flush()
    return result
  }
  const prototype = { origin: { source: 'builtin', pack: 'standard', id: 'old', name: '原将' },
    title: '原将', charInfo: '吴，体力 3', image: 'D:/image/old.jpg', dieAudios: ['D:/die/old.mp3'], warnings: [],
    skills: [{ name: '原技', sourceId: 'original', desc: '原文。', audios: ['D:/a,b.mp3'], builtinAudio: true },
      { name: '新技', sourceId: 'other', desc: '描述。', audios: ['D:/voice.mp3'] }] }
  ok(await pickHero(prototype) && tree.props['data-nnk-draft'] && form().skills.length === 2, '导入填写制作表单并保护草稿')
  ok(findAll(n=>n.type==='img' && n.props.src?.includes('project/character-image?source=builtin&pack=standard&id=old')).length===1, '导入后缩略图与来源武将绑定')
  await change('武将名称', '衍生武将')
  ok(!await pickHero(prototype) && form().title === '衍生武将', '拒绝覆盖时保留已改过的资料')
  findAll(n => n.type === 'picker')[0].props.onClose()
  await flush()
  const derived = await submitTask('derive-case')
  ok(!derived.body.target && derived.body.origin.id === 'old' && derived.body.skills[0].sourceId === 'original'
    && !derived.body.skills[0].skillId && !derived.body.skills[0].audios && derived.body.skills[1].audios[0] === 'D:/voice.mp3',
    '来源、目标和本体参考音频分开，移植配音仍走正常交付')
  ok(derived.message.includes('characterTitle') && derived.message.includes('characterIntro'), '衍生任务区分武将称号、简介和姓名前缀')
  ok(derived.message.includes('前缀只用于新增 ID') && derived.message.includes('优先直接引用原 ID') && derived.message.includes('新增或改写技能时，局内原文'), '衍生任务允许按源码复用本体技能与原有翻译、配音')
  ok(derived.message.includes('来源只读') && derived.message.includes('原文。') && derived.message.includes('D:/a,b.mp3')
    && !tree.props['data-nnk-draft'], '成功派发后保留原文与含逗号的文件路径，解除草稿提示')
  const expectBlocked = async (expected) => {
    const requestCount = requests.length, sentCount = sent.length
    submitBtn().props.onClick()
    await flush()
    ok(form().err.includes(expected) && !form().busy, '未填完整时给出提示：' + expected)
    ok(requests.length === requestCount && sent.length === sentCount, '未填完整时不登记任务或发送消息')
  }
  const factionColor = () => findAll(n => n.type === 'input' && n.props.type === 'color')[0]
  const noOnline = ({ body, message }) => !body.onlineRequested && !body.onlineScope && !message.includes('联机适配') && !message.includes('整个扩展包')
  const requestsOnline = ({ body, message }) => body.onlineRequested === true && body.onlineScope === 'package' &&
    message.split('── 联机适配 ──').length === 2 && message.includes('整个扩展包「' + body.folder + '」') &&
    !message.includes('仅适配') && ['全部武将与技能', '卡牌及其附属技能', '自定义机制', '游戏模式'].every(part => message.includes(part)) &&
    ['联机适配', '单机', '主机', '客机', '回传', '结算', '未验证'].every(part => message.includes(part))
  const noCharacterOptions = (result) => noOnline(result) && result.body.newFaction === null && result.body.portraitVideo === ''
    && !result.message.includes('星海势力') && !result.message.includes('星海 图.png') && !result.message.includes('动态 立绘.MP4')
    && !result.message.includes('── 新势力 ──') && !result.message.includes('── 视频动态立绘 ──')
    && !result.message.includes('references/custom-faction.md') && !result.message.includes('references/video-portrait.md')

  mount()
  ok(checkbox('创建新势力') && checkbox('使用视频作为动态立绘') && onlineSwitch(), '新建武将可用滑动开关选择联机适配')
  const switchRow = findAll(n => n.props.className === 'nnk-character-option' && textOf(n).includes('适配联机'))[0]
  ok(textOf(switchRow) === '适配联机' && !checkbox('适配联机') && !onlineSwitch().props['aria-describedby'], '联机选项只显示标题和滑块')
  ok(!checkbox('创建新势力').props.checked && !checkbox('使用视频作为动态立绘').props.checked && onlineSwitch().props['aria-checked'], '首次填表默认开启联机，势力和视频仍关闭')
  await setOnline(false)
  mount({ appearance: 'modern' })
  ok(!onlineSwitch().props['aria-checked'], '关闭后重开工坊仍保持关闭')
  await setOnline(true)
  mount({ projectTarget: { folder: 'A', folders: ['A'], type: 'card' }, appearance: 'modern' })
  await flush()
  ok(form().type === 'card' && onlineSwitch().props['aria-checked'], '再次开启后在工作台填写另一类型也保持开启')
  await setOnline(false)
  mount()
  ok(!findAll(n => ['factionName', 'factionImage', 'portraitVideo'].includes(n.props['data-nnk-field'])).length, '未勾选时不渲染附属输入框')
  const skillName = findAll(n => n.type === 'input' && String(n.props.placeholder).startsWith('技能名'))[0]
  skillName.props.onChange({ target: { value: '远航' } })
  await flush()
  const exact = '  结束阶段，你可以摸一张牌。\n「引号」与 "标点"  '
  const privateNote = '仅作实现参考，选牌时可取消。'
  await change('局内技能文本', exact)
  await change('注释', privateNote)
  await toggle('创建新势力', true)
  ok(findAll(n => ['factionName', 'factionImage'].includes(n.props['data-nnk-field'])).length === 2 && fieldByLabel('新势力名称') && fieldByLabel('势力图片路径'), '勾选势力后显示名称和图片字段')
  ok(checkbox('创建新势力').props['aria-expanded'] === true, '势力展开状态提供给辅助技术')
  await expectBlocked('新势力名称')
  await change('新势力名称', '  星海势力  ')
  await expectBlocked('势力图片路径')
  await change('势力图片路径', '  "D:\\素材 文件\\星海 图.png"  ')
  await toggle('使用视频作为动态立绘', true)
  ok(findAll(n => n.props['data-nnk-field'] === 'portraitVideo').length === 1 && fieldByLabel('动态立绘视频路径'), '勾选视频后显示视频输入框')
  await expectBlocked('动态立绘视频路径')
  await change('动态立绘视频路径', 'D:\\素材 文件\\静态.png')
  await expectBlocked('支持 MP4')
  await change('动态立绘视频路径', '  "D:\\素材 文件\\动态 立绘.MP4"  ')
  await change('图片路径', 'D:\\素材 文件\\静态立绘.png')
  ok(checkbox('自定义势力颜色') && !checkbox('自定义势力颜色').props.checked && !factionColor(), '势力颜色默认使用引擎样式')
  const defaultOptions = await submitTask('options-default-color')
  ok(noOnline(defaultOptions), '关闭后不发送联机任务或范围')
  await setOnline(true)
  const defaultMeta = { name: '我的扩展', author: '', intro: '', version: '1.0' }
  assert.deepEqual(defaultOptions.body.packageMeta, defaultMeta)
  ok(defaultOptions.message.includes(JSON.stringify(defaultMeta, null, 2)), '武将新包未填作者和简介时保留空值，版本默认 1.0')
  assert.deepEqual(defaultOptions.body.newFaction, { name: '星海势力', image: 'D:\\素材 文件\\星海 图.png' })
  ok(defaultOptions.message.includes('势力颜色: 使用引擎默认样式'), '未选颜色时要求模型沿用引擎默认样式')
  await toggle('自定义势力颜色', true)
  ok(factionColor().props['aria-label'] === '势力颜色', '勾选后提供可访问的取色器')
  factionColor().props.onChange({ target: { value: '#7a12bc' } })
  await flush()
  ok(findAll(n => n.type === 'code' && textOf(n) === '#7A12BC').length === 1, '界面展示选中的十六进制颜色')
  const pick = async (label, kind, paths) => {
    const button = findAll(n => n.type === 'button' && n.props['aria-label']?.startsWith('选择文件 · ' + label))[0]
    assert.equal(button.props.type, 'button')
    const pending = button.props.onClick()
    const chooser = req(r => r.url.endsWith('/pick-path'))
    assert.deepEqual(JSON.parse(chooser.opts.body), { kind })
    chooser.reply({ ok: true, paths })
    await pending
    await flush()
  }
  await pick('图片路径', 'image', [])
  ok(form().image === 'D:\\素材 文件\\静态立绘.png', '取消选择时保留先前手填的图片路径')
  const audioPaths = ['D:\\音频, 甲\\回赐，1.mp3', 'D:\\音频 乙\\回赐;2.mp3']
  await pick('技能 1 配音', 'audios', audioPaths)
  ok(findAll(n => n.props.className?.includes('nnk-path-summary') && textOf(n).includes('配音 2 段 · 回赐，1.mp3、回赐;2.mp3')).length === 1, '窄面板直接展示多段配音的文件名和数量')
  await pick('阵亡语音文件', 'audios', ['D:\\音频 乙\\阵亡.mp3'])
  await pick('势力图片路径', 'image', ['D:\\素材 文件\\星海 图.png'])
  await pick('动态立绘视频路径', 'video', ['D:\\素材 文件\\动态 立绘.MP4'])
  const createdOptions = await submitTask('options-new')
  ok(requestsOnline(createdOptions) && createdOptions.body.skills.length === 1 && createdOptions.body.skills[0].desc === exact,
    '新武将将主客机适配写入任务要求，不增加技能也不改局内原文')
  assert.deepEqual(createdOptions.body.skills[0].audios, audioPaths)
  const firstSkill = createdOptions.body.skills[0]
  ok(firstSkill.desc === exact && firstSkill.textMode === 'exact' && firstSkill.implementationNote === privateNote, '登记分别保存逐字原文与注释，含换行和首尾空格')
  ok(createdOptions.message.includes('局内技能文本（逐字保留）：' + JSON.stringify(exact)) &&
    createdOptions.message.includes('注释（只供实现）：' + JSON.stringify(privateNote)), '新建包的派单分列原文与注释')
  assert.deepEqual(createdOptions.body.dieAudios, ['D:\\音频 乙\\阵亡.mp3'])
  ok(audioPaths.every(path => createdOptions.message.includes(path)), '选中的多段技能配音保留文件名标点和顺序，任务和消息使用完整路径')
  assert.deepEqual(createdOptions.body.newFaction, { name: '星海势力', image: 'D:\\素材 文件\\星海 图.png', color: '#7A12BC' })
  ok(createdOptions.message.includes('势力颜色: #7A12BC'), '登记和发送给模型的颜色一致')
  ok(createdOptions.body.portraitVideo === 'D:\\素材 文件\\动态 立绘.MP4', '任务登记保留带空格的路径并去除复制路径的外层引号')
  ok(createdOptions.body.imageSource === 'D:\\素材 文件\\静态立绘.png' && !('image' in createdOptions.body) && !('imageFile' in createdOptions.body), '创建只登记静态立绘源路径，势力图与视频不覆盖它且不冒充图片交付')
  ok(createdOptions.message.includes('星海势力') && createdOptions.message.includes('星海 图.png') && createdOptions.message.includes('动态 立绘.MP4'), 'AI 消息同时包含势力名称、势力图与视频路径')
  ok(createdOptions.message.includes('noname_copy_videos') && createdOptions.message.includes('video/'), '视频需求说明专用复制工具与包内视频目录')
  ok(createdOptions.message.includes('references/custom-faction.md') && ['game.addGroup(', 'image', 'lib.selectGroup'].every(part => factionReference.includes(part)), '新势力任务能定位包含注册、图片与选择语义的参考')
  ok(createdOptions.message.includes('势力图单独用 noname_copy_images') && createdOptions.message.includes('不带 taskId'), '势力图独立复制且不会登记为武将立绘')
  ok(createdOptions.message.includes('静态立绘独立处理') && createdOptions.message.includes('复制成功不等于已验证播放'), '视频消息保留静态回退和播放验证要求')

  ok(createdOptions.message.includes('references/video-portrait.md') && ['player.node.avatar', 'avatar2', 'lib.assetURL', 'pointer-events:none'].every(part => videoReference.includes(part)), '新建视频任务能定位头像叠加参考且保留实现细节')

  clickRadio('写入方式manual')
  await flush()
  const manualDraft = await submitTask('manual-no-game', { generationOnly: true })
  assert.equal(manualDraft.body.writeMode, 'manual')
  ok(requestsOnline(manualDraft) && manualDraft.message.includes('缺少目标引擎证据'), '无目录手动交付也保留联机需求与验证限制')
  await setOnline(false)
  assert.deepEqual(manualDraft.body.packageMeta, defaultMeta)
  ok(!/D:\\Games\\noname|noname_copy_|游戏目录\(/.test(manualDraft.message) &&
    ['等我回复「确认」', 'noname_write_extension', 'info.json', '供用户手动放置', 'video/'].every(part => manualDraft.message.includes(part)),
    '无游戏目录的手动新包派发源码校验和素材手动放置说明，保留确认步骤')
  clickRadio('写入方式auto')
  await flush()

  console.log('场景 10:取消勾选不提交隐藏值，重新勾选保留输入')
  await toggle('创建新势力', false)
  await toggle('使用视频作为动态立绘', false)
  ok(!findAll(n => ['factionName', 'factionImage', 'portraitVideo'].includes(n.props['data-nnk-field'])).length, '取消勾选后附属输入框隐藏')
  ok(form().factionName.includes('星海势力') && form().portraitVideo.includes('动态 立绘.MP4'), '取消勾选保留草稿输入')
  ok(!factionColor() && noCharacterOptions(await submitTask('options-disabled')), '隐藏草稿不进入登记请求或 AI 消息')
  await toggle('创建新势力', true)
  await toggle('使用视频作为动态立绘', true)
  ok(fieldByLabel('新势力名称').props.value.includes('星海势力') && fieldByLabel('动态立绘视频路径').props.value.includes('动态 立绘.MP4'), '重新勾选恢复原输入')

  const layout = value => findAll(n => n.type === 'input' && n.props.name === '文件结构' + value)[0]
  const hasLayout = () => !!(layout('single') || layout('split'))
  const keepsLayout = ({ body, message }) => !('packageLayout' in body) && !message.includes('references/character-modules.md') && message.includes('沿用已有包的文件结构')
  ok(!hasLayout() && !('packageLayout' in createdOptions.body), '老版武将任务不出现文件结构选项')
  clickRadio('写法版本module')
  await flush()
  ok(layout('single').props.checked && !layout('split').props.checked, '新建模块武将包默认单文件')
  const single = await submitTask('layout-single')
  ok(single.body.packageLayout === 'single' && single.message.includes('文件结构：单文件') && !single.message.includes('character-modules.md'), '单文件明确写在入口，不引入分文件说明')
  clickRadio('文件结构split')
  await flush()
  await setOnline(true)
  const split = await submitTask('layout-split')
  ok(requestsOnline(split), '新包选择分文件后仍传达联机要求')
  assert.equal(split.body.packageLayout, 'split')
  assert.deepEqual(split.body.packageMeta, single.body.packageMeta)
  ok(['模块化分文件', 'references/character-modules.md', 'character/character.js', 'character/skill.js', 'character/translate.js', 'character/index.js', 'extension.js', 'info.json', '自动写入'].every(x => split.message.includes(x)) && !split.message.includes('文件结构：单文件'), '模块化分文件任务包含加载入口、汇总和三个内容模块')
  clickRadio('写入方式manual')
  await flush()
  const splitManual = await submitTask('layout-manual', { generationOnly: true })
  ok(splitManual.body.packageLayout === 'split' && splitManual.body.writeMode === 'manual' && splitManual.message.includes('按相对路径逐个给出完整文件') && splitManual.message.includes('未配置有效的本机游戏目录'), '无目录手动复制可按文件交付')
  clickRadio('写入方式auto')
  clickRadio('写法版本classic')
  await flush()
  const classicLayout = await submitTask('layout-legacy')
  ok(!hasLayout() && !('packageLayout' in classicLayout.body) && !classicLayout.message.includes('模块化分文件'), '切回老版不发送隐藏的结构选择')
  clickRadio('写法版本module')
  await flush()

  console.log('场景 11:卡牌和模式不携带武将选项')
  clickRadio('类型card')
  await flush()
  ok(!checkbox('创建新势力') && !checkbox('使用视频作为动态立绘') && onlineSwitch().props['aria-checked'], '切到卡牌后仍开启联机，隐藏武将专用选项')
  await setOnline(false)
  ok(fieldByLabel('卡牌效果').props.value === '' && !findAll(n => n.type === 'label' && textOf(n).startsWith('注释')).length, '切换卡牌时不使用武将技能的原文或注释')
  await change('卡牌效果', '摸两张牌。')
  await change('扩展作者', '卡牌作者')
  await change('扩展简介', '卡牌包介绍')
  await change('扩展版本', ' ')
  const newCard = await submitTask('options-card')
  ok(noCharacterOptions(newCard), '卡牌提交不携带已勾选的武将选项')
  const cardMeta = { ...defaultMeta, author: '卡牌作者', intro: '卡牌包介绍' }
  ok(layout('split').props.checked && newCard.body.packageLayout === 'split' && ['card/card.js','card/index.js','card/translate.js','card/skill.js'].every(s=>newCard.message.includes(s)) && !newCard.message.includes('character/'), '切换卡牌沿用包结构，按卡牌任务分文件')
  ok(!newCard.message.includes('card/list.js'), '不加入牌堆无需生成空牌堆文件')
  assert.deepEqual(newCard.body.packageMeta, cardMeta)
  ok(newCard.body.skills[0].desc === '摸两张牌。' && !newCard.message.includes(privateNote) && !newCard.message.includes('局内技能文本'), '新卡牌不携带隐藏的技能要求')
  ok(newCard.message.includes(JSON.stringify(cardMeta, null, 2)), '卡牌新包下发元数据且版本留空使用默认值')
  await setOnline(true)
  const onlineCard = await submitTask('online-card-new')
  ok(requestsOnline(onlineCard) && onlineCard.message.includes('卡牌及其附属技能') && onlineCard.message.includes('牌堆配置') &&
    !onlineCard.message.includes('新武将的全部技能'), '卡牌可单独开启联机，核对附属技能和牌堆')
  assert.deepEqual(onlineCard.body.skills, newCard.body.skills)
  assert.deepEqual(onlineCard.body.pile, newCard.body.pile)
  clickRadio('类型mode')
  await flush()
  await change('一句话核心玩法', '各自为战')
  await change('玩法细节描述', '最后存活者获胜')
  ok(!checkbox('创建新势力') && !checkbox('使用视频作为动态立绘') && onlineSwitch().props['aria-checked'], '切到模式后仍开启联机，隐藏武将专用选项')
  await setOnline(false)
  ok(layout('split').props.checked, '新模式使用 ES Module，沿用所选包结构')
  const splitMode = await submitTask('options-mode')
  ok(noCharacterOptions(splitMode) && splitMode.body.packageLayout === 'split' && splitMode.message.includes('mode/<模式ID>.js') && !splitMode.message.includes('card/'), '模式任务只下发模式目录')
  clickRadio('文件结构single')
  await flush()
  await setOnline(true)
  const singleMode = await submitTask('mode-single')
  ok(requestsOnline(singleMode) && singleMode.message.includes('保留单机玩法') &&
    !singleMode.message.includes('其余 AI 补位') && !singleMode.body.skills.length, '新模式适配联机时保留游戏人数和规则，不强制单人加 AI')
  assert.equal(singleMode.body.modeNum, splitMode.body.modeNum)
  assert.equal(singleMode.body.modeRules, splitMode.body.modeRules)
  await setOnline(false)
  ok(singleMode.body.packageLayout === 'single' && singleMode.message.includes('文件结构：单文件') && !singleMode.message.includes('mode/'), '单文件模式没有分文件说明')
  clickRadio('文件结构split')
  await flush()

  console.log('场景 12:已有包新增武将及手动源码模式')
  clickRadio('类型character')
  await flush()
  clickRadio('模式edit')
  await flush()
  req(r => r.url.endsWith('/settings?allExtensions=1')).reply({ nonameDir: 'D:\\Games\\noname', extensions: ['已有包'] })
  await flush()
  folderSelect().props.onChange({ target: { value: '已有包' } })
  await flush()
  ok(form().goal === 'create' && checkbox('创建新势力') && checkbox('使用视频作为动态立绘') && onlineSwitch(), '已有包的新增武将显示相同的武将选项')
  clickRadio('写入方式manual')
  await flush()
  ok(!findAll(n => ['packageAuthor', 'packageIntro', 'packageVersion'].includes(n.props['data-nnk-field'])).length, '切换已有包时隐藏新包字段')
  await setOnline(true)
  const existingCreate = await submitTask('options-existing-new')
  ok(requestsOnline(existingCreate), '向已有包添加武将时保留联机需求')
  await setOnline(false)
  ok(!hasLayout() && keepsLayout(existingCreate), '已有包新增武将只沿用实际结构')
  clickRadio('类型mode')
  await flush()
  clickRadio('目标create')
  await flush()
  await setOnline(true)
  const addMode = await submitTask('mode-existing-add')
  ok(requestsOnline(addMode), '已有包新增模式可适配联机')
  await setOnline(false)
  ok(!hasLayout() && keepsLayout(addMode) && addMode.message.includes('向已有扩展包添加独立模式') && !addMode.message.includes('创建全新扩展包') && !addMode.body.target && !addMode.body.packageMeta, '追加独立模式保留原结构和原有游戏模式')
  clickRadio('类型card')
  await flush()
  ok(!onlineSwitch().props['aria-checked'], '切换类型不会恢复该类型之前单独使用的状态')
  await setOnline(true)
  ok(requestsOnline(await submitTask('online-card-add')), '已有包新增卡牌同样适配全包')
  await setOnline(false)
  ok(!hasLayout() && keepsLayout(await submitTask('card-existing-add')), '已有包新卡牌保留原结构')
  clickRadio('类型character')
  await flush()
  ok(existingCreate.body.packageMeta === null && !existingCreate.message.includes('── 新扩展包信息 ──') && !existingCreate.message.includes('卡牌作者'), '已有包新增武将不登记或发送新包草稿信息')
  ok(existingCreate.body.newFaction.name === '星海势力' && existingCreate.body.portraitVideo.endsWith('.MP4'), '已有包新增武将同样登记势力和视频')
  ok(existingCreate.message.includes('编辑已有扩展包') && existingCreate.message.includes('── 新势力 ──') && existingCreate.message.includes('── 视频动态立绘 ──'), '已有包新增武将的消息包含两项新需求')
  ok(existingCreate.message.includes('references/custom-faction.md') && existingCreate.message.includes('已有兼容方案') && factionReference.includes('全局注册'), '已有包新增武将使用同一份自建势力参考并保留兼容边界')
  ok(existingCreate.body.writeMode === 'manual' && existingCreate.message.includes('手动复制(只生成源码，不写入扩展源码)') && existingCreate.message.includes('素材复制遵守用户已授权范围'), '手动模式保留源码手动与素材授权语义')

  ok(existingCreate.body.newFaction.color === '#7A12BC' && existingCreate.message.includes('势力颜色: #7A12BC'), '已有扩展新增武将保留选中的颜色')
  ok(existingCreate.body.skills[0].desc === exact && existingCreate.message.includes(JSON.stringify(privateNote)), '已有包新增武将保留该技能两栏')
  await toggle('自定义势力颜色', false)
  const resetColor = await submitTask('options-reset-color')
  ok(!factionColor() && !('color' in resetColor.body.newFaction) && resetColor.message.includes('势力颜色: 使用引擎默认样式'), '取消自定义即可恢复默认配色')

  console.log('场景 13:编辑已有武将显示视频选项，不显示新势力')
  clickRadio('目标edit')
  await flush()
  req(r => r.url.includes('/entries') && r.url.includes('kind=character')).reply({ ok: true, entries: [{ id: 'e-existing', name: '已有武将' }] })
  await flush()
  entrySelect().props.onChange({ target: { value: 'e-existing' } })
  await flush()
  await change('武将改动描述', '体力调整为 4')
  ok(!checkbox('创建新势力') && checkbox('使用视频作为动态立绘') && onlineSwitch(), '编辑已有武将同样提供适配联机开关')
  await toggle('使用视频作为动态立绘', true)
  const existingEdit = await submitTask('options-existing-edit')
  ok(!hasLayout() && keepsLayout(existingEdit), '编辑已有武将不继承新包的结构选择')
  ok(existingEdit.body.target.id === 'e-existing' && existingEdit.body.newFaction === null && existingEdit.body.portraitVideo.endsWith('.MP4'), '编辑已有武将登记目标和视频，不携带新势力草稿')
  ok(existingEdit.body.skills.length === 2 && existingEdit.body.skills[0].name === '修改 e-existing' && existingEdit.body.skills[1].name === '视频动态立绘', '条目修改与视频要求各有任务节点')
  ok(!existingEdit.message.includes('星海势力') && !existingEdit.message.includes('星海 图.png') && existingEdit.message.includes('目标武将内部 ID: e-existing'), '编辑消息指向已有武将，不要求创建新势力')
  ok(existingEdit.message.includes('沿用现有静态立绘作为回退') && existingEdit.message.includes('不创建新武将'), '编辑视频保留既有立绘和目标范围')

  console.log('场景 14:动态立绘可单独编辑，取消勾选不是删除请求')
  await change('武将改动描述', '')
  await change('图片路径', '')
  const videoOnly = await submitTask('options-video-only')
  ok(videoOnly.body.target.id === 'e-existing' && videoOnly.body.skills.length === 1 && videoOnly.body.skills[0].name === '视频动态立绘', '仅勾选视频即可提交单节点编辑任务')
  ok(videoOnly.body.skills[0].desc.includes('e-existing') && videoOnly.body.skills[0].desc.includes('动态 立绘.MP4'), '视频节点记录现有目标和源路径')
  ok(videoOnly.message.includes('noname_copy_videos') && videoOnly.message.includes('编辑目标条目: character:e-existing') && videoOnly.message.includes('必需的直接关联代码'), '视频单独编辑保留指定目标及必要关联范围')
  ok(videoOnly.body.imageSource === '' && videoOnly.message.includes('沿用现有静态立绘'), '未提供新静态图时保留已有回退')
  ok(videoOnly.message.includes('references/video-portrait.md') && ['头像槽位', '换将', 'game.pause()'].every(part => videoReference.includes(part)), '仅编辑视频也能定位绑定、清理与非全屏参考')
  ok(videoOnly.message.includes('本次未填图片路径不代表缺图'), '编辑视频不因表单图片留空误报已有武将缺图')
  ok(videoOnly.message.includes('read/write/validate 使用对应 file 参数') && readFileSync(join(skillRoot, 'SKILL.md'), 'utf8').includes('不得把目标条目的文件沿用到其他文件的辅助技能或挂载'), '编辑视频按任务归属文件定位，跨文件挂载使用 Skill 的同一规则')
  await toggle('使用视频作为动态立绘', false)
  ok(!findAll(n => n.props['data-nnk-field'] === 'portraitVideo').length && form().portraitVideo.includes('动态 立绘.MP4'), '关闭编辑视频选项时隐藏字段并保留草稿')
  await expectBlocked('至少填一项')
  await setOnline(true)
  const onlyOnline = await submitTask('options-online-only')
  ok(requestsOnline(onlyOnline) && onlyOnline.body.target.id === 'e-existing' && onlyOnline.body.skills.length === 1 &&
    onlyOnline.body.skills[0].name === '联机适配' && !onlyOnline.body.skills[0].textMode &&
    onlyOnline.body.skills[0].desc.includes('整个扩展包') && onlyOnline.message.includes('验收') && !onlyOnline.message.includes('── 新增技能'),
    '只开联机开关即可适配整个扩展包，任务节点只供验收，不创建同名技能')
  await setOnline(false)
  await change('武将改动描述', '体力调整为 5')
  const editWithoutVideo = await submitTask('options-edit-no-video')
  ok(noCharacterOptions(editWithoutVideo) && editWithoutVideo.body.skills.length === 1 && editWithoutVideo.body.skills[0].name === '修改 e-existing', '取消视频仅去掉附加要求，仍可单独提交原有修改')
  ok(!editWithoutVideo.message.includes('删除视频') && !editWithoutVideo.message.includes('删除动态立绘'), '取消勾选不会生成删除已有视频的要求')
  await toggle('使用视频作为动态立绘', true)
  await change('动态立绘视频路径', ' ')
  await expectBlocked('动态立绘视频路径')
  await change('动态立绘视频路径', 'D:\\素材 文件\\图片.png')
  await expectBlocked('支持 MP4')
  await change('动态立绘视频路径', 'D:\\素材 文件\\动态 立绘.MP4')
  entrySelect().props.onChange({ target: { value: '' } })
  await flush()
  await expectBlocked('选择要修改的武将')
  entrySelect().props.onChange({ target: { value: 'e-existing' } })
  await flush()

  console.log('场景 15:视频节点不覆盖同名技能，卡牌编辑不携带视频')
  const pendingSkills = requests.filter(r => !r.answered && r.url.includes('/entry-skills') && r.url.includes('id=e-existing'))
  ok(pendingSkills.length && pendingSkills.every(r => r.url.includes('kind=character')), '查询技能时带上武将类型')
  for (const request of pendingSkills) request.reply({ ok: true, skills: [{ id: 'skill-video-name', name: '视频动态立绘', file: 'character/skill.js' }] })
  await flush()
  const sameNameSkill = checkbox('skill-video-name(视频动态立绘)')
  assert.ok(sameNameSkill, '已有同名技能显示在候选列表中')
  sameNameSkill.props.onChange()
  await flush()
  await toggle('使用视频作为动态立绘', false)
  await setOnline(true)
  const selectedOnline = await submitTask('options-online-selected')
  ok(selectedOnline.message.includes('file="character/skill.js"'), '修改已有技能时标明技能定义文件，避免沿用武将文件或默认入口')
  ok(requestsOnline(selectedOnline) && selectedOnline.body.skills.length === 1 && selectedOnline.body.skills[0].skillId === 'skill-video-name' &&
    selectedOnline.body.skills[0].textMode === 'keep' && selectedOnline.message.includes('只限定玩法与文案改动') && selectedOnline.message.includes('保留现有原文'),
    '勾选技能不缩小联机范围，也不增加其他技能的文案授权')
  await setOnline(false)
  await expectBlocked('勾选的技能')
  await toggle('使用视频作为动态立绘', true)
  await change('注释', '此技能每轮限一次')
  const collision = await submitTask('options-video-name-collision')
  ok(collision.body.skills.some(s => s.name === '视频动态立绘' && s.implementationNote === '此技能每轮限一次') && collision.body.skills.some(s => s.name === '视频动态立绘 2' && s.desc.includes('e-existing')), '视频需求节点避开已有同名技能')
  ok(collision.body.skills[0].textMode === 'keep' && !collision.body.skills[0].desc && collision.message.includes('保留现有原文'), '只填注释时保留已有局内文本')
  await change('局内技能文本', exact)
  const changedText = await submitTask('replace-text')
  ok(changedText.body.skills[0].skillId === 'skill-video-name' && changedText.body.skills[0].desc === exact &&
    changedText.message.includes(JSON.stringify(exact)) && changedText.message.includes('此技能每轮限一次'), '编辑时按内部 ID 发送指定原文和注释')
  ok(new Set(collision.body.skills.map(s => s.name)).size === collision.body.skills.length && collision.message.includes('- 视频动态立绘 2'), '节点名称唯一且随消息下发给 AI')
  clickRadio('类型card')
  await flush()
  req(r => r.url.includes('/entries') && r.url.includes('kind=card')).reply({ ok: true, entries: [{ id: 'e-card', name: '已有卡牌' }] })
  await flush()
  entrySelect().props.onChange({ target: { value: 'e-card' } })
  await flush()
  await change('卡牌改动描述', '调整牌面说明')
  ok(!checkbox('创建新势力') && !checkbox('使用视频作为动态立绘') && onlineSwitch().props['aria-checked'] === false, '卡牌编辑不显示武将视频与势力选项')
  ok(requests.some(r => r.url.includes('/entry-skills') && r.url.includes('id=e-card') && r.url.includes('kind=card')), '查询卡牌技能时带上卡牌类型')
  const cardEdit = await submitTask('options-card-edit', { registeredSkills: [{ name: '卡牌验收节点' }] })
  ok(cardEdit.message.includes('- 卡牌验收节点'), '派单按任务实际登记的节点名回传进度')
  ok(cardEdit.body.target.kind === 'card' && noCharacterOptions(cardEdit) && !cardEdit.body.skills.some(s => s.name.startsWith('视频动态立绘')), '卡牌编辑不提交视频路径或附加节点')


  await change('卡牌改动描述', '')
  await expectBlocked('至少填一项')
  await setOnline(true)
  const wholeCard = await submitTask('online-card-edit')
  ok(requestsOnline(wholeCard) && wholeCard.body.target.id === 'e-card' && wholeCard.body.skills.length === 1 &&
    wholeCard.body.skills[0].name === '联机适配' && wholeCard.message.includes('卡牌及其附属技能'), '只开滑块可适配已有卡牌')
  req(r => r.url.includes('/entry-skills') && r.url.includes('id=e-card')).reply({ ok: true, skills: [{ id: 'card_a', name: '附属技' }] })
  await flush()
  checkbox('card_a(附属技)').props.onChange()
  await flush()
  const pickedCard = await submitTask('online-card-skill')
  ok(requestsOnline(pickedCard) && pickedCard.body.skills.length === 1 &&
    pickedCard.body.skills.length === 1 && pickedCard.body.skills[0].skillId === 'card_a' && pickedCard.body.skills[0].textMode === 'keep',
    '选中一个附属技能时仍适配全包并保留原文')

  clickRadio('类型mode')
  await flush()
  requests.filter(r => r.url.includes('/entries') && r.url.includes('kind=mode') && !r.answered).at(-1).reply({
    ok: true, entries: [{ id: 'e-night', name: '夜战', file: 'mode/night.js' }, { id: 'e-day', name: '日战', file: 'mode/day.js' }]
  })
  await flush()
  await change('新增或调整的规则', '')
  await setOnline(true)
  await expectBlocked('请先选择要修改的模式')
  entrySelect().props.onChange({ target: { value: 'e-night' } })
  await flush()
  const modeOnly = await submitTask('online-mode-edit')
  ok(requestsOnline(modeOnly) && modeOnly.body.target.id === 'e-night' && modeOnly.message.includes('mode:e-night') &&
    modeOnly.message.includes('保留其他模式') && modeOnly.body.skills.length === 1 && modeOnly.body.skills[0].name === '联机适配',
    '编辑模式时可单独提交全包适配，保留其他模式的玩法')
  await setOnline(false)
  await expectBlocked('至少填一项')

  console.log('场景 16:按目标会话预设检查派单')
  mount()
  const dispatchSkill = findAll(n => n.type === 'input' && String(n.props.placeholder).startsWith('技能名'))[0]
  dispatchSkill.props.onChange({ target: { value: '派单测试' } })
  await flush()
  await change('任务ID', 'dispatch-probe')
  preset = 'standard'
  submitBtn().props.onClick()
  await flush()
  ok(form().err.includes('切换为「无名杀开发模式」') && !form().busy, '普通预设显示切换提示')
  ok(requests.every(r => r.opts?.method !== 'POST') && sent.length === 0 && form().skills[0].name === '派单测试', '普通预设不登记、不派单并保留表单')

  preset = 'noname-dev'
  submitBtn().props.onClick()
  await flush()
  const pendingSettings = req(r => r.url.endsWith('/settings'))
  preset = 'standard'
  pendingSettings.reply({})
  await flush()
  ok(form().err.includes('切换为「无名杀开发模式」') && requests.every(r => r.opts?.method !== 'POST'), '准备期间切出时登记前再次检查')

  preset = 'noname-dev'
  submitBtn().props.onClick()
  await flush()
  req(r => r.url.endsWith('/settings')).reply({})
  await flush()
  const pendingRegistration = req(r => r.url.endsWith('/tasks') && r.opts?.method === 'POST')
  preset = 'standard'
  pendingRegistration.reply({ ok: true })
  await flush()
  ok(sent.length === 0 && form().err.includes('任务「dispatch-probe」已登记，但未能发给 AI'), '登记期间切出时拦住发送并说明任务已登记')

  preset = 'noname-dev'
  const dispatched = await submitTask('dispatch-retry')
  ok(dispatched.body.skills[0].name === '派单测试' && dispatched.message.includes('任务ID: dispatch-retry'), '切回无名杀预设后正常登记和派单')

  const sessionSwitch = () => findAll(n => n.props.role === 'switch' && n.props['aria-label'] === '提交时新建会话')[0]
  ok(sessionSwitch().props.checked === false, '默认提交到当前会话')
  sessionSwitch().props.onChange({ target: { checked: true } })
  await flush()
  const choices = []
  mount({ appearance: 'modern', prepareDispatch(newSession) {
    choices.push(newSession)
    return prepareTaskDispatch(sessions, 'form-session')
  } })
  ok(sessionSwitch().props.checked, '更换外观并重新打开表单后仍保留新建会话选择')
  findAll(n => n.type === 'input' && String(n.props.placeholder).startsWith('技能名'))[0].props.onChange({ target: { value: '派单测试' } })
  await flush()
  await change('任务ID', 'new-conversation')
  const submit = submitBtn().props.onClick
  submit()
  submit()
  await flush()
  ok(sessionSwitch().props.disabled && choices.length === 1 && choices[0] === true, '提交时锁定目标，重复点击仅处理一次')
  req(r => r.url.endsWith('/settings')).reply({})
  await flush()
  const failed = req(r => r.url.endsWith('/tasks') && r.opts?.method === 'POST')
  failed.reply({ ok: false, error: '任务 ID 被占用' })
  await flush()
  ok(sent.length === 0 && !sessionSwitch().props.disabled && form().err.includes('任务 ID 被占用'), '登记失败不派单，允许用户修改选择')
  sessionSwitch().props.onChange({ target: { checked: false } })
  await flush()
  await submitTask('current-conversation')
  assert.deepEqual(choices, [true, false])
  mount()
  ok(!sessionSwitch().props.checked, '关闭开关后再次打开仍使用当前会话')

  console.log('场景 17:三类机制按各自字段登记，派单保留确认流程')
  mount()
  await setOnline(true)
  clickRadio('类型mechanic')
  await flush()
  ok(onlineSwitch().props['aria-checked'], '切换到自定义机制也保持联机设置')
  await setOnline(false)
  const commonMechanicFields = ['调用时机', '判定与结算', '规则说明']
  const checkMechanicExample = (name) => {
    const fields = commonMechanicFields.map(fieldByLabel)
    const example = findAll(n => n.type === 'details' && textOf(n).startsWith('填写示例 · ' + name))[0]
    ok(fields.every(field => field.type === 'textarea') && example && commonMechanicFields.every(label => textOf(example).includes(label)), name + '提供三项通用字段和可展开的对应案例')
  }
  checkMechanicExample('预约技')
  const reserveDescription = fieldByLabel('规则说明').props.placeholder
  const reserveRules = fieldByLabel('判定与结算').props.placeholder
  ok(reserveDescription.includes('每轮开始时，你可以为此技能选择一个本轮的触发时机') && reserveRules.includes('持有者从此技能提供的候选时机中选一个') && reserveRules.includes('下一轮开始时重新选择'), '预约技由当前持有者逐轮选择本技能的触发时机')
  await change('机制 ID', 'cs_reserve')
  await change('机制名称', '预约技')
  await change('调用时机', '每轮开始时由技能持有者选择')
  await change('规则说明', '每轮开始时，你可以为此技能选择一个本轮的触发时机。')
  await change('判定与结算', '本轮在所选时机按技能自身的条件判定。')
  await change('技能可调参数', '该技能提供的候选触发时机')
  clickRadio('写法版本module')
  await flush()
  const singleMechanic = await submitTask('mechanic-single')
  ok(onlineSwitch().props['aria-checked'] === false && noOnline(singleMechanic), '自定义机制可关闭联机要求')
  ok(singleMechanic.body.packageLayout === 'single' && !singleMechanic.message.includes('mechanic/'), '单文件机制留在入口')
  clickRadio('文件结构split')
  await flush()
  await setOnline(true)
  const typed = await submitTask('mechanic-type')
  ok(requestsOnline(typed), '新增机制提交全包联机要求')
  await setOnline(false)
  ok(typed.body.packageLayout === 'split' && typed.message.includes('mechanic/cs_reserve.js') && !typed.message.includes('character/'), '每项机制按实际 ID 分文件')
  ok(typed.body.type === 'mechanic' && typed.body.mechanic.kind === 'skill-type' && typed.body.mechanic.parameters === '该技能提供的候选触发时机' && typed.body.imageSource === '' && !('imageFile' in typed.body), '技能类型带参数且无需登记图片')
  ok(typed.body.mechanic.invocation === '每轮开始时由技能持有者选择' && typed.message.includes('调用时机: 每轮开始时由技能持有者选择'), '技能类型的调用时机随任务登记并派单')
  ok(typed.message.includes('references/custom-mechanic.md') && typed.message.includes('等我回复「确认」后') && typed.message.includes('该技能提供的候选触发时机'), '机制任务消息含参考、参数和确认流程')

  clickRadio('机制类别shared-rule')
  await flush()
  checkMechanicExample('接力')
  await change('调用时机', '')
  await expectBlocked('共用规则的调用时机')
  await change('调用时机', '主技能对原目标结算后')
  const shared = await submitTask('mechanic-shared')
  ok(shared.body.mechanic.kind === 'shared-rule' && shared.body.mechanic.invocation === '主技能对原目标结算后' && !('parameters' in shared.body.mechanic), '共用规则有调用时机且无隐藏类别参数')

  clickRadio('机制类别global-rule')
  await flush()
  checkMechanicExample('轮首补给')
  await expectBlocked('全局规则的启用条件和影响范围')
  await change('调用时机', '每轮开始时')
  await change('启用条件', '身份局开局')
  await change('影响范围', '所有存活角色')
  await change('结束条件', '第三轮结束')
  const global = await submitTask('mechanic-global')
  ok(global.body.mechanic.kind === 'global-rule' && global.body.mechanic.scope === '所有存活角色' && global.message.includes('结束条件: 第三轮结束'), '全局规则登记启用条件、范围和结束时机')
  ok(global.body.mechanic.invocation === '每轮开始时' && global.message.includes('调用时机: 每轮开始时') && global.message.includes('启用条件: 身份局开局'), '全局规则独立登记和派单每次调用时机及整条规则的启用条件')

  console.log('场景 18:已有包里的机制引用与编辑')
  mount()
  clickRadio('模式edit')
  await flush()
  req(r => r.url.endsWith('/settings?allExtensions=1')).reply({ nonameDir: 'D:\\Games\\noname', extensions: ['A', 'B'] })
  await flush()
  folderSelect().props.onChange({ target: { value: 'A' } })
  await flush()
  folderSelect().props.onChange({ target: { value: 'B' } })
  await flush()
  const reserve = { id: 'cs_reserve', name: '预约技', kind: 'skill-type', description: '由持有者每轮选择触发时机', file: 'mechanics/reserve.js', line: 5 }
  const relay = { id: 'cs_relay', name: '接力', kind: 'shared-rule', description: '原目标选择接棒者', file: 'extension.js', line: 7 }
  const rule = { id: 'cs_draw', name: '轮首补给', kind: 'global-rule', description: '每轮摸牌', file: 'extension.js', line: 19 }
  req(r => r.url.endsWith('/mechanics?folder=B')).reply({ ok: true, mechanics: [reserve, relay, rule] })
  await flush()
  req(r => r.url.endsWith('/mechanics?folder=A')).reply({ ok: true, mechanics: [{ ...reserve, name: 'A 包机制' }] })
  await flush()
  await toggle('预约技（技能类型（XX 技） · cs_reserve）', true)
  ok(tree.props['data-nnk-draft'], '只选了技能引用的机制也能保护草稿')
  await toggle('预约技（技能类型（XX 技） · cs_reserve）', false)
  ok(!tree.props['data-nnk-draft'], '撤销唯一的机制选择后不再拦截更新')
  await toggle('预约技（技能类型（XX 技） · cs_reserve）', true)
  await expectBlocked('请为引用了机制的技能填写名称')
  const skillInput = findAll(n => n.type === 'input' && String(n.props.placeholder).startsWith('技能名'))[0]
  skillInput.props.onChange({ target: { value: '破阵' } })
  await flush()
  await toggle('接力（共用规则 · cs_relay）', true)
  ok(!textOf(tree).includes('A 包机制') && !textOf(tree).includes('轮首补给'), '包切换时不会显示迟到的机制清单，全局规则不出现在技能选择里')
  const referenced = await submitTask('mechanic-references')
  ok(referenced.body.skills[0].textMode === 'draft' && referenced.message.includes('请在确认清单中拟写'), '新增技能没有指定文本时先拟写后确认')
  ok(referenced.body.skills[0].mechanicIds.join(',') === 'cs_reserve,cs_relay' && referenced.message.includes('mechanics/reserve.js:5') && referenced.message.includes('cs_relay'), '同一技能可引用两类机制，派单含定义位置')

  clickRadio('类型mechanic')
  await flush()
  clickRadio('目标edit')
  await flush()
  fieldByLabel('选择已有机制').props.onChange({ target: { value: 'cs_draw' } })
  await flush()
  checkMechanicExample('轮首补给')
  ok(!tree.props['data-nnk-draft'], '已提交上一项后，载入另一条机制的原文不是新草稿')
  await expectBlocked('请至少修改一项机制内容')
  await setOnline(true)
  const adaptMechanic = await submitTask('online-mechanic-edit')
  ok(requestsOnline(adaptMechanic) && adaptMechanic.body.target.id === 'cs_draw' && adaptMechanic.body.mechanic.rules === '' &&
    adaptMechanic.body.skills.length === 1 && adaptMechanic.body.skills[0].name === '轮首补给' && !adaptMechanic.message.includes('本次规则改动:'),
    '已有机制只开启联机时沿用原规则和验收节点')
  await setOnline(false)
  await expectBlocked('请至少修改一项机制内容')
  await change('调用时机', '每逢偶数轮开始时')
  const timingOnly = await submitTask('mechanic-timing-only')
  ok(timingOnly.body.mechanic.invocation === '每逢偶数轮开始时' && timingOnly.body.mechanic.rules === '' && timingOnly.message.includes('调用时机: 每逢偶数轮开始时') && !timingOnly.message.includes('本次规则改动:'), '编辑机制可以单独修改调用时机，派单保留其他规则')
  await change('调用时机', '')
  await change('判定与结算', '从第二轮起才摸牌')
  const modified = await submitTask('mechanic-edit')
  ok(!hasLayout() && keepsLayout(modified), '修改已有机制保留原文件')
  ok(modified.body.target.kind === 'mechanic' && modified.body.target.id === 'cs_draw' && modified.body.mechanic.kind === 'global-rule' && modified.body.title === '轮首补给', '编辑机制沿用名称、ID 和类型，允许只填写具体改动')
  ok(modified.message.includes('extension.js:19') && modified.message.includes('本次规则改动: 从第二轮起才摸牌'), '编辑派单带原定义位置和改动内容')

  console.log('场景 19:先填任务 ID 再选包，登记处全局判重，归档只看当前包')
  mount({ holdIds: true })
  const taskGet = () => req(r => r.url.endsWith('/tasks') && !r.opts?.method)
  const selectPackage = async value => {
    folderSelect().props.onChange({ target: { value } })
    await flush()
    return requests.findLast(r => !r.answered && r.url.endsWith('/history?folder=' + value))
  }
  const idWarning = () => findAll(n => n.props.role === 'alert').map(textOf).join('')
  const records = { tasks: [
    { id: '旧任务', folder: 'A', status: 'open', displayName: '显示名' },
    { id: 'B任务', folder: 'B', status: 'done' },
    { id: 'A-02', folder: 'B', status: 'done' },
  ] }
  const archiveA = { history: { tasks: [{ taskId: 'A-03' }, { taskId: '旧任务' }], notes: [] } }
  findAll(n => n.type === 'input' && String(n.props.placeholder).startsWith('技能名'))[0].props.onChange({ target: { value: '测试技能' } })
  await change('任务ID', '  旧任务  ')
  taskGet().reply(records)
  await flush()
  ok(idWarning().includes('旧任务') && idWarning().includes('「A」') && submitBtn().props.disabled, '未选包前已提示登记处的冲突，忽略首尾空格')
  clickRadio('模式edit')
  await flush()
  req(r => r.url.endsWith('/settings?allExtensions=1')).reply({ nonameDir: 'D:/Games/noname', extensions: ['A', 'B'] })
  await flush()
  const oldA = await selectPackage('A')
  ok(idWarning().includes('旧任务') && !textOf(tree).includes('此包暂无任务记录'), '同包归档未返回时仍显示冲突，不误报暂无记录')
  const oldB = await selectPackage('B')
  ok(idWarning().includes('「A」') && fieldByLabel('任务ID').props.value.trim() === '旧任务', '选其他包后保留输入，明确指出 ID 被哪个包占用')
  submitBtn().props.onClick()
  await flush()
  ok(!requests.some(r => r.opts?.method === 'POST') && !sent.length && !form().busy, '冲突时不登记、不发送给模型')
  await change('任务ID', '显示名')
  ok(!idWarning() && submitBtn().props.disabled, '显示名称可以重复，归档仍在加载时暂缓提交')
  const newA = await selectPackage('A')
  newA.reply(archiveA)
  await flush()
  oldA.reply({ history: { tasks: [], notes: ['旧结果'] } })
  oldB.reply({ history: { tasks: [{ taskId: '显示名' }] } })
  await flush()
  ok(!idWarning() && !submitBtn().props.disabled && !form().notes.length, 'A → B → A 的迟到响应不污染当前包')
  await change('任务ID', 'A-03')
  ok(idWarning().includes('归档') && submitBtn().props.disabled, '先选包再填 ID，仍能识别只在本包归档的历史任务')
  await change('任务ID', 'B任务')
  ok(idWarning().includes('「B」') && !textOf(tree).includes('B任务(已完成)'), '其他包已完成任务仍占用 ID，但不混入当前包清单')
  ok(requests.filter(r => r.url.endsWith('/tasks')).length === 1, '输入过程中复用登记处结果')
  await change('任务ID', '')
  ok(!idWarning() && !submitBtn().props.disabled, '清空 ID 自动解除冲突')
  ok(textOf(tree).includes('留空预计生成「A-04」'), '浮窗预览跳过跨包占用和当前包归档')
  submitBtn().props.onClick()
  await flush()
  taskGet().reply(records)
  req(r => r.url.endsWith('/settings')).reply({ nonameDir: 'D:/Games/noname' })
  await flush()
  const automatic = req(r => r.url.endsWith('/tasks') && r.opts?.method === 'POST')
  ok(JSON.parse(automatic.opts.body).id === 'A-04', '自动编号同时跳过跨包占用和当前包归档')
  automatic.reply({ ok: true })
  await flush()
  await change('任务ID', 'A-04')
  ok(sent.length === 1 && idWarning().includes('A-04'), '本次提交成功后，再次填写相同 ID 立即提示')
  clickRadio('模式new')
  await flush()
  clickRadio('模式edit')
  await flush()
  const historyAgain = req(r => r.url.endsWith('/history?folder=A'))
  historyAgain.reply({ error: '读取失败' })
  await flush()
  ok(idWarning().includes('A-04') && textOf(tree).includes('读取失败'), '切回编辑模式重查已有选择，归档读取失败不吞掉登记处冲突')
  await change('任务ID', 'A-03')
  findAll(n => n.type === 'button' && textOf(n) === '重新检查')[0].props.onClick()
  await flush()
  req(r => r.url.endsWith('/history?folder=A')).reply(archiveA)
  taskGet().reply({ error: '读取失败' })
  await flush()
  ok(idWarning().includes('归档') && textOf(tree).includes('任务列表读取失败'), '重试后归档可独立提示冲突，即使登记处查询失败')

  console.log('场景 20:只在新版工作台收起历史 ID，冲突提示独立于历史列表')
  const projectTarget = { folder: 'A', folders: ['A', 'B'], type: 'character' }
  for (const options of [{ appearance: 'modern' }, { projectTarget }, { projectTarget, appearance: 'modern' }]) {
    mount({ ...options, holdIds: true })
    if (!options.projectTarget) {
      clickRadio('模式edit')
      await flush()
      req(r => r.url.endsWith('/settings?allExtensions=1')).reply({ nonameDir: 'D:/Games/noname', extensions: ['A', 'B'] })
      await flush()
      await selectPackage('A')
    }
    await flush()
    taskGet().reply(records)
    req(r => r.url.endsWith('/history?folder=A')).reply(archiveA)
    await flush()
    assert.ok(onlineSwitch(), '工坊和项目工作台都提供适配联机选项')
    const history = findAll(n => n.props.className === 'nnp-used-ids')[0]
    if (!options.projectTarget || options.appearance !== 'modern') {
      ok(!history && textOf(tree).includes('已用任务ID: ') && textOf(tree).includes('A-03(已归档)'), '浮窗和经典外观保留原来的历史提示')
      continue
    }
    ok(history?.type === 'details' && !history.props.open && textOf(history).includes('A-03') && !textOf(history).includes('B任务'), '新版工作台默认收起本包历史 ID')
    await change('任务ID', 'A-03')
    ok(idWarning().includes('归档') && !textOf(history).includes('请换一个') && submitBtn().props.disabled, '历史收起时，冲突提示仍在列表外并禁用提交')
    const otherHistory = await selectPackage('B')
    otherHistory.reply({ history: { tasks: [], notes: [] } })
    await flush()
    ok(!idWarning() && !submitBtn().props.disabled && !textOf(tree).includes('旧任务'), '切包后更新历史列表和冲突状态')
  }

  console.log('场景 21:已用 ID 总数、进行中数量与自动编号分别显示')
  mount({ projectTarget, appearance: 'modern', holdIds: true })
  await flush()
  const numbered = Array.from({ length: 79 }, (_, i) => ({
    folder: 'A', id: 'A-' + String(i + 2).padStart(2, '0'), status: i === 78 ? 'open' : 'done',
  }))
  const summary = () => textOf(findAll(n => n.type === 'summary' && textOf(n).includes('已用任务 ID'))[0])
  const preview = () => textOf(findAll(n => n.props.className?.includes('nnk-id-preview'))[0])
  const replyHistory = async tasks => {
    req(r => r.url.endsWith('/history?folder=A')).reply({ history: { tasks } })
    await flush()
  }
  taskGet().reply({ tasks: numbered })
  await flush()
  ok(!preview() && !summary().includes('共 '), '归档未返回时不提前展示总数和建议编号')
  await replyHistory([{ taskId: 'A-80' }])
  await change('任务ID', 'A-80')
  ok(summary().includes('共 79 个，其中 1 个进行中') && preview().includes('A-81'), '重复归档只计一次，第 80 号在进行中，留空预计使用 81')
  ok(idWarning().includes('已被') && submitBtn().props.disabled, '进行中任务即使也在归档中，仍按当前登记记录提示')
  inst.taskRecords = numbered.map(t => ({ ...t, status: 'done' })).concat({ folder: 'B', id: 'A-81', status: 'open' })
  render()
  await flush()
  await replyHistory([{ taskId: 'A-80' }])
  ok(summary().includes('共 79 个，其中 0 个进行中') && preview().includes('A-82'), '任务列表刷新后同步完成状态，其他包只影响判重和预览')
  inst.taskRecords = numbered.slice(0, -1)
  render()
  await flush()
  await replyHistory([{ taskId: 'A-80' }, { taskId: 'A-81' }])
  ok(fieldByLabel('任务ID').props.value === 'A-80' && idWarning().includes('归档') && submitBtn().props.disabled, '保留输入，删除登记后仍按归档判重')
  ok(summary().includes('共 80 个，其中 0 个进行中') && preview().includes('A-82'), '预览跳过只在归档中的编号')
  ok(requests.filter(r => r.url.endsWith('/tasks')).length === 1, '使用工作台刚刷新的任务列表，不再重复请求')

  appearanceBus.phone = true
  mount()
  const selectAudio = files => findAll(n => n.props.type === 'file' && n.props.multiple)[0].props.onChange({ target: { files } })
  const voices = [new File(['a'], '甲,1.mp3'), new File(['b'], '乙2.mp3')]
  async function chooseVoices(fail) {
    const pending = selectAudio(voices)
    for (const file of voices) {
      const upload = req(r => r.url.includes('/pick-path?'))
      assert.equal(upload.opts.body, file)
      assert.equal(new URL(upload.url, 'http://localhost').searchParams.get('name'), file.name)
      upload.reply(fail && file === voices[1] ? { error: '读取失败' } : { ok: true, paths: ['/附件/' + file.name] })
      await tick()
    }
    await pending
    await flush()
  }
  await change('阵亡语音文件', '/已有.mp3')
  await selectAudio([])
  await selectAudio(Array(11).fill(voices[0]))
  assert.equal(req(r => r.url.includes('/pick-path')), undefined)
  await chooseVoices(true)
  ok(form().dieAudios === '/已有.mp3', '手机取消、超量、第二段失败都保留先前的语音')
  await chooseVoices(false)
  ok(form().dieAudios === '"/附件/甲,1.mp3", /附件/乙2.mp3', '手机重选成功后整组填入，保留顺序和带逗号的文件名')

  console.log('\n全部通过:' + passed + ' 项')
} catch (err) {
  console.error('\n❌ 失败:', err && err.message || err)
  process.exit(1)
}
