/**
 * noname-kit 锚点区块:区块化读写的文本核心(纯函数,无 IO)。
 *
 * 独占行的属性使用行注释，紧凑属性与机制、模式对象使用配对的行内注释。
 *   //#noname-kit-begin skill:cs_tianfa
 *   cs_tianfa: { ... },        ← 区块内文(含结尾逗号)
 *   //#noname-kit-end skill:cs_tianfa
 *
 * 无锚存量文件支持「虚拟区块」:静态解析内容表的真实属性位置,
 * 用于目录、按块读取与保真校验;
 * 区块化写入只接受已经核实边界的锚点。
 */

import { sourceSections, sourceProperties, sourceStructure, commentTrivia } from './module-parser.js'
import { ENTRY_ID_SOURCE, isEntryId } from './entry-id.js'
import { mechanicBodies } from './mechanics.js'

// CRLF 文件的锚点行允许以回车结尾。
const BEGIN_RE = new RegExp('^[ \\t]*//#noname-kit-begin\\s+([\\w]+):(' + ENTRY_ID_SOURCE + ')[ \\t\\r]*$', 'u')
const END_RE = new RegExp('^[ \\t]*//#noname-kit-end\\s+([\\w]+):(' + ENTRY_ID_SOURCE + ')[ \\t\\r]*$', 'u')
const ANCHOR_LINE_RE = /^[ \t]*\/\/#noname-kit-(begin|end)\s+/

function anchorBegin(kind, id) { return `//#noname-kit-begin ${kind}:${id}` }
function anchorEnd(kind, id) { return `//#noname-kit-end ${kind}:${id}` }

/**
 * 查找与 text[openIndex] 配对的右花括号，跳过字符串和注释。
 * 模板插值递归解析，正则字面量可能干扰匹配。找不到配对时返回 -1。
 */
export function matchBrace(text, openIndex) {
  if (text[openIndex] !== '{') return -1
  let depth = 0
  for (let i = openIndex; i < text.length; i++) {
    const c = text[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return i }
    else if (c === "'" || c === '"' || c === '`') i = skipString(text, i)
    else if (c === '/' && text[i + 1] === '/') i = skipLineComment(text, i)
    else if (c === '/' && text[i + 1] === '*') i = skipBlockComment(text, i)
  }
  return -1
}

function skipString(text, i) {
  const q = text[i]
  i++
  for (; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') { i++; continue }
    if (q === '`' && c === '$' && text[i + 1] === '{') {
      const close = matchBrace(text, i + 1)
      i = close >= 0 ? close : text.length
      continue
    }
    if (c === q) return i
  }
  return i
}

function skipLineComment(text, i) {
  while (i < text.length && text[i] !== '\n') i++
  return i
}

function skipBlockComment(text, i) {
  const end = text.indexOf('*/', i + 2)
  return end >= 0 ? end + 1 : text.length
}

/** Enumerate static descriptor sections and top-level singular/plural tables. */
export function findAllSections(code, name, options = {}) { return sourceSections(code, name, options) }

/** 结构键黑名单:这些名字是布局骨架,不是内容 ID,绝不当作区块。
 * 导出给 validate.js 的 ID 收集共用(容器套容器如 package.card.card 会让
 * card/character/skill 被误收为内容 ID,污染前缀检查与防丢护栏)。 */
export const STRUCTURAL_NAMES = new Set([
  'skill', 'translate', 'character', 'card', 'package', 'help', 'config',
  'content', 'precontent', 'arenaReady', 'name', 'author', 'version',
  'editable', 'connect', 'type', 'list',
])

/** Direct, static properties with exact source offsets. */
export function sectionProperties(code, open, close, options = {}) { return sourceProperties(code, open, close, options) }

/** 扫描锚点区块(按文本顺序):[{key, kind, id, start, end, innerStart, innerEnd, text}]。 */
// 紧凑对象使用行内注释，边界必须与语法树条目的首尾完全一致。
const INLINE_RE = new RegExp('^#noname-kit-(begin|end) (\\w+):(' + ENTRY_ID_SOURCE + ')$', 'u')
function inlineMarker(edge, key) { return '/*#noname-kit-' + edge + ' ' + key + '*/' }

function inlineComments(code, options) {
  if (!code.includes('/*#noname-kit-')) return []
  const markers = []
  for (const c of sourceStructure(code, options).comments) {
    if (c.type !== 'Block') continue
    const match = INLINE_RE.exec(c.value)
    if (match && isEntryId(match[3])) markers.push({ start:c.start, end:c.end, edge:match[1], kind:match[2], id:match[3], key:match[2] + ':' + match[3] })
  }
  return markers
}

export function scanAnchored(code, options = {}) {
  const lines = code.split('\n')
  const out = []
  let cur = null
  let offset = 0
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]
    if (cur === null) {
      const m = BEGIN_RE.exec(line)
      if (m && isEntryId(m[2])) {
        cur = { key: m[1] + ':' + m[2], kind: m[1], id: m[2], start: offset, innerStart: offset + line.length + 1 }
      }
    } else {
      const m = END_RE.exec(line)
      if (m && m[1] + ':' + m[2] === cur.key) {
        const innerEnd = offset
        const end = offset + line.length + 1
        out.push({ ...cur, innerEnd, end })
        cur = null
      }
    }
    offset += line.length + 1
  }
  const stack = []
  for (const marker of inlineComments(code, options)) {
    if (marker.edge === 'begin') { stack.push(marker); continue }
    const begin = stack.pop()
    if (!begin || begin.key !== marker.key) continue
    out.push({ key:begin.key, kind:begin.kind, id:begin.id, inline:true,
      start:begin.start, innerStart:begin.end, innerEnd:marker.start, end:marker.end })
  }
  if (out.length) out.sort((a,b) => a.start - b.start)
  for (const b of out) b.text = code.slice(b.innerStart, b.innerEnd)
  return out
}

/** Only unique real entries bounded by genuine comment markers are writable. */
export function scanEffectiveAnchored(code, options = {}) {
  const raw = scanAnchored(code, options)
  if (!raw.length) return []
  const comments = new Set(sourceStructure(code, options).comments.filter(c => c.type === 'Line').map(c => c.start))
  const commentAt = at => comments.has(at + (code.slice(at).match(/^[ \t]*/)?.[0].length || 0))
  const entries = BLOCK_KINDS.flatMap(kind => virtualCandidates(code, kind, options))
  return raw.filter(b => {
    const hits = entries.filter(x => x.key === b.key)
    if (hits.length !== 1 || raw.filter(x => x.key === b.key).length !== 1) return false
    const entry = hits[0]
    if (entry.readOnly || entry.contiguous === false || entry.start < b.innerStart || entry.end >= b.innerEnd) return false
    if (b.inline) return entry.start === b.innerStart && entry.end + 1 === b.innerEnd
    if (BODY_KINDS.includes(b.kind)) return false
    if (!commentAt(b.start) || !commentAt(b.innerEnd) || b.text.split('\n').some(l => ANCHOR_LINE_RE.test(l))) return false
    return commentTrivia(code, b.innerStart, entry.start, false, options)
      && commentTrivia(code, entry.end + 1, b.innerEnd, true, options)
  })
}

/** Merge validated anchors and remaining real entries, including partially indexed files. */
export function scanBlocks(code, options = {}) {
  const anchored = new Map(scanEffectiveAnchored(code, options).map(b => [b.key, b]))
  const blocks = []
  for (const kind of BLOCK_KINDS) {
    const candidates = virtualCandidates(code, kind, options), counts = new Map()
    for (const b of candidates) counts.set(b.key, (counts.get(b.key) || 0) + 1)
    for (const b of candidates) {
      const ambiguous = !!b.ambiguous || counts.get(b.key) > 1
      const hit = !ambiguous && anchored.get(b.key)
      blocks.push({ key: b.key, kind: b.kind, id: b.id, lines: (hit?.text || b.text).split('\n').length, virtual: !hit, ...(ambiguous ? { ambiguous: true, start: b.start, end: b.end } : {}) })
    }
  }
  const model = sourceStructure(code, options)
  return { anchored: anchored.size > 0, blocks, ...(model.parseError ? { error: model.parseError } : {}) }
}

// 目录中可读的条目不一定有可写锚点。读写两端使用同一条修改建议。
export function unindexedHint(block) {
  if (block.contiguous === false) return '名称和说明在源码中不连续。读取结果是拼接展示，请按 file 读取原文，用 edits 分别定位，勿整段替换。'
  if (block.ambiguous || block.readOnly) return '该条目没有唯一可用的区块索引。请按 file 核对实际定义，用唯一原文 edits 精确修改。'
  return '该条目尚无可写索引，可用唯一原文 edits 修改或在工坊为整个扩展包建立区块索引。'
}

/** Read true entries; invalid legacy marker keys cannot expose nested configuration. */
export function extractBlock(code, kind, id, options = {}) {
  const key = kind + ':' + id
  const choices = virtualCandidates(code, kind, options).filter(x => x.id === id)
  if (choices.length !== 1 || choices[0].ambiguous) return null
  const hit = scanEffectiveAnchored(code, options).find(b => b.key === key)
  return hit ? hit.text : choices[0].text
}

/** 内容块种类:skill / card / character 三种条目形状相同(区段: { 名字: {...} }),
 *  translate 有 name+desc 合并逻辑、单独处理。 */
export const CONTENT_KINDS = ['skill', 'card', 'character']
const PROPERTY_KINDS = [...CONTENT_KINDS, 'translate']
const BODY_KINDS = ['mechanic', 'mode']
export const BLOCK_KINDS = [...PROPERTY_KINDS, ...BODY_KINDS]
const bodyCache = new WeakMap()

// 只收录本文件内具有静态 ID 的真实对象。注册语句和跨模块引用不获得写入范围。
export function bodyBlocks(code, options = {}) {
  const model = sourceStructure(code, options)
  if (bodyCache.has(model)) return bodyCache.get(model)
  const file = String(options.file || '').replaceAll('\\', '/')
  const rows = mechanicBodies(code, file).map(item => ({ ...item, kind: 'mechanic' }))
  const modes = new Map()
  for (const { kind, id, descriptor, dynamic } of model.registrations) {
    if (kind !== 'mode' || descriptor?.file !== file || !isEntryId(id)) continue
    const { open: start, close: end } = descriptor
    if (model.objects.get(start)?.close !== end) continue
    const key = id + ':' + start
    if (!modes.has(key)) modes.set(key, { kind, id, start, end, readOnly: !!dynamic })
  }
  rows.push(...modes.values())
  const out = rows.map(row => ({
    ...row, key: row.kind + ':' + row.id, text: code.slice(row.start, row.end + 1),
    readOnly: row.readOnly || rows.some(other => other !== row && other.start === row.start),
  }))
  bodyCache.set(model, out)
  return out
}

function virtualCandidates(code, kind, options = {}) {
  const out = []
  if (BODY_KINDS.includes(kind)) return bodyBlocks(code, options).filter(item => item.kind === kind)
  for (const sec of findAllSections(code, kind, options)) {
    const props = sectionProperties(code, sec.open, sec.close, options)
    if (kind !== 'translate') {
      for (const p of props) {
        const types = kind === 'skill' ? ['ObjectExpression'] : ['ObjectExpression', 'ArrayExpression', 'NewExpression']
        if (!isEntryId(p.name) || STRUCTURAL_NAMES.has(p.name) || !types.includes(p.valueType)) continue
        if (p.valueType === 'NewExpression' && !(kind === 'character' && p.readOnly && p.characterConstructor)) continue
        out.push({ key: kind + ':' + p.name, kind, id: p.name, start: p.start, end: p.end, readOnly: !!(p.readOnly || p.indirect), skillIds: p.skillIds, skillsDynamic: p.skillsDynamic, text: code.slice(p.start, p.end + 1) })
      }
      continue
    }
    const groups = new Map()
    for (const [index, p] of props.entries()) {
      if (!isEntryId(p.name) || p.valueType === 'ObjectExpression') continue
      const id = p.name.replace(/_info$/, '')
      if (!isEntryId(id)) continue
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push({ ...p, index })
    }
    for (const [id, parts] of groups) {
      const start = parts[0].start, end = parts[parts.length - 1].end
      const contiguous = parts.every((p, i) => i === 0 || (p.index === parts[i - 1].index + 1 &&
        commentTrivia(code, parts[i - 1].end + 1, p.start, true, options)))
      const ambiguous = new Set(parts.map(p => p.name)).size !== parts.length
      out.push({ key: 'translate:' + id, kind, id, start, end, contiguous, ambiguous, readOnly: ambiguous || parts.some(p => p.readOnly || p.indirect),
        text: contiguous ? code.slice(start, end + 1) : parts.map(p => code.slice(p.start, p.end + 1)).join(',\n') })
    }
  }
  return out
}

function uniqueVirtual(code, kind, options = {}) {
  const seen = new Set()
  return virtualCandidates(code, kind, options).filter(b => !seen.has(b.key) && seen.add(b.key))
}
export function virtualSkillBlocks(code, options = {}) { return uniqueVirtual(code, 'skill', options) }
export function virtualCardBlocks(code, options = {}) { return uniqueVirtual(code, 'card', options) }
export function virtualCharacterBlocks(code, options = {}) { return uniqueVirtual(code, 'character', options) }
export function virtualTranslateBlocks(code, options = {}) { return uniqueVirtual(code, 'translate', options) }
export function virtualBlocks(code, kind, options = {}) { return uniqueVirtual(code, kind, options) }

function normalizeBlockCode(kind, raw) {
  let code = String(raw || '').replace(/\s+$/, '')
  if (CONTENT_KINDS.includes(kind) || kind === 'translate') {
    if (!code.endsWith(',')) code += ','
  }
  return code
}

function inlineWrap(key, body) {
  return inlineMarker('begin', key) + body + inlineMarker('end', key)
}

function anchorWrap(key, body) {
  const [kind, id] = key.split(':')
  return anchorBegin(kind, id) + '\n' + body + '\n' + anchorEnd(kind, id)
}

function insertPoint(code, kind, options = {}) {
  const all = scanEffectiveAnchored(code, options).filter((b) => b.kind === kind)
  if (all.length) {
    // 按区段归属统计同 kind 的锚点，将新块插到锚点最多的主体区段末尾；无法定位区段时使用该 kind 的最后一个锚点。
    const secs = findAllSections(code, kind, options)
    const bySec = new Map()
    for (const b of all) {
      const sec = secs.filter((s) => b.start > s.open && b.start < s.close).sort((a, b) => (a.close - a.open) - (b.close - b.open))[0]
      if (!sec) continue
      if (!bySec.has(sec)) bySec.set(sec, [])
      bySec.get(sec).push(b)
    }
    if (bySec.size) {
      let bestBlocks = null
      let bestCount = -1
      for (const blocks of bySec.values()) {
        if (blocks.length > bestCount) { bestBlocks = blocks; bestCount = blocks.length }
        else if (blocks.length === bestCount) bestBlocks = null
      }
      if (!bestBlocks) return null
      const last = bestBlocks.at(-1)
      // 行内区块的逗号留在区块外，插入新条目时放在它前面。
      return last.inline ? { before: last.start } : last.end
    }
    return all[all.length - 1].end
  }
  // 无锚时:挑"真正装着条目"的那个同名区段插入。嵌套布局(老式扩展常见的
  // card:{ card:{…} })里外层容器只有一个同名骨架键、条目全在内层,插到外层
  // 会让新条目挂到错误的对象层级上。
  let best = null
  let bestCount = -1
  const secs = findAllSections(code, kind, options)
  for (const sec of secs) {
    if (secs.some(inner => inner.open > sec.open && inner.close < sec.close)) continue
    const count = sectionProperties(code, sec.open, sec.close, options).filter((p) => !STRUCTURAL_NAMES.has(p.name)).length
    if (count > bestCount) { best = sec; bestCount = count }
    else if (count === bestCount) best = null
  }
  if (!best) return null
  const nl = code.indexOf('\n', best.open)
  return nl >= 0 && nl < best.close && commentTrivia(code, best.open + 1, nl, false, options) ? nl + 1 : null
}

/**
 * 区块组装:把提交的块替换/插入进旧文件,其余文本逐字节保留。
 * 纯文本操作;任何错误整单拒绝并返回原码。
 * @returns {{code:string, applied:string[], deleted:string[], errors:string[]}}
 */
export function assembleBlocks(oldCode, blocks = [], edits = [], deletes = [], options = {}) {
  const errors = []
  const applied = []
  const deleted = []
  let code = oldCode

  const raw = scanAnchored(oldCode, options)
  const effective = scanEffectiveAnchored(oldCode, options)
  const real = BLOCK_KINDS.flatMap(kind => virtualCandidates(oldCode, kind, options))
  const invalid = raw.filter(b => !effective.some(x => x.start === b.start && x.end === b.end))
  for (const item of blocks) {
    if (!item || !BLOCK_KINDS.includes(item.kind) || !isEntryId(item.id)) errors.push('区块种类或 ID 格式无效')
  }
  for (const key of deletes) {
    const parts = typeof key === 'string' ? key.split(':') : []
    if (parts.length !== 2 || !BLOCK_KINDS.includes(parts[0]) || !isEntryId(parts[1])) errors.push('删除区块键格式无效')
  }
  if (errors.length) return { code: oldCode, applied, deleted, errors }
  const targets = [...deletes, ...blocks.map(item => item.kind + ':' + item.id)]
  for (const key of targets) {
    const hit = effective.find(b => b.key === key)
    const entries = real.filter(b => b.key === key)
    if (BODY_KINDS.includes(key.split(':')[0]) && (!hit || deletes.includes(key))) {
      errors.push('机制和模式区块只能替换已有的唯一对象。新增或移除时需同时核对声明、注册及其调用位置。')
    }
    if (hit && effective.some(b => b.key !== key && targets.includes(b.key) && b.start < hit.end && b.end > hit.start)) {
      errors.push('不能同时修改重叠的区块，请分别选择模式主体或内部条目。')
    }
    if (!hit && entries.length) {
      errors.push('区块「' + key + '」' + unindexedHint(entries.length > 1 ? { ambiguous: true } : entries[0]))
    } else if (invalid.some(b => b.key === key || entries.some(e => b.start <= e.end && b.end > e.start))) {
      errors.push('区块「' + key + '」涉及无效旧索引，请核对文件后在工坊为扩展包建立区块索引。')
    } else if (!hit && deletes.includes(key)) {
      errors.push(`要删除的区块「${key}」不存在(现存区块可用 listBlocks 查看)`)
    }
  }

  if (options.requireIndex && targets.length && !effective.length && !errors.length) {
    errors.push('当前文件没有可写区块索引。用 noname_read_extension 只传 folder 和 block 查找已有定义，按返回的 file 写入。未索引时可用唯一原文 edits 修改。')
  }
  const seen = new Set()
  for (const item of blocks) {
    const key = item.kind + ':' + item.id
    if (seen.has(key)) errors.push(`区块「${key}」重复提交,一次只提交一份`)
    seen.add(key)
  }
  if (errors.length) return { code: oldCode, applied, deleted, errors }

  // 从文件末尾向前删除，保留尚未处理的源码偏移。
  const delRegions = effective.filter((b) => deletes.includes(b.key)).sort((a, b) => b.start - a.start)
  for (const r of delRegions) {
    if (r.inline) {
      // 只去掉该属性后面的分隔逗号，紧邻的注释归原文所有。
      const comma = code.slice(r.end).match(/^(?:\s|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*,/)
      if (comma) {
        const at = r.end + comma[0].length - 1
        code = code.slice(0, at) + code.slice(at + 1)
      }
    }
    code = code.slice(0, r.start) + code.slice(r.end)
    deleted.push(r.key)
  }

  // 删除后重新扫描，再从后向前替换已有区块。
  const cur = new Map((delRegions.length ? scanEffectiveAnchored(code, options) : effective).map((b) => [b.key, b]))
  const replacing = []
  const inserting = []
  for (const item of blocks) {
    const key = item.kind + ':' + item.id
    const hit = cur.get(key)
    const body = normalizeBlockCode(item.kind, item.code)
    const inline = inlineWrap(key, body.trim().replace(/,$/, '').trimEnd())
    const wrapped = anchorWrap(key, body)
    if (hit) replacing.push({ key, wrapped:hit.inline ? inline : wrapped, region: hit })
    else inserting.push({ key, kind: item.kind, wrapped, inline })
  }
  for (const r of replacing.sort((a, b) => b.region.start - a.region.start)) {
    // 区间 [start,end) 含末尾换行;wrapped 自身不带,补一个防前后锚点粘连
    code = code.slice(0, r.region.start) + r.wrapped + (r.region.inline ? '' : '\n') + code.slice(r.region.end)
    applied.push(r.key)
  }

  for (const kind of PROPERTY_KINDS) {
    const list = inserting.filter((x) => x.kind === kind)
    if (!list.length) continue
    const at = insertPoint(code, kind, options)
    if (at == null) { errors.push(`文件中找不到唯一安全的 ${kind} 插入位置,请核对目标文件和区块索引,或使用唯一原文 edits`); continue }
    if (typeof at === 'object') code = code.slice(0, at.before) + list.map(x => x.inline + ',').join('') + code.slice(at.before)
    else code = code.slice(0, at) + list.map((x) => x.wrapped).join('\n') + '\n' + code.slice(at)
    for (const x of list) applied.push(x.key)
  }

  // 依次对已组装的内容应用精确补丁。任一补丁失败即返回原文。
  for (const e of edits) {
    if (typeof e?.find !== 'string' || !e.find || typeof e.replace !== 'string') {
      errors.push('edits:find 必须是非空原文,replace 必须是字符串')
      continue
    }
    let count = 0
    let idx = -1
    let pos = 0
    while ((pos = code.indexOf(e.find, pos)) >= 0) { count++; idx = pos; pos += e.find.length }
    if (count === 0) errors.push(`edits:未找到目标文本(必须从当前代码原样复制):「${e.find.slice(0, 60)}」`)
    else if (count > 1) errors.push(`edits:目标文本出现 ${count} 次,无法唯一定位:「${e.find.slice(0, 60)}」`)
    else code = code.slice(0, idx) + e.replace + code.slice(idx + e.find.length)
  }
  if (blocks.length) {
    let current = scanEffectiveAnchored(code, options)
    // 整体替换模式时，模型可能只提交对象字面量。只在这次替换的对象内补齐可定位的内部条目。
    const owners = current.filter(b => b.kind === 'mode' && seen.has(b.key))
    if (owners.length) {
      const children = PROPERTY_KINDS.flatMap(kind => virtualCandidates(code, kind, options))
      const marked = new Set(scanAnchored(code, options).map(b => b.key))
      const additions = children.filter(b => !b.readOnly && b.contiguous !== false && !marked.has(b.key)
        && owners.some(o => o.innerStart < b.start && b.end < o.innerEnd)
        && children.filter(other => other.key === b.key).length === 1)
      for (const b of additions.sort((a,b) => b.start - a.start)) {
        code = code.slice(0, b.start) + inlineWrap(b.key, b.text) + code.slice(b.end + 1)
      }
      if (additions.length) current = scanEffectiveAnchored(code, options)
      for (const child of effective) {
        if (child.kind === 'mode' || !effective.some(o => o.kind === 'mode' && seen.has(o.key)
            && o.innerStart < child.start && child.end <= o.innerEnd)) continue
        if (!current.some(b => b.key === child.key)) errors.push('模式内部的区块「' + child.key + '」丢失或无法定位，请保留原条目或单独修改。')
      }
    }
    const indexed = new Set(current.map(b => b.key))
    for (const item of blocks) {
      const key = item.kind + ':' + item.id
      if (!indexed.has(key)) errors.push('区块「' + key + '」未形成唯一有效索引,已放弃写入')
    }
  }
  if (errors.length) return { code: oldCode, applied: [], deleted: [], errors }
  return { code, applied, deleted, errors }
}

/**
 * 全文覆盖只允许已存在、唯一的内容条目改变。其余全文(含 imports、precontent、
 * 骨架、注释及行尾)原样比较。不把非连续翻译条目之间的文本纳入授权范围。
 * bare ID 兼容旧调用;kind:id 可缩小到单种条目。添加/删除/歧义使用区块或精确 edits。
 */
export function checkFidelity(oldCode, newCode, scopeIds = [], options = {}) {
  if (!Array.isArray(scopeIds) || scopeIds.some((id) => {
    if (typeof id !== 'string') return true
    const parts = id.split(':')
    return parts.length === 1 ? !isEntryId(id)
      : parts.length !== 2 || ![...CONTENT_KINDS, 'translate'].includes(parts[0]) || !isEntryId(parts[1])
  })) {
    return { ok: false, changed: ['editScope 格式无效'] }
  }
  // 全文覆盖保留既有保守边界:含正则/除法或模板插值时不授予覆盖区间,
  // 仍允许原文不变,否则要求精确 edits(直接在旧文本组装,无需推断授权范围)。
  const uncertain = (text) => {
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (c === "'" || c === '"' || c === '`') {
        const end = skipString(text, i)
        if (c === '`' && text.slice(i, end).includes('${')) return true
        i = end
      } else if (c === '/' && text[i + 1] === '/') i = skipLineComment(text, i)
      else if (c === '/' && text[i + 1] === '*') i = skipBlockComment(text, i)
      else if (c === '/') return true
    }
    return false
  }
  if (oldCode !== newCode && (uncertain(oldCode) || uncertain(newCode))) {
    return { ok: false, changed: ['无法可靠划分全文授权区间,请使用精确 edits'] }
  }
  const scope = new Set(scopeIds)
  const collect = (code) => {
    const items = []
    for (const kind of [...CONTENT_KINDS, 'translate']) {
      for (const sec of findAllSections(code, kind, options)) {
        for (const p of sectionProperties(code, sec.open, sec.close, options)) {
          if (!isEntryId(p.name) || p.readOnly || p.indirect) continue
          if (kind === 'translate' ? code[p.end] === '}' : STRUCTURAL_NAMES.has(p.name) || !(kind === 'skill' ? '}' : '}]').includes(code[p.end])) continue
          const id = kind === 'translate' ? p.name.replace(/_info$/, '') : p.name
          items.push({ ...p, id, kind, key: kind + ':' + p.name, text: code.slice(p.start, p.end + 1) })
        }
      }
    }
    return items.sort((a, b) => a.start - b.start)
  }
  const oldBlocks = collect(oldCode), newBlocks = collect(newCode)
  const allowed = (b) => scope.has(b.id) || scope.has(b.kind + ':' + b.id)
  const changed = []
  for (const id of scope) {
    if (!oldBlocks.some((b) => id === b.id || id === b.kind + ':' + b.id)) changed.push('editScope 未识别条目:' + id)
  }
  for (const items of [oldBlocks, newBlocks]) {
    for (const b of items.filter(allowed)) {
      if (items.filter((other) => other.key === b.key).length !== 1
        || items.some((other) => other !== b && other.start <= b.end && other.end >= b.start)) {
        changed.push('editScope 区间不唯一:' + b.key)
      }
    }
  }
  // 分段数组而非拼接哨兵字符串:原文不能伪造哨兵来吞掉未授权文本。
  const outside = (code, items) => {
    const parts = []
    let at = 0
    for (const b of items.filter(allowed)) {
      parts.push(code.slice(at, b.start), b.key)
      at = b.end + 1
    }
    parts.push(code.slice(at))
    return JSON.stringify(parts)
  }
  if (outside(oldCode, oldBlocks) !== outside(newCode, newBlocks)) {
    for (const b of oldBlocks.filter((b) => !allowed(b))) {
      if (!newBlocks.some((nb) => nb.key === b.key && nb.text === b.text)) changed.push(b.id)
    }
    changed.push('文件骨架/imports/precontent/范围外文本(含行尾)')
  }
  return { ok: changed.length === 0, changed: [...new Set(changed)] }
}

function normalizeForCompare(code) {
  return code.split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\r/g, '')
}

/**
 * 为可定位条目插入锚点，并在需要时补齐行尾逗号。
 * 自检剥离锚点并归一行尾逗号后，须恢复原文。
 */
export function migrateCode(oldCode, options = {}) {
  // 重建索引时先移除旧锚点。
  const base = scanAnchored(oldCode, options).length ? stripAnchors(oldCode, options) : oldCode
  const items = []
  for (const kind of BLOCK_KINDS) items.push(...virtualCandidates(base, kind, options))
  /* 按源码位置排序区块，使共享插入偏移处的 begin/end 锚保持原文顺序，避免不同 kind 的相邻区块交叉。 */
  items.sort((a, b) => (a.start - b.start) || (a.end - b.end))
  if (!items.length) {
    const { parseError } = sourceStructure(base, options)
    if (parseError) return { error: '源码解析失败，未建立索引。' + parseError }
    // ES Module 入口可能只引用其他文件，索引应建立在实际声明条目的模块里。
    if (/(^|\n)\s*import\s+[\w{*\s"']/.test(base) || /(^|\n)\s*export\s+(default|let|const|var|\{)/.test(base)) {
      return { totalEntries: 0, error: '该文件未发现可锚定的内容条目;ES Module 多文件结构请指定实际定义条目的模块文件,也可在工坊建立全包索引。' }
    }
    return { totalEntries: 0, error: '未能识别出可锚定的区块(武将、卡牌、技能、翻译、机制或模式)——该文件可能是非常规格式,请走全文模式处理。' }
  }
  // 手动迁移可保留冲突定义，只为能唯一定位的条目建索引；默认严格模式不变。
  const totalEntries = items.length
  const skipped = []
  if (options.allowPartial === true) {
    const counts = new Map()
    for (const b of items) counts.set(b.key, (counts.get(b.key) || 0) + 1)
    const safe = []
    for (const b of items) {
      const reason = counts.get(b.key) > 1 ? 'duplicate-key' : b.readOnly ? 'read-only' : b.contiguous === false ? 'non-contiguous' : ''
      if (reason) skipped.push({ key: b.key, reason })
      else safe.push(b)
    }
    if (!safe.length) return { error: '未找到可安全建立索引的唯一条目;原文件未改动，请使用唯一原文 edits 精确修改。', skipped, totalEntries }
    items.splice(0, items.length, ...safe)
  }
  if (items.some(b => b.readOnly)) return { error: '该文件包含只读或间接内容定义,不能安全建立可写索引;请使用唯一原文 edits 精确修改。' }
  if (items.some(b => b.contiguous === false || items.filter(x => x.key === b.key).length !== 1)) {
    return { error: '条目重复或翻译条目不连续,无法安全建立区块索引;请使用唯一原文 edits 精确修改。' }
  }
  const eol = base.includes('\r\n') ? '\r\n' : '\n'
  // 按位置聚合插入(同一边界:前块 end 锚先于后块 begin 锚),再从后往前落位
  const byAt = new Map()
  const addAt = function (at, text) {
    const parts = byAt.get(at) || []
    if (parts.length && !parts[parts.length - 1].endsWith('\n')) parts.push('\n')
    parts.push(text)
    byAt.set(at, parts)
  }
  let inserted = 0
  let commas = 0
  for (const b of items) {
    const ls = base.lastIndexOf('\n', b.start) + 1
    let le = base.indexOf('\n', b.end + 1)
    if (le < 0) le = base.length
    inserted += 2
    // 不在 return、export default 或同行相邻属性之间引入换行，也不移动分隔符。
    if (BODY_KINDS.includes(b.kind) || !commentTrivia(base, ls, b.start, false, options) ||
        !commentTrivia(base, b.end + 1, le, true, options)) {
      addAt(b.start, inlineMarker('begin', b.key))
      addAt(b.end + 1, inlineMarker('end', b.key))
      continue
    }
    if (le < base.length) le++
    addAt(ls, anchorBegin(b.kind, b.id) + eol)
    addAt(le, anchorEnd(b.kind, b.id) + eol)
    // 在 end 锚前补齐缺少的条目逗号，便于后续插入。跳过尾部空白时包含 CRLF 中的回车，确保逗号位于内容行末。
    let last = le - 1
    while (last > ls && /[ \t\r\n]/.test(base[last])) last--
    /* 仅当区块结束位置也是该行最后一个有效字符时补逗号，避免修改外层对象或语句的结束符。 */
    if (base[last] !== ',' && last === b.end) { addAt(last + 1, ','); commas++ }
  }
  let code = base
  for (const at of [...byAt.keys()].sort((a, b) => b - a)) {
    code = code.slice(0, at) + byAt.get(at).join('') + code.slice(at)
  }
  // 自检:剥锚点 + 行尾逗号归一后,必须与原文件一致
  // (锚点行与收尾逗号是迁移仅有的两类合法差异;代码被移动/改写都会在此暴露)
  if (normalizeForCompare(stripEolCommas(stripAnchors(code, options))) !== normalizeForCompare(stripEolCommas(base))) {
    return { error: '锚点插入自检失败(除锚点行与收尾逗号外内容发生变化),已放弃写入。' }
  }
  const verified = scanEffectiveAnchored(code, options)
  if (verified.length !== items.length || items.some(b => !verified.some(x => x.key === b.key))) {
    return { error: '锚点有效性自检失败,已放弃写入。' }
  }
  return { code, inserted, commas, blocks: items.length, ...(skipped.length ? { partial: true, skipped, totalEntries } : {}) }
}

/** 迁移自检用:剥掉行尾逗号(迁移合法差异=新增锚点行与收尾逗号;CRLF 行尾的 \r 一并剥)。 */
function stripEolCommas(code) {
  return code.split('\n').map((l) => l.replace(/[ \t\r]*$/, '').replace(/,$/, '')).join('\n')
}

/** 只剥除语法树中的索引注释，字符串和模板内的同形文本必须保留。 */
export function stripAnchors(code, options = {}) {
  const inline = inlineComments(code, options)
  if (inline.length) {
    let at = 0
    const parts = []
    for (const marker of inline) {
      parts.push(code.slice(at, marker.start))
      at = marker.end
    }
    code = parts.join('') + code.slice(at)
  }
  const comments = new Set(sourceStructure(code, options).comments.filter(c => c.type === 'Line').map(c => c.start))
  let offset = 0
  return code.split('\n').filter(line => {
    const slash = offset + (line.match(/^[ \t]*/)?.[0].length || 0)
    offset += line.length + 1
    return !(ANCHOR_LINE_RE.test(line) && comments.has(slash))
  }).join('\n')
}
