#!/usr/bin/env node
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { renderExtensionRead, renderExtensionWrite, renderImageCopy, renderAudioCopy } from '../src/tool-output.js'
import { createGeneratedOutputStore, generatedOutputOwner } from '../src/generated-output.js'
import { registerPresetContext } from '../src/preset-context.js'
import { validateExtensionCode } from '../src/validate.js'
import { createMediaDelivery, mediaToolResult } from '../src/media-delivery.js'
import { resolveWriteContext } from '../src/write-context.js'

let passed = 0
function check(value, label) { assert.ok(value, label); passed++; console.log('ok', label) }
const rendered = fn => fn.map(x => x.text).join('\n')
check(rendered(renderExtensionRead({}, { folder: 'Example', code: 'SOURCE_VISIBLE', files: [], notes: [] })).includes('SOURCE_VISIBLE'), 'empty notes do not hide the source page')
check(rendered(renderExtensionRead({}, { folder: 'Example', code: 'SOURCE_VISIBLE', files: [], notes: ['LESSON'] })).includes('LESSON'), 'notes and source are both rendered')
check(rendered(renderExtensionRead({}, { folder: 'Example', files: ['extension.js'], error: 'READ_ERROR', coverage: { complete: false } })).includes('extension.js'), 'read errors retain file and coverage diagnostics')
check(rendered(renderExtensionWrite({ folder: 'Example' }, { ok: true, wrote: false, code: 'MANUAL_CODE' })).includes('MANUAL_CODE'), 'manual output includes the actual validated code')
const partial = rendered(renderExtensionWrite({}, { ok: true, wrote: true, path: 'Example/extension.js', infoError: 'INFO_FAIL', warnings: [{ message: 'WARN' }] }))
check(partial.includes('INFO_FAIL') && partial.includes('WARN') && partial.includes('未完整交付'), 'metadata failure and warnings remain visible after a successful code write')
check(rendered(renderImageCopy({}, { ok: true, copied: ['x.jpg'], warning: 'TASK_FAIL' })).includes('TASK_FAIL'), 'image registration failure is shown after a successful copy')
for (const wrote of [true, false]) {
  const feedback = rendered(renderExtensionWrite({}, { ok: true, wrote, path: 'Example/extension.js', code: 'CORRECTED_DRAFT', warnings: [{ code: 'card-image-unreferenced', message: 'ART_ADVISORY' }] }))
  check(feedback.includes('ART_ADVISORY') && feedback.includes('给模型的卡牌修复反馈'), 'card advisories stay visible with explicit model-facing guidance: ' + wrote)
  check(feedback.includes('修正后再次写入') && feedback.includes('完整代码或精确修改'), 'both automatic repair and manual delivery loops are explained: ' + wrote)
  check(feedback.includes('不改玩法') && feedback.includes('运行验证') && !feedback.includes('请重开游戏'), 'card feedback does not substitute a reload request for model repair: ' + wrote)
}
const blank = validateExtensionCode({ code: '' })
check(!blank.ok && blank.style === 'classic' && JSON.stringify(blank).includes('代码为空'), 'empty validation returns a defined schema-compatible style')

let state = { active: true, nonameDir: 'D:/game/{{literal}}' }, environment
registerPresetContext({ systemPrompt: { context(value) { environment = value } } }, () => state)
check(environment.required && environment.interpolate === false && environment.text().includes('{{literal}}'), 'configured paths survive complete persona without path interpolation')
state = { active: true, nonameDir: 'E:/new-game' }
check(environment.text().includes('E:/new-game') && !environment.text().includes('D:/game'), 'environment text follows changed workshop configuration')
state = { active: false, nonameDir: '' }
check(environment.text().includes('尚未配置'), 'unconfigured context gives a bounded configuration instruction')

const source = (await readFile(new URL('../index.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const outputs = createGeneratedOutputStore()
let nextWrite, nextRead, imageThrows = false
const sandbox = {
  defineTool: x => x, active: true, nonameDir: '/inert', dshHomeDir: '/inert-home',
  renderExtensionRead, renderExtensionWrite, renderImageCopy, renderAudioCopy, resolveWriteContext, generatedOutputs: outputs, generatedOutputOwner,
  async writeExtension(_dir, args) { check(args.writeMode === 'manual', 'task-registered manual mode remains authoritative'); return nextWrite },
  async getTask() { return { folder: 'Example', writeMode: 'manual' } },
  async recordBackup() { throw new Error('BACKUP_RECORD_FAIL') },
  async readExtension() { return nextRead }, async readHistory() { return { notes: ['REAL_NOTE'] } },
  async copyImages() { return { ok: true, copied: ['x.jpg'] } },
  async setTaskImage() { if (imageThrows) throw new Error('REGISTER_THROW'); return { ok: false, error: 'REGISTER_FAIL' } },
  async archiveTask() {},
}
sandbox.mediaDelivery = createMediaDelivery({
  ...sandbox,
  async withTaskMediaLock(_home, _binding, operation) { return operation({ id: 'task', folder: 'Example', type: 'character' }) },
})
sandbox.mediaToolResult = mediaToolResult
function capture(name) {
  let tool
  const from = source.lastIndexOf('ctx.tools.register(defineTool({', source.indexOf("name: '" + name + "'"))
  const to = source.indexOf('  ctx.tools.register(defineTool({', from + 1)
  runInNewContext(source.slice(from, to), { ...sandbox, ctx: { tools: { register(x) { tool = x } } } })
  return tool
}
const writer = capture('noname_write_extension'), reader = capture('noname_read_extension'), images = capture('noname_copy_images')
const warningSchema = writer.output.schema.properties.warnings.items
check(warningSchema.additionalProperties === false && ['message', 'code', 'cardId', 'file'].every(key => warningSchema.properties[key]?.type === 'string'), 'write output schema declares structured advisory metadata without losing legacy messages')
const code = 'const complete_code = true;\r\n'.repeat(1000)
nextWrite = { ok: true, wrote: false, style: 'classic', code, warnings: [] }
const write = await writer.execute({ folder: 'Example', taskId: 'task', writeMode: 'auto' }, { agent: { id: 'a' } })
check(write.draftId && write.code.length <= 16000 && !write.pagination.complete, 'large manual result is retained as resumable generated output')
let combined = write.code, offset = write.pagination.nextOffset
while (offset !== null) {
  const page = await reader.execute({ folder: 'Example', draftId: write.draftId, offset }, { agent: { id: 'a' } })
  assert(!page.error); combined += page.code; offset = page.pagination.nextOffset
}
check(combined === code, 'tool-level manual draft pagination reconstructs the exact complete generated file')
const denied = await reader.execute({ folder: 'Example', draftId: write.draftId }, { agent: { id: 'b' } })
check(denied.error && !denied.code, 'generated output cannot be fetched from another agent')
nextRead = { folder: 'Example', files: [], code: 'READABLE', coverage: { complete: true } }
const notes = await reader.execute({ folder: 'Example', notes: true })
check(rendered(reader.output.render({}, notes)).includes('READABLE') && notes.notes[0] === 'REAL_NOTE', 'read execution and rendering keep notes alongside source')
const copied = await images.execute({ folder: 'Example', taskId: 'task', images: [{ target: 'x.jpg' }] })
check(copied.ok && copied.copyStatus === 'success' && copied.copied[0] === 'x.jpg' && copied.errors.length === 0 && copied.registration.status === 'failed' && copied.registration.error.includes('REGISTER_FAIL'), 'image registration failure is explicit without relabeling a successful file copy')
const copiedText = rendered(images.output.render({}, copied))
check(copiedText.includes('图片复制完成') && copiedText.includes('任务登记失败') && copiedText.includes('REGISTER_FAIL') && !copiedText.includes('复制失败'), 'rendering distinguishes successful copy from failed task registration')
imageThrows = true
const thrownRegistration = await images.execute({ folder: 'Example', taskId: 'task', images: [{ target: 'x.jpg' }] })
check(thrownRegistration.ok && thrownRegistration.copyStatus === 'success' && thrownRegistration.copied[0] === 'x.jpg' && thrownRegistration.errors.length === 0 && thrownRegistration.registration.status === 'failed' && thrownRegistration.registration.error.includes('REGISTER_THROW'), 'image copy metadata is preserved when task bookkeeping throws')
check(thrownRegistration.archive.status === 'not_needed' && thrownRegistration.nextSteps.some(step => step.includes('无需重复制')), 'registration exceptions preserve independent archive status and avoid duplicate copying')
nextWrite = { ok: true, wrote: true, path: 'Example/extension.js', backup: 'backup/file.js', warnings: [] }
const recorded = await writer.execute({ folder: 'Example', taskId: 'task' })
check(recorded.wrote && recorded.warnings[0].message.includes('BACKUP_RECORD_FAIL'), 'backup bookkeeping failure does not turn a successful write into a false failure')
const audio = capture('noname_copy_audio')
function conforms(value, schema, path = 'result') {
  if (schema.type === 'object') {
    assert.equal(typeof value, 'object', path)
    assert.ok(value !== null && !Array.isArray(value), path)
    for (const [key, property] of Object.entries(schema.properties)) if (property.required) assert.ok(key in value, path + '.' + key)
    for (const [key, item] of Object.entries(value)) {
      assert.ok(schema.properties[key], path + ': undeclared output ' + key)
      conforms(item, schema.properties[key], path + '.' + key)
    }
  } else if (schema.type === 'array') {
    assert.ok(Array.isArray(value), path)
    value.forEach((item, index) => conforms(item, schema.items, path + '[' + index + ']'))
  } else if (schema.type === 'integer') assert.ok(Number.isInteger(value), path)
  else assert.equal(typeof value, schema.type, path)
  if (schema.enum) assert.ok(schema.enum.includes(value), path)
}
for (const tool of [images, audio]) {
  const staged = { ...thrownRegistration, files: [{ index: 0, source: 'source', target: 'x.jpg', ok: true }], archive: { status: 'failed', error: 'ARCHIVE_DOWN' }, autoCompleted: true }
  conforms(staged, tool.output.schema)
  check(true, tool.name + ': restrictive output schema declares every stage and indexed file field')
  const text = rendered(tool.output.render({}, staged))
  check(text.includes('归档失败') && text.includes('任务已自动完成') && !text.includes('已归档') && text.includes('无需重新复制'), tool.name + ': completed task never implies successful archive')
  check(text.includes('引用已接入或游戏内效果已验证'), tool.name + ': file copying does not claim code integration or in-game validation')
}
console.log('全部通过:' + passed + ' 项')
