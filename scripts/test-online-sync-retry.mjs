#!/usr/bin/env node
// Public host API, in-memory heartbeats and a fixed clock. No game, network,
// kernel install, filesystem fixture, ACL change or source rewriting is used.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createBridgeSession } from '../src/online.js'

const RETRY = 60_000
const START = 1_800_000_000_000
const wanted = { identity: { name: 'fixture-user', avatar: 'fixture-avatar' }, mqttUrl: 'wss://fixture.invalid/mqtt' }
const empty = { onlineName: '', onlineAvatar: '', mqttUrl: '' }
const matched = { onlineName: wanted.identity.name, onlineAvatar: wanted.identity.avatar, mqttUrl: wanted.mqttUrl }
const heartbeat = (cfg = empty, events = [], commandCapacity = 64) => ({ kernel: { version: 'fixture', build: 'fixture', stage: 'ready', role: '' }, state: {}, cfg, events, commandCapacity })
const make = (source = () => wanted) => createBridgeSession({ token: 'memory-fixture', syncSource: source })
const actions = commands => commands.map(command => command.action)
// bridge.js emit(type, data) wraps every error as {seq, type, data, ts}.
const avatarError = (seq = 1, ts = now) => ({ seq, type: 'error', data: { message: '头像武将「fixture-avatar」本机没有(扩展未装或未启用)' }, ts })
let now = START, passed = 0
const realNow = Date.now, realFetch = globalThis.fetch
Date.now = () => now
globalThis.fetch = () => { throw Error('Network is forbidden in this test') }
function test(name, run) {
  now = START
  run()
  passed++
  console.log('  ✓ ' + name)
}
try {
  test('cfg convergence resets both mismatch cycles, including a new empty copy', () => {
    const bridge = make()
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_identity', 'set_config'])
    assert.equal(bridge.poll(heartbeat(matched)).commands.length, 0)
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_identity', 'set_config'])
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('identity and mqtt convergence are independent', () => {
    const bridge = make()
    bridge.poll(heartbeat())
    bridge.poll(heartbeat({ ...empty, onlineName: matched.onlineName, onlineAvatar: matched.onlineAvatar }))
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_identity'])
    bridge.poll(heartbeat({ ...empty, mqttUrl: matched.mqttUrl }))
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_config'])
  })
  test('unconfirmed delivery is quiet between polls and retries at the bounded deadline', () => {
    const bridge = make()
    const first = bridge.poll(heartbeat()).commands
    for (let i = 1; i <= 85; i++) {
      now = START + i * 700
      assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    }
    now = START + RETRY
    const retry = bridge.poll(heartbeat()).commands
    assert.deepEqual(actions(retry), ['set_identity', 'set_config'])
    assert.ok(retry[0].id > first[1].id)
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    now += RETRY
    assert.equal(bridge.poll(heartbeat()).commands.length, 2)
  })
  test('queued commands are not duplicated during backpressure', () => {
    const bridge = make()
    for (let i = 0; i < 50; i++) {
      now += 700
      assert.equal(bridge.poll(heartbeat(empty, [], 0)).commands.length, 0)
      assert.equal(bridge.snapshot().pending, 2)
    }
    assert.deepEqual(bridge.poll(heartbeat()).commands.map(command => command.id), [1, 2])
    assert.equal(bridge.snapshot().pending, 0)
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('expired zero-capacity queue is replenished on the capacity recovery poll', () => {
    const bridge = make()
    bridge.poll(heartbeat(empty, [], 0))
    now += RETRY + 1
    const commands = bridge.poll(heartbeat()).commands
    assert.deepEqual(actions(commands), ['set_identity', 'set_config'])
    assert.deepEqual(commands.map(command => command.id), [3, 4])
    assert.equal(bridge.snapshot().pending, 0)
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('TTL expiry while still blocked keeps only one pending command per field', () => {
    const bridge = make()
    for (let i = 0; i < 4; i++) {
      assert.equal(bridge.poll(heartbeat(empty, [], 0)).commands.length, 0)
      assert.equal(bridge.snapshot().pending, 2)
      now += RETRY + 1
    }
    assert.equal(bridge.poll(heartbeat()).commands.length, 2)
  })
  test('application timeout starts on delivery, not on initial queue admission', () => {
    const bridge = make()
    bridge.poll(heartbeat(empty, [], 0))
    now += RETRY - 1
    assert.deepEqual(bridge.poll(heartbeat()).commands.map(command => command.id), [1, 2])
    now += 2
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    now += RETRY - 2
    assert.equal(bridge.poll(heartbeat()).commands.length, 2)
  })
  test('partial capacity tracks each command delivery separately', () => {
    const bridge = make()
    assert.deepEqual(actions(bridge.poll(heartbeat(empty, [], 1)).commands), ['set_identity'])
    now += 1000
    assert.deepEqual(actions(bridge.poll(heartbeat(empty, [], 1)).commands), ['set_config'])
    now = START + RETRY
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_identity'])
    now += 1000
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_config'])
  })
  test('cfg convergence cancels undelivered automatic commands, not manual commands', () => {
    const bridge = make()
    const manual = bridge.pushCommand('cancel')
    bridge.poll(heartbeat(empty, [], 0))
    assert.equal(bridge.snapshot().pending, 3)
    assert.deepEqual(bridge.poll(heartbeat(matched)).commands, [manual])
    now += RETRY * 2
    assert.equal(bridge.poll(heartbeat(matched)).commands.length, 0)
  })
  test('changed desired values replace unsent commands rather than sending stale values', () => {
    let source = structuredClone(wanted)
    const bridge = make(() => source)
    bridge.poll(heartbeat(empty, [], 0))
    source = { identity: { name: 'other', avatar: '' }, mqttUrl: 'wss://other.invalid/mqtt' }
    const commands = bridge.poll(heartbeat()).commands
    assert.deepEqual(commands.map(command => command.args), [{ name: 'other', avatar: '' }, { key: 'mqttUrl', value: source.mqttUrl }])
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('cleared mqtt desired value cancels unsent override and keeps per-copy config', () => {
    let source = { mqttUrl: wanted.mqttUrl }
    const bridge = make(() => source)
    bridge.poll(heartbeat(empty, [], 0))
    source = { mqttUrl: '' }
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    assert.equal(bridge.snapshot().pending, 0)
    now += RETRY * 2
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('removing desired identity cancels only its unsent automatic command', () => {
    let source = wanted
    const bridge = make(() => source)
    bridge.poll(heartbeat(empty, [], 0))
    source = { mqttUrl: wanted.mqttUrl }
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_config'])
  })
  test('real nested avatar rejection waits a full cooldown then retries from poll alone', () => {
    const bridge = make(() => ({ identity: wanted.identity }))
    assert.equal(bridge.poll(heartbeat()).commands.length, 1)
    now += 2500
    const error = avatarError()
    assert.equal(Object.hasOwn(error, 'message'), false)
    assert.equal(bridge.poll(heartbeat(empty, [error])).commands.length, 0)
    now += RETRY - 1
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    now++
    assert.deepEqual(actions(bridge.poll(heartbeat()).commands), ['set_identity'])
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    assert.equal(bridge.snapshot().events[0].data.message, error.data.message)
  })
  test('replayed rejection events do not postpone the poll cooldown indefinitely', () => {
    const bridge = make(() => ({ identity: wanted.identity }))
    bridge.poll(heartbeat())
    now += 1000
    const error = avatarError()
    bridge.poll(heartbeat(empty, [error]))
    now += RETRY - 1
    assert.equal(bridge.poll(heartbeat(empty, [error])).commands.length, 0)
    now++
    assert.equal(bridge.poll(heartbeat(empty, [error])).commands.length, 1)
    now++
    assert.equal(bridge.poll(heartbeat(empty, [error])).commands.length, 0)
  })
  test('repeated distinct errors for one rejected attempt do not extend its cooldown', () => {
    const bridge = make(() => ({ identity: wanted.identity }))
    bridge.poll(heartbeat())
    now += 1000
    bridge.poll(heartbeat(empty, [avatarError(1)]))
    now += 50_000
    bridge.poll(heartbeat(empty, [avatarError(2)]))
    now = START + 61_000
    assert.equal(bridge.poll(heartbeat()).commands.length, 1)
  })
  test('cfg confirmation during rejection cooldown ends the cycle immediately', () => {
    const bridge = make(() => ({ identity: wanted.identity }))
    bridge.poll(heartbeat())
    bridge.poll(heartbeat(empty, [avatarError()]))
    assert.equal(bridge.poll(heartbeat(matched)).commands.length, 0)
    now++
    assert.equal(bridge.poll(heartbeat()).commands.length, 1)
  })
  test('a new identity bypasses an old identity rejection cooldown', () => {
    let identity = wanted.identity
    const bridge = make(() => ({ identity }))
    bridge.poll(heartbeat())
    bridge.poll(heartbeat(empty, [avatarError()]))
    identity = { name: 'available', avatar: '' }
    const commands = bridge.poll(heartbeat()).commands
    assert.deepEqual(commands.map(command => command.args), [identity])
  })
  test('top-level message remains compatible without replacing the real event contract', () => {
    const bridge = make(() => ({ identity: wanted.identity }))
    bridge.poll(heartbeat())
    now += 5000
    bridge.poll(heartbeat(empty, [{ type: 'error', message: '头像武将', seq: 1, ts: now }]))
    now = START + RETRY
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    now += 5000
    assert.equal(bridge.poll(heartbeat()).commands.length, 1)
  })
  test('old timestamp or unrelated errors cannot postpone the application deadline', () => {
    for (const error of [avatarError(1, START - 1), { type: 'error', data: { message: 'unrelated' }, ts: START + 5000 }]) {
      now = START
      const bridge = make(() => ({ identity: wanted.identity }))
      bridge.poll(heartbeat())
      now += 5000
      bridge.poll(heartbeat(empty, [error]))
      now = START + RETRY
      assert.equal(bridge.poll(heartbeat()).commands.length, 1)
    }
  })
  test('missing cfg is not confirmation and cannot manufacture a sync command', () => {
    const bridge = make()
    assert.equal(bridge.poll({ kernel: {}, events: [] }).commands.length, 0)
    bridge.poll(heartbeat())
    now += RETRY
    assert.equal(bridge.poll({ kernel: {}, events: [] }).commands.length, 0)
    assert.equal(bridge.poll(heartbeat()).commands.length, 2)
  })
  test('manual queue preserves FIFO, TTL and at-most-once delivery without auto-retry', () => {
    const bridge = createBridgeSession({ token: 'memory-fixture' })
    const first = bridge.pushCommand('cancel')
    const stale = bridge.pushCommand('invite_refresh')
    stale.createdAt = now - RETRY - 1
    const last = bridge.pushCommand('manifest_recheck')
    assert.deepEqual(bridge.poll(heartbeat(empty, [], 1)).commands, [first])
    assert.deepEqual(bridge.poll(heartbeat()).commands, [last])
    now += RETRY * 2
    assert.equal(bridge.poll(heartbeat()).commands.length, 0)
  })
  test('invalid capacity retains one bounded sync queue until valid capacity returns', () => {
    const bridge = make()
    for (const capacity of [-1, 65, NaN, '64', 0.5]) {
      assert.equal(bridge.poll(heartbeat(empty, [], capacity)).commands.length, 0)
      assert.equal(bridge.snapshot().pending, 2)
    }
    assert.equal(bridge.poll(heartbeat()).commands.length, 2)
  })
  test('missing or throwing sync source does not break ordinary heartbeat delivery', () => {
    for (const source of [undefined, () => { throw Error('fixture') }]) {
      const bridge = createBridgeSession({ token: 'memory-fixture', syncSource: source })
      const manual = bridge.pushCommand('cancel')
      assert.deepEqual(bridge.poll(heartbeat()).commands, [manual])
      assert.equal(bridge.poll(heartbeat()).commands.length, 0)
    }
  })
  // Exercise the real kernel public emitter and heartbeat serializer, with local
  // in-memory fetch/timer stand-ins. There are no sockets or timer handles.
  now = START
  const nnk = { modules: { config: { get: () => '', defaults: {} } }, state: { bootStage: 'ready' } }
  let posted
  runInNewContext(readFileSync(new URL('../online-kernel/src/bridge.js', import.meta.url), 'utf8'), {
    window: { __nnk__: nnk, addEventListener() {} }, location: { origin: 'http://fixture.invalid' },
    URL, AbortController, Promise, Date, console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    fetch: async (_url, options) => options.method === 'POST'
      ? (posted = JSON.parse(options.body), { ok: true, json: async () => ({ commands: [] }) })
      : { ok: true, json: async () => ({ baseUrl: 'http://127.0.0.1:1', token: 'memory-fixture' }) },
  })
  try {
    nnk.modules.bridge.emit('error', { message: avatarError().data.message })
    await nnk.modules.bridge.init()
    for (let i = 0; i < 50 && nnk.modules.bridge.snapshot().polling; i++) await Promise.resolve()
    assert.equal(nnk.modules.bridge.snapshot().polling, false)
    test('real kernel emitter/serializer nested error drives the host retry lifecycle', () => {
      assert.equal(posted.events.length, 1)
      const error = posted.events[0]
      assert.deepEqual(Object.keys(error).sort(), ['data', 'seq', 'ts', 'type'])
      assert.equal(error.type, 'error')
      const bridge = make(() => ({ identity: wanted.identity }))
      bridge.poll(heartbeat())
      now += 2000
      assert.equal(bridge.poll(heartbeat(empty, [error])).commands.length, 0)
      now = START + RETRY
      assert.equal(bridge.poll(heartbeat()).commands.length, 0)
      now += 2000
      assert.equal(bridge.poll(heartbeat()).commands.length, 1)
    })
  } finally { nnk.modules.bridge.stop('fixture complete') }
  console.log('\n全部通过: ' + passed + ' 项\n失败: 0 项')
} finally {
  Date.now = realNow
  globalThis.fetch = realFetch
}
