import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readBoundedUtf8 } from './package-read.js'
import { builtinRoot } from './detect.js'

const { parse } = createRequire(import.meta.url)('acorn')
const isVersion = value => typeof value === 'string' && /^\d+\.\d+\.\d+(?:\.\d+)*(?:[-+][\w.+-]+)?$/.test(value) && value.length <= 64

// 与引擎读取 window.noname_update.version 的方式对应。只接受明确的字面量，不执行游戏脚本。
function updateVersion(code) {
  const statements = parse(code, { ecmaVersion: 'latest' }).body.filter(node => !node.directive && node.type !== 'EmptyStatement')
  if (statements.length !== 1) return ''
  const assignment = statements[0].expression
  if (assignment?.type !== 'AssignmentExpression' || assignment.operator !== '=') return ''
  const { left, right } = assignment
  if (left.type !== 'MemberExpression' || !['window', 'globalThis'].includes(left.object.name) || left.computed || left.property.name !== 'noname_update') return ''
  if (right.type !== 'ObjectExpression' || right.properties.some(p => p.type !== 'Property' || p.computed)) return ''
  const fields = right.properties.filter(p => (p.key.name ?? p.key.value) === 'version')
  const value = fields.length === 1 && fields[0].value.value
  return isVersion(value) ? value : ''
}

export async function readNonameVersion(dir) {
  if (!dir) return ''
  dir = builtinRoot(dir)
  try {
    const { code } = await readBoundedUtf8(dir, join(dir, 'game', 'update.js'), 512 * 1024)
    return updateVersion(code)
  } catch (error) {
    if (error.code !== 'ENOENT') return ''
  }
  // 仅在缺少更新清单时使用游戏根目录的元数据，避免把启动器或扩展版本当作引擎版本。
  try {
    const { code } = await readBoundedUtf8(dir, join(dir, 'package.json'), 256 * 1024)
    const pkg = JSON.parse(code)
    if (['noname', '@noname/noname', '@noname/game', '@noname/electron'].includes(pkg?.name) && isVersion(pkg.version)) return pkg.version
  } catch {}
  return ''
}

function versionsFor(record, text) {
  const versions = record && Object.hasOwn(record, text) && record[text]
  return Array.isArray(versions) ? versions.filter(isVersion) : []
}

// 不忽略代码里的空白、大小写、运算符或数值，避免把不同判定合在一起。
function noteKey(value) {
  return value.trim().replace(/\r\n?/g, '\n').replace(/。$/u, '')
}

export function pruneNoteMetadata(record) {
  const retained = new Set(record.notes)
  for (const field of ['noteVersions', 'noteConfirmations']) {
    if (!record[field]) continue
    const entries = Object.entries(record[field]).filter(([text]) => retained.has(text))
    if (entries.length) record[field] = Object.fromEntries(entries)
    else delete record[field]
  }
}

// 保留旧版字符串数组。同一条经验在另一个版本再次被核实时，只补版本，不另占一行。
function appendNotes(record, notes, { gameVersion, noteVersions, capacity, submission }) {
  if (!Array.isArray(notes) || !notes.length) return 0
  const existing = Array.isArray(record.notes) ? record.notes : []
  const byKey = new Map(existing.filter(n => typeof n === 'string').map(n => [noteKey(n), n]))
  const versions = new Map(Object.entries(record.noteVersions || {}))
  const changed = new Set()
  for (const raw of notes) {
    // 模型在提交前筛选经验。归档保留旧记录原文，不重套新提交的长度和格式限制。
    if (typeof raw !== 'string' || (submission && raw.length > 500) || !raw.trim()) continue
    const value = submission ? raw.trim().replace(/^(?:[-*•]|\d+[.、])\s+/u, '').trim() : raw
    const key = noteKey(value)
    const text = byKey.get(key) ?? value
    const previous = versions.get(text)
    const known = Array.isArray(previous) ? previous.filter(isVersion) : []
    const incoming = submission ? [gameVersion].filter(isVersion) : versionsFor(noteVersions, raw)
    const combined = [...new Set([...known, ...incoming])]
    if (byKey.has(key) && combined.length === known.length) continue
    if (!byKey.has(key)) {
      byKey.set(key, text)
      existing.push(text)
    }
    if (combined.length) versions.set(text, combined)
    changed.add(text)
    if (submission && changed.size === 2) break
  }
  if (changed.size) {
    record.notes = existing.slice(-capacity)
    if (versions.size) record.noteVersions = Object.fromEntries(versions)
    pruneNoteMetadata(record)
  }
  return changed.size
}

export function recordTaskNotes(task, notes, gameVersion = '') {
  return appendNotes(task, notes, { gameVersion: task.generationOnly ? '' : gameVersion, capacity: 20, submission: true })
}

export function recordPackageNotes(history, notes, gameVersion) {
  return appendNotes(history, notes, { gameVersion, capacity: 100, submission: true })
}

// 归档合并多轮经验，不再套用单次提交上限。
export function archiveNotes(record, notes, noteVersions, capacity) {
  return appendNotes(record, notes, { noteVersions, capacity, submission: false })
}

export function historyNoteView(history, gameVersion) {
  const items = []
  for (const [index, text] of history.notes.entries()) {
    if (typeof text !== 'string' || !text.trim()) continue
    const versions = versionsFor(history.noteVersions, text)
    const confirmed = versionsFor(history.noteConfirmations, text)
    const matches = isVersion(gameVersion) && (versions.includes(gameVersion) || confirmed.includes(gameVersion))
    items.push({ index, text, versions, confirmed, matches })
  }
  return { gameVersion, items, matching: items.filter(note => note.matches).map(note => note.text) }
}
