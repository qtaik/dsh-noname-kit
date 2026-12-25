#!/usr/bin/env node
/** Real task/history state with copy transports replaced; no native leases or game. */
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import * as tasks from '../src/tasks.js'
import { archiveTask, readHistory } from '../src/history.js'
import { createMediaDelivery, mediaToolResult } from '../src/media-delivery.js'

const home = await mkdtemp(testPaths.tempPrefix('media-delivery-'))
const game = join(home, 'game')
let passed = 0
const check = (value, label) => { assert.ok(value, label); passed++; console.log('ok', label) }
const copies = []
const copy = key => async (_game, args) => {
  copies.push({ key, args })
  return args[key]?.[0]?.source === 'FAIL' ? { ok: false, copied: [], errors: [{ error: 'copy refused' }] }
    : { ok: true, copied: args[key].map(item => item.target.replace(/\\/g, '/').replace(key === 'images' ? /^image\//i : /^audio\//i, '')), errors: [] }
}
const dependencies = { ...tasks, archiveTask, copyImages: copy('images'), copyAudios: copy('audios') }
const delivery = createMediaDelivery(dependencies)
const create = async (id, extra = {}) => {
  const result = await tasks.createTask(home, { id, folder: 'A', title: id, type: 'character', skills: [{ name: 'Skill' }], ...extra })
  assert.ok(result.ok, JSON.stringify(result)); return result.task
}
await create('character', { imageSource: 'chosen-source.png' })
await create('card', { type: 'card' })
await create('mode', { type: 'mode' })
await create('closed', { target: { kind: 'character', id: 'entry' } })
await tasks.setSkillStatus(home, { taskId: 'closed', skill: 'Skill', status: 'confirmed' })
const image = (taskId, folder = 'A', source = 'chosen-source.png') => delivery.images(game, home, { taskId, folder, images: [{ source, target: 'portrait.png' }] }, { requireTask: true })
const voice = (taskId, folder = 'A', audios = [{ source: 'voice', target: 'skill/a.mp3', skill: 'Skill' }]) => delivery.audios(game, home, { taskId, folder, audios }, { requireTask: true })
for (const [label, operation] of [
  ['missing image task', () => image('missing')], ['wrong image package', () => image('character', 'B')],
  ['missing audio task', () => voice('missing')], ['wrong audio package', () => voice('character', 'B')],
  ['mode image', () => image('mode')], ['mode audio', () => voice('mode')],
  ['card audio', () => voice('card')], ['closed image', () => image('closed')], ['closed audio', () => voice('closed')],
  ['missing skill name', () => voice('character', 'A', [{ source: 'v', target: 'skill/a.mp3' }])],
  ['unowned skill in batch', () => voice('character', 'A', [{ source: 'v', target: 'skill/a.mp3', skill: 'Skill' }, { source: 'v', target: 'skill/b.mp3', skill: 'Other' }])],
  ['invalid target', () => voice('character', 'A', [{ source: 'v', target: 'skill/../a.mp3', skill: 'Skill' }])],
]) {
  const count = copies.length, result = await operation()
  check(!result.ok && result.errors?.length && copies.length === count, label + ': rejected before copy')
}
let result = await image('character', 'A', 'FAIL')
check(!result.ok && !(await tasks.getTask(home, 'character')).imageFile, 'failed copy never registers delivery')
result = await image('character')
check(result.ok && result.task.imageFile === 'image/portrait.png' && result.task.imageSource === 'chosen-source.png', 'successful image copy registers only canonical delivery and retains source')
check(result.autoCompleted === false && result.archived === 0 && result.task.status === 'open', 'non-completion preserves API autoCompleted:false and archived:0')
check(!('task' in mediaToolResult(result)) && !('archived' in mediaToolResult(result)), 'tool output retains its copy-only schema')
result = await image('card')
check(result.ok && result.task.type === 'card', 'card accepts an image')
await create('normalized-skill')
result = await voice('normalized-skill', 'A', [
  { source: '1', target: 'skill/normalized-one.mp3', skill: 'Ｓｋｉｌｌ' },
  { source: '2', target: 'skill/normalized-two.mp3', skill: ' Skill ' },
])
check(result.ok && result.task.skills[0].audioFiles.length === 2 && result.autoCompleted === false, 'normalized skill aliases are grouped once without overwriting earlier voice files')
await create('batch', { imageSource: 's', skills: [{ name: 'One', audios: ['one'] }, { name: 'Two', audios: ['two'] }], dieAudios: ['die'] })
await image('batch')
await tasks.markSkillsWritten(home, { taskId: 'batch', skills: ['One', 'Two'], notes: ['技能复用其他角色的配音时，不能只按技能显示名匹配文件。'] }, '1.11.6')
for (const skill of ['One', 'Two']) await tasks.setSkillStatus(home, { taskId: 'batch', skill, status: 'confirmed' })
result = await voice('batch', 'A', [
  { source: '1', target: 'skill/one.mp3', skill: 'One' },
  { source: '2', target: 'skill/two.mp3', skill: 'Two' },
  { source: '3', target: 'die/entry.mp3' },
])
check(result.ok && result.autoCompleted && result.task.status === 'done', 'mixed multi-skill and die batch completes after all registrations')
check(result.task.skills.every(skill => skill.audioFiles.length === 1) && result.task.dieAudioFiles.length === 1, 'every copied voice is registered to its owner')
const history = await readHistory(game, 'A')
check(history.noteVersions['技能复用其他角色的配音时，不能只按技能显示名匹配文件。'].join() === '1.11.6', 'media completion retains the recorded game version')
check(history.tasks.length === 1 && history.tasks[0].taskId === 'batch' && history.tasks[0].folder === 'A', 'completion archives exactly once under the task package')
check(copies.every(call => call.args.folder === 'A'), 'no rejected cross-package request reaches a copy transport')
await create('archive-failure')
await tasks.setSkillStatus(home, { taskId: 'archive-failure', skill: 'Skill', status: 'confirmed' })
const brokenArchive = createMediaDelivery({ ...dependencies, archiveTask: async () => { throw Error('archive unavailable') } })
result = await brokenArchive.images(game, home, { taskId: 'archive-failure', folder: 'A', images: [{ source: 's', target: 'a.png' }] })
check(result.ok && result.autoCompleted && result.archive.status === 'failed' && result.errors.length === 0, 'archive failure is distinct from successful copy and task completion')
// Generic tools do not require a valid task binding and never redirect folder.
const before = JSON.stringify(await tasks.getTask(home, 'character'))
for (const [taskId, folder] of [['missing', 'B'], ['character', 'B'], ['closed', 'A'], ['mode', 'A']]) {
  result = await delivery.images(game, home, { taskId, folder, images: [{ source: 's', target: 'image\\portrait.png' }] })
  check(result.ok && result.registration.status === 'skipped' && copies.at(-1).args.folder === folder, 'generic copy ignores inapplicable binding: ' + taskId + '/' + folder)
}
check(JSON.stringify(await tasks.getTask(home, 'character')) === before, 'cross-package operation does not update task A')
await create('generic-voices')
result = await delivery.audios(game, home, { taskId: 'generic-voices', folder: 'A', audios: [
  { source: 'v', target: 'audio\\skill\\known.mp3', skill: 'Skill' },
  { source: 'v', target: 'audio/die/entry.mp3' },
  { source: 'v', target: 'skill/unknown.mp3', skill: 'Other' },
] })
check(result.ok && result.task.skills[0].audioFiles[0] === 'skill/known.mp3' && result.task.dieAudioFiles[0] === 'die/entry.mp3', 'generic audio normalizes known prefixes and registers owned files only')
check(result.registration.reason.includes('没有唯一') && !result.task.skills.some(skill => skill.name === 'Other'), 'unowned voice copies but cannot create task skill ownership')
// Indexed partial receipts: never substitute the first successful image for the selected portrait.
const partialCopy = key => async (_game, args) => {
  copies.push({ key, args })
  const files = args[key].map((item, index) => ({ index, source: item.source, target: item.target, ok: item.source !== 'FAIL', ...(item.source === 'FAIL' ? { error: 'missing source' } : {}) }))
  return { ok: files.every(file => file.ok), copied: files.filter(file => file.ok).map(file => file.target), errors: files.filter(file => !file.ok).map(({ source, target, error }) => ({ source, target, error })), files }
}
const partial = createMediaDelivery({ ...dependencies, copyImages: partialCopy('images'), copyAudios: partialCopy('audios') })
await create('partial-image')
result = await partial.images(game, home, { taskId: 'partial-image', folder: 'A', images: [{ source: 'FAIL', target: 'portrait.png' }, { source: 's', target: 'icon.png' }] })
check(!result.ok && result.copyStatus === 'partial' && result.copied[0] === 'icon.png' && !(await tasks.getTask(home, 'partial-image')).imageFile, 'partial batch retains icon success but never registers it as portrait')
check(result.files[0].index === 0 && !result.files[0].ok && result.nextSteps.some(step => step.includes('只重试')), 'per-file receipts identify exactly which source to retry')
await create('partial-voice')
result = await partial.audios(game, home, { taskId: 'partial-voice', folder: 'A', audios: [{ source: 'v', target: 'skill/ok.mp3', skill: 'Skill' }, { source: 'FAIL', target: 'skill/fail.mp3', skill: 'Skill' }] })
check(!result.ok && result.task.skills[0].audioFiles.join() === 'skill/ok.mp3', 'partially copied audio registers only actual successful files')
await create('duplicate-image')
result = await partial.images(game, home, { taskId: 'duplicate-image', folder: 'A', images: [{ source: 'one', target: 'same.png' }, { source: 'two', target: 'SAME.png' }] })
check(result.ok && result.registration.status === 'skipped' && !(await tasks.getTask(home, 'duplicate-image')).imageFile, 'ambiguous duplicate targets do not register a guessed portrait')
const thrownRegistration = createMediaDelivery({ ...dependencies, setTaskImage: async () => { throw Error('register offline') } })
const countBefore = copies.length
result = await thrownRegistration.images(game, home, { taskId: 'character', folder: 'A', images: [{ source: 's', target: 'art.png' }] })
check(result.ok && result.registration.status === 'failed' && result.copied[0] === 'art.png' && copies.length === countBefore + 1, 'bookkeeping error preserves copy success and never repeats file copying')
const postLockFailure = createMediaDelivery({ ...dependencies, withTaskMediaLock: async (_home, _binding, run) => { await run({ id: 'character', folder: 'A', type: 'character' }); throw Error('lock release failed') } })
const beforeLock = copies.length
result = await postLockFailure.images(game, home, { taskId: 'character', folder: 'A', images: [{ source: 's', target: 'art.png' }] })
check(result.ok && result.registration.status === 'failed' && copies.length === beforeLock + 1, 'post-copy lock error never replays the completed copy')
await create('retry-register')
let registrations = 0
const retryRegistration = createMediaDelivery({ ...dependencies, setTaskImage: async (...args) => { if (++registrations === 1) throw Error('transient write'); return tasks.setTaskImage(...args) } })
const beforeRetry = copies.length
result = await retryRegistration.images(game, home, { taskId: 'retry-register', folder: 'A', images: [{ source: 's', target: 'retry.png' }] })
check(result.ok && result.registration.status === 'registered' && registrations === 2 && copies.length === beforeRetry + 1, 'transient registration retry never repeats the successful file transport')
await create('retry-archive')
await tasks.setSkillStatus(home, { taskId: 'retry-archive', skill: 'Skill', status: 'confirmed' })
let archives = 0
const retryArchive = createMediaDelivery({ ...dependencies, archiveTask: async (...args) => { if (++archives === 1) throw Error('transient archive'); return archiveTask(...args) } })
const beforeArchive = copies.length
result = await retryArchive.images(game, home, { taskId: 'retry-archive', folder: 'A', images: [{ source: 's', target: 'retry.png' }] })
check(result.ok && result.autoCompleted && result.archive.status === 'success' && archives === 2 && copies.length === beforeArchive + 1, 'transient archive retry does not repeat copying or registration')
await create('partial-registration', { skills: [{ name: 'One' }, { name: 'Two' }] })
const splitRegistration = createMediaDelivery({ ...dependencies, setSkillAudioFiles: async (dir, args) => args.skill === 'Two' ? { ok: false, error: 'registry offline' } : tasks.setSkillAudioFiles(dir, args) })
result = await splitRegistration.audios(game, home, { taskId: 'partial-registration', folder: 'A', audios: [{ source: 'v', target: 'skill/one.mp3', skill: 'One' }, { source: 'v', target: 'skill/two.mp3', skill: 'Two' }] })
const saved = await tasks.getTask(home, 'partial-registration')
check(result.ok && result.copyStatus === 'success' && result.registration.status === 'failed' && result.registration.reason.includes('1 组'), 'partial registration failure cannot be labeled fully registered')
check(saved.skills[0].audioFiles[0] === 'skill/one.mp3' && !saved.skills[1].audioFiles?.length, 'successful registration survives failure of another group')
console.log(JSON.stringify({ passed, failed: 0, fixture: home }))
