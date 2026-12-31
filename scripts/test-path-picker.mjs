import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { createPathPicker, storePickedFile } from '../src/path-picker.js'
import { workshopHandler } from './fixtures/workshop-handler.mjs'

let passed = 0
async function test(label, run) {
  await run()
  passed++
  console.log('  ✓ ' + label)
}

function request(picker, kind, options = {}) {
  const handler = workshopHandler({ pickPath: picker, AbortController, AbortSignal })
  const res = options.response || new EventEmitter()
  let status, value
  res.writeHead = code => { status = code }
  res.end = text => { value = JSON.parse(text) }
  return handler({
    url: '/noname-kit-api/pick-path', method: 'POST',
    socket: { remoteAddress: options.peer || '127.0.0.1' },
    headers: { host: 'localhost:2345', origin: 'http://localhost:2345', 'content-type': 'application/json', ...options.headers },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ kind, title: 'ignored', command: 'ignored' })) },
  }, res).then(() => ({ status, value }))
}

await test('只接受来自本机工坊的 JSON 请求，未知类型不打开窗口', async () => {
  let calls = 0
  const picker = createPathPicker({ openDialog: async () => { calls++; return [] } })
  assert.equal((await request(picker, 'image', { peer: '192.0.2.11' })).status, 403)
  assert.equal((await request(picker, 'image', { headers: { origin: 'http://localhost:2346' } })).status, 403)
  for (const type of ['', 'text/plain', 'text/plain;application/json']) {
    assert.equal((await request(picker, 'image', { headers: { 'content-type': type } })).status, 415)
  }
  for (const kind of ['__proto__', 'toString', ['image'], 'image;other']) assert.equal((await request(picker, kind)).status, 400)
  assert.equal(calls, 0)
})

await test('手机素材仅经本机选择入口原样交给 DSH，仍保留类型与来源边界', async () => {
  const chunks = [Buffer.alloc(1_048_576, 7), Buffer.from('尾部')]
  const saved = []
  const attachments = {
    async saveFileStream({ name, data }) {
      saved.push({ name, data: await Array.fromAsync(data) })
      return { name }
    },
    fileHostPath: file => resolve('attachments', file.name),
  }
  async function pick({ kind = 'image', name = '立绘.jpg', phoneEngine = true, route = 'pick-path', origin = 'http://localhost:2345', store = attachments } = {}) {
    const handler = workshopHandler({ phoneEngine, ctx: { get: key => key === 'attachments' && store }, storePickedFile })
    let status, value
    await handler({
      url: '/noname-kit-api/' + route + '?' + new URLSearchParams({ kind, name }), method: 'POST',
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: 'localhost:2345', origin, 'content-type': 'application/octet-stream' },
      async *[Symbol.asyncIterator]() { yield* chunks },
    }, { writeHead: code => { status = code }, end: text => { value = JSON.parse(text) } })
    return { status, value }
  }
  assert.equal((await pick({ phoneEngine: false })).status, 415)
  assert.equal((await pick({ route: 'tasks' })).status, 415)
  assert.equal((await pick({ origin: 'http://localhost:9876' })).status, 403)
  assert.equal((await pick({ name: '脚本.js' })).status, 400)
  assert.equal((await pick({ kind: 'directory' })).status, 400)
  assert.match((await pick({ store: null })).value.error, /完整路径/)
  assert.equal(saved.length, 0)
  for (const [kind, name] of [['image', '立绘.jpg'], ['audios', '台词，1.MP3'], ['audio', '阵亡.mp3'], ['video', '动态.mp4']]) {
    assert.deepEqual((await pick({ kind, name })).value, { ok: true, paths: [resolve('attachments', name)] })
    assert.deepEqual(saved.at(-1), { name, data: chunks })
  }
})

await test('单选、多选、取消和目录选择按原样返回，使用宿主提供的文件夹选择器', async () => {
  const folder = resolve('游戏 · 本体 (新版)')
  const selected = { image: ['星海.PNG'], video: ['动态 立绘.mov'], audio: [], audios: ['音,1.mp3', '音；2.MP3'] }
  const picker = createPathPicker({
    directoryPicker: () => ({ kind: 'native', pick: async signal => { assert(!signal.aborted); return folder } }),
    openDialog: async kind => selected[kind].map(path => resolve(path)),
  })
  for (const [kind, names] of Object.entries(selected)) {
    assert.deepEqual((await request(picker, kind)).value, { ok: true, paths: names.map(path => resolve(path)) })
  }
  assert.deepEqual((await request(picker, 'directory')).value.paths, [folder])
  const fallback = createPathPicker({ openDialog: async () => [folder] })
  assert.deepEqual((await request(fallback, 'directory')).value.paths, [folder])
})

await test('不返回相对路径、错误格式、超量配音或截断的路径，失败后允许重选', async () => {
  let paths
  const picker = createPathPicker({ openDialog: async () => paths })
  for (const invalid of [['relative.mp3'], [resolve('file.mp4')], [resolve('a'.repeat(501) + '.mp3')], Array(11).fill(resolve('a.mp3'))]) {
    paths = invalid
    assert.equal((await request(picker, 'audios')).status, 400)
  }
  paths = [resolve('1.mp3'), resolve('2.mp3')]
  assert.equal((await request(picker, 'audio')).status, 400)
  assert.deepEqual((await request(picker, 'audios')).value.paths, paths)
})

await test('同时只打开一个窗口，关闭页面会中止请求并允许重试', async () => {
  let started, calls = 0
  const ready = new Promise(resolve => { started = resolve })
  const picker = createPathPicker({ openDialog: (kind, signal) => {
    if (++calls > 1) return []
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      started()
    })
  } })
  const response = new EventEmitter()
  const first = request(picker, 'image', { response })
  await ready
  assert.match((await request(picker, 'image')).value.error, /已有选择窗口/)
  assert.equal(calls, 1)
  response.destroyed = true
  response.emit('close')
  assert.equal((await first).value, undefined)
  assert.deepEqual((await request(picker, 'image')).value, { ok: true, paths: [] })
})
console.log('全部通过: ' + passed + ' 项')
