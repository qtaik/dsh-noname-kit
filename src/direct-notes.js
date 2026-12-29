import { normalizeEntryFile } from './entry-file.js'
import { readNonameVersion } from './history-notes.js'
import { savePackageNotes } from './history.js'

// 一次直接交付可能跨多个文件。只在同一会话、同一轮、同一包的修改都成功后接收一次经验。
export function createDirectNotes(onSessionEvent) {
  const turns = new WeakMap()
  onSessionEvent((session, event) => {
    if (event.type === 'turn/start' || event.type === 'turn/end' || event.type === 'agent-preset/selected') turns.delete(session)
  })

  function state(session, root, folder) {
    if (!session || !root || !folder) return
    let turn = turns.get(session)
    if (!turn || turn.root !== root) {
      turn = { root, packages: new Map() }
      turns.set(session, turn)
    }
    const key = process.platform === 'win32' ? folder.toLowerCase() : folder
    if (!turn.packages.has(key)) turn.packages.set(key, { files: new Map() })
    return turn.packages.get(key)
  }

  return {
    firstRead(session, root, folder) {
      const pack = state(session, root, folder)
      if (!pack || pack.read) return false
      pack.read = true
      return true
    },

    async write(session, root, args, run) {
      const pack = state(session, root, args.folder)
      if (!pack) return run()
      if (args.taskId || args.writeMode === 'manual') {
        pack.ineligible = true
        return run()
      }
      const file = normalizeEntryFile(args.file)
      const attempt = { ok: false }
      pack.files.set(process.platform === 'win32' ? file.toLowerCase() : file, attempt)
      const version = await readNonameVersion(root)
      const result = await run()
      if (result.ok && result.wrote && !result.infoError) {
        attempt.ok = true
        if (result.changed) {
          if (pack.version !== undefined && pack.version !== version) pack.ineligible = true
          pack.version = version
        }
      }
      return result
    },

    async save(session, root, { folder, notes }) {
      const pack = state(session, root, folder)
      if (!pack || pack.ineligible || pack.version === undefined || [...pack.files.values()].some(file => !file.ok)) {
        return { ok: false, error: '仅限本轮直接对话已成功改写的扩展包。工坊任务请随任务登记，勿为记录经验重写源码。' }
      }
      if (pack.submitted) return { ok: false, error: '该包本轮已提交过注意点，无需重复提交。' }
      pack.submitted = true
      try {
        const notesStored = await savePackageNotes(root, folder, notes, pack.version)
        return { ok: true, notesStored, gameVersion: pack.version }
      } catch (error) {
        return { ok: false, error: '注意点未保存，已交付的源码不受影响。' + error.message }
      }
    },
  }
}
