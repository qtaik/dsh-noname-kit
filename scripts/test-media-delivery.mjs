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
    : { ok: true, copied: args[key].map(item => item.target.replace(/\\/g, '/')), errors: [] }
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
const image = (taskId, folder = 'A', source = 'chosen-source.png') => delivery.images(game, home, { taskId, folder, images: [{ source, target: 'portrait.png' }] })
const voice = (taskId, folder = 'A', audios = [{ source: 'voice', target: 'skill/a.mp3', skill: 'Skill' }]) => delivery.audios(game, home, { taskId, folder, audios })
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
for (const skill of ['One', 'Two']) await tasks.setSkillStatus(home, { taskId: 'batch', skill, status: 'confirmed' })
result = await voice('batch', 'A', [
  { source: '1', target: 'skill/one.mp3', skill: 'One' },
  { source: '2', target: 'skill/two.mp3', skill: 'Two' },
  { source: '3', target: 'die/entry.mp3' },
])
check(result.ok && result.autoCompleted && result.task.status === 'done', 'mixed multi-skill and die batch completes after all registrations')
check(result.task.skills.every(skill => skill.audioFiles.length === 1) && result.task.dieAudioFiles.length === 1, 'every copied voice is registered to its owner')
const history = await readHistory(game, 'A')
check(history.tasks.length === 1 && history.tasks[0].taskId === 'batch' && history.tasks[0].folder === 'A', 'completion archives exactly once under the task package')
check(copies.every(call => call.args.folder === 'A'), 'no rejected cross-package request reaches a copy transport')
await create('archive-failure')
await tasks.setSkillStatus(home, { taskId: 'archive-failure', skill: 'Skill', status: 'confirmed' })
const brokenArchive = createMediaDelivery({ ...dependencies, archiveTask: async () => { throw Error('archive unavailable') } })
result = await brokenArchive.images(game, home, { taskId: 'archive-failure', folder: 'A', images: [{ source: 's', target: 'a.png' }] })
check(!result.ok && result.autoCompleted && result.errors[0].error.includes('归档失败'), 'archive failure is explicit rather than reported as full delivery success')
console.log(JSON.stringify({ passed, failed: 0, fixture: home }))
