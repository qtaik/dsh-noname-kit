#!/usr/bin/env node
/** 工具注册、结果卡片与任务反馈的行为回归；任务登记仅写系统临时目录。 */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { workshopHandler } from './fixtures/workshop-handler.mjs'
import { createTask, getTask, listTasks, renameTask, markSkillsWritten, setSkillStatus, setTaskImage, skillFeedback, commitSkillTexts } from '../src/tasks.js'
import { readNonameVersion } from '../src/history-notes.js'
import { renderExtensionWrite } from '../src/tool-output.js'

let passed = 0
function check(value, label) { assert.ok(value, label); passed++; console.log('  ✓ ' + label) }
const plain = value => JSON.parse(JSON.stringify(value))
const outputText = content => content.map(item => item.text || '').join('\n')
const home = await mkdtemp(join(tmpdir(), 'noname-kit-feedback-ui-'))
const registryPath = join(home, 'noname-kit.tasks.json')

// 按已声明的 schema 校验实际返回值，防止新增字段被严格输出通道丢弃。
function validateSchema(value, schema, path = 'output') {
  const kind = schema.type
  if (kind === 'object') {
    assert.ok(value && typeof value === 'object' && !Array.isArray(value), path)
    for (const key of Object.keys(value)) {
      const child = schema.properties[key]
      assert.ok(child || schema.additionalProperties !== false, path + '.' + key + ' is declared')
      if (child) validateSchema(value[key], child, path + '.' + key)
    }
    for (const [key, child] of Object.entries(schema.properties)) if (child.required) assert.ok(Object.hasOwn(value, key), path + '.' + key + ' is required')
  } else if (kind === 'array') {
    assert.ok(Array.isArray(value), path)
    value.forEach((item, i) => validateSchema(item, schema.items, path + '[' + i + ']'))
  } else if (kind === 'integer') assert.ok(Number.isInteger(value), path)
  else assert.equal(typeof value, kind, path)
}

function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(')
  assert.ok(start >= 0, 'function exists: ' + name)
  let depth = 0
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1)
  }
  throw new Error('Unclosed function: ' + name)
}

let current = null
const effects = []
const React = {
  createElement(type, props, ...children) { return { $$typeof: Symbol.for('react.element'), type, props: { ...props, children } } },
  useState(init) {
    const instance = current, index = instance.cursor++
    if (instance.hooks.length <= index) instance.hooks[index] = { value: typeof init === 'function' ? init() : init }
    const slot = instance.hooks[index]
    return [slot.value, value => {
      const next = typeof value === 'function' ? value(slot.value) : value
      if (!Object.is(next, slot.value)) { slot.value = next; instance.scheduled = true }
    }]
  },
  useRef(initial) { return this.useState(() => ({ current: initial }))[0] },
  useEffect(effect, deps) {
    const instance = current, index = instance.cursor++
    const previous = instance.hooks[index]
    if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
      instance.hooks[index] = { deps: deps && deps.slice() }
      effects.push(effect)
    }
  },
}

function textOf(node) {
  if (node == null || node === false) return ''
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node !== 'object') return String(node)
  return textOf(node.props && node.props.children)
}
function nodes(node, predicate = () => true, result = []) {
  if (Array.isArray(node)) node.forEach(child => nodes(child, predicate, result))
  else if (node && typeof node === 'object') {
    if (node.type && predicate(node)) result.push(node)
    nodes(node.props && node.props.children, predicate, result)
  }
  return result
}
const classHas = (node, name) => String(node.props.className || '').split(' ').includes(name)
function button(tree, label) {
  const found = nodes(tree, node => node.type === 'button' && textOf(node) === label)
  assert.equal(found.length, 1, 'one button: ' + label)
  return found[0]
}

try {
  const source = (await readFile(new URL('../index.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
  const nameAt = source.indexOf("name: 'noname_skills_written'")
  const from = source.lastIndexOf('ctx.tools.register(defineTool({', nameAt)
  const to = source.indexOf("\n  }\n  ctx.provide('nonameKitTools'", nameAt)
  assert.ok(from >= 0 && to > from, 'bounded final tool registration')
  const nonameDir = join(home, 'noname')
  await mkdir(join(nonameDir, 'game'), { recursive: true })
  await writeFile(join(nonameDir, 'game', 'update.js'), 'window.noname_update = { version: "1.11.6" };')
  let tool
  runInNewContext(source.slice(from, to), {
    defineTool: value => value, active: true, dshHomeDir: home, markSkillsWritten, nonameDir, readNonameVersion,
    ctx: { tools: { register(value) { assert.equal(tool, undefined); tool = value } } },
  })
  check(tool.name === 'noname_skills_written', '真实最后一个工具注册可独立执行且不运行目录守卫')
  check(tool.parameters.retestSkills.type === 'array' && tool.parameters.retestSkills.items.type === 'string' && !tool.parameters.retestSkills.required,
    '工具接受可选的精确重测技能数组')

  const taskId = '反馈工具-06'
  assert.ok((await createTask(home, { id: taskId, folder: '回归包', title: '状态回归', image: 'test.png', skills: [{ name: 'A' }, { name: 'B' }] })).ok)
  await setSkillStatus(home, { taskId, skill: 'A', status: 'confirmed' })
  const execute = async args => {
    const result = await tool.execute(args)
    validateSchema(result, tool.output.schema)
    validateSchema(plain(result), tool.output.schema)
    return result
  }
  const lesson = '已验证：在 cost 中直接 return 不会给 event.result 赋值。'
  const mixed = await execute({ taskId, skills: ['A', 'B'], notes: [lesson, lesson] })
  const stored = await getTask(home, taskId)
  check(mixed.notesStored === 1 && stored.notes.join() === lesson && stored.noteVersions[lesson].join() === '1.11.6',
    '工具保留已验证前缀、去重并记录实际目录的无名杀版本')
  check(mixed.ok && mixed.marked === 1 && mixed.confirmed === 1 && mixed.total === 2 && JSON.stringify(mixed.preservedConfirmed) === '["A"]',
    '全量回传 A已确认+B待实现只标记 B，结果保留 A且满足输出 schema')
  check((await getTask(home, taskId)).skills.map(skill => skill.status).join() === 'confirmed,written', '工具真实落盘保留已确认技能')
  const mixedText = outputText(tool.output.render({}, mixed))
  check(mixedText.includes('已标记 1 个技能待测试') && mixedText.includes('保留 1 个技能的确认状态') && mixedText.includes('可以进游戏测试'), '非零待测工具文本报告数量及下一步')

  await setSkillStatus(home, { taskId, skill: 'B', status: 'confirmed' })
  const pending = await getTask(home, taskId)
  check(pending.status !== 'done' && pending.imageSource === 'test.png' && !pending.imageFile,
    '技能全部确认后，只有图片来源的武将仍待交付')
  const delivered = await setTaskImage(home, { taskId, imageFile: 'image/test.png' })
  check(delivered.ok && delivered.autoCompleted && (await getTask(home, taskId)).imageFile === 'image/test.png',
    '登记包内图片后完成任务并保留交付路径')
  const noOp = await execute({ taskId, skills: ['A', 'B'] })
  check(noOp.ok && noOp.marked === 0 && noOp.confirmed === 2 && !noOp.reopened && (await getTask(home, taskId)).status === 'done',
    '全确认清单再次回传保持完成且无新增待测')
  check(JSON.stringify(noOp.preservedConfirmed) === '["A","B"]', '全确认结果逐名报告保留的确认状态')
  const noOpText = outputText(tool.output.render({}, noOp))
  check(noOpText.includes('无需重复确认') && !noOpText.includes('可以进游戏测试'), '零新增待测工具文本无需重复确认')

  const retest = await execute({ taskId, skills: ['A', 'B'], retestSkills: ['B'] })
  check(retest.ok && retest.marked === 1 && retest.reopened && JSON.stringify(retest.preservedConfirmed) === '["A"]'
    && (await getTask(home, taskId)).skills.map(skill => skill.status).join() === 'confirmed,written', '显式精确重测只重新打开 B')
  for (const invalid of [['A', '不存在'], 'A', [42]]) {
    const before = await readFile(registryPath, 'utf8')
    const rejected = await execute({ taskId, skills: ['B'], retestSkills: invalid, notes: ['不得落盘'] })
    check(!rejected.ok && typeof rejected.error === 'string' && (await readFile(registryPath, 'utf8')) === before,
      '非法 retestSkills 被工具拒绝且登记处逐字不变: ' + JSON.stringify(invalid))
  }

  const client = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const parts = ['h', 'e', 'parseBlock', 'CompleteCard', 'WriteCard', 'readCurrentSessionId', 'prepareTaskDispatch', 'fieldLabelParts', 'splitAudioPaths', 'phoneLayout', 'PathInput', 'TaskListContent'].map(name => extractFunction(client, name)).join('\n')
  const requests = [], prompts = [], boundIds = []
  let currentId = '当前会话', currentPreset = 'standard', afterFeedback
  let pendingRequests = 0, listOffline = false
  const uiId = '反馈界面-06'
  const listedIds = new Set([uiId])
  const description = [
    '出牌阶段限一次，你可以选择一名其他角色，展示其一张手牌，然后选择一项。',
    '一、将一张与展示牌颜色相同的手牌交给该角色，然后你和该角色各摸一张牌。',
    '二、弃置一张与展示牌颜色不同的手牌，令该角色本回合不能使用或打出展示牌。',
    '若该角色没有手牌，则本次选择取消，不消耗发动次数。',
  ].join('\n')
  await createTask(home, { id: uiId, folder: '当前包', type: 'character', title: '测试武将', onlineRequested: true, image: 'test.png', skills: [
    { name: '其他已确认', textMode: 'exact', desc: '不能随其他技能反馈的原文', implementationNote: '仅属于其他技能' },
    { name: '问题技能', desc: description, textMode: 'exact', implementationNote: '只在有手牌时开放选人' },
    { name: '另一个已确认', desc: '旧版任务说明' },
  ] })
  for (const skill of ['其他已确认', '另一个已确认']) await setSkillStatus(home, { taskId: uiId, skill, status: 'confirmed' })
  await markSkillsWritten(home, { taskId: uiId, skills: ['问题技能'] })
  const renameHandler = workshopHandler({ dshHomeDir: home, active: false, renameTask })
  async function fetchStub(url, options = {}) {
    const body = options.body ? JSON.parse(options.body) : null
    requests.push({ url: String(url), body })
    pendingRequests++
    try {
      let value
      if (url === '/noname-kit-api/tasks') {
        if (listOffline) throw new Error('offline')
        value = { tasks: (await listTasks(home)).filter(task => listedIds.has(task.id)) }
      }
      else if (url === '/noname-kit-api/tasks/rename') {
        await renameHandler({
          url, method: options.method, headers: { ...options.headers, host: '127.0.0.1:34567' },
          socket: { remoteAddress: '127.0.0.1' },
          async *[Symbol.asyncIterator]() { yield Buffer.from(options.body) },
        }, { writeHead() {}, end(text) { value = JSON.parse(text) } })
      }
      else if (url === '/noname-kit-api/tasks/feedback') {
        value = await skillFeedback(home, body)
        afterFeedback?.()
      }
      else throw new Error('Unexpected request: ' + url)
      return { json: async () => plain(value) }
    } finally { pendingRequests-- }
  }
  const components = new Function('React', 'fetch', 'console', 'taskNameListeners', 'taskTextListeners', parts + '\nreturn { CompleteCard, WriteCard, TaskListContent };')(React, fetchStub, console, new Set(), new Set())
  const settledBlock = text => ({ call: { argsRaw: '{}' }, content: [{ type: 'text', text }] })
  const card = (text, extra = {}) => components.CompleteCard({ block: { ...settledBlock(text), ...extra } })
  const noOpCard = card(noOpText)
  const noOpHeading = textOf(nodes(noOpCard, node => node.type === 'b')[0])
  check(noOpHeading === '✅ 技能状态已核对' && nodes(noOpCard, node => classHas(node, 'nnk-ok')).length === 1
    && nodes(noOpCard, node => classHas(node, 'nnk-err')).length === 0, '真实 CompleteCard 将零新增待测呈现为核对成功')
  check(!noOpHeading.includes('待游戏测试') && textOf(noOpCard).includes('无需重复确认'), '零新增卡片标题不误示待测且保留无需重复确认的正文')
  const successCard = card(mixedText)
  check(textOf(nodes(successCard, node => node.type === 'b')[0]) === '🏁 技能已写入,待游戏测试'
    && nodes(successCard, node => classHas(node, 'nnk-ok')).length === 1, '非零待测成功卡片仍显示游戏测试入口说明')
  const failedResult = await execute({ taskId: '不存在', skills: ['A'] })
  const failedCard = card(outputText(tool.output.render({}, failedResult)))
  check(nodes(failedCard, node => classHas(node, 'nnk-err')).length === 1 && textOf(failedCard).includes('收口未完成')
    && textOf(failedCard).includes('找不到任务'), '工具失败卡片保留错误原因与重试提示')
  check(textOf(components.CompleteCard({ block: {} })).includes('正在标记技能'), '运行中的工具卡片保持等待状态')
  check(nodes(card('', { isError: true }), node => classHas(node, 'nnk-err')).length === 1, '工具传输异常卡片仍呈现错误状态')

  const binding = { session: {
    projections: { faceOf(key) {
      assert.equal(key, 'agentPreset')
      return { getSnapshot: () => currentPreset }
    } },
    prompt(content, mode) { prompts.push({ content, mode }); return Promise.resolve({ ok: true }) },
  } }
  const sessions = {
    list: { getSnapshot: () => ({ current: '旧会话' }) },
    binding(id) {
      boundIds.push(id)
      return id === '当前会话' ? binding : undefined
    },
  }
  const uiSession = { adapter: { current: { getSnapshot: () => ({ key: currentId }) } } }
  const instance = { hooks: [], cursor: 0, scheduled: false }
  let tree
  function render() {
    current = instance; instance.cursor = 0; instance.scheduled = false
    tree = components.TaskListContent({ sessions, uiSession })
    current = null
    effects.splice(0).forEach(effect => effect())
  }
  const tick = () => new Promise(resolve => setTimeout(resolve, 0))
  async function flush() {
    const deadline = Date.now() + 5000
    for (let i = 0; Date.now() < deadline; i++) {
      await tick()
      if (instance.scheduled) render()
      else if (pendingRequests === 0 && i > 4) return
    }
    throw new Error('TaskListContent did not settle')
  }
  render(); await flush()
  const taskTitle = () => textOf(nodes(tree, node => classHas(node, 'nnk-task-title'))[0])
  const renameForm = () => nodes(tree, node => node.type === 'form')[0]
  check(taskTitle().includes(uiId), '没有自定义名称的历史任务仍显示原 ID')
  button(tree, '重命名').props.onClick(); await flush()
  const draft = value => nodes(renameForm(), node => node.type === 'input')[0].props.onChange({ target: { value } })
  draft('不保存'); await flush()
  button(renameForm(), '取消').props.onClick(); await flush()
  check(!renameForm() && !requests.some(item => item.url.endsWith('/rename')), '取消重命名不发送请求')
  button(tree, '重命名').props.onClick(); await flush()
  const otherPanel = { hooks: [], cursor: 0, scheduled: false }
  function renderOtherPanel(options = {}) {
    current = otherPanel
    otherPanel.cursor = 0
    const panel = components.TaskListContent({ sessions, uiSession, ...options })
    current = null
    effects.splice(0).forEach(effect => effect())
    return panel
  }
  renderOtherPanel(); await flush()
  button(renderOtherPanel(), '展开技能树').props.onClick()
  const label = '测将 · 第二版'
  draft('  ' + label + '  '); await flush()
  renameForm().props.onSubmit({ preventDefault() {} }); await flush()
  check(taskTitle().includes(label) && textOf(tree).includes(uiId) && (await getTask(home, uiId)).displayName === label,
    '重命名后列表显示新名称和原 ID，无游戏目录时也能保存')
  const synced = renderOtherPanel()
  check(textOf(synced).includes(label) && textOf(synced).includes('收起'), '另一处任务列表同步名称并保持展开')
  const projectEmpty = React.createElement('button', null, '新建任务')
  const filtered = renderOtherPanel({ projectEmpty, taskFilter: () => false })
  check(textOf(filtered) === '新建任务', '工作台空列表只展示工作台入口，不提示切到浮窗任务页')
  const workbench = textOf(renderOtherPanel({ projectEmpty }))
  check(workbench.includes(description) && !workbench.includes('新建任务') && !workbench.includes('进行中 1 个'),
    '工作台有任务时展示完整描述，不重复标题栏统计')
  const emptyPanel = refreshKey => renderOtherPanel({ projectEmpty, taskFilter: () => false, refreshKey })
  listOffline = true
  emptyPanel(1); await flush()
  check(textOf(emptyPanel(1)) === '任务列表获取失败', '获取失败时不把任务列表误报为空')
  listOffline = false
  emptyPanel(2); await flush()
  check(textOf(emptyPanel(2)) === '新建任务', '重新加载成功后清除过期的错误提示并恢复入口')
  check(!textOf(tree).includes(description.slice(0, 20)), '技能树收起时不展示技能描述')
  button(tree, '展开技能树').props.onClick(); await flush()
  function skillRow(name) {
    const found = nodes(tree, node => classHas(node, 'nnk-task-skill') && nodes(node, child => child.type === 'b' && textOf(child).endsWith('. ' + name)).length)
    assert.equal(found.length, 1, 'one skill row: ' + name)
    return found[0]
  }
  check(textOf(skillRow('问题技能')).includes(description), '展开后完整显示超过 100 字的多行技能描述')
  check(textOf(skillRow('问题技能')).includes('注释（仅供实现）：只在有手牌时开放选人') && textOf(skillRow('另一个已确认')).includes('旧版任务说明'), '注释单列，旧版说明保持原样')
  function confirmed(name) {
    const row = skillRow(name)
    return nodes(row, node => classHas(node, 'nnk-status-done') && textOf(node) === '✅已确认').length === 1
      && nodes(row, node => node.type === 'button' && textOf(node) === '✅ 确认无误').length === 0
  }
  check(confirmed('其他已确认') && confirmed('另一个已确认'), '任务列表为其他确认技能展示确认徽标且不重复要求确认')
  button(skillRow('问题技能'), '🔁 反馈').props.onClick(); await flush()
  const textarea = nodes(tree, node => node.type === 'textarea')[0]
  assert.ok(textarea)
  const issue = '触发后伤害计算错误；game.log: feedback-probe-06'
  textarea.props.onChange({ target: { value: '  ' + issue + '  ' } }); await flush()
  const beforeFeedback = await readFile(registryPath, 'utf8')
  button(tree, '提交反馈').props.onClick(); await flush()
  check(!requests.some(request => request.url.endsWith('/tasks/feedback')) && prompts.length === 0
    && (await readFile(registryPath, 'utf8')) === beforeFeedback, '普通预设拒绝反馈派单，既未写入记录也未提交提示词')
  check(textOf(tree).includes('无名杀开发模式') && nodes(tree, node => node.type === 'textarea')[0]?.props.value === '  ' + issue + '  ',
    '提示切换预设并保留未提交的反馈草稿')

  currentPreset = 'noname-dev'
  afterFeedback = () => { currentId = '另一个会话' }
  button(tree, '提交反馈').props.onClick(); await flush()
  const feedbackRequest = requests.find(request => request.url.endsWith('/tasks/feedback'))
  check(feedbackRequest && JSON.stringify(feedbackRequest.body) === JSON.stringify({ taskId: uiId, skill: '问题技能', issue }), '真实点击提交反馈保留任务ID、技能名与完整问题正文')
  check(prompts.length === 1 && boundIds.length > 0 && boundIds.every(id => id === '当前会话') && prompts[0].mode === 'queue',
    '切换到开发预设后草稿可提交，反馈登记期间切换前台会话仍只发送给原会话')
  const prompt = prompts[0].content.map(item => item.text || '').join('\n')
  check(prompt.includes('任务ID: ' + uiId) && prompt.includes('目标扩展文件夹: 当前包') && prompt.includes('问题技能: 问题技能') && prompt.includes(issue), '当前会话实际收到的 prompt 保留反馈上下文')
  check(prompt.includes(JSON.stringify(description)) && prompt.includes('注释（只供实现，不显示在局内）') && prompt.includes('只在有手牌时开放选人') &&
    !prompt.includes('仅属于其他技能') && !prompt.includes('不能随其他技能反馈的原文'), '单技能反馈仅带回本技能的原文和实现注释')
  check(prompt.includes('skills 只填本轮实际修复的任务技能名称') && prompt.includes('不要照抄整个任务清单')
    && prompt.includes('同时列入 skills 和 retestSkills') && prompt.includes('未修改的已确认技能不得列入 retestSkills'), '反馈 prompt 明确仅回传本轮修复及精确重测规则')
  const saved = await getTask(home, uiId)
  check(saved.onlineRequested === true && textOf(tree).includes('需适配联机') && prompt.includes('联机适配') &&
    prompt.includes('客机') && prompt.includes('单机'), '任务列表展示联机要求，反馈沿用持久化的单机和联机要求')
  check(saved.displayName === label && !prompt.includes(label), '列表名称在反馈后保留且不进入给模型的任务消息')
  check(saved.skills.map(skill => skill.status).join() === 'confirmed,open,confirmed' && saved.feedbacks[0].issue === issue,
    '反馈真实落盘仅打开问题技能，其余确认状态保留')
  check(confirmed('其他已确认') && confirmed('另一个已确认') && nodes(skillRow('问题技能'), node => classHas(node, 'nnk-status-open')).length === 1,
    '反馈后重新加载的 UI 仍保留其他技能确认徽标，并显示问题技能待实现')

  currentId = '当前会话'
  afterFeedback = () => { currentPreset = 'standard' }
  button(skillRow('问题技能'), '🔁 反馈').props.onClick(); await flush()
  const lateIssue = '反馈登记期间更换预设'
  nodes(tree, node => node.type === 'textarea')[0].props.onChange({ target: { value: lateIssue } }); await flush()
  button(tree, '提交反馈').props.onClick(); await flush()
  const updated = await getTask(home, uiId)
  check(updated.feedbacks.some(feedback => feedback.issue === lateIssue) && prompts.length === 1
    && textOf(tree).includes('反馈已记录') && textOf(tree).includes('无名杀开发模式'),
    '登记期间预设变更时保留已存反馈，拒绝派单并告知发送失败')

  const panel = options => renderOtherPanel({ projectEmpty, ...options })
  const row = id => nodes(panel(), node => classHas(node, 'nnk-taskrow') && textOf(node).includes(id))[0]
  const trees = () => nodes(panel(), node => classHas(node, 'nnk-task-skills')).length
  const feedbackBox = id => nodes(row(id), node => node.type === 'textarea')[0]
  async function reload(refreshKey) {
    panel({ refreshKey })
    await flush()
  }
  listedIds.add(taskId)
  await reload(3)
  button(row(uiId), '收起').props.onClick()
  const first = button(row(uiId), '展开技能树')
  const second = button(row(taskId), '展开技能树')
  first.props.onClick()
  second.props.onClick()
  check(trees() === 2 && [uiId, taskId].every(id => button(row(id), '收起').props['aria-expanded']),
    '连续展开两个任务时，同时显示两棵技能树')
  const taskActions = id => nodes(row(id), node => classHas(node, 'nnk-task-actions'))[0]
  button(taskActions(uiId), '🔁 反馈').props.onClick()
  feedbackBox(uiId).props.onChange({ target: { value: '第一份草稿' } })
  button(row(taskId), '收起').props.onClick()
  check(trees() === 1 && textOf(row(uiId)).includes(description) && !button(row(taskId), '展开技能树').props['aria-expanded']
    && feedbackBox(uiId)?.props.value === '第一份草稿', '收起另一项不影响当前技能树和未提交的反馈')
  button(taskActions(taskId), '🔁 反馈').props.onClick()
  feedbackBox(taskId).props.onChange({ target: { value: '第二份草稿' } })
  await reload(4)
  check(trees() === 2 && feedbackBox(uiId)?.props.value === '第一份草稿' && feedbackBox(taskId)?.props.value === '第二份草稿',
    '从任务反馈展开并刷新列表后，各任务的反馈草稿相互独立')
  button(row(taskId), '收起').props.onClick()
  button(taskActions(taskId), '🔁 反馈').props.onClick()
  check(feedbackBox(taskId)?.props.value === '第二份草稿', '收起后从反馈按钮重新展开仍可继续编辑')
  currentPreset = 'noname-dev'
  afterFeedback = undefined
  button(row(taskId), '提交反馈').props.onClick()
  await flush()
  check((await getTask(home, taskId)).feedbacks.at(-1).issue === '第二份草稿' && !feedbackBox(taskId)
    && feedbackBox(uiId)?.props.value === '第一份草稿' && trees() === 2, '提交一份反馈只清除对应草稿，两棵技能树保持展开')
  check(!textOf(row(taskId)).includes('需适配联机') && !prompts.at(-1).content.some(item => item.text?.includes('联机适配')),
    '相邻的旧任务不继承其他武将的联机要求')
  button(taskActions(taskId), '🔁 反馈').props.onClick()
  feedbackBox(taskId).props.onChange({ target: { value: '即将移除的任务' } })
  button(row(taskId), '收起').props.onClick()
  panel({ focusTask: { id: taskId }, taskFilter: task => task.id === taskId })
  check(trees() === 2, '从工作台定位单项后返回全部任务时，保留之前展开的任务')
  listedIds.delete(taskId)
  await reload(5)
  listedIds.add(taskId)
  await reload(6)
  check(trees() === 1 && !button(row(taskId), '展开技能树').props['aria-expanded'] && feedbackBox(uiId)?.props.value === '第一份草稿',
    '移除任务后清除对应的展开状态，保留其他任务的草稿')
  button(row(taskId), '展开技能树').props.onClick()
  check(!feedbackBox(taskId), '列表重新出现同 ID 时不恢复已移除任务的草稿')
  const newDescription = '出牌阶段限一次，你可以选择一名有手牌的其他角色。'
  const revision = await commitSkillTexts(home, await getTask(home, uiId), [
    { name: '问题技能', id: 'edited_skill', proposed: newDescription },
  ], async () => ({ ok: true, wrote: true, path: 'extension.js' }))
  const staleSubmit = button(row(uiId), '提交反馈').props.onClick
  current = { hooks: [], cursor: 0 }
  const args = { taskId: uiId, reviseSkillText: true }
  components.WriteCard({ block: { call: { argsRaw: JSON.stringify(args) }, content: renderExtensionWrite(args, revision) } })
  current = null
  effects.splice(0).forEach(effect => effect())
  await flush()
  check(textOf(row(uiId)).includes(newDescription) && !textOf(row(uiId)).includes(description)
    && feedbackBox(uiId)?.props.value === '第一份草稿', '改稿成功后已打开的任务列表同步新版文案并保留反馈草稿')
  staleSubmit()
  await flush()
  const latest = outputText(prompts.at(-1).content)
  check(latest.includes(JSON.stringify(newDescription)) && !latest.includes(JSON.stringify(description))
    && latest.includes('reviseSkillText=true'), '即使从旧列表提交反馈，也只把最新确认的原文发给 AI')
  check(latest.includes('测试武将') && latest.includes('edited_skill') && latest.includes('poptip'), '改稿后的反馈带上武将和已绑定的技能 ID，提醒保留提示引用')
  const onlineId = '整将适配'
  const online = await createTask(home, { id: onlineId, folder: '当前包', target: { kind: 'character', id: 'sample_hero' },
    onlineRequested: true, skills: [{ name: '联机适配' }] })
  assert.ok(online.ok)
  check(online.task.type === 'character' && online.task.onlineRequested, '兼容未传类型的武将联机任务')
  listedIds.add(onlineId)
  await reload(7)
  button(taskActions(onlineId), '🔁 反馈').props.onClick()
  feedbackBox(onlineId).props.onChange({ target: { value: '客机点取消后还在等待' } })
  button(row(onlineId), '提交反馈').props.onClick()
  await flush()
  const onlinePrompt = outputText(prompts.at(-1).content)
  check(!onlinePrompt.includes('整个扩展包') && onlinePrompt.includes('沿用原任务的适配范围') && onlinePrompt.includes('目标武将 sample_hero') && onlinePrompt.includes('["联机适配"]') && !onlinePrompt.includes('问题技能: 联机适配'),
    '整将适配反馈有目标武将和验收节点，避免把联机适配当成游戏技能')
  let refreshKey = 7
  const cardId = '普通卡牌编辑'
  await createTask(home, { id: cardId, folder: '当前包', type: 'card', target: { kind: 'card', id: 'edit_card' }, skills: [{ name: '调整' }] })
  listedIds.add(cardId)
  await reload(++refreshKey)
  button(taskActions(cardId), '🔁 反馈').props.onClick()
  feedbackBox(cardId).props.onChange({ target: { value: '调整效果' } })
  button(row(cardId), '提交反馈').props.onClick()
  await flush()
  const cardPrompt = outputText(prompts.at(-1).content)
  check(cardPrompt.includes('目标卡牌 edit_card') && cardPrompt.includes('file'), '普通编辑任务反馈也保留目标和分文件提示')
  for (const [type, target, label, extra] of [
    ['character', 'sample_hero', '目标武将', {}],
    ['card', 'sample_card', '目标卡牌', {}],
    ['mode', 'sample_mode', '目标模式', {}],
    ['mechanic', 'sample_rule', '自定义机制:', { title: '共用规则', mechanic: { id: 'sample_rule', kind: 'shared-rule', description: '每人每轮可用一次' } }],
  ]) {
    const id = 'online-' + type
    const result = await createTask(home, { id, folder: '当前包', type, target: { kind: type, id: target },
      onlineRequested: true, onlineScope: 'package', skills: [{ name: extra.title || '联机适配' }], ...extra })
    assert.ok(result.ok, result.error)
    listedIds.add(id)
    await reload(++refreshKey)
    const stored = await getTask(home, id)
    check(stored.onlineRequested === true && stored.onlineScope === 'package' && textOf(row(id)).includes('需适配联机（整个扩展包）'), label + '保存整包联机要求并在列表展示')
    button(taskActions(id), '🔁 反馈').props.onClick()
    feedbackBox(id).props.onChange({ target: { value: '换成客机时看不到选项' } })
    button(row(id), '提交反馈').props.onClick()
    await flush()
    const reply = outputText(prompts.at(-1).content)
    check(reply.includes(label + ' ' + target) && reply.includes('联机适配') && reply.includes('主机和客机') &&
      reply.includes('整个扩展包「当前包」') && reply.includes('目标武将') === (type === 'character') && !reply.includes('问题技能:'), label + '反馈沿用联机要求并指向正确的目标')
  }
  const unresolvedMode = await createTask(home, { id: '动态模式', folder: '当前包', type: 'mode',
    target: { kind: 'mode', id: '' }, onlineRequested: true, skills: [{ name: '联机适配' }] })
  check(!unresolvedMode.task.target && unresolvedMode.task.onlineRequested, '动态注册的模式保留联机要求，等待确认具体目标')
  const mismatch = await createTask(home, { id: '类型不符', folder: '当前包', type: 'card',
    target: { kind: 'character', id: 'sample_hero' }, onlineRequested: true, onlineScope: 'package' })
  check(!mismatch.task.onlineRequested && !mismatch.task.onlineScope, '卡牌任务不能把联机要求绑定到武将目标')
  const disabled = await createTask(home, { id: '关闭联机', folder: '当前包', type: 'character', onlineScope: 'package' })
  check(!disabled.task.onlineRequested && !disabled.task.onlineScope, '单独传入范围不会意外启用联机')
  console.log('全部通过:' + passed + ' 项')
} finally {
  await rm(home, { recursive: true, force: true })
}
