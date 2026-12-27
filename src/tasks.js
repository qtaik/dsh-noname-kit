/**
 * 管理武将、卡牌、模式和机制任务的需求、交付状态与反馈。
 * 技能状态依次为 open、written、confirmed，提交反馈后回到 open。
 */
import { readJsonSafe, writeJsonAtomic, withJsonFileLock } from './store.js'
import { recordTaskNotes } from './history-notes.js'
import { isEntryId } from './entry-id.js'
import { isSourceFolder } from './write-context.js'
import { join } from 'node:path'
import { homedir } from 'node:os'

const ID_RE = /^[\w\u4e00-\u9fff-]{1,64}$/
const MECHANIC_ID_RE = /^[a-z][a-z0-9_]{0,63}$/
const MECHANIC_KINDS = new Set(['skill-type', 'shared-rule', 'global-rule'])
const MAX_AUDIOS_PER_TARGET = 10

function tasksPath(dshHome) {
  return join(resolveHome(dshHome), 'noname-kit.tasks.json')
}

function resolveHome(dshHome) {
  if (dshHome) return dshHome
  return join(homedir(), '.dsh')
}

export function emptyRegistry() {
  return { version: 1, tasks: [] }
}

export async function readRegistry(dshHome) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    /* 安全读取任务登记：损坏内容先留档，tasks 字段校验为数组，异常形状回退为空列表。 */
    const parsed = await readJsonSafe(tasksPath(dshHome), emptyRegistry())
    const registry = { ...emptyRegistry(), ...parsed }
    if (!Array.isArray(registry.tasks)) registry.tasks = []
    for (const task of registry.tasks) {
      if (task.imageSource === undefined) task.imageSource = typeof task.image === 'string' ? task.image : ''
      // 只有独立交付字段可证明图片登记，旧路径可能只是待复制的源文件。
      if (!isImageFile(task.imageFile)) task.imageFile = ''
      delete task.image
    }
    return registry
  })
}

async function writeRegistry(dshHome, registry) {
  await writeJsonAtomic(tasksPath(dshHome), registry)
}

const SKILL_STATUS = new Set(['open', 'written', 'confirmed'])

/** 清洗配音源路径清单:逗号/分号/换行分隔,去空,截断长度与条数。 */
function cleanAudioPaths(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(/[,，;；\n]/)
  return list.map((p) => String(p || '').trim().slice(0, 500)).filter(Boolean).slice(0, MAX_AUDIOS_PER_TARGET)
}

function normalizeSkillName(name) {
  return String(name || '').normalize('NFKC').trim().slice(0, 60)
}

function skillNameError(skills) {
  const names = new Set()
  for (const skill of skills) {
    const name = normalizeSkillName(skill?.name)
    if (!name) return '技能名称不能为空。'
    if (names.has(name)) return `技能名称「${name}」在规范化或截断后重复，请使用不同名称。`
    names.add(name)
  }
  return ''
}

// 任务列表按节点名称记录进度。选中同名的已有技能时，用内部 ID 区分节点，翻译仍用原名。
function distinguishSelectedSkills(rows) {
  const groups = new Map()
  const ids = new Set()
  for (const row of rows) {
    if (row.skillId) {
      if (ids.has(row.skillId)) return '同一个技能 ID 不能重复登记：' + row.skillId
      ids.add(row.skillId)
    }
    if (!groups.has(row.name)) groups.set(row.name, [])
    groups.get(row.name).push(row)
  }
  for (const [name, group] of groups) {
    if (group.length < 2 || !name || !group.every(row => row.skillId)) continue
    group.forEach((row, i) => {
      const suffix = row.skillId.length < 48 ? ' (' + row.skillId + ')' : ' (' + (i + 1) + ')'
      row.name = name.slice(0, 60 - suffix.length) + suffix
    })
  }
  return ''
}

function isImageFile(value) {
  return typeof value === 'string' && /^image\/[\w\u4e00-\u9fff-]+\.(jpg|jpeg|png|gif|webp)$/i.test(value)
}

// 旧任务的 desc 可能是口语需求或改动说明，只有新版表单明确指定的原文参与逐字校验。
function skillTextSpec(item) {
  if (!item?.textMode) return null
  const desc = typeof item.desc === 'string' && item.desc.trim() ? item.desc : ''
  const skillId = isEntryId(item.skillId) ? item.skillId : ''
  return {
    name: normalizeSkillName(item.name),
    desc,
    textMode: desc ? 'exact' : skillId ? 'keep' : 'draft',
    implementationNote: typeof item.implementationNote === 'string' ? item.implementationNote.trim() : '',
    ...(skillId ? { skillId } : {}),
    ...(isEntryId(item.sourceId) ? { sourceId: item.sourceId } : {}),
  }
}

function newSkill(item) {
  return {
    ...(skillTextSpec(item) || {
      name: normalizeSkillName(item && item.name),
      desc: String((item && item.desc) || '').slice(0, 2000),
    }),
    audios: cleanAudioPaths(item && item.audios),
    audioFiles: [],
    status: 'open',
    rounds: 0,
    feedbacks: [],
    ...(Array.isArray(item?.mechanicIds) ? { mechanicIds: [...new Set(item.mechanicIds.map(id => id.trim()))] } : {}),
  }
}

/** Validate mechanism requirements before either package discovery or registry writes. */
export function validateTaskMechanics({ type, title, mechanic, target, skills }) {
  const references = new Set()
  for (const node of Array.isArray(skills) ? skills : []) {
    if (node?.mechanicIds === undefined) continue
    if (!Array.isArray(node.mechanicIds) || node.mechanicIds.some(id => typeof id !== 'string' || !MECHANIC_ID_RE.test(id.trim()))) {
      return { ok: false, error: '技能引用机制须为 ID 数组，ID 以小写字母开头，只含小写字母、数字或下划线，长度 1–64。' }
    }
    for (const id of node.mechanicIds) references.add(id.trim())
  }
  if (references.size && ['card', 'mode', 'mechanic'].includes(type)) {
    return { ok: false, error: '机制引用只能登记到武将任务的技能节点。' }
  }
  if (type !== 'mechanic') {
    if (target?.kind === 'mechanic') return { ok: false, error: '编辑机制必须使用 mechanic 任务类型。' }
    return { ok: true, mechanicIds: [...references] }
  }
  if (!mechanic || typeof mechanic !== 'object' || Array.isArray(mechanic) ||
      typeof mechanic.id !== 'string' || !MECHANIC_ID_RE.test(mechanic.id.trim()) || !MECHANIC_KINDS.has(mechanic.kind)) {
    return { ok: false, error: '机制需要合法的小写 ID 和 kind（skill-type、shared-rule 或 global-rule）。' }
  }
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 60) {
    return { ok: false, error: '机制名称必填，且不能超过 60 字。' }
  }
  const id = mechanic.id.trim()
  const editing = target != null
  if (editing && (target.kind !== 'mechanic' || typeof target.id !== 'string' || target.id.trim() !== id)) {
    return { ok: false, error: '编辑机制时 target.kind 须为 mechanic，且目标 ID 必须与机制 ID 一致。' }
  }
  const required = new Set(['description'])
  if (!editing) required.add('rules')
  if (!editing && mechanic.kind === 'shared-rule') required.add('invocation')
  if (!editing && mechanic.kind === 'global-rule') { required.add('activation'); required.add('scope') }
  const normalized = { id, kind: mechanic.kind }
  for (const [field, maximum] of Object.entries({ description: 1200, rules: 5000, parameters: 2000, invocation: 2000, activation: 2000, scope: 2000, end: 2000 })) {
    const value = mechanic[field] === undefined ? '' : mechanic[field]
    if (typeof value !== 'string' || value.trim().length > maximum || (required.has(field) && !value.trim())) {
      return { ok: false, error: `机制 ${field} 须为${required.has(field) ? '非空' : ''}文本，且不能超过 ${maximum} 字。` }
    }
    normalized[field] = value.trim()
  }
  return { ok: true, mechanic: normalized, mechanicIds: [] }
}

function touch(task) { task.updatedAt = Date.now() }

/** 已确认技能且登记素材齐全后可完成任务。编辑条目、模式和机制无需立绘或卡图。 */
function isCompletable(task) {
  const imageOk = task.target || task.type === 'mode' || task.type === 'mechanic' ? true : isImageFile(task.imageFile)
  const audioOk = task.skills.every((s) =>
    !(Array.isArray(s.audios) && s.audios.length) ||
    (Array.isArray(s.audioFiles) && s.audioFiles.length >= s.audios.length))
  const dieOk = !(Array.isArray(task.dieAudios) && task.dieAudios.length) ||
    (Array.isArray(task.dieAudioFiles) && task.dieAudioFiles.length >= task.dieAudios.length)
  return imageOk && audioOk && dieOk && task.skills.length > 0 && task.skills.every((s) => s.status === 'confirmed')
}

function descriptionOf(skills) {
  return Array.isArray(skills) && skills[0] && skills[0].desc ? String(skills[0].desc).slice(0, 2000) : ''
}

/**
 * 任务 ID 在登记处唯一。武将使用技能清单，卡牌和机制生成单个节点。
 * target 标记编辑已有条目。packageMeta 记录新包需求，名称取目标目录名。
 * 写入工具以登记的 writeMode 为准。
 */
export async function createTask(dshHome, { id, folder, packageMeta, packageLayout, characterLayout, type, title, mechanic, charInfo, origin, newFaction, portraitVideo, onlineRequested, onlineScope, pile, skills, image, imageSource, dieAudios, target, writeMode, modeBrief, modeNum, modeWin, modeRules }, { generationOnly = false } = {}) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    if (typeof id !== 'string' || !ID_RE.test(id.trim())) {
      return { ok: false, error: `任务ID「${id}」不合法:只允许中文/字母/数字/下划线/连字符,长度 1-64。` }
    }
    if (typeof folder !== 'string' || !ID_RE.test(folder.trim())) {
      return { ok: false, error: `扩展文件夹名「${folder}」不合法。` }
    }
    if (origin) {
      if (type !== 'character' || target || !['builtin', 'extension'].includes(origin.source) || !isEntryId(origin.id) || typeof origin.pack !== 'string' || !origin.pack) {
        return { ok: false, error: '来源武将只能用于创建新武将。' }
      }
      if (isSourceFolder(origin, folder)) return { ok: false, error: '请为衍生武将选择不同于来源的目标扩展包。' }
    }
    const mechanism = validateTaskMechanics({ type, title, mechanic, target, skills })
    if (!mechanism.ok) return mechanism
    const cleanId = id.trim()
    let metadata
    if (packageMeta != null) {
      if (target || typeof packageMeta !== 'object' || Array.isArray(packageMeta) ||
          ['author', 'intro', 'version'].some(key => packageMeta[key] != null && typeof packageMeta[key] !== 'string')) {
        return { ok: false, error: '扩展包信息只能用于新建包，作者、简介和版本须为文本。' }
      }
      metadata = {
        name: folder.trim(),
        author: (packageMeta.author ?? '').trim(),
        intro: (packageMeta.intro ?? '').trim(),
        version: (packageMeta.version ?? '').trim() || '1.0',
      }
    }
    const registry = await readRegistry(dshHome)
    if (registry.tasks.some((t) => t.id === cleanId)) {
      return { ok: false, error: `任务ID「${cleanId}」已存在,换一个(或加上日期/序号)。` }
    }
    // 模式任务可预填规则，其他规则可在回传实现结果时登记。
    const taskType = type === 'card' ? 'card' : type === 'mode' ? 'mode' : type === 'mechanic' ? 'mechanic' : 'character'
    // 卡牌只占一个验收节点，附属技能仍须分别保留原文和实现注释。
    const cardRows = taskType === 'card' && Array.isArray(skills) ? skills : []
    const cardSkills = cardRows.map(skillTextSpec).filter(Boolean)
    const skillList = taskType === 'mechanic'
      ? [newSkill({ name: title.trim(), desc: mechanism.mechanic.description })]
      : taskType === 'mode'
      ? (Array.isArray(skills) && skills.length ? skills.map(newSkill) : [])
      : taskType === 'card'
      ? [newSkill({ name: title || cardRows[0]?.name || '新卡牌', desc: descriptionOf(cardRows.filter(s => !s?.textMode)) })]
      : ((Array.isArray(skills) && skills.length ? skills : [{ name: title || '新技能', desc: '' }]).map(newSkill))
    const namesError = (taskType === 'character' && distinguishSelectedSkills(skillList)) || skillNameError(skillList)
    if (namesError) return { ok: false, error: namesError }
    const taskTarget = taskType === 'mechanic' && target
      ? { kind: 'mechanic', id: mechanism.mechanic.id }
      : target && (target.kind === 'character' || target.kind === 'card' || (taskType === 'mode' && target.kind === 'mode'))
      && typeof target.id === 'string' && (target.kind === 'mode' ? ID_RE.test(target.id.trim()) : isEntryId(target.id.trim()))
      ? { kind: target.kind, id: target.id.trim() }
      : null
    // 旧任务可省略武将类型，动态注册的模式可能需要在对话中定位。
    const onlineTargetMatches = !target || taskTarget?.kind === taskType ||
      (taskType === 'mode' && target.kind === 'mode' && target.id === '')
    // 旧版表单只要求适配武将或所选技能，反馈时不能扩大旧任务的范围。
    const online = onlineRequested === true && onlineTargetMatches
      ? { onlineRequested: true, ...(onlineScope === 'package' ? { onlineScope } : {}) }
      : {}
    const creatingCharacter = taskType === 'character' && !target;
    // 兼容早期只为武将任务记录结构的工坊。
    const layout = packageLayout ?? characterLayout
    if ((characterLayout != null && (!creatingCharacter || packageLayout != null)) ||
        (layout != null && (!metadata || !['character', 'card', 'mechanic', 'mode'].includes(type) || !['single', 'split'].includes(layout)))) {
      return { ok: false, error: '仅新建扩展包可选择单文件或模块化分文件。' }
    }
    let faction = null;
    let video = '';
    if (creatingCharacter && newFaction != null) {
      if (typeof newFaction.name !== 'string' || !newFaction.name.trim() || newFaction.name.trim().length > 60 ||
          typeof newFaction.image !== 'string' || !newFaction.image.trim() || newFaction.image.trim().length > 500) {
        return { ok: false, error: '新势力需要名称（不超过 60 字）和图片路径（不超过 500 字）。' }
      }
      faction = { name: newFaction.name.trim(), image: newFaction.image.trim() };
      const color = typeof newFaction.color === 'string' ? newFaction.color.trim() : newFaction.color;
      if (color != null && color !== '') {
        if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
          return { ok: false, error: '势力颜色须为六位十六进制 RGB，例如 #6688AA。' }
        }
        faction.color = color.toUpperCase();
      }
    }
    const characterOptionsAllowed = taskType === 'character' && (!target || taskTarget?.kind === 'character');
    if (characterOptionsAllowed && portraitVideo != null && portraitVideo !== '') {
      if (typeof portraitVideo !== 'string' || portraitVideo.trim().length > 500 || !/\.(mp4|webm|m4v|mov|ogv)$/i.test(portraitVideo.trim())) {
        return { ok: false, error: '动态立绘需要 MP4、WebM、M4V、MOV 或 OGV 视频路径（不超过 500 字）。' }
      }
      video = portraitVideo.trim();
    }
    const task = {
      id: cleanId,
      folder: folder.trim(),
      type: taskType,
      target: taskTarget,
      ...(origin ? { origin: { source: origin.source, pack: origin.pack, id: origin.id, name: origin.name } } : {}),
      title: taskType === 'mechanic' ? title.trim() : String(title || '').slice(0, 60),
      ...(taskType === 'mechanic' ? { mechanic: mechanism.mechanic } : {}),
      ...(metadata ? { packageMeta: metadata } : {}),
      ...(layout ? { packageLayout: layout } : {}),
      ...(generationOnly ? { generationOnly: true } : {}),
      charInfo: String(charInfo || '').slice(0, 500),
      newFaction: faction,
      portraitVideo: video,
      ...online,
      pile: pile && pile.join ? { join: true, entries: String(pile.entries || '').slice(0, 2000) } : { join: false, entries: '' },
      imageSource: taskType === 'mechanic' ? '' : String(imageSource ?? image ?? '').trim().slice(0, 500),
      imageFile: '',
      dieAudios: taskType === 'mechanic' ? [] : cleanAudioPaths(dieAudios),
      dieAudioFiles: [],
      skills: skillList,
      ...(cardSkills.length ? { cardSkills } : {}),
      dynamicSkills: taskType === 'mode',
      modeBrief: taskType === 'mode' ? String(modeBrief || '').slice(0, 300) : '',
      modeNum: taskType === 'mode' ? String(modeNum || '').slice(0, 10) : '',
      modeWin: taskType === 'mode' ? String(modeWin || '').slice(0, 300) : '',
      modeRules: taskType === 'mode' ? String(modeRules || '').slice(0, 5000) : '',
      writeMode: writeMode === 'manual' ? 'manual' : 'auto',
      status: 'open',
      rounds: 0,
      feedbacks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    registry.tasks.push(task)
    if (registry.tasks.length > 300) registry.tasks = registry.tasks.slice(-300)
    await writeRegistry(dshHome, registry)
    return { ok: true, task }
  })
}

export async function listTasks(dshHome, { openOnly } = {}) {
  const registry = await readRegistry(dshHome)
  const list = openOnly ? registry.tasks.filter((t) => t.status === 'open') : registry.tasks
  return list.slice().sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getTask(dshHome, taskId) {
  const registry = await readRegistry(dshHome)
  return registry.tasks.find((t) => t.id === taskId) || null
}

/** 确认后再加锁。只有源码写入或手动成品校验成功，才用新文案替换任务约定。 */
export async function commitSkillTexts(dshHome, expected, changes, deliver) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find(t => t.id === expected.id)
    if (task?.status !== 'open' || JSON.stringify(task) !== JSON.stringify(expected)) {
      return { ok: false, wrote: false, error: '确认期间任务已变化，请刷新任务后重新核对。' }
    }
    const rows = task.cardSkills || task.skills
    for (const change of changes) {
      const matches = rows.filter(s => s.skillId ? s.skillId === change.id : s.name === change.name)
      if (matches.length !== 1 || matches[0].name !== change.name) {
        return { ok: false, wrote: false, error: '任务技能无法唯一对应，请核对技能 ID 和名称。' }
      }
      const row = matches[0]
      row.desc = change.proposed
      row.textMode = 'exact'
      row.skillId = change.id
      if (change.poptip) row.poptip = true
      else delete row.poptip
    }
    const result = await deliver(task)
    if (!result.ok) return result
    touch(task)
    try {
      await writeRegistry(dshHome, registry)
      return { ...result, revisedSkillTexts: changes.length }
    } catch (error) {
      return { ...result, warnings: [...(result.warnings || []), {
        message: (result.wrote ? '源码已写入' : '手动成品已生成') + '，任务文案未能同步，请勿重复写入。' + error.message,
      }] }
    }
  })
}

/** 列表名称独立于任务 ID 和游戏内名称，整理任务时保持原有排序。 */
export async function renameTask(dshHome, input) {
  const { taskId, displayName } = input ?? {}
  if (typeof taskId !== 'string' || !taskId.trim()) return { ok: false, error: '请指定任务 ID。' }
  if (typeof displayName !== 'string' || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(displayName) || displayName.trim().length > 60) {
    return { ok: false, error: '任务名称须为不超过 60 字的单行文本。' }
  }
  const name = displayName.trim()
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: '找不到此任务，请刷新任务列表。' }
    if (name) task.displayName = name
    else delete task.displayName
    await writeRegistry(dshHome, registry)
    return { ok: true, taskId, displayName: name }
  })
}

/**
 * 重新打开已完成任务，保留技能状态、轮次和反馈。
 * 后续确认或补图仍按原有条件自动完成和归档。
 */
export async function reopenTask(dshHome, { taskId }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    task.status = 'open'
    touch(task)
    await writeRegistry(dshHome, registry)
    return { ok: true, task }
  })
}

/** 删除任务:从登记处移除整条记录(不影响扩展代码/备份/history 归档)。 */
export async function deleteTask(dshHome, taskId) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const idx = registry.tasks.findIndex((t) => t.id === taskId)
    if (idx < 0) return { ok: false, error: `找不到任务「${taskId}」` }
    const removed = registry.tasks.splice(idx, 1)[0]
    await writeRegistry(dshHome, registry)
    return { ok: true, removed }
  })
}

/**
 * 用户手动完成任务:同时确认现有技能节点并标记 done，保留轮次和反馈记录。
 * manualCompletion 记录手动完成来源，不表示新增测试经过；调用方负责归档摘要。
 * @returns {{ok:boolean, task?:object, error?:string}}
 */
export async function completeById(dshHome, { taskId, summary, notes }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const completedAt = Date.now()
    const skills = Array.isArray(task.skills) ? task.skills : []
    const changed = skills.filter((s) => s.status !== 'confirmed')
      .map((s) => ({ name: s.name, from: s.status }))
    if (task.status !== 'done' || changed.length) {
      for (const node of skills) node.status = 'confirmed'
      task.manualCompletion = { at: completedAt, changed }
    }
    task.status = 'done'
    task.updatedAt = completedAt
    if (summary) task.summary = String(summary).slice(0, 2000)
    recordTaskNotes(task, notes)
    await writeRegistry(dshHome, registry)
    return { ok: true, task }
  })
}


function findSkill(task, skillName) {
  const matches = task.skills.filter((s) => normalizeSkillName(s.name) === normalizeSkillName(skillName))
  return matches.length === 1 ? matches[0] : null
}

/** 在复制前核对媒体归属，并保持锁直到复制、交付登记和归档结束。 */
export async function withTaskMediaLock(dshHome, { taskId, folder, kind, skill, skills }, operation) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const task = await getTask(dshHome, taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    if (task.status !== 'open') return { ok: false, error: '只能给进行中的任务复制素材。' }
    if (isSourceFolder(task.origin, folder)) return { ok: false, protectedSource: true, error: '不得把衍生武将的素材写回来源扩展。' }
    if (folder !== task.folder) return { ok: false, error: '媒体目标扩展与任务所属扩展不一致。' }
    if (kind === 'image') {
      if (!['character', 'card'].includes(task.type)) return { ok: false, error: '此任务类型不接受图片。' }
    } else if (kind === 'skill' || kind === 'die') {
      if (task.type !== 'character') return { ok: false, error: '只有武将任务接受配音。' }
      if (kind === 'skill') {
        const names = skills === undefined ? [skill] : skills
        if (!Array.isArray(names) || !names.length || names.some(name => typeof name !== 'string')) return { ok: false, error: '技能配音须提供非空技能名称数组。' }
        const namesError = skillNameError(names.map(name => ({ name })))
        if (namesError) return { ok: false, error: namesError }
        for (const name of names) {
          if (!findSkill(task, name)) return { ok: false, error: `任务里没有唯一技能「${name}」。` }
        }
      }
    } else return { ok: false, error: '未知媒体类型。' }
    return operation(task)
  })
}

/**
 * 设置单个技能的状态(用户点确认无误 / AI 标记写入完成 / 打回)。
 * @param {string} status - open|written|confirmed
 */
export async function setSkillStatus(dshHome, { taskId, skill, status }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    if (!SKILL_STATUS.has(status)) return { ok: false, error: `未知状态「${status}」` }
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const node = findSkill(task, skill)
    if (!node) return { ok: false, error: `任务「${taskId}」里没有技能「${skill}」` }
    node.status = status
    if (status !== 'confirmed' && task.status === 'done') task.status = 'open'
    touch(task)
    const autoCompleted = isCompletable(task) && task.status !== 'done'
    if (autoCompleted) task.status = 'done'
    await writeRegistry(dshHome, registry)
    const confirmed = task.skills.filter((s) => s.status === 'confirmed').length
    return { ok: true, autoCompleted, task, confirmed, total: task.skills.length }
  })
}

/**
 * 已确认的技能默认保留状态。确有修改时通过 retestSkills 将其重新标为待测试。
 * 模式允许在此追加规则节点。引擎注意事项合并去重。
 */
export async function markSkillsWritten(dshHome, { taskId, skills, notes, retestSkills = [] }, gameVersion = '') {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const dynamic = task.dynamicSkills === true
    const rawNames = Array.isArray(skills) ? skills : []
    if (rawNames.some(name => typeof name !== 'string')) return { ok: false, error: 'skills 必须为技能名称数组。' }
    const taskNamesError = skillNameError(task.skills)
    if (taskNamesError) return { ok: false, error: taskNamesError }
    const originals = new Map()
    for (const rawName of rawNames) {
      const name = normalizeSkillName(rawName)
      if (!name) return { ok: false, error: '技能名称不能为空。' }
      const existing = findSkill(task, name)
      if (dynamic && existing && rawName.normalize('NFKC').trim().length > 60) {
        return { ok: false, error: `技能名称「${name}」截断后与已有技能重复，请使用不同名称。` }
      }
      if (dynamic && !existing && originals.has(name) && originals.get(name) !== rawName) {
        return { ok: false, error: `技能名称「${name}」在规范化或截断后重复，请使用不同名称。` }
      }
      // 状态清单重复回传按同一节点处理；新建动态节点的原始名称不能发生歧义。
      if (!originals.has(name)) originals.set(name, rawName)
    }
    const names = [...originals.keys()]
    if (!Array.isArray(retestSkills) || retestSkills.some((name) => typeof name !== 'string' || !names.includes(normalizeSkillName(name)))) {
      return { ok: false, error: 'retestSkills 必须是 skills 中本轮实际修改、需要重新测试的技能名称数组。' }
    }
    const retest = new Set(retestSkills.map(normalizeSkillName))
    const missing = []
    const preservedConfirmed = []
    let marked = 0
    for (const name of names) {
      const node = findSkill(task, name)
      if (!node) {
        if (dynamic && typeof name === 'string' && name.trim()) {
          const node2 = newSkill({ name: name.trim() })
          node2.status = 'written'
          task.skills.push(node2)
          marked += 1
          continue
        }
        missing.push(name)
        continue
      }
      if (node.status === 'confirmed' && !retest.has(name)) {
        preservedConfirmed.push(name)
        continue
      }
      node.status = 'written'
      marked += 1
    }
    // 只有产生待测试技能时才重开任务，重复回传已确认清单不改变完成状态。
    const reopened = task.status === 'done' && marked > 0
    if (reopened) task.status = 'open'
    const notesStored = marked && !missing.length ? recordTaskNotes(task, notes, gameVersion) : 0
    touch(task)
    await writeRegistry(dshHome, registry)
    return { ok: missing.length === 0, missing, marked, preservedConfirmed, notesStored, reopened, task }
  })
}

/**
 * 反馈:轮次+1(任务与技能各计)、日志追加、技能打回 open。
 * @param {string} [input.skill] - 具体技能名;不传则只推进任务轮次。
 */
export async function skillFeedback(dshHome, { taskId, skill, issue }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const issueText = String(issue || '').slice(0, 2000)
    if (!Array.isArray(task.feedbacks)) task.feedbacks = []
    task.rounds += 1
    task.status = 'open'
    let unknownSkill = null
    if (skill) {
      const node = findSkill(task, skill)
      if (node) {
        node.status = 'open'
        node.rounds += 1
        node.feedbacks.push({ at: Date.now(), issue: issueText })
        if (node.feedbacks.length > 50) node.feedbacks = node.feedbacks.slice(-50)
      } else unknownSkill = skill
    }
    task.feedbacks.push({ at: Date.now(), skill: skill || '', issue: issueText })
    if (task.feedbacks.length > 100) task.feedbacks = task.feedbacks.slice(-100)
    touch(task)
    await writeRegistry(dshHome, registry)
    // unknownSkill 非空 = 技能名不在任务清单里(日志/API 可见;状态照常打回 open)
    return { ok: true, unknownSkill, task }
  })
}

/**
 * 登记成功复制到包内 image/ 的图片，满足完成条件时将任务置为 done。
 * 归档由调用方处理。
 */
export async function setTaskImage(dshHome, { taskId, imageFile }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    if (!isImageFile(imageFile)) return { ok: false, error: '图片交付文件须为 image/ 下的图片相对路径。' }
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    task.imageFile = imageFile
    const autoCompleted = isCompletable(task) && task.status !== 'done'
    if (autoCompleted) task.status = 'done'
    touch(task)
    await writeRegistry(dshHome, registry)
    return { ok: true, task, autoCompleted }
  })
}

/** 追加任务级阵亡语音的已交付文件(audio/ 下相对路径,形如 die/<名>.mp3;去重)。
 * 与 setTaskImage 同语义:交付满足条件时自动置 done,归档由调用方完成。 */
export async function setDieAudioFiles(dshHome, { taskId, files }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const list = Array.isArray(files) ? files : [files]
    const clean = list.map((f) => String(f || '').trim()).filter(Boolean)
    task.dieAudioFiles = [...new Set([...(task.dieAudioFiles || []), ...clean])].slice(0, 50)
    const autoCompleted = isCompletable(task) && task.status !== 'done'
    if (autoCompleted) task.status = 'done'
    touch(task)
    await writeRegistry(dshHome, registry)
    return { ok: true, task, autoCompleted }
  })
}

/** 追加某个技能配音的已交付文件(audio/ 下相对路径,形如 skill/<名>.mp3;去重)。
 * skill 用任务里的技能显示名(与 setSkillStatus 同一 key);找不到返回 error 并附任务技能名清单。 */
export async function setSkillAudioFiles(dshHome, { taskId, skill, files }) {
  return withJsonFileLock(tasksPath(dshHome), async () => {
    const registry = await readRegistry(dshHome)
    const task = registry.tasks.find((t) => t.id === taskId)
    if (!task) return { ok: false, error: `找不到任务「${taskId}」` }
    const node = findSkill(task, skill)
    if (!node) return { ok: false, error: `任务「${taskId}」里没有技能「${skill}」(任务技能名: ${task.skills.map((s) => s.name).join('、') || '无'})` }
    const list = Array.isArray(files) ? files : [files]
    const clean = list.map((f) => String(f || '').trim()).filter(Boolean)
    node.audioFiles = [...new Set([...(node.audioFiles || []), ...clean])].slice(0, 50)
    const autoCompleted = isCompletable(task) && task.status !== 'done'
    if (autoCompleted) task.status = 'done'
    touch(task)
    await writeRegistry(dshHome, registry)
    return { ok: true, task, autoCompleted }
  })
}
