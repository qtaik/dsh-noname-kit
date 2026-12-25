#!/usr/bin/env node
/** Exercise transactions and delivery state under the dedicated test root; retain fixtures. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import fsPromises from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import * as tasks from '../src/tasks.js'
import * as history from '../src/history.js'
import { withJsonFileLock } from '../src/store.js'

const self = fileURLToPath(import.meta.url)
const workerMode = process.argv[2] === '--worker'
const taskInput = (id, extra = {}) => ({ id, folder: 'Pack', type: 'character', skills: [{ name: 'Strike' }], ...extra })

if (workerMode) {
  const [home, game, worker] = process.argv.slice(3)
  testPaths.assertTestPath(home)
  testPaths.assertTestPath(game)
  for (let index = 0; index < 6; index++) {
    assert.equal((await tasks.createTask(home, taskInput(`worker-${worker}-${index}`))).ok, true)
    await history.recordBackup(game, 'Pack', `backup/${worker}-${index}.js`)
    await history.archiveTask(game, { folder: 'Pack', taskId: 'shared', notes: [`事件 worker-${worker}-${index} 结束后不能再修改目标。`] })
  }
  assert.equal((await tasks.setSkillStatus(home, { taskId: 'parallel-skills', skill: `Skill${worker}`, status: 'confirmed' })).ok, true)
} else {
  const root = await mkdtemp(testPaths.tempPrefix('task-consistency-'))
  const home = join(root, 'state')
  const game = join(root, 'game')
  await mkdir(home, { recursive: true })
  await mkdir(join(game, 'extension', 'Pack'), { recursive: true })
  let passed = 0
  async function test(label, operation) {
    await operation()
    passed++
    console.log(`PASS ${label}`)
  }
  const child = worker => new Promise((resolveChild, reject) => {
    const proc = spawn(process.execPath, [self, '--worker', home, game, String(worker)], { stdio: 'inherit' })
    proc.once('error', reject)
    proc.once('exit', code => code === 0 ? resolveChild() : reject(new Error(`Worker ${worker} exited ${code}`)))
  })

  await test('parallel task creation preserves every registration', async () => {
    const results = await Promise.all(Array.from({ length: 16 }, (_, index) => tasks.createTask(home, taskInput(`parallel-${index}`))))
    assert.ok(results.every(result => result.ok))
    assert.equal((await tasks.listTasks(home)).length, 16)
  })
  await test('competing duplicate task IDs have one winner', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => tasks.createTask(home, taskInput('same-id'))))
    assert.equal(results.filter(result => result.ok).length, 1)
  })
  await test('parallel feedback retains every round and issue', async () => {
    await tasks.createTask(home, taskInput('feedback'))
    await Promise.all(Array.from({ length: 12 }, (_, index) => tasks.skillFeedback(home, { taskId: 'feedback', skill: 'Strike', issue: `issue-${index}` })))
    const task = await tasks.getTask(home, 'feedback')
    assert.equal(task.rounds, 12)
    assert.equal(task.skills[0].rounds, 12)
    assert.equal(new Set(task.feedbacks.map(item => item.issue)).size, 12)
  })
  await test('task confirmations and history updates survive multiple processes', async () => {
    await tasks.createTask(home, taskInput('parallel-skills', { type: 'mode', skills: Array.from({ length: 4 }, (_, index) => ({ name: `Skill${index}` })) }))
    await Promise.all(Array.from({ length: 4 }, (_, index) => child(index)))
    const all = await tasks.listTasks(home)
    assert.equal(all.filter(task => task.id.startsWith('worker-')).length, 24)
    const task = await tasks.getTask(home, 'parallel-skills')
    assert.ok(task.skills.every(skill => skill.status === 'confirmed'))
    assert.equal(task.status, 'done')
    const archived = await history.readHistory(game, 'Pack')
    assert.equal(archived.backups.length, 24)
    assert.equal(archived.tasks.filter(task => task.taskId === 'shared').length, 1)
    assert.equal(archived.notes.length, 24)
  })
  await test('source image paths never satisfy delivery requirements', async () => {
    const result = await tasks.createTask(home, taskInput('source-only', { imageSource: 'E:/work/missing.png' }))
    assert.equal(result.task.imageSource, 'E:/work/missing.png')
    assert.equal(result.task.imageFile, '')
    const confirmed = await tasks.setSkillStatus(home, { taskId: 'source-only', skill: 'Strike', status: 'confirmed' })
    assert.equal(confirmed.autoCompleted, false)
    assert.equal(confirmed.task.status, 'open')
    assert.equal((await tasks.setTaskImage(home, { taskId: 'source-only', imageFile: 'E:/work/missing.png' })).ok, false)
    assert.equal((await tasks.setTaskImage(home, { taskId: 'source-only', image: 'image/guessed.png' })).ok, false)
  })
  await test('legacy image paths remain sources rather than delivered images', async () => {
    const isolatedHome = join(root, 'legacy-state')
    await mkdir(isolatedHome)
    await writeFile(join(isolatedHome, 'noname-kit.tasks.json'), JSON.stringify({ version: 1, tasks: [
      { id: 'legacy', folder: 'Pack', type: 'character', image: 'image/unverified.png', skills: [{ name: 'Strike', status: 'open' }], dieAudios: [], status: 'open' },
    ] }))
    const confirmed = await tasks.setSkillStatus(isolatedHome, { taskId: 'legacy', skill: 'Strike', status: 'confirmed' })
    assert.equal(confirmed.task.imageSource, 'image/unverified.png')
    assert.equal(confirmed.task.imageFile, '')
    assert.equal(confirmed.task.status, 'open')
  })
  await test('successful copy registration alone permits automatic completion', async () => {
    const source = join(root, 'source.png')
    await writeFile(source, 'fixture image payload')
    const result = await tasks.withTaskMediaLock(home, { taskId: 'source-only', folder: 'Pack', kind: 'image' }, async task => {
      const destination = join(game, 'extension', task.folder, 'image')
      await mkdir(destination, { recursive: true })
      const { copyFile } = await import('node:fs/promises')
      await copyFile(source, join(destination, 'portrait.png'))
      return tasks.setTaskImage(home, { taskId: task.id, imageFile: 'image/portrait.png' })
    })
    assert.equal(result.ok, true)
    assert.equal(result.autoCompleted, true)
    assert.equal(result.task.imageFile, 'image/portrait.png')
    assert.equal(await readFile(join(game, 'extension', 'Pack', 'image', 'portrait.png'), 'utf8'), 'fixture image payload')
  })
  await test('failed copy does not register an image', async () => {
    await tasks.createTask(home, taskInput('failed-copy'))
    await assert.rejects(tasks.withTaskMediaLock(home, { taskId: 'failed-copy', folder: 'Pack', kind: 'image' }, async () => {
      await access(join(root, 'missing-source.png'))
      return tasks.setTaskImage(home, { taskId: 'failed-copy', imageFile: 'image/missing.png' })
    }))
    assert.equal((await tasks.getTask(home, 'failed-copy')).imageFile, '')
  })
  await test('media preflight rejects invalid ownership before invoking copy', async () => {
    await tasks.createTask(home, taskInput('preflight'))
    const requests = [
      { taskId: 'missing', folder: 'Pack', kind: 'image' },
      { taskId: 'preflight', folder: 'Other', kind: 'image' },
      { taskId: 'preflight', folder: 'Pack', kind: 'skill', skill: 'Missing' },
      { taskId: 'preflight', folder: 'Pack', kind: 'skill', skills: [] },
      { taskId: 'preflight', folder: 'Pack', kind: 'skill', skills: ['Strike', ' Strike '] },
      { taskId: 'preflight', folder: 'Pack', kind: 'skill', skills: [' '] },
      { taskId: 'preflight', folder: 'Pack', kind: 'unknown' },
      { taskId: 'parallel-skills', folder: 'Pack', kind: 'image' },
      { taskId: 'source-only', folder: 'Pack', kind: 'image' },
    ]
    for (const input of requests) {
      let copied = false
      const result = await tasks.withTaskMediaLock(home, input, () => { copied = true })
      assert.equal(result.ok, false)
      assert.equal(copied, false)
    }
    await tasks.createTask(home, taskInput('mode-open', { type: 'mode' }))
    for (const kind of ['image', 'die', 'skill']) {
      assert.equal((await tasks.withTaskMediaLock(home, { taskId: 'mode-open', folder: 'Pack', kind, skill: 'Strike' }, () => assert.fail('copy invoked'))).ok, false)
    }
  })
  await test('media copy and registration exclude intervening task mutation', async () => {
    let copyStarted, allowCopy
    const started = new Promise(resolveStarted => { copyStarted = resolveStarted })
    const pending = new Promise(resolveCopy => { allowCopy = resolveCopy })
    const media = tasks.withTaskMediaLock(home, { taskId: 'preflight', folder: 'Pack', kind: 'skill', skills: ['Strike'] }, async task => {
      copyStarted()
      await pending
      const results = await Promise.all([
        tasks.setSkillAudioFiles(home, { taskId: task.id, skill: 'Strike', files: ['skill/strike.mp3'] }),
        tasks.setDieAudioFiles(home, { taskId: task.id, files: ['die/hero.mp3'] }),
      ])
      assert.ok(results.every(result => result.ok))
      return { ok: true }
    })
    await started
    const removing = tasks.deleteTask(home, 'preflight')
    allowCopy()
    assert.equal((await media).ok, true)
    const removed = await removing
    assert.deepEqual(removed.removed.skills[0].audioFiles, ['skill/strike.mp3'])
    assert.deepEqual(removed.removed.dieAudioFiles, ['die/hero.mp3'])
  })
  await test('normalized and truncated duplicate skill names are rejected', async () => {
    const cases = [['Strike', ' Strike '], ['Ａ', 'A'], ['a'.repeat(60) + 'x', 'a'.repeat(60) + 'y'], [' ', 'Other']]
    for (const [index, names] of cases.entries()) {
      const result = await tasks.createTask(home, taskInput(`duplicate-${index}`, { skills: names.map(name => ({ name, desc: name })) }))
      assert.equal(result.ok, false)
      assert.equal(await tasks.getTask(home, `duplicate-${index}`), null)
    }
  })
  await test('dynamic skill registration rejects collisions without partial writes', async () => {
    await tasks.createTask(home, taskInput('dynamic', { type: 'mode', skills: [] }))
    for (const names of [['One', ' One '], ['Ａ', 'A'], ['x'.repeat(60) + 'a', 'x'.repeat(60) + 'b']]) {
      const before = await readFile(join(home, 'noname-kit.tasks.json'), 'utf8')
      const result = await tasks.markSkillsWritten(home, { taskId: 'dynamic', skills: ['Unrelated', ...names], notes: ['must not persist'] })
      assert.equal(result.ok, false)
      assert.equal(await readFile(join(home, 'noname-kit.tasks.json'), 'utf8'), before)
      assert.deepEqual((await tasks.getTask(home, 'dynamic')).skills, [])
    }
    assert.equal((await tasks.markSkillsWritten(home, { taskId: 'dynamic', skills: [' One ', 'Two'] })).ok, true)
    assert.deepEqual((await tasks.getTask(home, 'dynamic')).skills.map(skill => skill.name), ['One', 'Two'])
    assert.equal((await tasks.markSkillsWritten(home, { taskId: 'dynamic', skills: ['z'.repeat(60) + 'a'] })).ok, true)
    assert.equal((await tasks.markSkillsWritten(home, { taskId: 'dynamic', skills: ['z'.repeat(60) + 'b'] })).ok, false)
    assert.equal((await tasks.getTask(home, 'dynamic')).skills.length, 3)
  })
  await test('repeated existing skill updates preserve confirmed status and unique counts', async () => {
    await tasks.createTask(home, taskInput('repeated-existing', { type: 'mode', skills: [{ name: 'First' }, { name: 'Second' }] }))
    await tasks.setSkillStatus(home, { taskId: 'repeated-existing', skill: 'First', status: 'confirmed' })
    const written = await tasks.markSkillsWritten(home, { taskId: 'repeated-existing', skills: ['First', 'Second', 'First', 'Second'] })
    assert.equal(written.ok, true)
    assert.equal(written.marked, 1)
    assert.deepEqual(written.preservedConfirmed, ['First'])
    await tasks.setSkillStatus(home, { taskId: 'repeated-existing', skill: 'Second', status: 'confirmed' })
    const repeated = await tasks.markSkillsWritten(home, { taskId: 'repeated-existing', skills: ['First', 'Second', 'First'] })
    assert.equal(repeated.ok, true)
    assert.equal(repeated.marked, 0)
    assert.equal(repeated.task.status, 'done')
    assert.equal(repeated.reopened, false)
    assert.deepEqual(repeated.preservedConfirmed, ['First', 'Second'])
    const invalidBefore = await readFile(join(home, 'noname-kit.tasks.json'), 'utf8')
    assert.equal((await tasks.markSkillsWritten(home, { taskId: 'repeated-existing', skills: ['First', 3] })).ok, false)
    assert.equal(await readFile(join(home, 'noname-kit.tasks.json'), 'utf8'), invalidBefore)
  })
  await test('identical dynamic names register only one new node', async () => {
    await tasks.createTask(home, taskInput('repeated-dynamic', { type: 'mode', skills: [] }))
    const written = await tasks.markSkillsWritten(home, { taskId: 'repeated-dynamic', skills: ['New', 'New'] })
    assert.equal(written.ok, true)
    assert.equal(written.marked, 1)
    assert.deepEqual(written.task.skills.map(skill => skill.name), ['New'])
    const repeated = await tasks.markSkillsWritten(home, { taskId: 'repeated-dynamic', skills: ['New', 'New'] })
    assert.equal(repeated.ok, true)
    assert.equal(repeated.marked, 1)
    assert.equal(repeated.task.skills.length, 1)
  })
  await test('reversing a confirmed skill reopens its completed parent', async () => {
    for (const status of ['open', 'written']) {
      await tasks.completeById(home, { taskId: 'source-only' })
      const result = await tasks.setSkillStatus(home, { taskId: 'source-only', skill: 'Strike', status })
      assert.equal(result.task.status, 'open')
      assert.equal(result.task.skills[0].status, status)
      assert.equal(result.autoCompleted, false)
    }
  })
  await test('parallel history pruning and note deletion keep the registry writable', async () => {
    await Promise.all([
      history.pruneBackupRecords(game, 'Pack', ['backup/0-0.js', 'backup/1-0.js']),
      history.deleteNote(game, 'Pack', 0),
      history.recordBackup(game, 'Pack', 'backup/new.js'),
      history.archiveTask(game, { folder: 'Pack', taskId: 'new', notes: ['角色离场后需要重新检查目标。'] }),
    ])
    const result = await history.readHistory(game, 'Pack')
    assert.equal(result.backups.length, 23)
    assert.equal(result.notes.length, 24)
    assert.ok(result.tasks.some(task => task.taskId === 'new'))
    assert.ok(result.notes.includes('角色离场后需要重新检查目标。'))
  })
  await test('completed tasks can be labeled and reset without editing the underlying game or delivery record', async () => {
    const taskId = 'label-01'
    await tasks.createTask(home, taskInput(taskId, { title: '武将原名' }))
    await tasks.completeById(home, { taskId, summary: '已验收' })
    const original = await tasks.getTask(home, taskId)
    const file = join(home, 'noname-kit.tasks.json')
    const before = await readFile(file, 'utf8')
    for (const displayName of [42, null, undefined, '跨行\n名称', '长'.repeat(61)]) {
      assert.equal((await tasks.renameTask(home, { taskId, displayName })).ok, false)
    }
    assert.equal((await tasks.renameTask(home, { taskId: 'missing', displayName: '错误任务' })).ok, false)
    assert.equal(await readFile(file, 'utf8'), before)
    assert.ok((await tasks.renameTask(home, { taskId, displayName: '  已完成 · 一版  ' })).ok)
    assert.deepEqual(await tasks.getTask(home, taskId), { ...original, displayName: '已完成 · 一版' })
    assert.ok((await tasks.renameTask(home, { taskId, displayName: '   ' })).ok)
    assert.deepEqual(await tasks.getTask(home, taskId), original)
    await tasks.reopenTask(home, { taskId })
    const [renamed, feedback] = await Promise.all([
      tasks.renameTask(home, { taskId, displayName: '修复触发' }),
      tasks.skillFeedback(home, { taskId, skill: 'Strike', issue: '触发两次' }),
    ])
    assert.ok(renamed.ok && feedback.ok)
    const current = await tasks.getTask(home, taskId)
    assert.equal(current.displayName, '修复触发')
    assert.equal(current.feedbacks.at(-1).issue, '触发两次')
  })
  if (process.platform === 'win32') await test('a transient Windows lock-open error retries, persistent denial never enters the operation', async () => {
    const file = join(root, 'lock-race.json')
    const original = fsPromises.open
    const denied = Object.assign(new Error('lock temporarily unavailable'), { code: 'EPERM' })
    let attempts = 0, calls = 0, persistent = false
    try {
      fsPromises.open = async (name, flags, ...args) => {
        if (name === file + '.lock' && flags === 'wx' && (++attempts === 1 || persistent)) throw denied
        return original(name, flags, ...args)
      }
      syncBuiltinESMExports()
      await withJsonFileLock(file, () => calls++)
      assert.equal(attempts, 2)
      persistent = true
      await assert.rejects(withJsonFileLock(file, () => calls++, { timeoutMs: 250 }), e => e === denied)
      assert.equal(calls, 1)
    } finally {
      fsPromises.open = original
      syncBuiltinESMExports()
    }
    assert.equal(await withJsonFileLock(file, () => 'ready'), 'ready')
  })
  await test('operation errors release locks and existing foreign locks time out', async () => {
    const file = join(root, 'lock-state.json')
    await assert.rejects(withJsonFileLock(file, () => { throw new Error('expected failure') }), /expected failure/)
    assert.equal(await withJsonFileLock(file, () => 42), 42)
    await writeFile(file + '.lock', 'foreign owner')
    await assert.rejects(withJsonFileLock(file, () => assert.fail('lock bypassed'), { timeoutMs: 40 }), { code: 'NNK_STORE_LOCK_TIMEOUT' })
    assert.equal(await readFile(file + '.lock', 'utf8'), 'foreign owner')
  })
  console.log(`\n${passed} behavior tests passed. Fixtures retained at ${root}`)
}
