import { sourceModel } from './module-parser.js'
import { ownerSkills } from './rule-review.js'

// 只登记技能表和加载期注册中的实现对象。武将的 skills、翻译、派生技能引用不占用 ID。
function indexSkills(modules, target) {
  const definitions = new Map(), localIds = new Set()
  const file = modules.has('extension.js') ? 'extension.js' : modules.keys().next().value
  if (!file) return { definitions }
  const model = sourceModel(modules.get(file), {
    file, modules, allModules: true,
    skillDefinition(id, file, start, end) {
      if (file === target) localIds.add(id)
      if (!definitions.has(id)) definitions.set(id, new Map())
      definitions.get(id).set(file + ':' + start, { file, start, end })
    },
  })
  return { definitions, model, modules, localIds }
}

function location(modules, item) {
  const prefix = modules.get(item.file).slice(0, item.start)
  const line = 1 + (prefix.match(/\r\n?|\n/g)?.length || 0)
  const column = item.start - Math.max(prefix.lastIndexOf('\n'), prefix.lastIndexOf('\r'))
  return item.file + ':' + line + ':' + column
}

const resolution = '共用技能请只引用原 ID，不要重复定义。若是不同技能，请保留原实现，为新技能换用未占用的 ID，并同步修改新技能的引用和翻译。'

// 分文件时，技能写入被拒后，模型仍可能单独提交同一个 ID 的翻译。
function changedTranslations(previous, translations) {
  const changed = new Set(), old = new Map()
  if (!translations.length) return changed
  // 多个模块可能已有不同的同键翻译。原样保留任一旧值不算新增覆盖。
  for (const row of previous.model.tables) {
    if (row.kind !== 'translate') continue
    if (!old.has(row.id)) old.set(row.id, new Set())
    old.get(row.id).add(row.literalValue ?? row.text)
  }
  for (const row of translations) {
    if (old.has(row.id) && !old.get(row.id).has(row.literalValue ?? row.text)) {
      changed.add(row.id.replace(/_info$/, ''))
    }
  }
  return changed
}

// 区块替换会抹掉旧实现，最终只剩一份定义。分文件时新武将也可能尚未写入。
function checkReplacement(previous, next, file, owner, rows, translations, report) {
  const held = new Set(ownerSkills(previous.model, owner))
  const requested = ownerSkills(next.model, owner)
  const bound = new Set(rows.map(row => row.skillId))
  const names = new Set(rows.filter(row => !row.skillId && row.name).map(row => row.name))
  const before = previous.modules.get(file), after = next.modules.get(file)
  const changed = changedTranslations(previous, translations)
  for (const id of new Set([...next.localIds, ...changed])) {
    if (bound.has(id)) continue
    const old = previous.definitions.get(id), current = next.definitions.get(id)
    if (old?.size !== 1 || current?.size !== 1) continue
    const [source] = old.values(), [replacement] = current.values()
    const codeChanged = source.file === file && replacement.file === file &&
      before.slice(source.start, source.end) !== after.slice(replacement.start, replacement.end)
    // 先写武将再写技能时，刚填入的引用不能单独证明用户在编辑原技能。
    const label = previous.model.displayNames.get(id)
    const differentName = (!owner.id || !held.has(id)) && label && names.size &&
      (!names.has(label) || next.model.displayNames.get(id) !== label)
    if (!codeChanged && !(changed.has(id) && differentName)) continue
    if (!differentName && (held.has(id) || (requested && !requested.includes(id)))) continue
    const holder = previous.model.tables.find(row => {
      if (!['character', 'card'].includes(row.kind) || !row.skillIds?.includes(id)) return false
      if (row.kind !== owner.kind) return true
      if (owner.id) return row.id !== owner.id
      const title = previous.model.displayNames.get(row.id)
      return title && title !== owner.title
    })
    if (!holder) continue
    const field = codeChanged ? '实现' : '名称或描述'
    report('同包技能 ID 冲突「' + id + '」。本次新增技能会改写「' + holder.id + '」持有的技能' + field + '（' +
      location(previous.modules, source) + '）。')
  }
}

export function checkSkillIds(file, code, before, { modules, coverage, skillTexts } = {}) {
  const errors = [], warnings = []
  const sources = new Map(modules)
  // Windows 同一路径大小写可能不同，必须替换原文件，不能把新旧两份一起算。
  if (process.platform === 'win32' && !sources.has(file)) {
    file = [...sources.keys()].find(name => name.toLowerCase() === file.toLowerCase()) || file
  }
  if (before != null) sources.set(file, before)
  const candidate = new Map(sources).set(file, code)
  const next = indexSkills(candidate, file)
  const duplicates = [...next.definitions].filter(([, sites]) => sites.size > 1)
  const owner = sources.size && skillTexts?.find(row => row.owner && !row.skillId)?.owner
  const translations = owner && next.model.tables.filter(row => row.file === file && row.kind === 'translate' &&
    next.definitions.has(row.id.replace(/_info$/, '')))
  const guardReplacement = owner && (next.localIds.size || translations.length)
  if (duplicates.length || guardReplacement) {
    const previous = indexSkills(sources)
    const report = message => { if (errors.length < 6) errors.push({ message: message + (errors.length ? '' : resolution) }) }
    for (const [id, sites] of duplicates) {
      // 历史重名不妨碍无关修改或逐步修复。
      const existing = sites.size <= (previous.definitions.get(id)?.size || 0)
      if (existing && (!next.localIds.has(id) || warnings.length >= 3)) continue
      const paths = [...sites.values()].slice(0, 4).map(item => location(candidate, item))
      const message = '同包技能 ID 冲突「' + id + '」，发现 ' + sites.size + ' 处实现（' + paths.join('、') + '）。'
      if (existing) warnings.push({ message: '原包已有' + message + '请核对归属，不要自动替换或删除。' })
      else report(message)
      if (errors.length === 6) break
    }
    if (guardReplacement) checkReplacement(previous, next, file, owner, skillTexts, translations, report)
  }
  if (coverage?.gaps.length || next.model.errors.length || next.model.unresolved.some(item => item.kind === 'skill')) {
    warnings.push({ message: '部分源码或技能注册无法静态解析，技能 ID 冲突检查仅覆盖已识别的实现。' })
  }
  return { errors, warnings }
}
