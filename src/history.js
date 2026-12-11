/** 任务、注意事项和备份登记保存在各扩展包的 noname-kit.history.json。 */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { extRootOf, safeFolderPath } from './write.js'
import { readJsonSafe, writeJsonAtomicSync, withJsonFileLock } from './store.js'

const HISTORY_FILE = 'noname-kit.history.json'

function emptyHistory() {
  return { version: 1, tasks: [], notes: [], backups: [] }
}

function folderPath(nonameDir, folder) {
  const { full } = safeFolderPath(nonameDir, folder)
  return full
}

export async function readHistory(nonameDir, folder) {
  return withJsonFileLock(join(folderPath(nonameDir, folder), HISTORY_FILE), async () => {
    /* 通过 store.js 安全读取历史；JSON 损坏时先保留 .corrupt-<时间戳> 副本，再使用空历史，避免后续保存静默覆盖损坏内容。 */
    const file = join(folderPath(nonameDir, folder), HISTORY_FILE)
    const parsed = await readJsonSafe(file, emptyHistory())
    const history = { ...emptyHistory(), ...parsed }
    // 旧记录的字段可能不是数组，须先归一才能追加条目。
    if (!Array.isArray(history.tasks)) history.tasks = []
    if (!Array.isArray(history.notes)) history.notes = []
    if (!Array.isArray(history.backups)) history.backups = []
    return history
  })
}

async function updateHistory(nonameDir, folder, mutate) {
  return withJsonFileLock(join(folderPath(nonameDir, folder), HISTORY_FILE), async () => {
    const full = folderPath(nonameDir, folder)
    const history = await readHistory(nonameDir, folder)
    mutate(history)
    writeJsonAtomicSync(join(full, HISTORY_FILE), history)
    return history
  })
}

/**
 * 按 taskId 更新任务归档，合并摘要、注意事项和轮次。
 * 自动归档和手动完成同一任务时，不重复添加记录。
 */
export async function archiveTask(nonameDir, { folder, taskId, kind, summary, notes, rounds }) {
  return withJsonFileLock(join(folderPath(nonameDir, folder), HISTORY_FILE), async () => {
    const full = folderPath(nonameDir, folder)
    const history = await readHistory(nonameDir, folder)
    let entry = taskId ? history.tasks.find((t) => t.taskId === taskId) : null
    if (!entry) {
      entry = {
        id: 'task-' + Date.now(),
        taskId: taskId || null,
        folder,
        kind: ['card', 'mode', 'mechanic'].includes(kind) ? kind : 'character',
        summary: '',
        notes: [],
        rounds: 1,
        at: Date.now(),
      }
      history.tasks.push(entry)
      if (history.tasks.length > 200) history.tasks = history.tasks.slice(-200)
    }
    if (summary) entry.summary = String(summary).slice(0, 2000)
    entry.rounds = Math.max(entry.rounds || 1, Number(rounds) || 1)
    if (Array.isArray(notes) && notes.length) {
      for (const n of notes) {
        const v = String(n).slice(0, 500)
        if (v && !history.notes.includes(v)) history.notes.push(v)
        if (v && !entry.notes.includes(v)) entry.notes.push(v)
      }
      if (history.notes.length > 100) history.notes = history.notes.slice(-100)
      if (entry.notes.length > 20) entry.notes = entry.notes.slice(-20)
    }
    entry.updatedAt = Date.now()
    writeJsonAtomicSync(join(full, HISTORY_FILE), history)
    return { ok: true, task: entry, totalTasks: history.tasks.length }
  })
}

/** 记录一次写入事件(供备份清单展示)。 */
export async function recordBackup(nonameDir, folder, backupFile) {
  if (!backupFile) return
  return updateHistory(nonameDir, folder, (history) => {
    history.backups.push({ file: backupFile, at: Date.now() })
    if (history.backups.length > 50) history.backups = history.backups.slice(-50)
  })
}

/**
 * 备份滚动清理的登记同步:备份文件被 pruneBackups 删除后,把 history.backups
 * 里指向它们的条目(含「回滚自 x」类文案条目)一并移除,避免登记指向不存在的文件。
 */
export async function pruneBackupRecords(nonameDir, folder, removedFiles) {
  if (!Array.isArray(removedFiles) || !removedFiles.length) return
  const norm = (s) => String(s || '').split('\\').join('/')
  const removed = new Set(removedFiles.map(norm))
  const removedBase = new Set(removedFiles.map((f) => norm(f).split('/').pop()))
  await updateHistory(nonameDir, folder, (history) => {
    if (!Array.isArray(history.backups)) return
    history.backups = history.backups.filter((b) => {
      const f = norm(b && b.file)
      if (!f) return true
      const base = f.split('/').pop()
      // basename 匹配只用于无路径的登记(如「回滚自 x」文案),防跨目录同名误删
      return !removed.has(f) && !(removedBase.has(base) && !f.includes('/'))
    })
  })
}

/** 删除一条注意点(历史页修剪用;不动 tasks 归档)。 */
export async function deleteNote(nonameDir, folder, index) {
  return withJsonFileLock(join(folderPath(nonameDir, folder), HISTORY_FILE), async () => {
    const full = folderPath(nonameDir, folder)
    const history = await readHistory(nonameDir, folder)
    /* 删除位置必须是范围内整数；拒绝 NaN 与小数，防止 splice 的索引转换误删其他注意点。 */
    if (!Number.isInteger(index) || !Array.isArray(history.notes) || index < 0 || index >= history.notes.length) {
      return { ok: false, error: '注意点不存在' }
    }
    history.notes.splice(index, 1)
    writeJsonAtomicSync(join(full, HISTORY_FILE), history)
    return { ok: true, noteCount: history.notes.length }
  })
}

/** 列出 extension 目录下所有带历史的扩展(历史面板用)。 */
export async function listExtensionHistories(nonameDir) {
  const root = extRootOf(nonameDir)
  let folders
  try { folders = await readdir(root, { withFileTypes: true }) } catch { return [] }
  const out = []
  for (const entry of folders) {
    if (!entry.isDirectory()) continue
    try {
      const history = await readHistory(nonameDir, entry.name)
      const last = history.tasks[history.tasks.length - 1]
      const totalRounds = history.tasks.reduce((sum, t) => sum + (t.rounds || 1), 0)
      out.push({
        folder: entry.name,
        taskCount: history.tasks.length,
        totalRounds,
        noteCount: history.notes.length,
        backupCount: history.backups.length,
        lastTask: last ? { summary: last.summary, kind: last.kind, at: last.at } : null,
      })
    } catch (error) {
      // One unreadable package must not hide other packages or look like empty history.
      out.push({
        folder: entry.name,
        taskCount: null,
        totalRounds: null,
        noteCount: null,
        backupCount: null,
        lastTask: null,
        error: error && error.message || String(error),
      })
    }
  }
  return out.sort((a, b) => (b.lastTask?.at || 0) - (a.lastTask?.at || 0))
}
