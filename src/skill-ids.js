import { sourceModel } from './module-parser.js'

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
  const changed = new Map(), old = new Map(), local = new Set()
  if (!translations.length) return changed
  // 多个模块可能已有不同的同键翻译。原样保留任一旧值不算新增覆盖。
  for (const row of previous.model.tables) {
    if (row.kind !== 'translate') continue
    if (row.file === translations[0].file) local.add(row.id)
    if (!old.has(row.id)) old.set(row.id, new Set())
    old.get(row.id).add(row.literalValue ?? row.text)
  }
  for (const row of translations) {
    if (old.has(row.id) && !old.get(row.id).has(row.literalValue ?? row.text)) {
      const id = row.id.replace(/_info$/, '')
      // 新文件另写同键、不同值的翻译，与原文件内修改文案不同。
      changed.set(id, changed.get(id) || !local.has(row.id))
    }
  }
  return changed
}

function holders(model) {
  const result = new Map()
  for (const row of model.tables) {
    if (row.kind !== 'character' && row.kind !== 'card') continue
    for (const id of row.skillIds || []) {
      if (!result.has(id)) result.set(id, new Map())
      result.get(id).set(row.kind + ':' + row.id, row)
    }
  }
  return result
}

// 区块替换后可能只剩一份实现。允许单独共用或修改，但不能新增引用并同时改写原技能。
function checkReplacement(previous, next, file, rows = [], translations, report) {
  const oldHolders = holders(previous.model), newHolders = holders(next.model)
  const names = new Set(rows.filter(row => row.owner && !row.skillId && row.name).map(row => row.name))
  const before = previous.modules.get(file), after = next.modules.get(file)
  const changed = changedTranslations(previous, translations)
  for (const id of new Set([...next.localIds, ...changed.keys()])) {
    const held = oldHolders.get(id)
    if (!held) continue
    const old = previous.definitions.get(id), current = next.definitions.get(id)
    if (old?.size !== 1 || current?.size !== 1) continue
    const [source] = old.values(), [replacement] = current.values()
    const codeChanged = source.file === file && replacement.file === file &&
      before.slice(source.start, source.end) !== after.slice(replacement.start, replacement.end)
    if (!codeChanged && !changed.has(id)) continue
    const added = [...(newHolders.get(id)?.keys() || [])].some(key => !held.has(key))
    const [holder] = held.values()
    // 分文件或多人共用时，保留既有的异名覆盖保护。单文件原地返工不依赖表单名称。
    const label = previous.model.displayNames.get(id)
    const differentName = (holder.file !== file || held.size > 1) && label && names.size && !names.has(label) && !rows.some(row =>
      row.skillId === id || (row.owner?.id && held.has(row.owner.kind + ':' + row.owner.id)))
    if (!added && !changed.get(id) && !differentName) continue
    const field = codeChanged ? '实现' : '名称或描述'
    report('同包技能 ID 冲突「' + id + '」。本次写入会改写「' + holder.id + '」持有的技能' + field + '（' +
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
  const translations = next.model.tables.filter(row => row.file === file && row.kind === 'translate' &&
    next.definitions.has(row.id.replace(/_info$/, '')))
  const guardReplacement = sources.size && (next.localIds.size || translations.length)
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
    if (guardReplacement) checkReplacement(previous, next, file, skillTexts, translations, report)
  }
  if (coverage?.gaps.length || next.model.errors.length || next.model.unresolved.some(item => item.kind === 'skill')) {
    warnings.push({ message: '部分源码或技能注册无法静态解析，技能 ID 冲突检查仅覆盖已识别的实现。' })
  }
  return { errors, warnings }
}
