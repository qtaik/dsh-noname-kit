#!/usr/bin/env node
/** Execute the real task-card media callbacks with in-memory responses; never access a game or profile. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { parse } = createRequire(import.meta.url)('acorn')
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
const names = ['cleanMediaSource', 'mediaResultMessage', 'submitImage', 'addAudio']
const declarations = new Map()
function visit(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'VariableDeclarator' && names.includes(node.id.name)) {
    assert.equal(declarations.has(node.id.name), false, 'unique real client callback ' + node.id.name)
    declarations.set(node.id.name, source.slice(node.start, node.end))
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value && typeof value === 'object') visit(value)
  }
}
visit(ast)
for (const name of names) assert.ok(declarations.has(name), 'real client declares ' + name)
const factory = new Function('fetch', 'setD', 'load', 'box', 'imageRequest', 'audioRequest',
  names.map(name => 'var ' + declarations.get(name) + ';').join('\n') + '\nreturn {submitImage,addAudio,mediaResultMessage};')
const task = { id: 'task-ui', folder: 'target-pack', skills: [{ name: '测试技能' }] }
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve() }
function harness(kind, body, networkError = false) {
  const state = { imageSource: 'C:/fixtures/portrait.png', imageName: 'portrait.png', imageNameEdited: true,
    audioFor: task.id, audioSource: 'C:/fixtures/voice.mp3', audioSkill: '测试技能', audioName: 'test1.mp3',
    imageFor: task.id, imageBusy: false, imageErr: '', err: '', msg: '' }
  const imageRequest = { current: null }
  const requests = []
  const audioRequest = { current: false }
  let loads = 0
  const callbacks = factory((url, options) => {
    requests.push({ url, body: JSON.parse(options.body) })
    return networkError ? Promise.reject(new Error('network unavailable')) : Promise.resolve({ json: async () => body })
  }, patch => Object.assign(state, patch), () => { loads++ }, state, imageRequest, audioRequest)
  return { state, imageRequest, requests, get loads() { return loads }, async run() {
    if (kind === 'image') callbacks.submitImage(task, { preventDefault() {} })
    else await callbacks.addAudio(task)
    await settle()
  } }
}
let passed = 0
async function test(label, run) { await run(); passed++; console.log('  ✓ ' + label) }
function assertRequest(h, kind) {
  assert.equal(h.requests.length, 1, 'only one copy request; UI never blindly repeats delivery')
  assert.equal(h.requests[0].url, '/noname-kit-api/tasks/' + kind)
  assert.equal(h.requests[0].body.taskId, task.id, 'task-card association is preserved')
  assert.equal(h.requests[0].body.folder, task.folder, 'task-card target is preserved')
  if (kind === 'audio') {
    assert.equal(h.requests[0].body.source, 'C:/fixtures/voice.mp3')
    assert.equal(h.requests[0].body.target, 'skill/test1.mp3')
    assert.equal(h.requests[0].body.skill, '测试技能')
    assert.equal(h.state.audioBusy, false)
  }
  assert.equal(h.loads, 1, 'refresh actual task state after any parsed result')
  if (kind === 'image') {
    assert.equal(h.state.imageBusy, false)
    assert.equal(h.imageRequest.current, null, 'release request guard')
  }
}

await test('death voice uses the die directory and keeps the draft after a failed copy', async () => {
  const h = harness('audio', { ok: false, error: '找不到文件' })
  Object.assign(h.state, { audioSkill: '', audioName: 'hero.mp3' })
  await h.run()
  assert.equal(h.requests[0].body.target, 'die/hero.mp3')
  assert.equal(h.requests[0].body.skill, '')
  assert.equal(h.state.audioSource, 'C:/fixtures/voice.mp3')
  assert.equal(h.state.audioFor, task.id)
})
await test('no delivery for a missing owner or a path in place of the file name', async () => {
  const h = harness('audio', {})
  h.state.audioSkill = null
  await h.run()
  assert.match(h.state.err, /归属/)
  Object.assign(h.state, { audioSkill: '测试技能', audioName: '../bad.mp3' })
  await h.run()
  assert.match(h.state.err, /文件名/)
  assert.equal(h.requests.length, 0)
})
for (const kind of ['image', 'audio']) {
  const file = kind === 'image' ? 'portrait.png' : 'skill/test1.mp3'
  const success = { ok: true, copyStatus: 'success', copied: [file], errors: [],
    registration: { status: 'registered' }, archive: { status: 'success' }, autoCompleted: true, archived: 1 }
  await test(kind + ': successful copy, registration and archive remain visible separately', async () => {
    const h = harness(kind, success); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已交付至扩展包/)
    assert.ok(h.state.msg.includes(file))
    assert.match(h.state.msg, /任务已登记/)
    assert.match(h.state.msg, /任务已自动完成/)
    assert.match(h.state.msg, /已归档/)
    assert.equal(h.state.err, '')
  })
  await test(kind + ': archive failure keeps delivery, explains recovery, never claims archival', async () => {
    const h = harness(kind, { ...success, archive: { status: 'failed', error: 'history unavailable' }, archived: 0,
      nextSteps: ['只需重试归档，无需重新复制'] }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已交付至扩展包/)
    assert.match(h.state.msg, /任务已登记/)
    assert.match(h.state.msg, /任务已自动完成/)
    assert.match(h.state.msg, /归档失败: history unavailable/)
    assert.match(h.state.msg, /已交付文件无需重新复制/)
    assert.match(h.state.msg, /下一步: 只需重试归档/)
    assert.doesNotMatch(h.state.msg, /已归档|复制失败|未交付/)
    assert.equal(h.state.err, '')
  })
  await test(kind + ': registration failure is not a copy failure', async () => {
    const h = harness(kind, { ...success, registration: { status: 'failed', error: 'registry unavailable' },
      archive: { status: 'not_needed' }, autoCompleted: false, archived: 0,
      nextSteps: ['核对文件后补登记'] }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已交付至扩展包/)
    assert.match(h.state.msg, /任务登记失败: registry unavailable/)
    assert.match(h.state.msg, /本次无需归档/)
    assert.match(h.state.msg, /无需重新复制/)
    assert.doesNotMatch(h.state.msg, /已归档|任务已自动完成|复制失败/)
  })
  await test(kind + ': successful registration preserves a reason describing skipped unowned files', async () => {
    const h = harness(kind, { ...success, registration: { status: 'registered', reason: '已登记 1 组；未归属文件 extra.mp3 未登记。' },
      archive: { status: 'not_needed' }, autoCompleted: false, archived: 0 }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已交付至扩展包/)
    assert.match(h.state.msg, /任务已登记。已登记 1 组；未归属文件 extra.mp3 未登记。/)
    assert.doesNotMatch(h.state.msg, /任务登记失败|复制失败|已归档/)
  })
  await test(kind + ': skipped registration shows reason without hiding delivery', async () => {
    const h = harness(kind, { ...success, registration: { status: 'skipped', reason: '任务已改变，不适用本次登记' },
      archive: { status: 'not_needed' }, autoCompleted: false, archived: 0 }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已交付至扩展包/)
    assert.match(h.state.msg, /任务登记已跳过: 任务已改变/)
    assert.doesNotMatch(h.state.msg, /已归档|任务已自动完成/)
  })
  await test(kind + ': partial copy with ok=false still lists delivered and failed files', async () => {
    const h = harness(kind, { ...success, ok: false, copyStatus: 'partial', errors: [{ source: 'failed-source', target: 'failed-target', error: 'source missing' }],
      archive: { status: 'not_needed' }, autoCompleted: false, archived: 0,
      nextSteps: ['仅重试 failed-target'] }); await h.run(); assertRequest(h, kind)
    assert.ok(h.state.msg.includes(file))
    assert.match(h.state.msg, /部分文件复制失败: failed-target: source missing/)
    assert.match(h.state.msg, /已交付文件无需重新复制/)
    assert.match(h.state.msg, /下一步: 仅重试 failed-target/)
    assert.equal(h.state.err, '')
    if (kind === 'image') assert.equal(h.state.imageFor, null, 'do not offer the already-delivered image as a blind retry')
  })
  await test(kind + ': complete copy failure remains actionable and refreshes state', async () => {
    const h = harness(kind, { ok: false, copyStatus: 'failed', copied: [], errors: [{ source: 'missing-source', error: 'file absent' }],
      registration: { status: 'skipped', reason: '没有成功文件' }, archive: { status: 'not_needed' } }); await h.run(); assertRequest(h, kind)
    const text = kind === 'image' ? h.state.imageErr : h.state.err
    assert.match(text, /未交付: missing-source: file absent/)
    assert.match(text, /没有成功文件/)
    assert.equal(h.state.msg, '')
    if (kind === 'image') assert.equal(h.state.imageSource, 'C:/fixtures/portrait.png', 'preserve undelivered input for correction')
  })
  await test(kind + ': strict task preflight errors stay visible and cause no delivery claim', async () => {
    const h = harness(kind, { ok: false, error: '任务不存在，请刷新' }); await h.run(); assertRequest(h, kind)
    assert.match(kind === 'image' ? h.state.imageErr : h.state.err, /任务不存在，请刷新/)
    assert.equal(h.state.msg, '')
  })
  await test(kind + ': legacy autoCompleted alone does not mean archived', async () => {
    const h = harness(kind, { ok: true, copied: [file], autoCompleted: true }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /任务已自动完成/)
    assert.doesNotMatch(h.state.msg, /已归档/)
  })
  await test(kind + ': legacy numeric archival evidence is still supported', async () => {
    const h = harness(kind, { ok: true, copied: [file], autoCompleted: true, archived: 2 }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /已归档/)
  })
  await test(kind + ': explicit failed archive wins over stale legacy archived count', async () => {
    const h = harness(kind, { ...success, archive: { status: 'failed', error: 'retry required' }, archived: 9 }); await h.run(); assertRequest(h, kind)
    assert.match(h.state.msg, /归档失败/)
    assert.doesNotMatch(h.state.msg, /已归档/)
  })
  await test(kind + ': network failure surfaces without asserting delivery or retrying', async () => {
    const h = harness(kind, undefined, true); await h.run()
    assert.equal(h.requests.length, 1)
    assert.match(kind === 'image' ? h.state.imageErr : h.state.err, /network unavailable/)
    assert.equal(h.state.msg, '')
    if (kind === 'image') {
      assert.equal(h.state.imageBusy, false)
      assert.equal(h.imageRequest.current, null)
    }
  })
}
console.log('\nMedia UI results: ' + passed + '/' + passed + ' passed; real callback extraction, no game/filesystem writes.')
