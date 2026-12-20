import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import paths from './fixtures/test-paths.cjs'
import { createTask, getTask, skillFeedback } from '../src/tasks.js'
import { reviseSkillText } from '../src/skill-text-revision.js'
import { renderExtensionWrite } from '../src/tool-output.js'
import { resolveWriteContext } from '../src/write-context.js'
import { writeExtension } from '../src/write.js'
import { migrateCode } from '../src/blocks.js'

const home = await mkdtemp(paths.tempPrefix('skill-text-'))
const folder = '文案验证'
const file = 'character/translate.js'
const original = '  你可以将一张“红色”牌当【杀】使用。\n不可打出。  '
const note = '请注意只允许选择手牌，不能选装备区。'
const row = { name: '借锋', desc: original, textMode: 'exact', implementationNote: note }
const translations = text => 'export default { cs_a: "借锋", cs_a_info: ' + JSON.stringify(text) + ', other: "其他", other_info: "旧说明" };'
async function register(id, spec, args = {}) {
  const r = await createTask(home, { id, folder, type: 'character', skills: [spec], writeMode: 'manual', ...args })
  assert.ok(r.ok, r.error)
  return getTask(home, id)
}
function context(task, changes = {}) {
  return resolveWriteContext({ args: { folder, taskId: task.id, file, ...changes }, task, active: true }).args
}
function rejected(result) {
  assert.equal(result.ok, false)
  assert.equal(result.wrote, false)
  assert.equal(result.code, undefined)
  assert.match(result.errors[0].message, /cs_a_info.*不一致/)
  assert.ok(!result.errors[0].message.includes(note))
}

test('保留字符串实际值和长文本，不把注释拼进原文', async () => {
  const text = original + '甲'.repeat(2048) + '  '
  const task = await register('长文本', { ...row, desc: text })
  assert.equal(task.skills[0].desc, text)
  assert.equal(task.skills[0].implementationNote, note)
  const result = await writeExtension(null, context(task, { code: translations(text) }))
  assert.equal(result.ok, true)
  assert.equal(result.wrote, false)
  assert.ok(!result.code.includes(note))
  rejected(await writeExtension(null, context(task, { code: translations(text.trim()) })))
})

test('手动复制对单文件和模块化翻译都拦截改写，允许等价转义', async () => {
  const task = await register('手动', row)
  const entry = text => 'game.import("extension", function(){return {name:"文案验证",content:function(){},package:{skill:{skill:{cs_a:{}},translate:{cs_a:"借锋",cs_a_info:' + JSON.stringify(text) + '}}}}})'
  rejected(await writeExtension(null, context(task, { file: 'extension.js', code: entry(original + note) })))
  rejected(await writeExtension(null, context(task, { code: translations(original.replace('使用', '使用或打出')) })))
  const escaped = translations(original).replace('你', '\\u4f60')
  assert.equal((await writeExtension(null, context(task, { code: escaped }))).ok, true)
  const template = translations(original).replace(JSON.stringify(original), '`' + original + '`')
  rejected(await writeExtension(null, context(task, { code: template.replace('红色','黑色') })))
})

test('已有技能仅改实现时用内部 ID 保护原文，拒写发生在备份与落盘前', async () => {
  const task = await register('编辑', { ...row, name: '旧显示名', skillId: 'cs_a', textMode: 'keep', desc: '' },
    { target: { kind: 'character', id: 'hero' }, writeMode: 'auto' })
  const game = join(home, 'game')
  const dir = join(game, 'extension', folder)
  const target = join(dir, file)
  await mkdir(join(dir, 'character'), { recursive: true })
  await writeFile(target, translations(original))
  const bad = context(task, { edits: [{ find: JSON.stringify(original), replace: JSON.stringify(note) }] })
  rejected(await writeExtension(game, bad))
  assert.equal(await readFile(target, 'utf8'), translations(original))
  assert.deepEqual(await readdir(dir), ['character'])
  const good = await writeExtension(game, context(task, { edits: [{ find: '旧说明', replace: '其他说明' }] }))
  assert.equal(good.wrote, true)
  assert.equal(await readFile(target, 'utf8'), translations(original).replace('旧说明', '其他说明'))
  const revised = await register('指定替换', { ...row, skillId: 'cs_a', desc: '新原文。' }, { writeMode: 'auto' })
  const result = await writeExtension(game, context(revised, { edits: [{ find: JSON.stringify(original), replace: '"新原文。"' }] }))
  assert.equal(result.wrote, true)
  assert.ok((await readFile(target, 'utf8')).includes('新原文。'))
})

test('已有包按翻译区块修改时检查组装后的文本，未选技能保持原样', async () => {
  const task = await register('区块', { ...row, skillId: 'cs_a' })
  const game = join(home, 'indexed')
  const dir = join(game, 'extension', folder)
  await mkdir(join(dir, 'character'), { recursive: true })
  const base = migrateCode(translations('旧原文'), { file }).code
  const target = join(dir, file)
  await writeFile(target, base)
  const submit = text => writeExtension(game, context(task, { blocks: [
    { kind: 'translate', id: 'cs_a', code: 'cs_a:"借锋", cs_a_info:' + JSON.stringify(text) + ',' },
  ] }))
  rejected(await submit(note))
  const draft = await submit(original)
  assert.equal(draft.ok, true)
  assert.ok(draft.code.includes(JSON.stringify(original)) && draft.code.includes('other_info: "旧说明"'))
  assert.equal(await readFile(target, 'utf8'), base)
})

test('旧任务、同名其他包、已完成任务和拟稿都不误锁', async () => {
  const previous = await register('旧任务', { name: '借锋', desc: '麻烦帮忙设计一下' })
  const draft = await register('待拟', { ...row, desc: '', textMode: 'draft' })
  const current = await register('新原文', row)
  for (const options of [context(previous), context(draft), context(current, { folder: '其他包' }),
    context({ ...current, status: 'done' }), context(current, { taskId: undefined })]) {
    assert.equal(options.skillTexts, undefined)
    assert.equal((await writeExtension(null, { ...options, writeMode: 'manual', code: translations('拟好的文本') })).ok, true)
  }
})

test('卡牌附属技能单独核对，不拆分卡牌的验收节点', async () => {
  const task = await register('卡牌编辑', { ...row, skillId: 'cs_a' }, { title: '一张牌', type: 'card', target: { kind: 'card', id: 'test_card' } })
  assert.equal(task.skills.length, 1)
  assert.equal(task.skills[0].desc, '')
  assert.equal(task.cardSkills[0].implementationNote, note)
  rejected(await writeExtension(null, context(task, { file: 'card/translate.js', code: translations(note) })))
})

test('重名或运行时拼接的描述提示核对，不猜测 ID 或执行代码', async () => {
  const task = await register('不确定', row)
  for (const code of [
    'export default { cs_a: "借锋", cs_a_info: getDescription() };',
    'export default { cs_a:"借锋",cs_a_info:"甲",cs_b:"借锋",cs_b_info:"乙" };'
  ]) {
    const result = await writeExtension(null, context(task, { code }))
    assert.equal(result.ok, true)
    assert.ok(result.warnings.some(w => w.message.includes('无法唯一静态核对')))
  }
})

// 用注册给模型的写入入口，宿主只代答弹窗，任务、组装、校验和文件写入都走真实实现。
const plugin = (await readFile(new URL('../index.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const start = plugin.indexOf("  ctx.tools.register(defineTool({\n    name: 'noname_write_extension',")
const end = plugin.indexOf('  ctx.tools.register(defineTool({', start + 1)
const approve = question => ({ answers: [{ id: question.id, selected: ['采用新文案'] }] })
async function fixture(id, specs = [row], overrides = {}) {
  const game = join(home, id)
  const dir = join(game, 'extension', folder, 'character')
  await mkdir(dir, { recursive: true })
  const target = join(dir, 'translate.js')
  await writeFile(target, translations(original))
  const { generationOnly = false, ...settings } = overrides
  const created = await createTask(home, { id, folder, type: 'character', skills: specs, writeMode: 'auto', ...settings }, { generationOnly })
  assert.ok(created.ok, created.error)
  const task = created.task
  const questions = [], backups = []
  let tool, respond = approve
  const controller = new AbortController()
  const agent = { id: '当前会话' }
  const host = {
    ctx: { tools: { register(value) { tool = value } } }, defineTool: value => value,
    dshHomeDir: home, nonameDir: game, active: !generationOnly, getTask, resolveWriteContext, writeExtension, reviseSkillText,
    renderExtensionWrite, recordBackup: async (_dir, _folder, backup) => backups.push(backup),
    askSkillTextRevision(request) {
      assert.equal(request.agent, agent)
      assert.equal(request.signal, controller.signal)
      assert.equal(request.questions.length, 1)
      questions.push(request.questions[0])
      return respond(request.questions[0])
    },
  }
  runInNewContext(plugin.slice(start, end), host)
  assert.equal(tool.parameters.reviseSkillText.type, 'boolean')
  const send = (edits, options = {}) => tool.execute({ taskId: id, folder, file, edits, reviseSkillText: true, ...options }, { agent, signal: controller.signal })
  const current = () => getTask(home, task.id)
  const read = () => readFile(target, 'utf8')
  return { send, current, read, questions, backups, game, target, controller, host, answer(fn) { respond = fn } }
}
const replaceText = (from, to) => ({ find: JSON.stringify(from), replace: JSON.stringify(to) })

test('一次核对同文件的多条文案，保留注释、未改技能和备份，新稿继续受保护', async () => {
  const second = { name: '其他', skillId: 'other', textMode: 'keep', desc: '' }
  const third = { name: '未改', skillId: 'third', textMode: 'exact', desc: '原样保留。' }
  const f = await fixture('对话改稿', [row, second, third])
  const proposed = '  出牌阶段限一次。\n你可以摸一张牌。 '
  const edits = [replaceText(original, proposed), replaceText('旧说明', '新说明')]
  rejected(await f.send(edits, { reviseSkillText: false }))
  assert.equal(f.questions.length, 0)
  const result = await f.send(edits)
  assert.ok(result.ok && result.wrote, JSON.stringify(result))
  assert.equal(result.revisedSkillTexts, 2)
  assert.equal(f.questions.length, 1)
  for (const word of [folder, file, 'cs_a_info', 'other_info', JSON.stringify(original), JSON.stringify(proposed), '旧说明', '新说明']) {
    assert.ok(f.questions[0].detail.includes(word), word)
  }
  assert.ok(!f.questions[0].detail.includes(note))
  assert.ok(!f.questions[0].detail.includes('未改'))
  assert.equal(await readFile(join(f.game, f.backups[0]), 'utf8'), translations(original))
  assert.equal(await f.read(), translations(proposed).replace('旧说明', '新说明'))
  assert.equal(result.infoWritten, false)
  const next = await f.current()
  assert.equal(next.skills[0].implementationNote, note)
  assert.equal(next.skills[0].skillId, 'cs_a')
  assert.equal(next.skills[1].textMode, 'exact')
  assert.deepEqual(next.skills.map(s => s.desc), [proposed, '新说明', third.desc])
  rejected(await f.send([replaceText(proposed, original)], { reviseSkillText: false }))
  assert.equal(f.questions.length, 1)
  const later = await f.send([replaceText(proposed, '再次修改。')])
  assert.equal(later.revisedSkillTexts, 1)
  assert.ok(f.questions[1].detail.includes(JSON.stringify(proposed)) && !f.questions[1].detail.includes(JSON.stringify(original)))
  assert.equal((await f.current()).skills[0].desc, '再次修改。')
})

test('拒绝、取消、无提问服务、答复不匹配和跨包均不改源码或任务', async () => {
  const f = await fixture('拒绝改稿')
  const change = [replaceText(original, '出牌阶段限一次。')]
  const before = await f.current()
  for (const answer of [q => ({ answers: [{ id: q.id, selected: ['保留原文'] }] }), () => undefined,
    () => approve({ id: '另一份文案' }), q => ({ answers: [{ ...approve(q).answers[0], custom: '还要修改' }] }),
    () => { throw Error('提问已取消') }]) {
    f.answer(answer)
    const rejected = await f.send(change, { approved: true })
    assert.ok(!rejected.ok && !rejected.wrote && !rejected.code && !rejected.preview)
  }
  assert.equal(f.questions.length, 5)
  f.answer(approve)
  assert.equal((await f.send(change, { folder: '另一个包', skillTexts: [row] })).ok, false)
  assert.equal((await f.send(change, { taskId: '不存在' })).ok, false)
  assert.equal((await f.send([replaceText(original, '  ')])).ok, false)
  assert.equal((await f.send([...change, replaceText('旧说明', '夹带修改')])).ok, false)
  assert.equal((await f.send(change, { infoJson: '{"name":"修改名称"}' })).ok, false)
  assert.equal((await f.send([{ find: JSON.stringify(original), replace: 'dynamicText()' }])).ok, false)
  assert.equal(f.questions.length, 5)
  assert.equal(f.backups.length, 0)
  assert.equal(await f.read(), translations(original))
  assert.deepEqual(await f.current(), before)
})

test('同一份入口的逻辑变更不能夹在文案授权里，单独改描述保留技能实现', async () => {
  const f = await fixture('入口改稿')
  const entry = join(f.game, 'extension', folder, 'extension.js')
  const source = 'game.import("extension", function(){return {name:"文案验证",content:function(){},package:{skill:{skill:{cs_a:{usable:1}},translate:{cs_a:"借锋",cs_a_info:' + JSON.stringify(original) + '}}}}})'
  await writeFile(entry, source)
  const target = { file: 'extension.js' }
  const edit = replaceText(original, '出牌阶段限一次。')
  const mixed = await f.send([edit, { find: 'usable:1', replace: 'usable:2' }], target)
  assert.equal(mixed.ok, false)
  assert.equal(f.questions.length, 0)
  assert.equal(await readFile(entry, 'utf8'), source)
  const text = await f.send([edit], target)
  assert.ok(text.wrote, JSON.stringify(text))
  assert.equal(await readFile(entry, 'utf8'), source.replace(edit.find, edit.replace))
})

test('卡牌附属技能手动改稿只交付代码，提示引用保持为表达式', async () => {
  const f = await fixture('手动改稿', [row], { writeMode: 'manual', type: 'card', title: '测试卡' })
  const expression = '`你获得${get.poptip("wusheng")}。`'
  const result = await f.send([{ find: JSON.stringify(original), replace: expression }], { writeMode: 'auto' })
  assert.ok(result.ok && !result.wrote && result.code.includes(expression), JSON.stringify(result))
  assert.equal(await f.read(), translations(original))
  const next = await f.current()
  assert.equal(next.skills[0].desc, '')
  assert.equal(next.cardSkills[0].desc, expression)
  assert.equal(next.cardSkills[0].poptip, true)
  const strict = { reviseSkillText: false }
  rejected(await f.send([replaceText(original, expression)], strict))
  assert.ok((await f.send([{ find: JSON.stringify(original), replace: expression }], strict)).ok)
  assert.equal(f.questions.length, 1)
})

test('无游戏目录的手动任务核对完整文件，拒绝时不交付草稿', async () => {
  const f = await fixture('纯手动改稿', [row], { writeMode: 'manual', generationOnly: true })
  const code = translations('这次修改过的文案。')
  f.answer(q => ({ answers: [{ id: q.id, selected: ['保留原文'] }] }))
  const denied = await f.send(undefined, { code })
  assert.ok(!denied.ok && !denied.code && !denied.wrote)
  assert.equal((await f.current()).skills[0].desc, original)
  f.answer(approve)
  const result = await f.send(undefined, { code, writeMode: 'auto' })
  assert.ok(result.ok && !result.wrote && result.code === code)
  assert.equal((await f.current()).skills[0].desc, '这次修改过的文案。')
  assert.equal(await f.read(), translations(original))
})

test('等待确认时允许其他任务操作，源码、任务、环境变化或中止均撤销本次写入', async () => {
  for (const kind of ['任务', '源码', '切换目录', '取消']) {
    const f = await fixture('并发' + kind)
    f.answer(async question => {
      if (kind === '任务') await skillFeedback(home, { taskId: '并发' + kind, issue: '后来收到的反馈' })
      if (kind === '源码') await writeFile(f.target, translations(original) + '\n// 另一次编辑')
      if (kind === '切换目录') f.host.nonameDir = home
      if (kind === '取消') f.controller.abort()
      return approve(question)
    })
    const result = await f.send([replaceText(original, '改稿')])
    assert.ok(!result.ok && !result.wrote, kind)
    assert.equal((await f.current()).skills[0].desc, original)
    assert.equal(await f.read(), translations(original) + (kind === '源码' ? '\n// 另一次编辑' : ''))
    assert.equal(f.backups.length, 0)
  }
})
