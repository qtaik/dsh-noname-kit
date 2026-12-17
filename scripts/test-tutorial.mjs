import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { workshopHandler } from './fixtures/workshop-handler.mjs'
import { readTopics, findTopics } from '../src/tutorial.js'

const dir = new URL('../docs/tutorial/', import.meta.url)
const markdown = readFileSync(new URL('index.md', dir), 'utf8')
const topics = readTopics(markdown)
const handler = workshopHandler({ active: false, nonameDir: '' })

async function read(file, headers = {}, remoteAddress = '127.0.0.1') {
  const result = {}
  await handler({
    method: 'GET', url: '/noname-kit-api/tutorial/' + file,
    headers: { host: '127.0.0.1:34567', ...headers }, socket: { remoteAddress },
  }, {
    writeHead(status, headers) { Object.assign(result, { status, headers }) },
    end(body) { result.body = body },
  })
  return result
}

test('没有游戏目录时可从工坊读取教程和阅读器', async () => {
  for (const [file, mime] of [['index.md','text/markdown'], ['tutorial.js','text/javascript'], ['tutorial.css','text/css']]) {
    const r = await read(file)
    assert.equal(r.status, 200)
    assert.equal(r.headers['content-type'].split(';')[0], mime)
    assert.equal(r.headers['x-content-type-options'], 'nosniff')
    assert.deepEqual(r.body, readFileSync(file === 'index.md' ? new URL(file, dir) : new URL('../src/' + file, import.meta.url)))
  }
})

test('目录跳转与搜索能定位到实际步骤', () => {
  const anchors = new Set(topics.map(t => t.anchor))
  assert.equal(anchors.size, topics.length)
  for (const [,link] of markdown.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(anchors.has(link), link)
  assert.match(findTopics(topics, ' 补图 ')[0].title, /补图/)
  assert.ok(findTopics(topics, 'ctrl + p').some(t => t.title.includes('快捷键')))
  assert.ok(findTopics(topics, '分文件').length)
  assert.equal(findTopics(topics, 'no-such-step').length, 0)
  assert.ok(topics.some(t => t.blocks.some(b => b.type === 'copy' && b.text.startsWith('dsh plugin '))))
})

test('教程配图全部来自安装包，引用与文件一一核对', async () => {
  const images = topics.flatMap(t => t.blocks.filter(b => b.type === 'image'))
  assert.ok(images.length)
  assert.equal(images.length, Array.from(markdown.matchAll(/^!\[/gm)).length)
  const files = new Set(images.map(b => b.file))
  assert.deepEqual([...files].sort(), readdirSync(dir).filter(f => f.endsWith('.webp')).sort())
  for (const file of files) {
    const r = await read(file)
    assert.equal(r.status, 200, file)
    assert.equal(r.headers['content-type'], 'image/webp')
    assert.equal(r.body.toString('ascii', 8, 12), 'WEBP')
    assert.deepEqual(r.body, readFileSync(new URL(file, dir)))
  }
})

test('教程地址拒绝其他文件、跨站请求和远端连接', async () => {
  for (const file of ['index.js', 'package.json', 'project-ui.js', 'a/inside.webp', '..%2Findex.js', 'a%5Cb.webp', 'missing-file.webp']) {
    assert.equal((await read(file)).status, 404, file)
  }
  assert.equal((await read('index.md', { 'sec-fetch-site':'cross-site' })).status, 403)
  assert.equal((await read('index.md', { origin:'https://other.example' })).status, 403)
  assert.equal((await read('index.md', {}, '192.0.2.1')).status, 403)
})
