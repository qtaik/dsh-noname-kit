#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import testPaths from './fixtures/test-paths.cjs'
import { createDirectNotes } from '../src/direct-notes.js'
import { createTask, getTask, listTasks } from '../src/tasks.js'
import { readNonameVersion } from '../src/history-notes.js'
import { readPackageNotes, recordBackup, readHistory } from '../src/history.js'
import { readExtension, writeExtension } from '../src/write.js'
import { resolveWriteContext } from '../src/write-context.js'
import { renderExtensionRead, renderExtensionWrite } from '../src/tool-output.js'

const lab = await mkdtemp(testPaths.tempPrefix('direct-notes-'))
const game = join(lab, 'game')
const home = join(lab, 'home')
const folder = 'Pack'
const dir = join(game, 'extension', folder)
const historyFile = join(dir, 'noname-kit.history.json')
const metadata = join(game, 'package.json')
const version = '1.11.6'
const setVersion = value => writeFile(metadata, JSON.stringify({ name: 'noname', version: value }))
await mkdir(dir, { recursive: true })
await mkdir(home)
await setVersion(version)

const plugin = (await readFile(new URL('../index.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const begin = plugin.indexOf('  const registerDeveloperTools = ')
const end = plugin.indexOf("  ctx.provide('nonameKitTools'", begin)
assert.ok(begin >= 0 && end > begin)
const tools = new Map()
let onEvent
const host = {
  ctx: { tools: { register(tool) { tools.set(tool.name, tool) } }, onSessionEvent(fn) { onEvent = fn } },
  active: true, nonameDir: game, dshHomeDir: home, defineTool: tool => tool, createDirectNotes,
  readExtension, writeExtension, getTask, resolveWriteContext, readNonameVersion, readPackageNotes,
  renderExtensionRead, renderExtensionWrite, recordBackup,
}
runInNewContext(plugin.slice(begin, end) + '\nregisterDeveloperTools(ctx)', host)
const session = {}
const invoke = (name, args, owner = session) => tools.get(name).execute({ folder, ...args }, { agent: { session: owner } })
const read = args => invoke('noname_read_extension', args)
const write = (n, args = {}) => invoke('noname_write_extension', {
  file: 'character/skill.js', code: 'export const draw = ' + n + ';\n',
  editScope: [], kind: 'character', writeMode: 'auto', ...args,
})
const first = '当目标离场时，结算前需要重新验证目标。'
const second = '取消选牌后，若提前扣次会导致失去本次发动机会。'
const third = '当牌堆为空时，需要先判断剩余牌数。'
const save = (notes = [first], owner = session, name = folder) => invoke('noname_record_notes', {folder: name, notes}, owner)
const history = () => readHistory(game, folder)
const beginTurn = () => onEvent(session, { type: 'turn/start' })
let count = 0
async function test(name, run) {
  beginTurn()
  await run()
  count++
  console.log('ok', name)
}

await test('direct read and write work without a task, once per package per turn', async () => {
  assert.equal((await save()).ok, false)
  const result = await write(1)
  assert.equal(result.wrote, true)
  assert.match(renderExtensionWrite({}, result)[0].text, /noname_record_notes/)
  assert.equal((await save([first], {})).ok, false)
  assert.equal((await save([first], session, 'Other')).ok, false)
  const saved = await save(['  ', first, first, second, third])
  assert.equal(saved.notesStored, 2)
  assert.equal(saved.gameVersion, version)
  assert.equal((await save([third])).ok, false)
  assert.deepEqual((await history()).notes, [first, second])
  assert.deepEqual((await history()).tasks, [])
  assert.deepEqual(await listTasks(home), [])
})
await test('suggest exact-version notes once and do not attach other versions or the note text to a hint', async () => {
  const h = await history()
  h.notes.push(third, '旧记录')
  h.noteVersions[third] = ['1.11.5']
  await writeFile(historyFile, JSON.stringify(h))
  const hint = await read({listBlocks:true})
  assert.match(hint.noteHint, /1\.11\.6.*2 条/)
  assert.equal(JSON.stringify(hint).includes(first),false)
  assert.equal((await read({listBlocks:true})).noteHint, undefined)
  const directed = await read({file:'character/skill.js', notes:true})
  assert.ok(directed.code)
  assert.deepEqual(directed.notes,[first,second])
  assert.equal(JSON.stringify(directed).includes(third), false)
  assert.equal((await save([third])).ok, false)
})
await test('manual and unchanged outputs cannot register experience', async () => {
  assert.equal((await write(1)).changed, false)
  assert.equal((await save()).ok, false)
  const manual = await write(2, {writeMode:'manual',file:'draft.js'})
  assert.ok(manual.ok && !manual.wrote)
  assert.equal((await save()).ok,false)
})
await test('a failed module blocks submission until repaired and repeated submissions cannot race', async () => {
  assert.ok((await write(1,{file:'one.js'})).wrote)
  assert.equal((await write('(',{file:'character\\two.js'})).wrote,false)
  assert.equal((await save([third])).ok,false)
  assert.ok((await write(1,{file:'character/two.js'})).wrote)
  const replies = await Promise.all([save([third]),save([third])])
  assert.equal(replies.filter(r=>r.ok).length,1)
  assert.equal(replies.find(r=>r.ok).notesStored,1)
  const h = await history()
  assert.equal(h.notes.filter(n=>n===third).length,1)
  assert.deepEqual(h.noteVersions[third],['1.11.5',version])
})
await test('turn end, preset or game changes invalidate the previous write', async () => {
  for(const type of ['turn/end','turn/start','agent-preset/selected']) {
    assert.ok((await write(1,{file:type.replace('/','_')+'.js'})).wrote)
    onEvent(session,{type})
    assert.equal((await save()).ok,false)
  }
  assert.ok((await write(1,{file:'original.js'})).wrote)
  host.nonameDir = join(lab,'elsewhere')
  assert.equal((await save()).ok,false)
  host.nonameDir = game
  assert.ok((await write(1,{file:'version.js'})).wrote)
  await setVersion('1.11.7')
  assert.equal((await save()).ok,false)
  await setVersion(version)
})
await test('no registration for a task write and no automatic association with an open task', async () => {
  const taskId = 'pack-01'
  assert.ok((await createTask(home,{id:taskId,folder,writeMode:'auto',skills:[{name:'甲'}]})).ok)
  const original = await getTask(home,taskId)
  assert.ok((await write(1,{file:'task.js',taskId})).wrote)
  assert.equal((await save()).ok,false)
  beginTurn()
  assert.ok((await write(2,{file:'solo.js'})).wrote)
  const verified = '已验证：' + first
  assert.equal((await save([verified,first])).notesStored,1)
  assert.deepEqual((await history()).noteVersions[verified],[version])
  assert.deepEqual(await getTask(home,taskId),original)
  assert.equal((await history()).tasks.length,0)
})
await test('read-only history hint leaves malformed external records untouched', async () => {
  const broken = '{broken'
  await writeFile(historyFile,broken)
  const r = await read({file:'character/skill.js'})
  assert.ok(r.code)
  assert.ok(r.warnings.some(s=>s.includes('读取失败')))
  assert.equal(await readFile(historyFile,'utf8'),broken)
})
console.log(count+' direct note integration tests passed')
