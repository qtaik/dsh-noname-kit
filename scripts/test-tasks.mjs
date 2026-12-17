#!/usr/bin/env node
/**
 * noname-kit 单测:任务登记处状态机 + 写入防丢护栏。
 * 运行:node scripts/test-tasks.mjs
 * 全程隔离在系统临时目录(登记处 + 假游戏目录),跑完即删,不碰真实家目录与游戏。
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const home = mkdtempSync(join(tmpdir(), 'noname-kit-test-'))
const nonameDir = join(home, 'fake-game')
let passed = 0
function ok(cond, label) {
  assert.ok(cond, label)
  passed++
  console.log('  ✓ ' + label)
}

try {
  const tasks = await import('../src/tasks.js')
  const { writeExtension } = await import('../src/write.js')

  // ── 1) 创建武将任务(带图):树结构 + 初始状态 ──
  const created = await tasks.createTask(home, {
    id: '测试包-01', folder: '测试包', type: 'character', title: '木偶',
    charInfo: '群,3体力', pile: { join: false }, idPrefix: 'ts_',
    skills: [{ name: '挥砍', desc: '出杀次数+1' }, { name: '格挡', desc: '受到杀的伤害-1' }],
    imageSource: 'D:/pic/a.png',
  })
  ok(created.ok, '创建武将任务')
  ok(created.task.skills.length === 2 && created.task.skills.every((s) => s.status === 'open'), '两个技能初始均为待实现')
  ok(created.task.imageSource === 'D:/pic/a.png' && created.task.imageFile === '', '图片源路径登记进任务,不代表已交付')

  // ── 2) 重复 ID / 非法 ID ──
  const dup = await tasks.createTask(home, { id: '测试包-01', folder: '测试包', type: 'character', skills: [] })
  ok(!dup.ok, '重复任务ID被拒')
  const bad = await tasks.createTask(home, { id: '坏 id!', folder: '测试包', type: 'character', skills: [] })
  ok(!bad.ok, '非法任务ID被拒')

  // ── 3) skills_written:标记待测试 + 缺失上报 ──
  const marked = await tasks.markSkillsWritten(home, { taskId: '测试包-01', skills: ['挥砍', '不存在'] })
  ok(!marked.ok && marked.missing.includes('不存在') && marked.marked === 1, 'skills_written 标记真实技能并上报缺失')
  ok(marked.task.skills[0].status === 'written', '标记后状态为待测试')
  const noted = await tasks.markSkillsWritten(home, { taskId: '测试包-01', skills: ['格挡'], notes: ['canUse(card,t,distance=false) 忽略距离', 'canUse(card,t,distance=false) 忽略距离'] })
  ok(noted.ok && noted.notesStored === 1, 'skills_written notes 去重合并(引擎级结论才该进来)')

  // ── 4) 反馈:技能打回 open + 轮次累计 ──
  await tasks.setSkillStatus(home, { taskId: '测试包-01', skill: '挥砍', status: 'confirmed' })
  const fb = await tasks.skillFeedback(home, { taskId: '测试包-01', skill: '挥砍', issue: '伤害算错' })
  ok(fb.ok && fb.task.skills[0].status === 'open' && fb.task.skills[0].rounds === 1, '反馈把已确认技能打回待实现')
  ok(fb.task.feedbacks.length === 1 && fb.task.rounds === 1, '任务级轮次+1 且日志入账')

  // ── 5) 逐技能确认 → 全确认+有图 → 自动完成 ──
  const deliveredImage = await tasks.setTaskImage(home, { taskId: '测试包-01', imageFile: 'image/a.png' })
  ok(deliveredImage.ok && deliveredImage.task.imageFile === 'image/a.png', '复制后登记图片交付文件')
  const m2 = await tasks.markSkillsWritten(home, { taskId: '测试包-01', skills: ['挥砍', '格挡'] })
  ok(m2.ok, '全部技能重新标记待测试')
  const c1 = await tasks.setSkillStatus(home, { taskId: '测试包-01', skill: '挥砍', status: 'confirmed' })
  ok(c1.ok && !c1.autoCompleted && c1.task.status === 'open', '部分确认不触发自动完成')
  const c2 = await tasks.setSkillStatus(home, { taskId: '测试包-01', skill: '格挡', status: 'confirmed' })
  ok(c2.ok && c2.autoCompleted === true && c2.task.status === 'done', '全确认+有图 → 自动完成并置 done')

  // ── 6) 缺图任务:全确认也不自动完成,补图后可就位 ──
  await tasks.createTask(home, { id: '测试包-02', folder: '测试包', type: 'card', title: '决胜符', skills: [{ name: '任意占位', desc: '效果' }] })
  const cardTask = await tasks.getTask(home, '测试包-02')
  ok(cardTask.skills.length === 1 && cardTask.skills[0].name === '决胜符', '卡牌任务生成以卡牌名命名的单节点')
  await tasks.markSkillsWritten(home, { taskId: '测试包-02', skills: ['决胜符'] })
  const c3 = await tasks.setSkillStatus(home, { taskId: '测试包-02', skill: '决胜符', status: 'confirmed' })
  ok(c3.ok && !c3.autoCompleted && c3.task.status === 'open', '缺图任务全确认也不自动完成')
  const img = await tasks.setTaskImage(home, { taskId: '测试包-02', imageFile: 'image/b.png' })
  ok(img.ok && img.task.imageFile === 'image/b.png', '补图交付文件写回任务')
  ok(img.autoCompleted === true && img.task.status === 'done', '全确认后补图 → 触发自动完成置 done')

  // ── 7) 重开:done → open(不动技能/轮次/反馈) ──
  const doneTask = await tasks.completeById(home, { taskId: '测试包-02', summary: '手动标记完成' })
  ok(doneTask.ok && doneTask.task.status === 'done', '手动标记完成置 done')
  const reopened = await tasks.reopenTask(home, { taskId: '测试包-02' })
  ok(reopened.ok && reopened.task.status === 'open', '重开把任务打回进行中')
  ok(reopened.task.skills.every((s) => s.status === 'confirmed'), '重开不重置技能状态')
  const reopenGhost = await tasks.reopenTask(home, { taskId: '不存在的任务' })
  ok(!reopenGhost.ok, '重开不存在的任务报错')

  // ── 8) 删除:只动登记记录 ──
  const del = await tasks.deleteTask(home, '测试包-02')
  ok(del.ok, '删除任务')
  ok((await tasks.getTask(home, '测试包-02')) === null, '删除后查无此任务')

  // ── 9) 防丢护栏:旧技能消失拒写,补回放行 ──
  const oldCode = "var pack = game.import('extension', function (lib, game, ui, get, ai) { return { name: '测试包' } });\npack.skill.ts_aaa = {};\npack.skill.ts_bbb = {};"
  const r1 = await writeExtension(nonameDir, { folder: '测试包', code: oldCode, style: 'classic', kind: 'character' })
  ok(r1.ok && r1.wrote, '首次写入成功(无旧代码,护栏不误伤)')
  const r2 = await writeExtension(nonameDir, { folder: '测试包', edits: [{ find: 'pack.skill.ts_aaa = {};\n', replace: '' }], style: 'classic', kind: 'character' })
  ok(!r2.ok && !r2.wrote && /消失/.test(r2.errors[0].message), '旧技能消失 → 拒写')
  const preserved = await readFile(join(nonameDir, 'extension', '测试包', 'extension.js'), 'utf8')
  ok(/ts_aaa/.test(preserved), '拒写后旧文件未被破坏')
  const r3 = await writeExtension(nonameDir, { folder: '测试包', edits: [{ find: 'pack.skill.ts_bbb = {};', replace: 'pack.skill.ts_bbb = {};\npack.skill.ts_ccc = {};' }], style: 'classic', kind: 'character' })
  ok(r3.ok && r3.wrote && r3.backup, '补回技能 → 放行,且产生备份')

  // ── 10) 编辑已有条目:createTask 的 target + listEntries(下拉数据源) ──
  const editCreated = await tasks.createTask(home, {
    id: '测试包-03', folder: '测试包', type: 'character', title: '凌霜',
    skills: [{ name: '凌霜', desc: '把天罚伤害 1 改成 2' }],
    target: { kind: 'character', id: ' cs_tianfa ' },
  })
  ok(editCreated.ok && editCreated.task.target
    && editCreated.task.target.kind === 'character' && editCreated.task.target.id === 'cs_tianfa',
    '编辑任务 target 落库(去空白)')
  const badTarget = await tasks.createTask(home, {
    id: '测试包-04', folder: '测试包', type: 'card', title: '占位',
    skills: [{ name: '占位', desc: '效果' }],
    target: { kind: 'weapon', id: 'bad id!' },
  })
  ok(badTarget.ok && badTarget.task.target === null, '非法 target(kind 不认/ID 不合法)归 null')
  const noTarget = await tasks.createTask(home, { id: '测试包-05', folder: '测试包', type: 'card', title: '占位2', skills: [{ name: '占位2', desc: '' }] })
  ok(noTarget.ok && noTarget.task.target === null, '不传 target → null(创建任务不受影响)')
  const editCard = await tasks.createTask(home, {
    id: '测试包-06', folder: '测试包', type: 'card',
    skills: [{ name: '修改 tumoubugui', desc: '伤害 1 改为 2' }],
    target: { kind: 'card', id: 'tumoubugui' },
  })
  ok(editCard.ok && editCard.task.skills.length === 1 && editCard.task.skills[0].name === '修改 tumoubugui',
    '编辑卡牌任务(无 title)节点名取 skills[0].name,不再显示「新卡牌」')

  const entriesCode = [
    "game.import('extension', function (lib, game, ui, get, ai) {",
    '  return {',
    "    name: '条目包',",
    '    character: {',
    "      ts_ren1: ['male', 'wei', 4, ['ts_skill1']],",
    "      ts_ren2: { sex: 'female', group: 'shu', hp: 3, skills: ['ts_skill2'] },",
    '    },',
    '    card: {',
    '      card: {',
    "        ts_kapai: { fullimage: true, type: 'trick', skills: ['ts_kapai_skill'] },",
    '      },',
    '    },',
    '    translate: {',
    "      ts_ren1: ['凌霜', '武将描述'],",
    "      ts_ren2: { name: '霜女' },",
    "      ts_skill1: '挥砍',",
    "      ts_kapai: '疾风符',",
    "      ts_kapai_skill: '图谋',",
    '    },',
    '  }',
    '});',
  ].join('\n')
  const weEntries = await writeExtension(nonameDir, { folder: '条目包', code: entriesCode, style: 'classic', kind: 'character' })
  ok(weEntries.ok && weEntries.wrote, '写入条目包(供 listEntries 测试)')
  const { listEntries } = await import('../src/write.js')
  const leChar = await listEntries(nonameDir, '条目包', 'character')
  ok(leChar.ok && leChar.entries.length === 2, 'listEntries 列出两个武将(数组+对象形态,无锚虚拟划分)')
  ok(leChar.entries.some((x) => x.id === 'ts_ren1' && x.name === '凌霜'), '数组形态武将 + translate 数组首元素显示名')
  ok(leChar.entries.some((x) => x.id === 'ts_ren2' && x.name === '霜女'), '对象形态武将 + translate.name 显示名')
  const leCard = await listEntries(nonameDir, '条目包', 'card')
  ok(leCard.ok && leCard.entries.length === 1 && leCard.entries[0].id === 'ts_kapai' && leCard.entries[0].name === '疾风符', 'listEntries 列出卡牌(嵌套 card.card 布局)+ 字符串 translate 名')
  const leBad = await listEntries(nonameDir, '条目包', 'skill')
  ok(!leBad.ok, 'listEntries 非 character/card 的 kind 被拒')
  const { listEntrySkills } = await import('../src/write.js')
  const es1 = await listEntrySkills(nonameDir, '条目包', 'ts_ren1')
  ok(es1.ok && es1.skills.length === 1 && es1.skills[0].id === 'ts_skill1' && es1.skills[0].name === '挥砍',
    'listEntrySkills:数组形态武将的 skills 解析 + translate 显示名')
  const es2 = await listEntrySkills(nonameDir, '条目包', 'ts_ren2')
  ok(es2.ok && es2.skills.length === 1 && es2.skills[0].id === 'ts_skill2' && es2.skills[0].name === '',
    'listEntrySkills:对象形态武将的 skills 解析(无 translate 名时留空)')
  const es3 = await listEntrySkills(nonameDir, '条目包', '不存在')
  ok(!es3.ok && es3.skills.length === 0 && es3.coverage.complete && /未找到指定条目/.test(es3.error),
    'listEntrySkills:明确报告条目不存在，不能把缺失条目当作无技能的武将')
  const es4 = await listEntrySkills(nonameDir, '条目包', 'ts_kapai')
  ok(es4.ok && es4.skills.length === 1 && es4.skills[0].id === 'ts_kapai_skill' && es4.skills[0].name === '图谋',
    'listEntrySkills:卡牌条目的 skills 也解析(卡牌可带技能)')
  const manualTask = await tasks.createTask(home, { id: '测试包-07', folder: '测试包', type: 'card', title: '占位3', skills: [{ name: '占位3', desc: '' }], writeMode: 'manual' })
  ok(manualTask.ok && manualTask.task.writeMode === 'manual', 'writeMode=manual 落库(写入工具以此为准)')
  const weirdMode = await tasks.createTask(home, { id: '测试包-08', folder: '测试包', type: 'card', title: '占位4', skills: [{ name: '占位4', desc: '' }], writeMode: 'whatever' })
  ok(weirdMode.ok && weirdMode.task.writeMode === 'auto', 'writeMode 非法值归 auto')

  // ── 11) 编辑任务(target)豁免图片条件:立绘已有,全确认即自动完成 ──
  const editChar = await tasks.createTask(home, {
    id: '测试包-09', folder: '测试包', type: 'character', title: '',
    skills: [{ name: '修改 ts_muouou', desc: '改动要求' }, { name: '裂甲', desc: '新技能' }],
    target: { kind: 'character', id: 'ts_muouou' },
  })
  ok(editChar.ok && editChar.task.imageSource === '' && editChar.task.imageFile === '', '编辑任务未登记图片源路径或交付文件')
  await tasks.markSkillsWritten(home, { taskId: '测试包-09', skills: ['修改 ts_muouou', '裂甲'] })
  const e1 = await tasks.setSkillStatus(home, { taskId: '测试包-09', skill: '修改 ts_muouou', status: 'confirmed' })
  ok(e1.ok && !e1.autoCompleted, '编辑任务:部分确认不触发自动完成')
  const e2 = await tasks.setSkillStatus(home, { taskId: '测试包-09', skill: '裂甲', status: 'confirmed' })
  ok(e2.ok && e2.autoCompleted === true && e2.task.status === 'done', '编辑任务:全确认且无图片需求 → 自动完成(不再卡缺图)')

  // ── 13) 多文件扩展包(ES Module 子目录模块,英雄杀式):聚合/跨文件读/按文件写/多文件迁移 ──
  const mf = 'multi包'
  const { mkdir: mkdirP, writeFile: writeFileP } = await import('node:fs/promises')
  await mkdirP(join(nonameDir, 'extension', mf, 'character'), { recursive: true })
  await writeFileP(join(nonameDir, 'extension', mf, 'extension.js'),
    'import { content } from "./main/content.js";\nexport default { name: "multi", package: {}, content };\n')
  await writeFileP(join(nonameDir, 'extension', mf, 'character', 'character.js'),
    "const character = {\n  yxs_a: { sex: 'male', group: 'wei', hp: 3, skills: ['yxs_s1'] },\n  yxs_b: ['female', 'shu', 4, ['yxs_s2']],\n};\nexport default character;\n")
  await writeFileP(join(nonameDir, 'extension', mf, 'character', 'translate.js'),
    "const translate = {\n  yxs_a: '甲将',\n  yxs_s1: { name: '技能一' },\n  yxs_s2: ['技能二', '描述'],\n};\nexport default translate;\n")

  const { readExtension: readExt2, migrateExtension, listEntrySkills: les2 } = await import('../src/write.js')
  const mEntries = await listEntries(nonameDir, mf, 'character')
  ok(mEntries.ok && mEntries.entries.length === 2, '多文件包:listEntries 聚合子目录模块条目')
  ok(mEntries.entries.every((e) => e.file === 'character/character.js'), '多文件包:条目带 file 归属')
  ok(mEntries.entries.some((e) => e.id === 'yxs_a' && e.name === '甲将'), '多文件包:显示名跨文件聚合(条目与 translate 分文件)')
  const mSkills = await les2(nonameDir, mf, 'yxs_a')
  ok(mSkills.ok && mSkills.skills.length === 1 && mSkills.skills[0].id === 'yxs_s1' && mSkills.skills[0].name === '技能一',
    '多文件包:listEntrySkills 技能名跨文件聚合')
  const rdM = await readExt2(nonameDir, mf, { listBlocks: true })
  const summaries = new Map(rdM.blocks.files.map(f => [f.file, f.blocks]))
  ok(summaries.size === 3 && summaries.get('extension.js') === 0 && summaries.get('character/character.js') === 2
    && summaries.get('character/translate.js') === 2 && rdM.blocks.blocks.every(b => summaries.get(b.file) > 0),
    '多文件包:listBlocks 汇总两个条目文件和零区块的入口，每个区块带文件归属')
  const rdB = await readExt2(nonameDir, mf, { block: 'character:yxs_b' })
  ok(rdB.code && rdB.block && rdB.block.file === 'character/character.js',
    '多文件包:未带 file 的按块读取自动跨文件定位')
  const mig = await migrateExtension(nonameDir, mf)
  ok(mig.ok && mig.totalFiles === 2 && mig.totalBlocks >= 3, '多文件迁移:两个条目文件锚点化,壳文件跳过')
  const rdMig = await readExt2(nonameDir, mf, { block: 'character:yxs_a' })
  ok(rdMig.code && rdMig.block.file === 'character/character.js', '多文件迁移:锚点化后按块读取仍正常')
  const wM = await writeExtension(nonameDir, { folder: mf, file: 'character/character.js', kind: 'character', style: 'module',
    blocks: [{ kind: 'character', id: 'yxs_a', code: "yxs_a: { sex: 'male', group: 'wei', hp: 4, skills: ['yxs_s1'] }" }] })
  ok(wM.ok && wM.wrote, '多文件包:按 file 的区块写入成功')
  const mLost = await writeExtension(nonameDir, { folder: mf, file: 'character/character.js', kind: 'character', style: 'module',
    edits: [{ find: (await readExt2(nonameDir, mf, { block: 'character:yxs_b' })).code, replace: '' }] })
  ok(!mLost.ok && /消失/.test(mLost.errors[0].message), '多文件包:精确 edits 防丢护栏按目标文件生效(丢 yxs_b 拒写)')
  let backupOk = false
  try { await import('node:fs/promises').then((fs) => fs.readdir(join(nonameDir, 'extension', mf, 'character', 'backup'))).then((n) => { backupOk = n.some((x) => x.startsWith('character.')) }) } catch { }
  ok(backupOk, '多文件包:备份落在目标文件同目录 backup/')

  // ── 14) 备份滚动清理:每个 backup/ 只保留最新 3 个 ──
  for (let i = 0; i < 5; i++) {
    const currentChar = await readFile(join(nonameDir, 'extension', mf, 'character', 'character.js'), 'utf8')
    const wR = await writeExtension(nonameDir, { folder: mf, file: 'character/character.js', kind: 'character', style: 'module', code: currentChar, editScope: [] })
    ok(wR.ok, '滚动清理:第 ' + (i + 1) + ' 次写入成功')
  }
  const { readdir: rdFs } = await import('node:fs/promises')
  const backupsLeft = (await rdFs(join(nonameDir, 'extension', mf, 'character', 'backup'))).filter((n) => /\.js$/i.test(n))
  ok(backupsLeft.length <= 3, '滚动清理:连续写入后 backup/ 只保留 ≤3 个备份(实际 ' + backupsLeft.length + ')')
  const { pruneBackupRecords, readHistory: rh2 } = await import('../src/history.js')
  await pruneBackupRecords(nonameDir, mf, [])
  const hist = await rh2(nonameDir, mf)
  ok(Array.isArray(hist.backups), 'pruneBackupRecords:空移除列表不破坏 history 结构')

  // ── 15) 主动清理:prunePackageBackups 遍历包内全部 backup/ ──
  const bdir = join(nonameDir, 'extension', mf, 'character', 'backup')
  const existingBk = await rdFs(bdir)
  const { copyFile: cpFs } = await import('node:fs/promises')
  await cpFs(join(bdir, existingBk[0]), join(bdir, 'character.99999999-000001.js'))
  await cpFs(join(bdir, existingBk[0]), join(bdir, 'character.99999999-000002.js'))
  const { prunePackageBackups: ppb } = await import('../src/write.js')
  const pr = await ppb(nonameDir, mf)
  ok(pr.ok && pr.removedCount === 2, '主动清理:删除超出保留数的 2 个备份')
  const leftAfter = (await rdFs(bdir)).filter((n) => /\.js$/i.test(n)).length
  ok(leftAfter === 3, '主动清理:仍保留最新 3 个')

  // ── 16) 配音登记与收口门禁:一技能多音频逐条交付 ──
  const voiced = await tasks.createTask(home, {
    id: '测试包-10', folder: '测试包', type: 'character', title: '配音武将',
    skills: [
      { name: '天罚', desc: '效果', audios: ['D:/a/1.mp3', 'D:/a/2.mp3', 'D:/a/3.mp3'] },
      { name: '无配音', desc: '效果' },
    ],
    dieAudios: ['D:/a/die1.mp3', 'D:/a/die2.mp3'],
    imageSource: 'D:/pic/v.png',
  })
  ok(voiced.ok, '创建带配音的武将任务')
  ok(voiced.task.skills[0].audios.length === 3 && voiced.task.skills[0].audioFiles.length === 0, '技能配音源路径登记 3 条,交付为空')
  ok(voiced.task.dieAudios.length === 2 && voiced.task.dieAudioFiles.length === 0, '阵亡语音登记 2 条')
  const unvoiced = await tasks.createTask(home, {
    id: '测试包-11', folder: '测试包', type: 'character', title: '无声武将',
    skills: [{ name: '普通', desc: '效果', audios: 'D:/x.mp3, , D:/y.mp3;D:/z.mp3' }],
  })
  ok(unvoiced.task.skills[0].audios.length === 3 && unvoiced.task.skills[0].audios[0] === 'D:/x.mp3', '配音路径按逗号/分号拆分并去空')
  const voicedImage = await tasks.setTaskImage(home, { taskId: '测试包-10', imageFile: 'image/v.png' })
  ok(voicedImage.ok && voicedImage.task.imageFile === 'image/v.png', '配音任务先登记图片交付文件')
  await tasks.markSkillsWritten(home, { taskId: '测试包-10', skills: ['天罚', '无配音'] })
  await tasks.setSkillStatus(home, { taskId: '测试包-10', skill: '天罚', status: 'confirmed' })
  const c4 = await tasks.setSkillStatus(home, { taskId: '测试包-10', skill: '无配音', status: 'confirmed' })
  ok(c4.ok && !c4.autoCompleted && c4.task.status === 'open', '全确认但配音未交付 → 不自动完成')
  const p1 = await tasks.setSkillAudioFiles(home, { taskId: '测试包-10', skill: '天罚', files: ['skill/tf1.mp3'] })
  ok(p1.ok && !p1.autoCompleted, '配音部分交付(1/3)仍不自动完成')
  const p2 = await tasks.setSkillAudioFiles(home, { taskId: '测试包-10', skill: '天罚', files: ['skill/tf2.mp3', 'skill/tf3.mp3'] })
  ok(p2.ok && p2.task.skills[0].audioFiles.length === 3 && !p2.autoCompleted, '技能配音交付齐全(3/3),但阵亡语音未交付仍不完成')
  const miss = await tasks.setSkillAudioFiles(home, { taskId: '测试包-10', skill: '不存在', files: ['skill/x.mp3'] })
  ok(!miss.ok, '配音登记到不存在的技能被拒')
  const d1 = await tasks.setDieAudioFiles(home, { taskId: '测试包-10', files: ['die/wj1.mp3'] })
  ok(d1.ok && !d1.autoCompleted, '阵亡语音部分交付(1/2)仍不自动完成')
  const d2 = await tasks.setDieAudioFiles(home, { taskId: '测试包-10', files: ['die/wj1.mp3', 'die/wj2.mp3'] })
  ok(d2.ok && d2.autoCompleted === true && d2.task.status === 'done', '阵亡语音交付齐全 → 全条件满足自动完成置 done')
  ok(d2.task.dieAudioFiles.length === 2, '重复文件名去重后计数正确')
  // 老任务兼容:audios 为空数组(或存量任务缺失该字段)时不卡门禁
  const legacy = await tasks.createTask(home, { id: '测试包-12', folder: '测试包', type: 'character', title: '旧任务', skills: [{ name: '老技能', desc: '' }], image: 'D:/pic/old.png' })
  ok(legacy.task.skills[0].audios.length === 0, '未填配音的技能 audios 为空数组')
  const legacyImage = await tasks.setTaskImage(home, { taskId: '测试包-12', imageFile: 'image/old.png' })
  ok(legacyImage.ok && legacyImage.task.imageFile === 'image/old.png', '兼容源路径字段的任务仍须登记图片交付文件')
  await tasks.markSkillsWritten(home, { taskId: '测试包-12', skills: ['老技能'] })
  const c5 = await tasks.setSkillStatus(home, { taskId: '测试包-12', skill: '老技能', status: 'confirmed' })
  ok(c5.ok && c5.autoCompleted === true && c5.task.status === 'done', '空 audios 不卡门禁:全确认+有图直接自动完成')

  // 🎲 mode 任务:动态规则节点收口
  const mode = await tasks.createTask(home, {
    id: '测试包-13', folder: '测试包', type: 'mode', title: '季节乱斗',
    modeBrief: '无身份混战大逃杀', modeNum: '5', modeWin: '幸存者胜',
    modeRules: '季节轮换;准备阶段强制当季效果', imageSource: '', skills: [],
  })
  ok(mode.ok && mode.task.type === 'mode' && mode.task.dynamicSkills === true, 'mode 任务创建:type=mode 且 dynamicSkills 置真')
  ok(mode.task.skills.length === 0 && mode.task.modeBrief === '无身份混战大逃杀' && mode.task.modeRules === '季节轮换;准备阶段强制当季效果', 'mode 任务初始无技能节点,需求四要素留档')
  const mw = await tasks.markSkillsWritten(home, { taskId: '测试包-13', skills: ['规则:季节轮换', '规则:准备阶段效果'] })
  ok(mw.ok && mw.missing.length === 0 && mw.task.skills.length === 2, 'mode 动态规则节点:AI 回传规则名自动登记为 written')
  const mc1 = await tasks.setSkillStatus(home, { taskId: '测试包-13', skill: '规则:季节轮换', status: 'confirmed' })
  ok(mc1.ok && !mc1.autoCompleted, 'mode 逐规则确认:部分确认不收口')
  const mc2 = await tasks.setSkillStatus(home, { taskId: '测试包-13', skill: '规则:准备阶段效果', status: 'confirmed' })
  ok(mc2.ok && mc2.autoCompleted === true && mc2.task.status === 'done', 'mode 全规则确认 → 自动完成(mode 无图片需求豁免)')
  const reg15 = await tasks.createTask(home, { id: '测试包-15', folder: '测试包', type: 'character', title: '普通', skills: [{ name: '普通技', desc: '' }] })
  const mMiss2 = await tasks.markSkillsWritten(home, { taskId: '测试包-15', skills: ['不存在的技能'] })
  ok(!mMiss2.ok && mMiss2.missing.length === 1 && mMiss2.task.skills.length === 1, '非 mode 任务:回传未知技能仍报 missing(不动态登记,无回归)')
  // ── 备份往返(多文件包):写模块 → listBackups → 用列表输出回滚 ──
  // 以 listBackups 输出直接调用回滚,验证多文件包的往返路径契约。
  // 验证备份列表包含 backup/ 段,并将旧内容恢复到真实源文件,
  // 不在源码目录生成时间戳文件。
  {
    const w = await import('../src/write.js')
    const fsSync = await import('node:fs')
    const pkgDir = join(home, 'extension', '往返包')
    fsSync.mkdirSync(join(pkgDir, 'character'), { recursive: true })
    fsSync.writeFileSync(join(pkgDir, 'extension.js'), "game.import('extension', { name: '往返包', content(){} });")
    fsSync.writeFileSync(join(pkgDir, 'character', 'character.js'), 'const character = { v: 1 };\nexport { character };')
    const w1 = await w.writeExtension(home, { folder: '往返包', file: 'character/character.js', edits: [{ find: 'v: 1', replace: 'v: 2' }] })
    ok(w1.ok && Boolean(w1.backup), '多文件包:模块文件写入成功且有备份登记')
    const list = await w.listBackups(home, '往返包')
    ok(list.length >= 1 && list[0].includes('/backup/'), 'listBackups 输出带 backup/ 段(回滚能认):' + list[0])
    const r = await w.rollbackExtension(home, '往返包', list[0])
    ok(r.ok !== false && r.restored === list[0], 'rollback 接受 listBackups 的输出(往返闭合)')
    const restored = fsSync.readFileSync(join(pkgDir, 'character', 'character.js'), 'utf8')
    ok(restored.includes('v: 1'), '回滚后模块文件内容 = 写入前(v: 1)')
    const junk = fsSync.readdirSync(join(pkgDir, 'character')).filter((n) => /\d{8}-\d{6}/.test(n))
    ok(junk.length === 0, '回滚不在源码目录留时间戳垃圾文件:' + JSON.stringify(junk))
  }

  // ── 备份往返(单文件包 / 包根备份 / 中文模块路径 / 回滚最旧一份)──
  // 单文件包的列表返回 backup/extension.<ts>.js,
  // 回滚应接受包根备份,并保持中文目录及文件名可用。
  // 验证列表返回的路径可直接用于恢复。
  {
    const w = await import('../src/write.js')
    const fsSync = await import('node:fs')
    const pkgDir = join(home, 'extension', '单文件包')
    fsSync.mkdirSync(pkgDir, { recursive: true })
    fsSync.writeFileSync(join(pkgDir, 'extension.js'), "game.import('extension', { name: '单文件包', v: 1 });")
    for (let v = 2; v <= 4; v++) {
      await w.writeExtension(home, { folder: '单文件包', edits: [{ find: `v: ${v - 1}`, replace: `v: ${v}` }] })
    }
    const list = await w.listBackups(home, '单文件包')
    ok(list.length === 3 && /^backup\/extension\.\d{8}-\d{6}(-\d{6})?\.js$/.test(list[0]),
      '单文件包备份列表形如 backup/extension.<ts>.js:' + list[0])
    const r = await w.rollbackExtension(home, '单文件包', list[0])
    ok(r.ok !== false, '单文件包:listBackups 输出能喂回 rollbackExtension(包根 backup/ 形态)')
    ok(fsSync.readFileSync(join(pkgDir, 'extension.js'), 'utf8').includes('v: 3'), '回滚后内容 = 上一版(v: 3)')
    // 回滚最旧一份:prune 不能把回滚源自己删掉(copyFile 继承 mtime,新副本会把它挤出保留位)
    const list2 = await w.listBackups(home, '单文件包')
    const oldest = list2[list2.length - 1]
    const r2 = await w.rollbackExtension(home, '单文件包', oldest)
    ok(r2.ok !== false && fsSync.readFileSync(join(pkgDir, 'extension.js'), 'utf8').includes('v: 1'),
      '回滚到最旧一份成功且回滚源没被 prune 销毁')
    // 中文子目录 + 中文模块名:验证写入与回滚的路径兼容性。
    fsSync.mkdirSync(join(pkgDir, '武将'), { recursive: true })
    fsSync.writeFileSync(join(pkgDir, '武将', '武将.js'), 'const character = { v: 1 };\nexport { character };')
    await w.writeExtension(home, { folder: '单文件包', file: '武将/武将.js', edits: [{ find: 'v: 1', replace: 'v: 2' }] })
    const list3 = await w.listBackups(home, '单文件包')
    const zh = list3.find((n) => n.includes('武将/backup/'))
    ok(Boolean(zh), '中文子目录备份能被列出:' + zh)
    const r3 = await w.rollbackExtension(home, '单文件包', zh)
    ok(r3.ok !== false && fsSync.readFileSync(join(pkgDir, '武将', '武将.js'), 'utf8').includes('v: 1'),
      '中文模块路径能回滚(不再被 \\w 白名单拒)')
  }

  // ── 历史文件损坏:必须留档再按空处理,不许被下次写入静默覆盖 ──
  {
    const h = await import('../src/history.js')
    const fsSync = await import('node:fs')
    const pkgDir = join(home, 'extension', '损坏包')
    fsSync.mkdirSync(pkgDir, { recursive: true })
    const historyFile = join(pkgDir, 'noname-kit.history.json')
    fsSync.writeFileSync(historyFile, '{"version":1,"tasks":[{"taskId":"t1","summary":"重要归档"}],"notes":["重要注意点"],"backups":[]')
    const before = console.warn
    console.warn = () => {}
    await h.archiveTask(home, { folder: '损坏包', taskId: 't2', kind: 'character', summary: '新任务', notes: [], rounds: 1 })
    console.warn = before
    const stashed = fsSync.readdirSync(pkgDir).filter((n) => n.includes('.corrupt-'))
    ok(stashed.length === 1, '损坏的历史文件被留档(.corrupt-<ts>)而不是静默覆盖')
    ok(fsSync.readFileSync(join(pkgDir, stashed[0]), 'utf8').includes('重要注意点'), '留档里保留着原内容(可人工恢复)')
    const after = JSON.parse(fsSync.readFileSync(historyFile, 'utf8'))
    ok(Array.isArray(after.tasks) && after.tasks.some((t) => t.taskId === 't2'), '归档照常写入新历史')
  }

  {
    const newFaction = { name: '星海', image: 'D:/pic/faction.png' }
    const input = { folder: '颜色测试包', type: 'character', title: '自建势力武将' }
    const custom = await tasks.createTask(home, { ...input, id: '颜色-自定义', newFaction: { ...newFaction, color: ' #7a12Bc ' } })
    assert.deepEqual(custom.task.newFaction, { ...newFaction, color: '#7A12BC' })
    const noColor = await tasks.createTask(home, { ...input, id: '颜色-默认', newFaction })
    assert.deepEqual(noColor.task.newFaction, newFaction)
    const black = await tasks.createTask(home, { ...input, id: '颜色-黑', newFaction: { ...newFaction, color: '#000000' } })
    assert.equal(black.task.newFaction.color, '#000000')
    const invalid = await tasks.createTask(home, { ...input, id: '颜色-错误', newFaction: { ...newFaction, color: '#7ab' } })
    ok(!invalid.ok && invalid.error.includes('十六进制 RGB'), '拒绝非六位 RGB 颜色')
    const saved = await tasks.listTasks(home)
    assert.deepEqual(saved.find(task => task.id === '颜色-自定义').newFaction, custom.task.newFaction)
    ok(!saved.some(task => task.id === '颜色-错误'), '规范化颜色随任务保存，兼容无颜色及纯黑，非法颜色不登记')
  }

  {
    const input = { id:'分包-01', type:'character', folder:'分包', packageMeta:{version:'1.0'}, skills:[{name:'试作'}], packageLayout:'split' }
    for (const type of ['character','card','mode','mechanic']) {
      const id = '分包-' + type
      const options = type === 'mechanic' ? {title:'接力',mechanic:{id:'relay',kind:'shared-rule',description:'接力',invocation:'结算后',rules:'移交目标'}} : {}
      const made = await tasks.createTask(home,{...input,id,type,...options})
      assert.ok(made.ok,made.error)
      const task = await tasks.getTask(home,id)
      ok(task.packageLayout === 'split' && !('packageLayout' in task.packageMeta), type+' 分文件结构随任务保存，不写入扩展元数据')
    }
    const create = extra => tasks.createTask(home, { ...input, ...extra })
    assert.equal((await create({type:'card',characterLayout:'split'})).ok, false)
    assert.equal((await create({packageMeta:null})).ok, false)
    assert.equal((await create({packageLayout:'invalid'})).ok, false)
    ok((await create({packageLayout:'single'})).task.packageLayout === 'single', '结构仅供新建包选择，非法请求未占用任务编号')
  }

  console.log('\n全部通过:' + passed + ' 项')
} finally {
  rmSync(home, { recursive: true, force: true })
}
