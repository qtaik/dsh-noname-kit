#!/usr/bin/env node
/** 工坊提交使用真实组件的回调；会话服务仅记录绑定与排队内容，不调用模型。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const sourcePath = process.argv[2] ? resolve(process.argv[2]) : new URL('../client.js', import.meta.url)
const source = readFileSync(sourcePath, 'utf8')
function extractFunction(name) {
  const start = source.indexOf('function ' + name + '(')
  assert.ok(start >= 0, 'function exists: ' + name)
  let depth = 0
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1)
  }
  throw new Error('Unclosed function: ' + name)
}

function mount(service, panel = false, extra = {}) {
  const slots = [], effects = []
  let cursor = 0, dirty = false, tree
  const React = {
    createElement(type, props, ...children) {
      return { $$typeof: Symbol.for('react.element'), type, props: { ...props, children } }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [slots[index].value, next => {
        const value = typeof next === 'function' ? next(slots[index].value) : next
        if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true }
      }]
    },
    useRef(initial) { return this.useState(() => ({ current: initial }))[0] },
    useId() { return this.useState('workshop-session-test')[0] },
    useEffect(effect, dependencies) {
      const index = cursor++, previous = slots[index]
      if (!previous || !dependencies || dependencies.length !== previous.length || dependencies.some((value, i) => !Object.is(value, previous[i]))) {
        slots[index] = dependencies && dependencies.slice()
        effects.push(effect)
      }
    },
  }
  const parts = ['h', 'e', 'readCurrentSessionId', 'prepareTaskDispatch', 'prepareNewTaskDispatch', 'TutorialEntry', 'WorkshopView', 'WorkshopPanelWindow'].map(extractFunction).join('\n')
  const components = new Function('React', 'fetch', 'console', `
    var healthBus = { refresh: function () { return Promise.resolve({ preset: { state: 'ok' } }) } };
    var workshopBus = { open: true, sub: function () { return function () {} }, set: function () {} };
    var localStorage = { getItem: function () { return null } };
    function usePanelViewport() {}
    function clampPanelPos(pos) { return pos }
    function WorkshopIcon() {}
    function AppearanceSwitch() {}
    function WorkshopTabs() {}
    function WorkshopPage() {}
    function NewTaskForm() {}
    function TaskListContent() {}
    function HistoryPanel() {}
    function OnlinePanel() {}
    function SettingsPanel() {}
    ${parts}
    return { WorkshopView, WorkshopPanelWindow, NewTaskForm };
  `)(React, async url => {
    assert.equal(url, '/noname-kit-api/status')
    return { json: async () => ({ active: true }) }
  }, console)
  const Component = panel ? components.WorkshopPanelWindow : components.WorkshopView
  const props = { sessionId: 'A', sessions: service.sessions, uiSession: service.uiSession, taskNavigation: service.taskNavigation, ...extra }
  function render() {
    cursor = 0; dirty = false
    tree = Component(props)
    effects.splice(0).forEach(effect => effect())
  }
  render()
  return {
    components,
    async settle() {
      for (let i = 0; i < 12; i++) { await Promise.resolve(); if (dirty) render() }
      assert.equal(dirty, false, 'component settles')
      return tree
    },
    tree: () => tree,
  }
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  return tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : []
}
function service(initial = 'A') {
  let currentId = initial
  const bindings = [], prompts = []
  const presets = { A: 'noname-dev', B: 'noname-dev' }
  const sessionBindings = new Map(['A', 'B'].map(id => [id, { session: {
    projections: { faceOf(key) {
      assert.equal(key, 'agentPreset')
      return { getSnapshot: () => presets[id] }
    } },
    prompt(content, mode) {
      prompts.push({ id, content, mode })
      return value.error ? Promise.reject(value.error) : Promise.resolve(value.result)
    },
  } }]))
  const value = {
    bindings, prompts, presets, sessionBindings, open: new Set(['A', 'B']), error: null, result: 'queued',
    current(id) { currentId = id },
    uiSession: { adapter: { current: { getSnapshot: () => currentId ? { key: currentId } : null } } },
    sessions: {
      list: { getSnapshot: () => ({ byId: {} }) },
      binding(id) {
        bindings.push(id)
        return value.open.has(id) ? sessionBindings.get(id) : undefined
      },
    },
  }
  return value
}
async function sender(value, extra = {}) {
  const view = mount(value, false, extra)
  const tree = await view.settle()
  const forms = nodes(tree).filter(node => node.type === view.components.NewTaskForm)
  assert.equal(forms.length, 1, 'real WorkshopView renders one NewTaskForm')
  assert.equal(typeof forms[0].props.prepareDispatch, 'function')
  return forms[0].props.prepareDispatch
}

let passed = 0
async function test(name, body) {
  try { await body() }
  catch (error) { console.error('  ✗ ' + name); throw error }
  passed++; console.log('  ✓ ' + name)
}

await test('浮窗保持打开且不重渲染，A 切换到 B 后旧回调将完整任务排队到 B', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  value.current('B')
  const text = '任务ID: workshop-session-01\n技能: 火攻\n说明: 保留 Unicode 与多行正文。'
  await prepare().send(text)
  assert.deepEqual(new Set(value.bindings), new Set(['B']))
  assert.deepEqual(value.prompts, [{ id: 'B', content: [{ type: 'text', text }], mode: 'queue' }])
})

await test('真实浮窗渲染将跟随当前会话的标记传入 WorkshopView', async () => {
  const value = service(), panel = mount(value, true)
  const tree = await panel.settle()
  const views = nodes(tree).filter(node => node.type === panel.components.WorkshopView)
  assert.equal(views.length, 1, 'open panel renders one WorkshopView')
  assert.equal(views[0].props.followCurrentSession, true)
  assert.equal(views[0].props.sessionId, 'A')
  assert.equal(views[0].props.sessions, value.sessions)
  assert.equal(views[0].props.uiSession, value.uiSession)
  const prepare = await sender(value, views[0].props)
  value.current('B')
  await prepare().send('浮窗实际传参后的任务')
  assert.deepEqual(new Set(value.bindings), new Set(['B']))
})

await test('普通会话页继续绑定自己的 A，会话当前值 B 不改变发送目标', async () => {
  const value = service(), prepare = await sender(value)
  value.current('B')
  await prepare().send('属于 A 的任务')
  assert.deepEqual(new Set(value.bindings), new Set(['A']))
  assert.deepEqual(value.prompts, [{ id: 'A', content: [{ type: 'text', text: '属于 A 的任务' }], mode: 'queue' }])
})

await test('浮窗当前会话消失时拒绝提交，不回退至渲染时的 A', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  value.current(null)
  assert.throws(prepare, /当前没有打开的会话/)
  assert.deepEqual(value.bindings, [])
  assert.deepEqual(value.prompts, [])
})

await test('当前 B 已关闭时明确拒绝，不发送给仍然打开的 A', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  value.current('B'); value.open.delete('B')
  assert.throws(prepare, /目标会话未打开或已关闭/)
  assert.deepEqual(value.bindings, ['B'])
  assert.deepEqual(value.prompts, [])
})

await test('绑定缺少 session 时返回关闭提示，避免出现 TypeError', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  value.current('B')
  value.sessions.binding = id => { value.bindings.push(id); return {} }
  assert.throws(prepare, /目标会话未打开或已关闭/)
  assert.deepEqual(value.bindings, ['B'])
  assert.deepEqual(value.prompts, [])
})

await test('prompt 拒绝原样传回表单，仍只尝试向当前 B 排队一次', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  const failure = new Error('controlled prompt rejection'), text = '失败时保留完整任务\n技能: 观星'
  value.current('B'); value.error = failure
  await assert.rejects(prepare().send(text), error => error === failure)
  assert.deepEqual(new Set(value.bindings), new Set(['B']))
  assert.deepEqual(value.prompts, [{ id: 'B', content: [{ type: 'text', text }], mode: 'queue' }])
})

await test('普通会话页的 A 已关闭时拒绝，即使当前 B 仍然可用', async () => {
  const value = service(), prepare = await sender(value)
  value.current('B'); value.open.delete('A')
  assert.throws(prepare, /目标会话未打开或已关闭/)
  assert.deepEqual(value.bindings, ['A'])
  assert.deepEqual(value.prompts, [])
})

await test('uiSession 不可读时使用旧版 current 或新版 mainView 快照', async () => {
  for (const snapshot of [{ current: 'B' }, { byId: { B: { id: 'B', retainedBy: { mainView: 1 } } } }]) {
    const value = service(), prepare = await sender(value, { followCurrentSession: true })
    value.uiSession.adapter.current.getSnapshot = () => { throw new Error('current unavailable') }
    value.sessions.list.getSnapshot = () => snapshot
    await prepare().send('兼容快照的任务')
    assert.deepEqual(new Set(value.bindings), new Set(['B']))
    assert.equal(value.prompts[0].mode, 'queue')
  }
})

await test('派单准备后切换前台会话，仍只向原开发会话提交', async () => {
  const value = service(), prepare = await sender(value, { followCurrentSession: true })
  const dispatch = prepare()
  value.current('B')
  dispatch.check()
  await dispatch.send('原会话的任务')
  assert.deepEqual(new Set(value.bindings), new Set(['A']))
  assert.deepEqual(value.prompts.map(prompt => prompt.id), ['A'])
})

await test('会话真实预设优先，普通或尚未同步的预设不回退到旧摘要', async () => {
  const value = service(), prepare = await sender(value)
  value.sessions.list.getSnapshot = () => ({ byId: { A: { projectionValues: { agentPreset: 'noname-dev' } } } })
  for (const preset of ['standard', undefined, null]) {
    value.presets.A = preset
    assert.throws(prepare, /无名杀开发模式/)
  }
  assert.deepEqual(value.prompts, [])
})

await test('旧宿主缺少绑定投影时按目标 ID 读取列表投影', async () => {
  const value = service(), prepare = await sender(value)
  delete value.sessionBindings.get('A').session.projections
  value.sessions.list.getSnapshot = () => ({ byId: { A: { projectionValues: { agentPreset: value.presets.A } }, B: { projectionValues: { agentPreset: 'noname-dev' } } } })
  value.presets.A = 'standard'
  assert.throws(prepare, /无名杀开发模式/)
  value.presets.A = 'noname-dev'
  await prepare().send('旧宿主的任务')
  assert.deepEqual(value.prompts.map(prompt => prompt.id), ['A'])
})

await test('派单准备后预设变化或同 ID 重新绑定均拒绝发送', async () => {
  const value = service(), prepare = await sender(value)
  const dispatch = prepare()
  value.presets.A = 'standard'
  assert.throws(dispatch.check, /无名杀开发模式/)
  await assert.rejects(dispatch.send('旧预设的任务'), /无名杀开发模式/)
  value.presets.A = 'noname-dev'
  value.sessionBindings.set('A', { session: value.sessionBindings.get('A').session })
  assert.throws(dispatch.check, /目标会话未打开或已关闭/)
  await assert.rejects(dispatch.send('旧绑定的任务'), /目标会话未打开或已关闭/)
  assert.deepEqual(value.prompts, [])
})

await test('宿主返回结构化拒绝时将原因传回表单', async () => {
  const value = service(), prepare = await sender(value)
  value.result = { ok: false, error: { message: 'controlled host refusal' } }
  await assert.rejects(prepare().send('宿主拒绝的任务'), /controlled host refusal/)
  assert.equal(value.prompts.length, 1)
})

function workspaceService() {
  const value = service()
  value.open.delete('B')
  value.creates = []
  value.visits = []
  value.released = 0
  value.workspace = { workspaceId: 'project', sessionIds: ['A', 'old'] }
  value.uiWorkspace = { openSession(id) { value.visits.push(id); value.current(id) } }
  value.taskNavigation = () => ({
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: 'other', sessionIds: [] }, value.workspace] }) } },
    uiWorkspace: value.uiWorkspace,
  })
  value.sessions.list.getSnapshot = () => ({ byId: { A: {}, old: {} } })
  value.sessions.create = async options => {
    value.creates.push(options)
    value.open.add('B')
    return 'B'
  }
  value.sessions.using = async (id, options, callback) => {
    try { return await callback({ sessionId: id, binding: value.sessionBindings.get(id) }) }
    finally { value.released++ }
  }
  return value
}

await test('仅在发出已登记的需求时创建同一工作区的无名杀开发会话，后续反馈留在该会话', async () => {
  const value = workspaceService(), prepare = await sender(value, { followCurrentSession: true })
  const dispatch = prepare(true)
  dispatch.check()
  assert.deepEqual(value.creates, [])
  await dispatch.send('新任务')
  assert.deepEqual(value.visits, ['B'])
  assert.equal(value.released, 1)
  await prepare().send('继续修改')
  assert.deepEqual(value.creates, [{ workspaceId: 'project', agentPreset: 'noname-dev' }])
  assert.deepEqual(value.prompts, ['新任务', '继续修改'].map(text => ({ id:'B', content:[{ type:'text', text }], mode:'queue' })))
})

await test('宿主不支持或找不到工作区时提前提示，关闭开关仍可在当前会话提交', async () => {
  for (const value of [service(), workspaceService()]) {
    if (value.workspace) value.workspace.sessionIds = []
    const prepare = await sender(value)
    assert.throws(() => prepare(true), /不支持|找不到/)
    assert.equal(value.prompts.length, 0)
    await prepare(false).send('当前任务')
    assert.equal(value.prompts[0].id, 'A')
  }
})

await test('登记中切换会话或移动工作区会阻止建会话', async () => {
  for (const move of [v => v.current('old'), v => { v.workspace.workspaceId = 'moved' }]) {
    const value = workspaceService(), dispatch = (await sender(value))(true)
    move(value)
    await assert.rejects(dispatch.send('未发出'), /已切换/)
    assert.deepEqual(value.creates, [])
    assert.deepEqual(value.prompts, [])
  }
})

await test('创建失败、返回已有会话或错误预设都不会改为在原会话发送', async () => {
  for (const [change, error] of [
    [v => { v.sessions.create = async () => { throw new Error('新建失败') } }, /新建失败/],
    [v => { v.sessions.create = async () => 'old' }, /独立的新会话/],
    [v => { v.sessionBindings.get('B').session.getSnapshot = () => ({ blank: false }) }, /已有内容/],
    [v => { v.presets.B = 'standard' }, /无名杀开发模式/],
  ]) {
    const value = workspaceService()
    change(value)
    await assert.rejects((await sender(value))(true).send('不可转发'), error)
    assert.deepEqual(value.prompts, [])
    assert.deepEqual(value.visits, [])
    assert.equal(value.released, value.creates.length)
  }
})

await test('新会话拒收任务时释放绑定，不自动切走', async () => {
  const value = workspaceService()
  value.result = { ok: false, error: '拒绝接收' }
  await assert.rejects((await sender(value))(true).send('任务'), /拒绝接收/)
  assert.deepEqual(value.prompts.map(p => p.id), ['B'])
  assert.deepEqual(value.visits, [])
  assert.equal(value.released, 1)
})

await test('发送成功但导航失败时提示去会话列表查看，不提示重新提交', async () => {
  const value = workspaceService()
  value.uiWorkspace.openSession = () => { throw new Error('navigation failed') }
  const result = await (await sender(value))(true).send('任务')
  assert.match(result.notice, /需求已发送到新会话/)
  assert.deepEqual(value.prompts.map(p => p.id), ['B'])
  assert.equal(value.released, 1)
})

console.log('全部通过: ' + passed + ' 项')
