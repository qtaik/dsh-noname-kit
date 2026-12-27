import assert from 'node:assert/strict'
import { createBridgeSession, kernelRuntimeStatus } from '../src/online.js'
import { workshopHandler } from './fixtures/workshop-handler.mjs'
import { mount, status } from './fixtures/online-panel.mjs'

let count = 0
async function test(name, run) {
  await run()
  count++
  console.log('  ✓ ' + name)
}
const old = { name: '甲', avatar: 'caocao' }
const next = { name: '乙', avatar: 'liubei' }
const cfg = ({ name, avatar }) => ({ onlineName: name, onlineAvatar: avatar })
const origin = 'http://127.0.0.1:34567'
function workshop(disk, error) {
  let activeIdentity = disk.onlineIdentity
  const bridge = createBridgeSession({ token: 'local', syncSource: () => ({ identity: activeIdentity }) })
  const handler = workshopHandler({
    active: true, nonameDir: 'fixture', settingsPath: 'local-settings', savedIdentity: activeIdentity, bridge, kernelRuntimeStatus,
    webCtx: { webServer: { port: 34567 } }, bridgeToken: 'local', kernelStatus: () => ({ state: 'missing' }),
    bundledKernelVersion: () => 'fixture', batchStatus: () => ({ status: 'none' }),
    readSettingsFile: () => structuredClone(disk),
    writeJsonAtomicSync(path, value) {
      assert.equal(path, 'local-settings')
      if (error === 'write') throw Error('disk full')
      if (!error) Object.assign(disk, structuredClone(value))
    }
  })
  async function api(args, expected = 200) {
    let status, response
    await handler({
      method: args ? 'POST' : 'GET', url: '/noname-kit-api/online/' + (args ? 'command' : 'status'),
      headers: { host: '127.0.0.1:34567', origin, 'content-type': 'application/json' },
      socket: { remoteAddress: '127.0.0.1', localPort: 34567 },
      async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ action: 'set_identity', args })) }
    }, { writeHead(n) { status = n }, end(data) { response = JSON.parse(data) } })
    assert.equal(status, expected, JSON.stringify(response))
    if (args && response.ok) activeIdentity = response.savedIdentity
    return response
  }
  return { bridge, api }
}

await test('Repeated offline saves survive a workshop restart and only the latest pair reaches the game', async () => {
  const disk = { onlineBridgeToken: 'private', nonameDir: 'fixture', keep: true }
  const { bridge, api } = workshop(disk)
  assert.equal((await api()).savedIdentity, null)
  await api(old)
  await api({ ...next, name: '  乙 ' })
  const snapshot = await api()
  assert.equal(snapshot.bridge.online, false)
  assert.deepEqual(snapshot.savedIdentity, next)
  assert.equal(JSON.stringify(snapshot).includes('private'), false)
  assert.deepEqual(disk, { onlineBridgeToken: 'private', nonameDir: 'fixture', keep: true, onlineIdentity: next })
  for (const current of [bridge, workshop(disk).bridge]) {
    assert.equal(current.poll({ cfg: cfg(old), commandCapacity: 0 }).commands.length, 0)
    assert.equal(current.snapshot().pending, 1)
    assert.deepEqual(current.poll({ cfg: cfg(old) }).commands.map(c => structuredClone(c.args)), [next])
    assert.equal(current.poll({ cfg: cfg(old) }).commands.length, 0)
    assert.equal(current.snapshot().identityPending, true)
    assert.equal(current.poll({ cfg: cfg(next) }).commands.length, 0)
    assert.equal(current.snapshot().identityPending, false)
  }
})
await test('Failed writes, failed readback and overly long avatar IDs cannot replace the saved identity', async () => {
  const disk = { onlineIdentity: old }
  for (const mode of ['write', 'mismatch']) {
    const { bridge, api } = workshop(disk, mode)
    assert.equal((await api(next, 500)).ok, false)
    assert.equal((await api({ ...next, avatar: 'x'.repeat(25) }, 400)).ok, false)
    assert.equal((await api({ name: 'missing avatar' }, 400)).ok, false)
    assert.deepEqual((await api()).savedIdentity, old)
    assert.equal(bridge.snapshot().pending, 0)
    assert.equal(bridge.poll({ cfg: cfg(old) }).commands.length, 0)
  }
})
await test('Rebinding delivers the last unconfirmed identity immediately and stale errors do not follow edits', async () => {
  const { bridge, api } = workshop({})
  const poll = (client, events = []) => bridge.poll({ delivery: { client, receipts: [] }, cfg: cfg(old), events }).commands
  await api(next)
  const first = poll('client-01')[0]
  const second = poll('client-02')[0]
  assert.ok(second.id > first.id)
  const failure = commandId => ({ type: 'error', seq: commandId, data: { cmd: 'set_identity', commandId, message: '头像武将未加载  @test' } })
  poll('client-02', [failure(first.id)])
  assert.equal(bridge.snapshot().identityError, '')
  poll('client-02', [failure(second.id)])
  assert.equal(bridge.snapshot().identityError, '头像武将未加载')
  await api(old)
  assert.equal(bridge.snapshot().identityError, '')
  assert.deepEqual(poll('client-02').map(c => structuredClone(c.args)), [old])
  assert.equal(poll('client-02').length, 0)
})

const avatars = [{ id: 'caocao', name: '曹操' }, { id: 'liubei', name: '刘备' }]
const name = n => n.tag === 'input' && n.props.maxLength === 12
const avatar = n => n.tag === 'select' && n.children.some(o => o?.props?.value === '')
const save = '💾 保存人物标识'
await test('The offline panel retains a draft across polling and shows verified workshop values on reopen', async () => {
  const initial = { ...status({}, '', false), savedIdentity: old }
  initial.kernel.state = 'missing'
  const panel = await mount(initial, avatars)
  await panel.openIdentity()
  assert.equal(panel.all().find(name).props.value, old.name)
  assert.equal(panel.all().find(avatar).props.value, old.avatar)
  const hasDraft = () => panel.all().some(n => n.props['data-nnk-draft'])
  await panel.change(name, next.name)
  assert.ok(hasDraft())
  await panel.change(name, old.name)
  assert.ok(!hasDraft())
  assert.doesNotMatch(panel.text(), /修改尚未保存/)
  await panel.change(name, next.name)
  await panel.change(avatar, next.avatar)
  await panel.change(n => n.props.placeholder?.startsWith('打字过滤'), '曹')
  assert.ok(panel.all().find(avatar).children.some(o => o?.props?.value === next.avatar))
  await panel.update({ ...initial, bridge: { ...initial.bridge, cfg: cfg({ name: '迟到的旧值', avatar: '' }) } })
  panel.reply({ ok: false, error: '磁盘空间不足' })
  await panel.click(save)
  assert.match(panel.text(), /磁盘空间不足/)
  assert.doesNotMatch(panel.text(), /已保存到工坊/)
  assert.equal(panel.all().find(name).props.value, next.name)
  panel.reply({ ok: true, savedIdentity: next })
  await panel.click(save)
  assert.deepEqual(panel.commands.at(-1), { action: 'set_identity', args: next })
  assert.ok(!hasDraft())
  assert.match(panel.text(), /已保存到工坊，游戏内核连接后自动同步/)
  const reopened = await mount({ ...initial, savedIdentity: next }, avatars)
  await reopened.openIdentity()
  assert.equal(reopened.all().find(name).props.value, next.name)
  assert.equal(reopened.all().find(avatar).props.value, next.avatar)
  const online = { ...status(), savedIdentity: next }
  await reopened.update({ ...online, bridge: { ...online.bridge, cfg: cfg(old), identityPending: true } })
  assert.match(reopened.text(), /等待游戏内核确认/)
  await reopened.update({ ...online, bridge: { ...online.bridge, cfg: cfg(old), identityError: '头像武将未加载' } })
  assert.match(reopened.text(), /游戏未同步。头像武将未加载/)
  await reopened.update({ ...online, bridge: { ...online.bridge, cfg: cfg(next) } })
  assert.match(reopened.text(), /已同步到游戏/)
})
await test('Explicit blanks survive a stale heartbeat even when the old avatar is missing from the list', async () => {
  const initial = { ...status(), savedIdentity: old }
  initial.bridge.cfg = cfg(old)
  const panel = await mount(initial)
  await panel.openIdentity()
  await panel.change(name, '')
  await panel.change(avatar, '')
  await panel.update(initial)
  const blank = { name: '', avatar: '' }
  panel.reply({ ok: true, savedIdentity: blank })
  await panel.click(save)
  assert.deepEqual(panel.commands, [{ action: 'set_identity', args: blank }])
  assert.equal(panel.all().find(name).props.value, '')
  assert.equal(panel.all().find(avatar).props.value, '')
  assert.match(panel.text(), /等待游戏内核确认/)
})
console.log('\n全部通过: ' + count + ' 项')
