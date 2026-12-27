#!/usr/bin/env node
/** 工坊使用真实弹窗和入口回调。替身只提供宿主会话、原生版本查询和插件页的接口。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const ui = source.slice(source.indexOf('    var workshopBus ='), source.indexOf('    function WorkshopPanelWindow('))
const name = 'dsh-noname-kit'
const check = { current: '2.4.1', latest: '2.4.2', source: 'npm', hasUpdate: true }
const candidate = { version: check.latest, bundle: true, prerelease: false }
let passed = 0
function verify(condition, label) {
  assert.ok(condition, label)
  console.log('  ✓ ' + label)
  passed++
}

function fixture({ project = false, support = true, update = check } = {}) {
  const sessions = { phase: 'ready', byId: { a: { running: false }, b: { running: false } } }
  const calls = [], listeners = new Set()
  const snapshot = { versions: {}, update: null }
  const manager = {
    hooks: { pluginManager: {
      getSnapshot: () => snapshot,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    } },
    checkVersions(pkg) { calls.push(['check', pkg]); snapshot.versions[pkg] = { phase: 'checking' } },
    openUpdate(pkg, version) {
      calls.push(['open', pkg, version])
      snapshot.update = { phase: 'confirm', packageName: pkg, to: version }
      for (const fn of listeners) fn()
    },
    runUpdate() { calls.push(['run', snapshot.update.to]) },
  }
  const services = {
    slots: support ? { entriesOfSlot: () => [{ options: { key: 'plugins' }, inject: () => manager }] } : {},
    pluginNavigation: { openBundle(pkg) { calls.push(['view', pkg]) } },
  }
  const state = { calls, sessions, listeners, snapshot }
  const sandbox = {
    React: {
      useRef: current => ({ current }),
      useState: initial => [initial, value => { state.notice = value }],
      useEffect() {},
    },
    h: (type, props, ...children) => ({ type, props, children }),
    e() {}, ModalFrame() {}, WorkshopIcon() {},
    preferProject: () => project, panelKey: 'project',
    projectLayout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) } },
    openProject() { state.project = true; return true },
    document: { querySelector: () => state.draft && { dataset: { nnkDraft: state.draft } } },
  }
  const { WorkshopChipButton, UpdatePrompt, healthBus, workshopBus } =
    runInNewContext(ui + '\n;({WorkshopChipButton, UpdatePrompt, healthBus, workshopBus})', sandbox)
  healthBus.adopt({ check: update })
  state.click = () => WorkshopChipButton({}).props.onClick()
  state.click()
  state.workshop = workshopBus
  state.health = healthBus
  if (healthBus.state.offer) {
    const modal = UpdatePrompt({ ctx: { get: key => services[key] }, sessions: { list: { getSnapshot: () => sessions } }, check: update })
    const action = label => modal.children.at(-1).children.find(child => child.children.includes(label)).props.onClick
    if (update.pendingRestart) state.dismiss = action('知道了')
    else {
      state.later = action('稍后')
      state.now = action('立即更新')
    }
  }
  state.answer = (versions = [candidate], status = 'listed', installed = check.current) => {
    snapshot.versions[name] = { phase: 'done', list: { status, installed, versions } }
    for (const fn of listeners) fn()
  }
  return state
}

for (const project of [false, true]) {
  const f = fixture({ project })
  verify((project ? f.project : f.workshop.open) && f.now && !f.calls.length, '打开' + (project ? '工作台' : '工坊浮窗') + '只提示')
  f.later()
  verify(!f.health.state.offer && f.health.attentionText().includes(check.latest) && !f.calls.length, '稍后保留橙点且不发起更新')
  if (!project) {
    f.click()
    verify(!f.workshop.open && !f.health.state.offer, '关闭工坊不触发更新提示')
  }
}
verify(!fixture({ update: { hasUpdate: false } }).now, '没有更新时照常打开')
const pending = fixture({ update: { current: check.current, pendingRestart: check.latest, hasUpdate: false } })
verify(pending.health.attentionText().includes('重启') && pending.dismiss && !pending.now, '已安装未生效时提示重启，不再提供更新操作')
pending.dismiss()
verify(!pending.health.state.offer && !pending.calls.length && pending.workshop.open, '知道了仅关闭重启提示，工坊照常使用')
const syncing = fixture()
syncing.sessions.phase = 'pending'
syncing.now()
verify(!syncing.calls.length && syncing.notice.message.includes('同步'), '会话列表尚未返回时不会把未知状态当作空闲')
const idle = fixture()
idle.now()
idle.now()
idle.answer()
assert.deepEqual(idle.calls, [['check', name], ['open', name, check.latest], ['view', name], ['run', check.latest]])
verify(!idle.listeners.size && !idle.health.state.offer, '多个空闲会话可继续，双击只发起一次原生更新')
for (const during of [false, true]) {
  for (const draft of [false, true]) {
    const f = fixture()
    if (during) f.now()
    if (draft) f.draft = '任务表单'
    else f.sessions.byId.b.running = true
    if (during) f.answer()
    else f.now()
    verify(f.calls.length === Number(during) && f.notice.message && !f.listeners.size,
      (during ? '查询期间' : '点击时') + (draft ? '保留未保存表单' : '拦截后台执行中的会话'))
  }
}
const cancel = fixture()
cancel.now()
cancel.later()
cancel.answer()
verify(cancel.calls.length === 1 && !cancel.listeners.size && !cancel.health.state.offer, '查询期间点稍后，迟到结果不得启动更新')
const stale = fixture()
stale.now()
stale.answer([])
verify(stale.calls.at(-1)[0] === 'run' && stale.calls.at(-1)[1] === check.latest, '列表未同步时仍交给宿主精确核对 npm 目标')
const stable = fixture({ update: { ...check, current: '2.4.2-rc.1' } })
stable.now()
stable.answer([], 'listed', '2.4.2-rc.1')
verify(stable.calls.at(-1)[0] === 'run', '列表滞后时，预发布版可交给 DSH 更新到同号正式版')
const other = fixture()
other.now()
other.answer([{ ...candidate, version: '2.5.0' }, candidate])
verify(other.snapshot.update.to === '2.5.0' && !other.calls.some(c => c[0] === 'run'), '目标变化时保留原生确认')
for (const patch of [{ prerelease: true }, { deprecated: '弃用' }, { incompatible: {} }, { bundle: false }]) {
  const f = fixture()
  f.now()
  f.answer([{ ...candidate, ...patch }])
  verify(f.calls.length === 1 && f.notice.message, '不使用宿主已排除的版本 ' + Object.keys(patch)[0])
}
const compatible = fixture({ update: { ...check, latest: '2.4.3' } })
compatible.now()
compatible.answer([{ ...candidate, version: '2.4.3', incompatible: {} }, candidate])
verify(compatible.snapshot.update.to === check.latest && !compatible.calls.some(c => c[0] === 'run'), '最高版本不兼容时，交由用户确认可安装的稳定版')
for (const source of [{ source: 'github' }, { deprecated: true }, { latest: '2.4.3-rc.1' }]) {
  const f = fixture({ update: { ...check, ...source } })
  f.now()
  f.answer([])
  verify(f.calls.length === 1 && !f.snapshot.update, '不向未同步的安装源提交 Git 标签、弃用版本或预发布版本')
}
const busy = fixture()
busy.now()
busy.snapshot.update = { phase: 'running', packageName: 'another-package' }
busy.answer()
verify(busy.calls.length === 1 && busy.snapshot.update.packageName === 'another-package', '检查期间出现其他更新时不替换宿主弹窗')
const installed = fixture()
installed.now()
installed.answer([], 'listed', check.latest)
verify(installed.calls.length === 1 && installed.notice.message.includes('已安装'), '已安装等待重启不重复更新')
const old = fixture({ support: false })
old.now()
verify(old.notice.manual && !old.calls.length, '旧版宿主保留手动更新')
const refused = fixture()
refused.now()
refused.answer([], 'refused')
verify(refused.notice.manual && refused.calls.length === 1, '宿主查询失败不强行安装')
console.log('全部通过: ' + passed + ' 项')
