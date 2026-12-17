#!/usr/bin/env node
/** Pure policy and actual registered write-tool routing; no game files are written. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { resolveWriteContext } from '../src/write-context.js'

let passed = 0
async function test(label, operation) {
  await operation()
  passed++
  console.log('ok', label)
}
const baseArgs = { folder: 'PackageB', taskId: 'task-a', writeMode: 'auto', code: 'SOURCE' }
const manualTask = { id: 'task-a', folder: 'PackageB', status: 'open', writeMode: 'manual', generationOnly: false }
const cases = [
  ['standalone auto stays auto', { args: { ...baseArgs, taskId: undefined }, task: null, active: true }, 'auto', false, false],
  ['missing task does not override auto', { args: baseArgs, task: null, active: true }, 'auto', false, false],
  ['unrelated manual generation-only task cannot affect B', { args: baseArgs, task: { ...manualTask, folder: 'PackageA', generationOnly: true }, active: true }, 'auto', false, false],
  ['unrelated auto task cannot upgrade requested manual mode', { args: { ...baseArgs, writeMode: 'manual' }, task: { ...manualTask, folder: 'PackageA', writeMode: 'auto' }, active: true }, 'manual', false, false],
  ['applicable manual task stays manual despite auto parameter', { args: baseArgs, task: manualTask, active: true }, 'manual', false, false],
  ['applicable auto task keeps existing convention', { args: { ...baseArgs, writeMode: 'manual' }, task: { ...manualTask, writeMode: 'auto' }, active: true }, 'auto', false, false],
  ['applicable generation-only task never receives game directory', { args: baseArgs, task: { ...manualTask, generationOnly: true }, active: true }, 'manual', true, false],
  ['no configured game rejects standalone auto', { args: { ...baseArgs, taskId: undefined }, task: null, active: false }, 'auto', true, true],
  ['no configured game allows standalone manual draft', { args: { ...baseArgs, taskId: undefined, writeMode: 'manual' }, task: null, active: false }, 'manual', true, false],
  ['missing task cannot block standalone manual draft', { args: { ...baseArgs, writeMode: 'manual' }, task: null, active: false }, 'manual', true, false],
  ['unrelated task cannot block manual generation without game', { args: { ...baseArgs, writeMode: 'manual' }, task: { ...manualTask, folder: 'PackageA' }, active: false }, 'manual', true, false],
  ['unrelated generation-only task cannot enable auto without game', { args: baseArgs, task: { ...manualTask, folder: 'PackageA', generationOnly: true }, active: false }, 'auto', true, true],
  ['applicable existing-package task still requires configured game', { args: { ...baseArgs, writeMode: 'manual' }, task: manualTask, active: false }, 'manual', true, true],
  ['applicable generation-only draft still works without game', { args: baseArgs, task: { ...manualTask, generationOnly: true }, active: false }, 'manual', true, false],
  ['no task association cannot inherit supplied task policy', { args: { ...baseArgs, taskId: undefined }, task: manualTask, active: true }, 'auto', false, false],
  ['Windows case alias remains same package and cannot bypass manual', { args: baseArgs, task: { ...manualTask, folder: 'packageb' }, active: true, platform: 'win32' }, 'manual', false, false],
  ['case-sensitive platforms distinguish package names', { args: baseArgs, task: { ...manualTask, folder: 'packageb' }, active: true, platform: 'linux' }, 'auto', false, false],
  ['completed task no longer overrides the requested mode', { args: baseArgs, task: { ...manualTask, status: 'done' }, active: true }, 'auto', false, false],
  ['completed generation-only task no longer changes write routing', { args: baseArgs, task: { ...manualTask, status: 'done', generationOnly: true }, active: true }, 'auto', false, false],
  ['completed auto task cannot upgrade requested manual mode', { args: { ...baseArgs, writeMode: 'manual' }, task: { ...manualTask, status: 'done', writeMode: 'auto' }, active: true }, 'manual', false, false],
  ['completed task cannot enable auto without a configured game', { args: baseArgs, task: { ...manualTask, status: 'done', generationOnly: true }, active: false }, 'auto', true, true],
  ['completed task cannot block a standalone manual draft without game', { args: { ...baseArgs, writeMode: 'manual' }, task: { ...manualTask, status: 'done' }, active: false }, 'manual', true, false],
  ['missing task status conservatively preserves the manual convention', { args: baseArgs, task: { ...manualTask, status: undefined }, active: true }, 'manual', false, false],
  ['unknown task status conservatively preserves the manual convention', { args: baseArgs, task: { ...manualTask, status: 'unknown' }, active: true }, 'manual', false, false],
  ['old updatedAt never expires an unfinished manual convention', { args: baseArgs, task: { ...manualTask, updatedAt: 1 }, active: true }, 'manual', false, false],
]
for (const [label, input, mode, generationOnly, blocked] of cases) {
  await test(label, () => {
    const originalArgs = structuredClone(input.args)
    const originalTask = structuredClone(input.task)
    Object.freeze(input.args)
    if (input.task) Object.freeze(input.task)
    const result = resolveWriteContext(input)
    assert.equal(result.args.folder, input.args.folder, 'the explicit folder must never be replaced')
    assert.equal(result.args.writeMode, mode)
    assert.equal(result.generationOnly, generationOnly)
    assert.equal(Boolean(result.error), blocked)
    assert.deepEqual(input.args, originalArgs, 'do not mutate caller arguments')
    assert.deepEqual(input.task, originalTask, 'do not mutate tasks')
  })
}

// Exercise the real registered execute function with fake effects, not a duplicate implementation.
const source = (await readFile(new URL('../index.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const start = source.indexOf("  ctx.tools.register(defineTool({\n    name: 'noname_write_extension',")
const end = source.indexOf('  ctx.tools.register(defineTool({', start + 1)
assert.ok(start >= 0 && end > start, 'write tool definition is available')
let tool, task = null, calls = [], lookups = 0, backupCalls = 0, nextResult = null, lookupError = null
const sandbox = {
  ctx: { tools: { register(value) { tool = value } } },
  defineTool: value => value,
  resolveWriteContext,
  active: true,
  nonameDir: 'FAKE_GAME_ONLY', dshHomeDir: 'FAKE_TASK_HOME_ONLY',
  async getTask(_home, id) { lookups++; assert.equal(id, 'task-a'); if (lookupError) throw lookupError; return task },
  async writeExtension(dir, args) {
    calls.push({ dir, args })
    return nextResult || { ok: true, wrote: args.writeMode !== 'manual', ...(args.writeMode === 'manual' ? { code: 'VALIDATED_DRAFT' } : {}) }
  },
  async recordBackup() { backupCalls++; throw new Error('BACKUP_INDEX_FAILURE') },
  renderExtensionWrite: () => [],
}
runInNewContext(source.slice(start, end), sandbox)
async function execute(args, currentTask = null, active = true) {
  task = currentTask
  sandbox.active = active
  calls = []
  return tool.execute(args)
}
await test('real entry with no task does not read task registry', async () => {
  const before = lookups
  const result = await execute({ ...baseArgs, taskId: undefined })
  assert.equal(result.wrote, true)
  assert.equal(lookups, before)
  assert.equal(calls[0].dir, 'FAKE_GAME_ONLY')
})
await test('real entry task read failures never silently downgrade association to auto', async () => {
  lookupError = new Error('TASK_REGISTRY_READ_FAILURE')
  try {
    for (const writeMode of ['auto', 'manual']) {
      const result = await execute({ ...baseArgs, writeMode })
      assert.equal(result.ok, false)
      assert.equal(result.wrote, false)
      assert.match(result.error, /TASK_REGISTRY_READ_FAILURE/)
      assert.equal(calls.length, 0)
    }
  } finally { lookupError = null }
})
await test('real entry no-task operation does not consult a broken task registry', async () => {
  lookupError = new Error('TASK_REGISTRY_READ_FAILURE')
  const before = lookups
  try {
    const result = await execute({ ...baseArgs, taskId: undefined })
    assert.equal(result.ok, true)
    assert.equal(result.wrote, true)
    assert.equal(lookups, before)
    assert.equal(calls.length, 1)
  } finally { lookupError = null }
})
await test('real entry completed generation-only task does not affect explicit write', async () => {
  const result = await execute(baseArgs, { ...manualTask, status: 'done', generationOnly: true })
  assert.equal(result.wrote, true)
  assert.equal(calls[0].dir, 'FAKE_GAME_ONLY')
  assert.equal(calls[0].args.writeMode, 'auto')
  assert.equal(calls[0].args.folder, 'PackageB')
})
await test('real entry reopened manual task again overrides auto request', async () => {
  const result = await execute(baseArgs, { ...manualTask, status: 'open', generationOnly: true })
  assert.equal(result.wrote, false)
  assert.equal(calls[0].dir, null)
  assert.equal(calls[0].args.writeMode, 'manual')
})
await test('real entry ignores missing task and keeps explicit B', async () => {
  const result = await execute(baseArgs)
  assert.equal(result.wrote, true)
  assert.equal(calls[0].args.folder, 'PackageB')
  assert.equal(calls[0].args.writeMode, 'auto')
})
await test('real entry ignores A manual and generationOnly policy for B', async () => {
  const result = await execute(baseArgs, { ...manualTask, folder: 'PackageA', generationOnly: true })
  assert.equal(result.wrote, true)
  assert.equal(calls[0].dir, 'FAKE_GAME_ONLY')
  assert.equal(calls[0].args.folder, 'PackageB')
  assert.equal(calls[0].args.writeMode, 'auto')
})
await test('real entry does not let A auto policy upgrade B manual request', async () => {
  const result = await execute({ ...baseArgs, writeMode: 'manual' }, { ...manualTask, folder: 'PackageA', writeMode: 'auto' })
  assert.equal(result.wrote, false)
  assert.equal(result.code, 'VALIDATED_DRAFT')
  assert.equal(calls[0].args.folder, 'PackageB')
})
await test('real entry preserves applicable task manual restriction', async () => {
  const result = await execute(baseArgs, manualTask)
  assert.equal(result.wrote, false)
  assert.equal(calls[0].args.writeMode, 'manual')
  assert.equal(calls[0].dir, 'FAKE_GAME_ONLY')
})
await test('real entry preserves applicable task auto convention', async () => {
  const result = await execute({ ...baseArgs, writeMode: 'manual' }, { ...manualTask, writeMode: 'auto' })
  assert.equal(result.wrote, true)
  assert.equal(calls[0].args.writeMode, 'auto')
})
await test('real entry keeps applicable generation-only draft off game files', async () => {
  const result = await execute(baseArgs, { ...manualTask, generationOnly: true })
  assert.equal(result.wrote, false)
  assert.equal(calls[0].dir, null)
})
await test('real entry without configured game rejects auto before writer', async () => {
  const result = await execute(baseArgs, null, false)
  assert.equal(result.ok, false)
  assert.equal(result.wrote, false)
  assert.match(result.error, /配置有效的游戏目录/)
  assert.equal(calls.length, 0)
})
await test('real entry missing task allows manual generation without game', async () => {
  const result = await execute({ ...baseArgs, writeMode: 'manual' }, null, false)
  assert.equal(result.ok, true)
  assert.equal(calls[0].dir, null)
})
await test('real entry unrelated existing task does not prevent manual draft without game', async () => {
  const result = await execute({ ...baseArgs, writeMode: 'manual' }, { ...manualTask, folder: 'PackageA' }, false)
  assert.equal(result.ok, true)
  assert.equal(calls[0].dir, null)
})
await test('real entry applicable existing-package task still cannot edit without game', async () => {
  const result = await execute({ ...baseArgs, writeMode: 'manual' }, manualTask, false)
  assert.equal(result.ok, false)
  assert.equal(calls.length, 0)
})
await test('a split layout follows only the unfinished task for this folder', async () => {
  const splitTask = { ...manualTask, type:'card', packageLayout:'split', pile:{join:true} }
  const req = { ...baseArgs, file:'card/skill.js' }
  await execute(req, splitTask)
  assert.equal(calls[0].args.splitPackage.type, 'card')
  assert.equal(calls[0].args.splitPackage.includePile, true)
  assert.equal(calls[0].args.file, req.file)
  assert.equal(calls[0].args.writeMode, 'manual')
  for (const ctx of [null, { ...splitTask, folder:'Different' }, { ...splitTask, status:'done' }]) {
    await execute(req, ctx)
    assert.equal(calls[0].args.splitPackage, undefined)
  }
})
await test('real entry applicable generation-only task still works without game', async () => {
  const result = await execute(baseArgs, { ...manualTask, generationOnly: true }, false)
  assert.equal(result.ok, true)
  assert.equal(result.wrote, false)
  assert.equal(calls[0].dir, null)
})
await test('real entry still reports successful writes when backup bookkeeping fails', async () => {
  nextResult = { ok: true, wrote: true, backup: 'BACKUP_ALREADY_CREATED' }
  const result = await execute(baseArgs, { ...manualTask, folder: 'PackageA' })
  nextResult = null
  assert.equal(result.ok, true)
  assert.equal(result.wrote, true)
  assert.equal(backupCalls, 1)
  assert.match(result.warnings[0].message, /BACKUP_INDEX_FAILURE/)
})
console.log('全部通过:' + passed + ' 项（纯内存写入效果，无真实游戏文件写入）')
