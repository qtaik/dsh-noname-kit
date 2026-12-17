// 仅监听随机回环端口。使用实际内核序列化、HTTP 大小限制和工坊事件窗口。
import assert from 'node:assert/strict'
import { randomUUID, webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setTimeout as delay } from 'node:timers/promises'
import { createHeartbeatListener } from '../src/heartbeat.js'
import { createBridgeSession } from '../src/online.js'

const source = readFileSync(new URL('../online-kernel/src/bridge.js', import.meta.url), 'utf8')
const limit = 1_048_576
let passed = 0
async function check(name, run) {
  const token = randomUUID(), server = createBridgeSession({ token })
  const listener = createHeartbeatListener(server, 0)
  const nnk = { modules: { config: { get() {} } }, state: { bootStage: 'ready' } }
  let tick
  const io = { offline: false, loseResponse: false, posts: [], commands: [], server, nnk }
  try {
    const cfg = { baseUrl: 'http://127.0.0.1:' + await listener.ensure() + '/noname-kit-api', token }
    runInNewContext(source, {
      window: { __nnk__: nnk, addEventListener() {} }, location: { origin: 'http://localhost:8089' },
      crypto: webcrypto, URL, AbortController, TextEncoder, setTimeout, clearTimeout,
      setInterval(fn) { tick = fn; return 1 }, clearInterval() {}, console: { log() {}, warn() {} },
      async fetch(url, options) {
        if (!options.body) return { ok: true, json: async () => cfg }
        if (io.offline) throw Error('disconnected')
        const response = await fetch(url, options)
        io.posts.push({ status: response.status, bytes: Buffer.byteLength(options.body), ...JSON.parse(options.body) })
        if (io.loseResponse) {
          io.loseResponse = false
          await response.text()
          throw Error('response dropped')
        }
        return response
      },
    })
    const kernel = io.kernel = nnk.modules.bridge
    const idle = async () => {
      for (let i = 0; i < 600 && kernel.snapshot().polling; i++) await delay(5)
      assert.equal(kernel.snapshot().polling, false)
    }
    io.step = async () => { await tick(); await idle() }
    await kernel.init({ dispatch: cmd => io.commands.push(cmd.action) })
    await idle()
    assert.equal(io.posts.shift().status, 200)
    await run(io)
    assert.ok(io.posts.length > 0 && io.posts.every(p => p.status === 200 && p.bytes <= limit))
    passed++
    console.log('  ✓ ' + name)
  } finally {
    nnk.modules.bridge?.stop()
    listener.close()
  }
}

await check('短暂离线后按字节拆分，丢应答只重试未确认的前缀', async io => {
  io.offline = true
  for (let i = 1; i <= 80; i++) {
    io.kernel.emit('info', { message: '中文😀"'.repeat(1800), i })
    if (i % 20 === 0) await io.step()
  }
  io.offline = false
  io.kernel.emit('invite_ready', { id: 1, code: 'last' })
  io.loseResponse = true
  await io.step()
  assert.equal(io.kernel.snapshot().backlog, 81)
  io.kernel.emit('info', { message: 'arrived after failure' })
  await io.step()
  const [first, retry] = io.posts
  assert.ok(first.events.length > 0 && first.events.length < 80)
  assert.deepEqual(retry.events, first.events)
  assert.equal(io.kernel.snapshot().backlog, 82 - first.events.length)
  await io.step()
  assert.equal(io.kernel.snapshot().backlog, 0)
  const confirmed = io.posts.slice(1).flatMap(p => p.events)
  assert.deepEqual(confirmed.map(e => e.seq), Array.from({ length: 82 }, (_, i) => i + 1))
  assert.equal(confirmed[80].data.code, 'last')
  assert.equal(io.server.snapshot().health, 'healthy')
})

await check('接收端应答丢失不会重复记账，另一个窗口仍能从相同序号开始', async io => {
  io.kernel.emit('error', { message: 'test' })
  io.loseResponse = true
  await io.step(); await io.step()
  assert.equal(io.server.snapshot().events.length, 1)
  const events = io.posts[0].events
  io.server.poll({ delivery: { client: randomUUID() }, events })
  assert.equal(io.server.snapshot().events.length, 2)
})

await check('单条超限或无法序列化的消息不会堵塞下一条或阻止指令', async io => {
  const cycle = {}; cycle.self = cycle
  io.kernel.emit('info', cycle)
  io.kernel.emit('info', { message: '中'.repeat(400000) })
  io.kernel.emit('info', { message: 'still here' })
  io.server.pushCommand('cancel', {})
  await io.step(); await io.step()
  assert.deepEqual(io.commands, ['cancel'])
  const messages = io.server.snapshot().events.map(e => e.data.message)
  assert.ok(messages.includes('still here'))
  assert.equal(messages.filter(m => m.includes('已跳过')).length, 1)
  assert.equal(io.kernel.snapshot().backlog, 0)
})

await check('积压有界，待应答邀请码和最新成员名单不被大量普通动态挤掉', async io => {
  const invite = { id: 7, status: 'pending', at: Date.now() }
  io.nnk.state.host = { active: true, invites: [{ id: 6, status: 'used' }] }
  io.kernel.setPhase('invite_ready', { invites: [invite] })
  io.kernel.emit('invite_ready', { id: 7, code: 'kept' })
  io.offline = true
  for (let i = 0; i < 5; i++) {
    io.kernel.emit('room_members', { revision: i })
    for (let n = 0; n < 100; n++) io.kernel.emit('info', { message: String(n) })
    await io.step()
    assert.ok(io.kernel.snapshot().backlog <= 256)
  }
  io.offline = false
  await io.step()
  assert.equal(io.posts[0].events.filter(e => e.type === 'room_members').length, 1)
  assert.equal(io.posts[0].events.find(e => e.type === 'room_members').data.revision, 4)
  const visible = () => io.server.snapshot().events
  assert.equal(visible().length, 50)
  assert.equal(visible().find(e => e.type === 'invite_ready').data.code, 'kept')
  invite.status = 'dead'
  io.kernel.emit('info', { message: 'next' })
  await io.step()
  assert.ok(!visible().some(e => e.type === 'invite_ready'))
})

await check('回执只为当前加入操作保留', async io => {
  io.kernel.setPhase('joining', { answerId: 'current' })
  for (const answerId of ['previous', 'current']) io.kernel.emit('answer_ready', { answerId, code: answerId })
  for (let n = 0; n < 90; n++) io.kernel.emit('info', { message: String(n) })
  await io.step()
  const visible = () => io.server.snapshot().events.filter(e => e.type === 'answer_ready').map(e => e.data.code)
  assert.deepEqual(visible(), ['current'])
  io.kernel.setPhase('joining', { answerId: null })
  await io.step()
  assert.deepEqual(visible(), [])
})

await check('超大诊断只省略诊断，无法上报完整房间时暂停取指令，恢复后再投递', async io => {
  const blob = 'x'.repeat(limit)
  io.kernel.setPhase('room_open', { keepaliveDiagnostics: { blob }, roomCode: 'ABC234' })
  await io.step()
  assert.equal(io.server.snapshot().state.roomCode, 'ABC234')
  assert.equal(io.server.snapshot().state.keepaliveDiagnostics, undefined)
  io.server.pushCommand('cancel', {})
  io.kernel.setPhase('room_open', { members: [blob] })
  await io.step()
  assert.equal(io.posts.at(-1).commandCapacity, 0)
  assert.match(io.server.dispatchIssue('cancel', {}), /状态/)
  assert.deepEqual(io.commands, [])
  io.kernel.setPhase('room_open', { roomCode: 'ABC234' })
  await io.step(); await io.step()
  assert.equal(io.server.snapshot().state.roomCode, 'ABC234')
  assert.deepEqual(io.commands, ['cancel'])
})
console.log('全部通过: ' + passed + ' 项')
