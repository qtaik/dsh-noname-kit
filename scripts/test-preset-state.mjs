import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createSessionState, stateSchema } from '../presets/noname-dev/session-state.mjs'
import { createEpochPromotion } from '../presets/noname-dev/compaction-epoch.mjs'
import { apply as applyAnchor } from '../presets/noname-dev/anchor-turn.mjs'
import { apply as applyEnvironment } from '../presets/noname-dev/environment-context.mjs'
import { apply as applyHint } from '../presets/noname-dev/instruction-hint.mjs'
import { apply as applyBootstrap } from '../presets/noname-dev/zero-tool-bootstrap.mjs'

let passed = 0
async function test(label, run) {
  await run()
  passed++
  console.log('  ✓ ' + label)
}
function deferred() {
  let resolve, reject
  const promise = new Promise((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
}
const definition = {
  key: 'private-test:state', stateVersion: 1,
  stateSchema: stateSchema((state) => Number.isInteger(state.count), 'test'),
  init: () => ({ count: 0 }),
  apply: (state) => ({ count: state.count + 1 }),
}
function ctxWith(registry) {
  const hooks = new Map()
  return {
    hooks,
    get(name) { return name === 'sessionProjections' ? registry : undefined },
    on(name, action) { hooks.set(name, action) },
    logger: { warn() { throw new Error('unexpected fallback') } },
  }
}
await test('current host registration remains unreadable until its handle is ready', async () => {
  const pending = deferred()
  const state = createSessionState(ctxWith({ register() { return pending.promise } }), definition)
  assert.throws(() => state.state({ events: [] }), /registration is not ready/)
  pending.resolve({ stateOf() { return { count: 8 } } })
  await state.ready
  assert.deepEqual(state.state({ events: [] }), { count: 8 })
})
await test('current host reads the held handle without deprecated registry lookups', async () => {
  let deprecated = 0
  const ctx = ctxWith({
    async register() { return { stateOf() { return { count: 12 } } } },
    stateOf() { deprecated++; throw new Error('deprecated reader used') },
  })
  const state = createSessionState(ctx, definition)
  await state.ready
  assert.deepEqual(state.state({}), { count: 12 })
  assert.equal(deprecated, 0)
})
await test('registration failure propagates instead of pretending history is fresh', async () => {
  const state = createSessionState(ctxWith({ async register() { throw new Error('checkpoint unavailable') } }), definition)
  await assert.rejects(state.ready, /checkpoint unavailable/)
  assert.throws(() => state.state({ events: [] }), /registration is not ready/)
})
await test('older synchronous registrations retain the service reader', async () => {
  let key
  const state = createSessionState(ctxWith({
    register() { return () => {} },
    stateOf(_session, name) { key = name; return { count: 3 } },
  }), definition)
  await state.ready
  assert.deepEqual(state.state({}), { count: 3 })
  assert.equal(key, definition.key)
})
await test('a malformed projection service does not silently downgrade to event replay', async () => {
  const state = createSessionState(ctxWith({ async register() { return {} } }), definition)
  await assert.rejects(state.ready, /has no reader/)
})
await test('legacy event-array hosts replay durable events once', async () => {
  const session = { header: {}, events: [{ seq: 0 }, { seq: 1 }] }
  const state = createSessionState(ctxWith(undefined), definition)
  await state.ready
  assert.deepEqual(state.state(session), { count: 2 })
  assert.deepEqual(state.state(session), { count: 2 })
  session.events.push({ seq: 2 })
  assert.deepEqual(state.state(session), { count: 3 })
})
await test('legacy event observation and later array publication do not double-count', async () => {
  const session = { events: [] }
  const state = createSessionState(ctxWith(undefined), definition)
  await state.ready
  state.state(session)
  const event = { seq: 0 }
  state.observe(session, event)
  session.events.push(event)
  assert.deepEqual(state.state(session), { count: 1 })
})
await test('unavailable durable history remains an explicit error', async () => {
  const state = createSessionState(ctxWith(undefined), definition)
  await state.ready
  assert.throws(() => state.state({}), /neither session projections nor a readable durable event array/)
})
await test('epoch readiness follows projection registration', async () => {
  const pending = deferred()
  const epoch = createEpochPromotion(['assistant/message'], { ctx: ctxWith({ register() { return pending.promise } }) })
  const agent = { session: { header: {} } }
  assert.throws(() => epoch.status(agent), /registration is not ready/)
  pending.resolve({ stateOf() { return { boundary: 7, promoted: false } } })
  await epoch.ready
  assert.deepEqual(epoch.status(agent), { boundary: 7, promoted: false })
})
for (const [label, apply, config, consumers] of [
  ['anchor', applyAnchor, {}, ['agent/inbox/inserted']],
  ['instruction hint', applyHint, {}, ['agent/pre-step']],
  ['bootstrap', applyBootstrap, {}, ['system-prompt/assemble', 'agent/pre-step']],
]) {
  await test(label + ' publishes consumers only after registration succeeds', async () => {
    const pending = deferred()
    const ctx = ctxWith({ register() { return pending.promise } })
    const ready = apply(ctx, config)
    assert.ok(consumers.every((name) => !ctx.hooks.has(name)))
    pending.resolve({ stateOf() { return { boundary: -1, promoted: false, names: [] } } })
    await ready
    assert.ok(consumers.every((name) => ctx.hooks.has(name)))
  })
  await test(label + ' refuses failed projection registration', async () => {
    const ctx = ctxWith({ async register() { throw new Error('registration canceled') } })
    await assert.rejects(apply(ctx, config), /registration canceled/)
    assert.ok(consumers.every((name) => !ctx.hooks.has(name)))
  })
}

async function bootstrapHarness(events = [], header = {}, discovery = true) {
  const hooks = new Map()
  const warnings = []
  const ctx = {
    on(name, action) { hooks.set(name, action) },
    logger: { warn(message) { warnings.push(message) } },
  }
  if (discovery) ctx.tools = { schemas() { return [] } }
  const residentTools = ['read', 'grep', 'glob', 'ask_user_question', 'noname_read_extension', 'noname_search_reference']
  const compactionTools = ['dev_tool_search', 'skill_search', 'skill_load', ...residentTools]
  await applyBootstrap(ctx, { residentTools, compactionTools })
  const agent = { session: { id: 'bootstrap-state', header, events } }
  const tools = [...new Set(['bash', 'pwsh', 'str_replace_editor', ...compactionTools, 'web_search', 'unrelated_tool'])].map(name => ({ name }))
  const assemble = async (catalog = tools) => (await hooks.get('system-prompt/assemble')({}, { agent }, async () => ({ tools: catalog }))).tools.map(tool => tool.name)
  const preStep = async decision => hooks.get('agent/pre-step')({ agent }, async () => decision)
  return { hooks, warnings, agent, tools, residentTools, compactionTools, assemble, preStep }
}
await test('first real request has resident development tools without an initialization turn', async () => {
  const env = await bootstrapHarness()
  const selected = await env.assemble()
  assert.ok(!selected.includes('bash') && !selected.includes('pwsh'))
  for (const name of ['str_replace_editor', 'dev_tool_search', 'skill_search', 'skill_load', ...env.residentTools]) assert.ok(selected.includes(name), name)
  assert.ok(!selected.includes('web_search'))
  assert.ok(!selected.includes('unrelated_tool'))
  assert.ok(!env.hooks.has('agent/inbox/inserted'))
  assert.deepEqual(await env.assemble(), selected)
  assert.deepEqual(env.warnings, [])
})
await test('a shell is requested by name, stays scoped across compaction and remains subject to host availability', async () => {
  const env = await bootstrapHarness()
  const events = env.agent.session.events
  events.push({ seq: 0, type: 'tool/call', data: { name: 'dev_tool_search', arguments: { query: 'bash' } } })
  assert.ok(!(await env.assemble()).includes('bash'))
  events.push({ seq: 1, type: 'tool/call', data: { name: 'dev_tool_search', arguments: JSON.stringify({ toolNames: ['bash'] }) } })
  for (const type of [null, 'compaction/end', 'assistant/message']) {
    if (type) events.push({ seq: events.length, type })
    const visible = await env.assemble()
    assert.ok(visible.includes('bash'))
    assert.ok(!visible.includes('pwsh'))
    for (const tool of ['read', 'grep', 'glob', 'noname_search_reference', 'dev_tool_search']) assert.ok(visible.includes(tool))
    assert.ok(!(await env.assemble(env.tools.filter(t => t.name !== 'bash'))).includes('bash'))
  }
  const resumed = await bootstrapHarness([...events])
  const fresh = await bootstrapHarness()
  assert.ok((await resumed.assemble()).includes('bash'))
  assert.ok(!(await fresh.assemble()).includes('bash'))
  const pwsh = await bootstrapHarness([{ seq: 0, type: 'tool/call', data: { name: 'dev_tool_search', arguments: { toolNames: ['pwsh'] } } }])
  const selected = await pwsh.assemble()
  assert.ok(selected.includes('pwsh'))
  assert.ok(!selected.includes('bash'))
})

await test('with incomplete lookup or discovery, existing shell access stays available without exposing unrelated tools', async () => {
  for (const events of [[], [{ seq: 0, type: 'compaction/end' }]]) {
    const env = await bootstrapHarness(events)
    for (const unavailable of ['read', 'grep', 'glob', 'dev_tool_search', 'noname_search_reference']) {
      const names = await env.assemble(env.tools.filter(t => t.name !== unavailable))
      assert.ok(names.includes('bash') && names.includes('pwsh'))
      assert.ok(!names.includes(unavailable) && !names.includes('unrelated_tool'))
    }
    const legacy = await bootstrapHarness(events, {}, false)
    assert.ok((await legacy.assemble()).includes('bash'))
  }
})

await test('first request preserves instruction context without waiting for assistant output', async () => {
  const env = await bootstrapHarness()
  await env.assemble()
  const decision = { kind: 'continue', messages: [{ source: { kind: 'agent-instructions' }, content: 'Read workspace rules' }, { source: { kind: 'user' }, content: 'Actual task' }] }
  assert.equal(await env.preStep(decision), decision)
})
await test('restored tool unlocks are available before an assistant message and remain catalog scoped', async () => {
  const env = await bootstrapHarness([{ seq: 0, type: 'tool/call', data: { name: 'dev_tool_search', arguments: { toolNames: ['web_search', 'removed_tool'] } } }])
  const selected = await env.assemble()
  assert.ok(selected.includes('web_search'))
  assert.ok(!selected.includes('removed_tool'))
  assert.ok(!selected.includes('unrelated_tool'))
})
await test('old sessions with an empty declaration baseline start a usable request series', async () => {
  const env = await bootstrapHarness()
  env.agent.session.requestHeader = () => ({ tools: [] })
  await env.assemble()
  assert.equal((await env.preStep({ kind: 'continue', messages: [] })).startsRequestSeries, true)
})
await test('compaction recovery stays immediate and returns to the resident unlocked set', async () => {
  const env = await bootstrapHarness([
    { seq: 0, type: 'tool/call', data: { name: 'dev_tool_search', arguments: { toolNames: ['web_search'] } } },
    { seq: 1, type: 'assistant/message' },
    { seq: 2, type: 'compaction/end' },
  ])
  const recovery = await env.assemble()
  for (const name of env.compactionTools) assert.ok(recovery.includes(name), name)
  assert.ok(!recovery.includes('unrelated_tool'))
  env.agent.session.events.push({ seq: 3, type: 'assistant/message' })
  const resumed = await env.assemble()
  assert.ok(resumed.includes('web_search'))
  for (const name of env.residentTools) assert.ok(resumed.includes(name), name)
  assert.ok(!resumed.includes('unrelated_tool'))
  assert.deepEqual(env.warnings, [])
})
await test('an unavailable question card keeps the normal tool filter after compaction', async () => {
  const env = await bootstrapHarness([{ seq: 0, type: 'compaction/end' }])
  const projected = await env.assemble(env.tools.filter(tool => tool.name !== 'ask_user_question'))
  assert.ok(projected.includes('noname_read_extension'))
  assert.ok(!projected.includes('ask_user_question'))
  assert.ok(!projected.includes('unrelated_tool'))
  assert.deepEqual(env.warnings, [])
})
await test('child agents receive tools immediately without a bootstrap reply', async () => {
  const env = await bootstrapHarness([], { delegationDepth: 1 })
  assert.ok((await env.assemble()).includes('noname_read_extension'))
})
await test('research hints stay in one session, count parallel reads once and leave tool decisions intact', async () => {
  const ctx = ctxWith()
  ctx.nonameKitEnvironment = () => ({ active: true, nonameDir: '/sample' })
  ctx.systemPrompt = { context() {} }
  applyEnvironment(ctx)
  const a = { id: 'a' }, b = { id: 'b' }
  let seq = 0
  const emit = (session, type, data) => ctx.hooks.get('session/event')(session, { seq: seq++, type, data })
  const next = { kind: 'enter', messages: [{ role: 'user', content: [] }] }
  const advance = (session, decision = next) => ctx.hooks.get('agent/pre-step')({ agent: { session } }, async () => decision)
  emit(a, 'turn/start')
  emit(b, 'turn/start')
  for (let step = 1; step <= 10; step++) {
    emit(a, 'tool/call', {name:'bash', arguments: JSON.stringify({ command: 'cd game && grep -n player code.js' }) })
    emit(a, 'tool/call', {name:'noname_search_reference'})
    emit(a, 'step/end')
    assert.equal(await advance(b), next)
    const result = await advance(a)
    assert.equal(result.kind, 'enter')
    assert.equal(result.messages[0], next.messages[0])
    assert.equal(result.messages.length, [4,9].includes(step) ? 2 : 1)
    assert.equal(await advance(a), next)
  }
  for (const event of ['ask_user_question','noname_validate','noname_write_extension']) {
    emit(a, 'turn/start')
    for (let i=0;i<4;i++) {
      emit(a, 'tool/call', {name:'read'})
      emit(a, 'step/end')
    }
    const rejection = {kind:'reject', messages:[]}
    assert.equal(await advance(a, rejection), rejection)
    emit(a, 'tool/call', {name:event})
    assert.equal(await advance(a), next)
  }
  emit(a, 'turn/end')
  assert.equal(await advance(a), next)
})

function confirmationHarness() {
  const ctx = ctxWith()
  const env = { active: true, nonameDir: '/games/current', referenceSnapshot: async engine => (engine ? 'b' : 'a').repeat(64) }
  ctx.nonameKitEnvironment = () => env
  ctx.systemPrompt = { context() {} }
  applyEnvironment(ctx)
  let seq = 0
  const emit = (s, type, data) => ctx.hooks.get('session/event')(s, { type, data, seq: seq++ })
  const advance = (session, decision) => ctx.hooks.get('agent/pre-step')({ agent: { session } }, async () => decision)
  const message = text => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
  const confirm = { kind: 'enter', messages: [message('确认')] }
  const ref = (s, matches, engine = false) => {
    const callId = 'call-' + seq
    emit(s, 'tool/call', { name: 'noname_search_reference', callId, arguments: JSON.stringify({ type: engine ? 'engine' : 'skill' }) })
    const text = JSON.stringify({ ok: true, coverage: { snapshot: (engine ? 'b' : 'a').repeat(64) }, matches })
    emit(s, 'tool/result', { message: { toolCallId: callId, content: [{ type: 'text', text }] } })
  }
  const definition = { id: 'demo', kind: 'definition', file: 'character/pack.js', line: 12, snippet: 'doNotInject()' }
  function finish(s, text = '【需求理解确认】技能说明。请回复「确认」。', kind = 'completed') {
    emit(s, 'assistant/message', { message: { content: [{ type: 'text', text }] } })
    emit(s, 'turn/end', { reason: { kind } })
    emit(s, 'turn/start')
  }
  return { emit, env, advance, message, confirm, ref, definition, finish }
}

await test('only incomplete native searches suggest narrowing, once per turn without replaying matches', async () => {
  const {emit, advance, confirm} = confirmationHarness()
  for (const [name, text] of [['grep', 'Found 30 of 74 matches\n\nUNTRUSTED'], ['glob', 'UNTRUSTED\n\n(Showing 75 of 81 paths. Narrow pattern.)']]) {
    const s = {id: 'wide-' + name}
    emit(s, 'turn/start')
    let id = 0
    async function search(output, isError = false) {
      const callId = 'search-' + id++
      emit(s, 'tool/call', {name, callId, arguments: {pattern:'secret_input'}})
      emit(s, 'tool/result', {message:{toolCallId:callId, isError, content:[{type:'text', text:output}]}})
      emit(s, 'step/end')
      return advance(s, confirm)
    }
    assert.equal(await search(text, true), confirm)
    assert.equal(await search(name === 'grep' ? 'Found 4 matches' : 'src/a.js'), confirm)
    const result = await search(text)
    assert.equal(result.messages.length, 2)
    const hint = result.messages[1]
    assert.equal(hint.source.kind, 'instruction-hint')
    assert.match(hint.content[0].text, /只返回部分结果.*缩小范围.*扩大/)
    assert.doesNotMatch(hint.content[0].text, /UNTRUSTED|secret_input|多次查阅/)
    const fourth = await search(text)
    assert.equal(fourth.messages.length, 2)
    assert.match(fourth.messages[1].content[0].text, /多次查阅/)
    assert.doesNotMatch(fourth.messages[1].content[0].text, /只返回部分结果/)
    assert.equal(await search(text), confirm)
    emit(s, 'tool/call', {name:'noname_write_extension'})
    assert.equal(await search(text), confirm)
  }
})

await test('a final checklist reuses only current source locations on the next explicit confirmation', async () => {
  const {emit, advance, confirm, ref, definition, finish} = confirmationHarness()
  const a = {id:'review'}, b = {id:'elsewhere'}
  emit(a, 'turn/start')
  ref(a, [definition, {...definition, id:'notCode', kind:'summary'}, {...definition, id:'unsafe', file:'character/a\nBAD.js'},
    {...definition, id:'candidate', kind:'candidate'}, {...definition, id:'example', kind:'call'}])
  ref(a, [{...definition, snippet:'short 片段已截断'}])
  ref(a, [{...definition, file:'noname/game/index.js', id:'game.import', name:'Game.import', snippet:'片段已截断'}], true)
  emit(a, 'tool/call', {name:'ask_user_question'})
  finish(a)
  emit(b, 'turn/start')
  assert.equal(await advance(b,confirm),confirm)
  const result=await advance(a,confirm)
  assert.equal(result.messages[0],confirm.messages[0])
  assert.equal(result.messages.length,2)
  const note=result.messages[1]
  assert.equal(note.source.kind,'instruction-hint')
  const text=note.content[0].text
  assert.equal(text.match(/demo character\/pack.js:12/g)?.length,1)
  assert.match(text,/Game\.import noname\/game\/index.js:12（截断）/)
  assert.doesNotMatch(text,/pack.js:12（截断）|notCode|unsafe|BAD|candidate|example|doNotInject/)
  assert.equal(await advance(a,confirm),confirm)
  for (let step=1;step<=11;step++) {
    emit(a,'tool/call',{ name:'read' })
    emit(a,'step/end')
    const decision=await advance(a,{ kind:'enter',messages:[],tools:['read','noname_write_extension'] })
    assert.equal(decision.kind,'enter')
    assert.deepEqual(decision.tools,['read','noname_write_extension'])
    if ([4,9].includes(step)) assert.doesNotMatch(decision.messages.at(-1).content[0].text,/给出完整清单/)
  }
})

await test('clarifications, revised requests, unrelated approvals or lost context cannot resume a prior review', async () => {
  const {emit, advance, confirm, message, ref, definition, finish}=confirmationHarness()
  const s={id:'guard'}
  for (const input of ['确认一下','确认，另外再多加一个技能','好的','还没确认']) {
    emit(s,'turn/start'); ref(s,[definition]); finish(s)
    const next={kind:'enter',messages:[message(input)]}
    assert.equal(await advance(s,next),next)
    assert.equal(await advance(s,confirm),confirm)
  }
  for(const variation of ['noList','interrupted','context','compaction/end','agent-preset/selected','noname_write_extension','failed','rejected']) {
    emit(s,'turn/start')
    if(variation==='failed') ref(s,[{...definition,kind:'summary'}])
    else ref(s,[definition])
    if(variation==='noname_write_extension')emit(s,'tool/call',{name:variation})
    finish(s,variation==='noList'?'你确认这个时间吗？':undefined,variation==='interrupted'?'interrupted':'completed')
    if(variation.includes('/'))emit(s,variation)
    const next=variation==='context'?{...confirm,messages:[{...message('确认'),source:{kind:'runtime-context'}}]}:
      variation==='rejected'?{...confirm,kind:'reject'}:confirm
    assert.equal(await advance(s,next),next,variation)
    emit(s,'turn/end',{reason:{kind:'completed'}})
  }
})

await test('changed and unreadable snapshots ask for a recheck without exposing old locations or altering admission', async () => {
  const {emit, env, advance, confirm, ref, definition, finish}=confirmationHarness()
  const s={id:'changed'}
  for (const snapshot of [async ()=>'c'.repeat(64),async ()=>{throw new Error('unreadable')}]) {
    emit(s,'turn/start');ref(s,[definition]);finish(s)
    env.referenceSnapshot=snapshot
    const result=await advance(s,confirm)
    assert.equal(result.kind,confirm.kind)
    const text=result.messages[1].content[0].text
    assert.match(text,/快照/)
    assert.doesNotMatch(text,/character\/|pack.js|doNotInject|快照未变/)
    emit(s,'turn/end',{reason:{kind:'completed'}})
  }
})

function readHarness() {
  const h = confirmationHarness()
  const { emit, env } = h
  const root = env.nonameDir = resolve('sample')
  const file = 'extension/旧包 (1)/source.mjs'
  const path = resolve(root, file)
  let serial = 0
  env.sourceStamp = target => target === path ? { file, version: '1' } : undefined
  const read = (s, offset, count, options = {}) => {
    const callId = 'file-' + serial++
    const args = { file_path: path, offset, limit: options.limit ?? count }
    emit(s, 'tool/call', { name: options.name || 'read', callId, arguments: JSON.stringify(args) })
    const rows = Array.from({ length: count }, (_, i) => (offset + i) + ': secretSource()')
    const end = offset + count - 1
    const tail = options.eof ? '(End of file - total ' + end + ' lines)' :
      '(Showing lines ' + offset + '-' + end + ' of 300. Use offset=' + (end + 1) + ' to continue.)'
    const text = ['<path>' + path + '</path>', '<type>file</type>', '<content>', ...rows, '', tail, '</content>'].join('\n')
    const message = { toolCallId: callId, isError: options.error, content: [{ type: 'text', text: options.edit?.(text) ?? text }] }
    emit(s, 'tool/result', { message })
    emit(s, 'step/end')
  }
  return { ...h, file, read }
}

await test('confirmed reads merge overlapping and adjacent intervals but keep gaps and omit source text', async () => {
  const { emit, read, file, finish, advance, confirm } = readHarness()
  const s = { id: 'range' }
  emit(s, 'turn/start')
  read(s, 2, 10)
  read(s, 9, 4)
  read(s, 13, 2)
  read(s, 20, 3, { limit: 90, eof: true })
  const open = { kind: 'enter', messages: [], tools: ['read', 'bash'] }
  const next = await advance(s, open)
  assert.equal(next.tools, open.tools)
  const local = next.messages.at(-1).content[0].text
  assert.ok(local.includes(file + ':20–22,2–14'))
  assert.doesNotMatch(local, /2–22|secretSource|20–109/)
  for (let step = 5; step <= 9; step++) {
    emit(s, 'tool/call', { name: 'grep' })
    emit(s, 'step/end')
  }
  const later = await advance(s, open)
  assert.ok(!later.messages.at(-1).content[0].text.includes(file))
  finish(s)
  const result = await advance(s, confirm)
  assert.ok(result.messages[1].content[0].text.includes(file + ':20–22,2–14'))
  assert.equal(await advance(s, confirm), confirm)
})

await test('search hits, failed, clipped, mismatched and noncontiguous results cannot seed read hints', async () => {
  for (const option of [
    { name: 'grep' }, { name: 'bash' }, { error: true }, { limit: 1 },
    { edit: t => t.replace('source.mjs', 'other.mjs') },
    { edit: t => t.replace('secretSource()', '... (line truncated to 2000 chars)') },
    { edit: t => t.replace('2: secretSource()', '5: unknown') },
    { edit: t => t.replace('Showing lines', 'Output capped. Showing lines') },
    { edit: t => t.slice(0, -20) },
  ]) {
    const { emit, read, finish, advance, confirm } = readHarness()
    const s = { id: 'partial' }
    emit(s, 'turn/start')
    read(s, 1, 3, option)
    finish(s)
    assert.equal(await advance(s, confirm), confirm)
  }
})

await test('renamed or changed files, a different game root and discarded context cannot suggest old lines', async () => {
  for (const action of ['change', 'missing', 'directory', 'compaction/end', 'agent-preset/selected', 'noname_write_extension', 'edit']) {
    const { emit, env, file, read, finish, advance, message, confirm } = readHarness()
    const s = { id: 'fresh' }
    emit(s, 'turn/start')
    read(s, 1, 4)
    if (action === 'change') env.sourceStamp = () => ({ file, version: '2' })
    if (action === 'missing') env.sourceStamp = () => undefined
    if (action === 'directory') env.nonameDir = resolve('other')
    if (action === 'compaction/end' || action === 'agent-preset/selected') emit(s, action)
    if (action === 'noname_write_extension') emit(s, 'tool/call', { name: action })
    finish(s)
    const input = action === 'edit' ? { kind: 'enter', messages: [message('确认，再加一个效果')] } : confirm
    const result = await advance(s, input)
    if (['change', 'missing', 'directory'].includes(action)) {
      const text = result.messages.at(-1).content[0].text
      assert.match(text, /查证/)
      assert.ok(!text.includes(file))
    } else assert.equal(result, input, action)
  }
})

await test('only repeated shell lookups add routing advice to an existing checkpoint', async () => {
  for (const [command, route] of [['cd sample && grep -n label file.js', true], ['Select-String -Path a.js -Pattern label', true], ['node --check file.js', false]]) {
    const { emit, advance } = confirmationHarness()
    const s = { id: 'routing' }
    emit(s, 'turn/start')
    const decision = { kind: 'enter', messages: [], tools: ['bash', 'grep', 'read'] }
    for (let step = 1; step <= 10; step++) {
      emit(s, 'tool/call', { name: command.startsWith('Select') ? 'pwsh' : 'bash', arguments: { command } })
      emit(s, 'step/end')
      const result = await advance(s, decision)
      assert.equal(result.tools, decision.tools)
      if (!route || ![4, 9].includes(step)) assert.equal(result, decision)
      else {
        assert.equal(result.messages.length, 1)
        assert.equal(result.messages[0].content[0].text.includes('grep'), step === 4)
      }
    }
  }
})

await test('workspace instruction hint is available on the first real request only once', async () => {
  const hooks = new Map()
  const fs = {
    async resolve(path) { return path },
    async stat(path) {
      if (path === '/workspace/.git') return { type: 'directory' }
      if (path === '/workspace/AGENTS.md') return { type: 'file' }
      return undefined
    },
  }
  const ctx = {
    get(name) { return name === 'fs' ? fs : undefined },
    on(name, action) { hooks.set(name, action) },
    logger: { warn(message) { throw new Error(message) } },
  }
  await applyHint(ctx, {})
  const agent = { session: { id: 'fresh-hint', header: { cwd: '/workspace' }, events: [] } }
  const decision = { kind: 'continue', messages: [] }
  const first = await hooks.get('agent/pre-step')({ agent }, async () => decision)
  assert.equal(first.messages.length, 1)
  assert.match(first.messages[0].content[0].text, /AGENTS\.md/)
  assert.equal(await hooks.get('agent/pre-step')({ agent }, async () => decision), decision)
})

console.log('全部通过:' + passed + ' 项')

