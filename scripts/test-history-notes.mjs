#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { createTask, markSkillsWritten, completeById } from '../src/tasks.js'
import { archiveTask, readHistory, deleteNote, confirmNoteVersion } from '../src/history.js'
import { historyNoteView, readNonameVersion, recordTaskNotes } from '../src/history-notes.js'
import { listBackups, describeBackup, rollbackExtension } from '../src/write.js'

const root = await mkdtemp(testPaths.tempPrefix('history-notes-'))
const home = join(root, 'home')
const game = join(root, 'game')
const folder = 'Pack'
const pack = join(game, 'extension', folder)
const update = join(game, 'game', 'update.js')
const metadata = join(game, 'package.json')
const version = '1.11.6'
const prior = '1.11.5'
await mkdir(home)
await mkdir(join(game, 'game'), { recursive: true })
await mkdir(join(pack, 'character', 'backup'), { recursive: true })
await writeFile(join(pack, 'info.json'), '{"version":"8.9.0"}')
await writeFile(metadata, '{"name":"launcher","version":"1.11.6"}')
assert.equal(await readNonameVersion(game), '')
await writeFile(metadata, '{"name":"@noname/electron","version":"1.11.5"}')
assert.equal(await readNonameVersion(game), prior)
await writeFile(update, 'window.noname_update = { version: getVersion() }')
assert.equal(await readNonameVersion(game), '')
await writeFile(update, 'window.noname_update = { version: "1.11.6", version: "1.11.7" }')
assert.equal(await readNonameVersion(game), '')
await writeFile(update, 'window.noname_update = { version: "1.11.6-rc.2" }')
assert.equal(await readNonameVersion(game), '1.11.6-rc.2')
await writeFile(update, 'window.noname_update = { version: "1.11.6" };')
assert.equal(await readNonameVersion(game), version)
console.log('ok read only unambiguous game version metadata')

await writeFile(join(pack, 'noname-kit.history.json'), JSON.stringify({
  version: 1, tasks: [{ taskId: 'legacy', notes: ['legacy'] }], notes: ['legacy'], backups: [],
}))
const taskId = 'new'
assert.equal((await createTask(home, { folder, id: taskId, type: 'character', skills: [{ name: 'A' }, { name: 'B' }] })).ok, true)
const mark = (skill, notes) => readNonameVersion(game).then(v => markSkillsWritten(home, { taskId, skills: [skill], notes }, v))
const currentLesson = '确认选牌前扣除次数，取消时会误计一次发动。'
const sharedLesson = '体力降到负数时，仍会进入濒死流程。'
const oldLesson = '用牌次数用尽后，需要逐个判断目标是否合法。'
const neutralLesson = '目标离场后再恢复选择时，需要重新检查合法性。'
assert.equal((await mark('A', [currentLesson, sharedLesson])).notesStored, 2)
await writeFile(update, 'globalThis.noname_update = { "version": "1.11.5" }')
assert.equal((await mark('B', [sharedLesson, oldLesson])).notesStored, 2)
const { task } = await completeById(home, { taskId, notes: [neutralLesson] })
const legacy = ['已验证：' + currentLesson, 'gainAfter', '1. ' + '旧记录'.repeat(170)]
await archiveTask(game, { folder, taskId, notes: [...task.notes, ...legacy], noteVersions: {...task.noteVersions, [legacy[2]]:['1.11.4']} })
const archived = await readHistory(game, folder)
assert.deepEqual(archived.notes, ['legacy', currentLesson, sharedLesson, oldLesson, neutralLesson, ...legacy])
assert.deepEqual(archived.tasks[1].notes, [...task.notes, ...legacy])
assert.deepEqual(historyNoteView(archived, '1.11.4').matching, [legacy[2]])
assert.deepEqual(historyNoteView(archived, version).matching, [currentLesson, sharedLesson])
assert.deepEqual(historyNoteView(archived, prior).matching, [sharedLesson, oldLesson])
assert.deepEqual(historyNoteView(archived, '').matching, [])
assert.deepEqual(historyNoteView(archived, version + '-rc.1').matching, [])
assert.deepEqual(archived.tasks[1].noteVersions[sharedLesson], [version, prior])
assert.deepEqual(historyNoteView({ notes: ['a', 'b', 'c'], noteVersions: { a: '1.11.6', b: [false], c: [''] } }, '').matching, [])
const special = JSON.parse('{"notes":["__proto__"],"noteVersions":{"__proto__":["1.11.6"]}}')
assert.deepEqual(historyNoteView(special, version).matching, ['__proto__'])
console.log('ok preserve capture versions through task completion, deduplication and archive')

for (const value of ['', ' \n ', null, {}, 419, '字'.repeat(501)]) {
  const empty = {}
  assert.equal(recordTaskNotes(empty, [value], version), 0, String(value).slice(0, 50))
  assert.deepEqual(empty, {})
}
for (const text of [currentLesson, '已验证：' + currentLesson, '注意：editScope', 'gainAfter', '字'.repeat(500)]) {
  const task = {}
  assert.equal(recordTaskNotes(task, [text], version), 1)
  assert.deepEqual(historyNoteView(task, version).matching, [text])
}
const sample = {}
const api = 'canUse(card,t,distance=false) 忽略距离'
assert.equal(recordTaskNotes(sample, ['- ' + currentLesson, '  ' + currentLesson.slice(0,-1) + ' ', api, oldLesson], version), 2)
assert.deepEqual(sample.notes, [currentLesson, api])
assert.equal(recordTaskNotes(sample, [currentLesson, api], version), 0)
assert.equal(recordTaskNotes(sample, [api, oldLesson], version), 1)
assert.deepEqual(sample.notes, [currentLesson, api, oldLesson])
const thresholds = ['当体力 < 2 时才能发动。', '当体力 <= 2 时才能发动。']
assert.equal(recordTaskNotes(sample, thresholds, version), 2)
assert.deepEqual(sample.notes.slice(-2), thresholds)
console.log('ok enforce format, length, deduplication and submission limits without judging wording')

const confirm = { folder, index: 0, expected: 'legacy', confirmed: true, gameVersion: prior }
await assert.rejects(confirmNoteVersion(game, { ...confirm, gameVersion: version }), /版本未知或已更换/)
await assert.rejects(confirmNoteVersion(game, { ...confirm, index: 1 }), /已发生变化/)
await confirmNoteVersion(game, confirm)
const checked = await readHistory(game, folder)
assert.equal(checked.noteVersions.legacy, undefined)
assert.deepEqual(historyNoteView(checked, prior).matching, ['legacy', sharedLesson, oldLesson])
assert.deepEqual(historyNoteView(checked, version).matching, [currentLesson, sharedLesson])
await confirmNoteVersion(game, { ...confirm, confirmed: false })
assert.deepEqual(historyNoteView(await readHistory(game, folder), prior).matching, [sharedLesson, oldLesson])
await confirmNoteVersion(game, confirm)
console.log('ok manual verification is restricted to the current game, reversible and independent of provenance')

const chosen = historyNoteView(archived, prior).items.find(item => item.text === oldLesson)
assert.equal((await deleteNote(game, folder, 0, 'legacy')).ok, true)
assert.equal((await deleteNote(game, folder, chosen.index, chosen.text)).ok, false)
assert.equal((await deleteNote(game, folder, chosen.index - 1, chosen.text)).ok, true)
const remaining = await readHistory(game, folder)
assert.equal(remaining.noteVersions[oldLesson], undefined)
assert.equal(remaining.noteConfirmations, undefined)
assert.deepEqual(historyNoteView(remaining, prior).matching, [sharedLesson])
assert.equal(remaining.tasks[1].notes.includes(oldLesson), true)
await archiveTask(game, { folder, taskId: 'cap', notes: Array.from({ length: 101 }, (_, i) => `目标数量大于 ${i} 时会进入下一步。`) })
const capped = await readHistory(game, folder)
assert.equal(capped.notes.length, 100)
assert.equal(capped.noteVersions, undefined)
console.log('ok safe filtered deletion and bounded metadata')

const backup = 'skill.pre-rollback.20261224-120001-222000.js'
await writeFile(join(pack, 'character', 'backup', backup), 'previous')
await writeFile(join(pack, 'character', 'skill.js'), 'current')
await writeFile(join(pack, 'extension.js'), 'entry')
const [entry] = (await listBackups(game, folder)).map(describeBackup)
assert.equal(entry.target, 'character/skill.js')
assert.equal(entry.stamp, '20261224120001222000')
assert.equal(describeBackup('backup/extension.20260101-000000.js').target, 'extension.js')
assert.equal(describeBackup('backup/other.js').target, 'other.js')
await rollbackExtension(game, folder, entry.path)
assert.equal(await readFile(join(pack, entry.target), 'utf8'), 'previous')
assert.equal(await readFile(join(pack, 'extension.js'), 'utf8'), 'entry')
console.log('ok displayed rollback target matches the restored module')
console.log('6 history integration tests passed')
