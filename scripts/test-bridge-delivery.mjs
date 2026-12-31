import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { createBridgeSession, kernelRuntimeStatus } from '../src/online.js'
import { CarrierRuntime } from '../online-kernel/keepalive/carrier-runtime.js'
import { workshopHandler } from './fixtures/workshop-handler.mjs'

const source = readFileSync(new URL('../online-kernel/src/bridge.js', import.meta.url), 'utf8')
const cfg = { baseUrl: 'http://127.0.0.1:34567/noname-kit-api', token: 'bridge-test' }
const server = () => createBridgeSession({ token: cfg.token })
const flush = () => new Promise(resolve => setImmediate(resolve))
let count = 0, now = Date.now()
async function check(name, fn) {
  await fn()
  count++
  console.log('  ✓ ' + name)
}

async function submit(bridge, action, args = {}) {
  const handler = workshopHandler({ active: true, bridge, nonameDir: '', webCtx: { webServer: { port: 34567 } } })
  const req = {
    url: '/noname-kit-api/online/command', method: 'POST',
    headers: { host: '127.0.0.1:34567', origin: 'http://127.0.0.1:34567', 'content-type': 'application/json' },
    socket: { remoteAddress: '127.0.0.1', localPort: 34567 },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ action, args })) }
  }
  let status, body
  await handler(req, { writeHead(n) { status = n }, end(value) { body = JSON.parse(value) } })
  assert.equal(body.ok, status === 200, JSON.stringify(body))
  return status
}

// Keep both ends of the bridge, replacing only the clock, network and game.
async function windowBridge(bridge, { dispatch, pendingCommands = [], binding = cfg, keepaliveRuntime } = {}) {
  let tick
  const executed = [], seen = []
  const nnk = { modules: { config: { get() {} } }, state: { bootStage: 'ready' }, networkProfile: { bridge: binding }, keepaliveRuntime }
  const io = { executed, seen, omitReceipts: false, drop: false }
  const fetch = async (url, options) => {
    if (!options.body) return { ok: true, json: async () => ({ ...cfg }) }
    const payload = JSON.parse(options.body)
    if (io.omitReceipts) payload.delivery.receipts = []
    const body = bridge.poll(payload)
    seen.push(...body.commands)
    if (io.drop) { io.drop = false; throw Error('response lost after polling') }
    return { ok: true, json: async () => JSON.parse(JSON.stringify(body)) }
  }
  runInNewContext(source, {
    window: { __nnk__: nnk, addEventListener() {} }, location: { origin: 'http://localhost:8089' },
    Date, crypto: webcrypto, fetch, URL, AbortController, setTimeout, clearTimeout,
    setInterval: fn => { tick = fn; return 1 }, clearInterval() {}, console: { log() {}, warn() {}, error() {} }
  })
  const kernel = nnk.modules.bridge
  await kernel.init({ pendingCommands, dispatch: cmd => { executed.push(cmd); return dispatch?.(cmd) } })
  await flush()
  io.step = async (ms = 700) => { now += ms; await tick(); await flush(); assert.equal(kernel.snapshot().polling, false) }
  io.kernel = kernel
  return io
}

const originalNow = Date.now
try {
  Date.now = () => now
  await check('Delayed heartbeats retain the lobby and block new commands until the game responds', async () => {
    const s = server(), w = await windowBridge(s)
    w.kernel.setPhase('waiting', { roomCode: 'ABC234' })
    await w.step()
    assert.equal(s.snapshot().health, 'healthy')
    now += 3300
    assert.equal(kernelRuntimeStatus({}, s.snapshot()), 'delayed')
    assert.equal(s.snapshot().state.roomCode, 'ABC234')
    assert.equal(await submit(s, 'create_room'), 409)
    await w.step()
    assert.equal(s.snapshot().health, 'healthy')
    assert.equal(await submit(s, 'join_room', { code: 'ABC234' }), 200)
    now += 10000
    assert.equal(s.snapshot().health, 'offline')
    now += 35000
    assert.equal(s.snapshot().state, null)
    await w.step()
    assert.equal(w.executed.length, 0)
    assert.equal(s.snapshot().delivery.last.status, 'expired')
  })
  await check('Dropped response and dropped receipts cause retries but only one dispatch', async () => {
    const s = server(), w = await windowBridge(s)
    assert.equal(await submit(s, 'create_room'), 200)
    assert.equal(await submit(s, 'create_room'), 409)
    w.drop = true
    await w.step()
    assert.equal(w.executed.length, 0)
    await w.step(1400)
    w.omitReceipts = true
    await w.step(1400)
    assert.equal(w.seen.length, 3)
    assert.equal(new Set(w.seen.map(c => c.delivery.key)).size, 1)
    assert.equal(w.executed.length, 1)
    w.omitReceipts = false
    await w.step()
    assert.equal(s.snapshot().delivery.last.status, 'done')
    assert.equal(s.snapshot().pending, 0)
  })
  await check('A received command waits for a real outcome and does not run twice after failure', async () => {
    let reject
    const s = server(), w = await windowBridge(s, { dispatch: () => new Promise((_, no) => { reject = no }) })
    await submit(s, 'join_room')
    await w.step(); await w.step()
    assert.equal(s.snapshot().delivery.last.status, 'received')
    await w.step(17000)
    assert.equal(w.seen.length, 1)
    reject(Error('failure')); await flush(); await w.step()
    assert.equal(s.snapshot().delivery.last.status, 'failed')
    assert.equal(w.executed.length, 1)
  })
  await check('A normal page hands off only its original operation to the bound carrier', async () => {
    const s = server(), game = await windowBridge(s)
    await submit(s, 'create_room')
    game.drop = true
    await game.step()
    const pendingCommands = game.seen
    const carrier = await windowBridge(s, { pendingCommands })
    await carrier.step()
    assert.equal(carrier.executed.length, 1)
    assert.equal(s.snapshot().delivery.last.status, 'done')
    const changed = await windowBridge(server(), { pendingCommands, binding: { ...cfg, token: 'other' } })
    assert.equal(changed.executed.length, 0)
  })
  await check('The first load after an invite survives a phase update in the same room', async () => {
    const s = server(), runtime = { carrierSessionId: 'host', partyEpoch: 1, manifestScope: CarrierRuntime.prototype.manifestScope }
    const w = await windowBridge(s, { keepaliveRuntime: runtime })
    w.kernel.setPhase('invite_ready', { lobbyOpen: true })
    await w.step()
    assert.equal(await submit(s, 'restart_room'), 200)
    w.kernel.setPhase('room_open', { lobbyOpen: true, transferScope: runtime.manifestScope() })
    await w.step(); await w.step()
    assert.equal(s.snapshot().delivery.last.status, 'done')
    assert.equal(w.executed.length, 1)
  })
  await check('Unacknowledged actions cannot cross pages, rooms or their retry limit', async () => {
    const s = server(), a = await windowBridge(s)
    await submit(s, 'create_room')
    const w = await windowBridge(s)
    assert.equal(s.snapshot().delivery.last.status, 'retired')
    assert.equal(a.executed.length + w.executed.length, 0)
    await submit(s, 'restart_room')
    w.kernel.setPhase('waiting', { transferScope: { carrierSessionId: 'active', partyEpoch: 1 } })
    await w.step()
    assert.equal(w.executed.length, 0)
    await submit(s, 'restart_room')
    for (let i = 0; i < 9; i++) { w.drop = true; await w.step(1400) }
    assert.equal(w.seen.length, 5)
    assert.equal(s.snapshot().delivery.last.status, 'unconfirmed')
    assert.equal(s.snapshot().pending, 0)
  })
  await check('Already queued commands expire or retire before entering another room', async () => {
    for (const expire of [false, true]) {
      let release
      const s = server(), w = await windowBridge(s, { dispatch: () => new Promise(ok => { release = ok }) })
      await submit(s, 'set_mode', { mode: 'single' })
      await submit(s, 'restart_room')
      await w.step()
      assert.equal(w.kernel.snapshot().commandPending, 1)
      if (expire) now += 11000
      else w.kernel.setPhase('idle', { transferScope: { carrierSessionId: 'another', partyEpoch: 2 } })
      release()
      await flush(); await w.step()
      assert.equal(w.executed.length, 1)
      assert.equal(s.snapshot().pending, 0)
    }
  })
  await check('Seat retry and full-round retry reach the correct carrier handlers through the real HTTP route', async () => {
    const received = [], target = { peerId: 'p', operationId: 'op', seatAttempt: 'seat' }
    const runtime = {
      assertSessionOpen() {}, autoTransferEnabled: () => true,
      retryRound: () => received.push('round'), coordinator: { retryPeer: args => received.push(args) }
    }
    const s = server(), w = await windowBridge(s, { dispatch: cmd => CarrierRuntime.prototype.dispatch.call(runtime, cmd, {}) })
    assert.equal(await submit(s, 'retry_peer', { peerId: 'p' }), 400)
    assert.equal(await submit(s, 'retry_round', target), 400)
    assert.equal(await submit(s, 'retry_peer', target), 200)
    assert.equal(await submit(s, 'retry_peer', target), 409)
    assert.equal(await submit(s, 'retry_peer', { ...target, peerId: 'second' }), 200)
    await w.step(); await w.step()
    assert.equal(await submit(s, 'retry_round'), 200)
    await w.step(); await w.step()
    assert.deepEqual(received, [target, { ...target, peerId: 'second' }, 'round'])
  })
  await check('Older kernels receive legacy commands once and cannot replay them after going offline', () => {
    const s = server()
    s.poll({})
    s.pushCommand('set_mode')
    assert.equal(s.poll({}).commands.length, 1)
    assert.equal(s.poll({}).commands.length, 0)
    s.pushCommand('join_room')
    now += 45000
    assert.equal(s.poll({}).commands.length, 0)
  })
} finally { Date.now = originalNow }
console.log('全部通过: ' + count + ' 项')
