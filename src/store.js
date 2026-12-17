/** 安全读写 JSON 状态文件。写入使用同目录临时文件与 rename；解析失败时将原文件留档为 .corrupt-<时间戳>，再返回空值，保留可恢复内容。 */

import { existsSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { AsyncLocalStorage } from 'node:async_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const lockContext = new AsyncLocalStorage()
const fileQueues = new Map()

async function runLockFrame(key, operation, inherited) {
  const frame = { active: true, tail: Promise.resolve() }
  const context = new Map(inherited || [])
  context.set(key, frame)
  try { return await lockContext.run(context, operation) }
  finally {
    await frame.tail
    frame.active = false
  }
}

/** 锁住完整读改写和相关副作用；同一文件的并列嵌套操作仍按进入顺序执行。 */
export async function withJsonFileLock(file, operation, { timeoutMs = 30000 } = {}) {
  await mkdir(dirname(file), { recursive: true })
  const canonical = join(await realpath(dirname(file)), basename(file))
  const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical
  const inherited = lockContext.getStore()
  const held = inherited?.get(key)
  const enqueue = async (queue, previous) => {
    let release
    const ticket = new Promise(resolve => { release = resolve })
    queue.set(key, ticket)
    await previous?.catch(() => {})
    return { ticket, release }
  }
  if (held?.active) {
    const previous = held.tail
    let release
    held.tail = new Promise(resolve => { release = resolve })
    await previous
    try { return await runLockFrame(key, operation, inherited) }
    finally { release() }
  }
  const { ticket, release } = await enqueue(fileQueues, fileQueues.get(key))
  const lockFile = canonical + '.lock'
  let handle
  try {
    const deadline = Date.now() + timeoutMs
    let retries = 0
    for (;;) {
      try { handle = await open(lockFile, 'wx'); break }
      catch (error) {
        // Windows 上锁文件正被另一进程移除时，独占创建可能短暂返回 EPERM。
        // 仅重试创建，不删除已有锁。持续拒绝访问时保留原始错误。
        if (process.platform === 'win32' && error.code === 'EPERM' && retries < 3 && Date.now() < deadline) {
          retries++
          await delay(20)
          continue
        }
        if (error.code !== 'EEXIST') throw error
        // 不抢占旧锁：慢操作或暂停进程仍可能持锁，超时应报错而不是并发覆盖。
        if (Date.now() >= deadline) throw Object.assign(new Error(`状态文件正在使用，锁等待超时: ${lockFile}`), { code: 'NNK_STORE_LOCK_TIMEOUT' })
        await delay(20)
      }
    }
    await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: Date.now() }))
    return await runLockFrame(key, operation, inherited)
  } finally {
    try {
      if (handle) { await handle.close(); await unlink(lockFile) }
    } finally {
      release()
      if (fileQueues.get(key) === ticket) fileQueues.delete(key)
    }
  }
}

const warned = new Set()
function warnOnce(key, message) {
  if (warned.has(key)) return
  warned.add(key)
  console.warn('[noname-kit] ' + message)
}

/** 把损坏文件改名留档;返回备份路径或 null。 */
function stashCorrupt(file, ts) {
  try {
    const dest = `${file}.corrupt-${ts || Date.now()}`
    renameSync(file, dest)
    pruneCorruptStashes(file)
    return dest
  } catch {
    return null
  }
}

/** 每个状态文件只保留最近三份损坏留档，供排查或手动恢复。 */
function pruneCorruptStashes(file) {
  try {
    const dir = dirname(file)
    const prefix = basename(file) + '.corrupt-'
    const olds = readdirSync(dir).filter((n) => n.startsWith(prefix)).sort()
    for (const n of olds.slice(0, Math.max(0, olds.length - 3))) {
      try { unlinkSync(join(dir, n)) } catch { }
    }
  } catch { }
}

/**
 * 同步读 JSON:文件不存在/为空 → 返回 fallback;内容坏 → 备份后返回 fallback。
 * @param {string} file 绝对路径
 * @param {object} fallback 解析失败时的返回值(调用方传新对象,避免共享可变状态)
 */
export function readJsonSafeSync(file, fallback) {
  if (!existsSync(file)) return fallback
  let raw = ''
  try {
    const size = statSync(file).size
    if (size === 0) return fallback      /* 空文件 = 还没写过,不算损坏 */
    raw = readFileSync(file, 'utf8')
  } catch {
    return fallback
  }
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const dest = stashCorrupt(file)
      warnOnce(file, `状态文件形状异常(不是对象),已留档为 ${dest || '(留档失败)'}:${file}`)
      return fallback
    }
    return parsed
  } catch (error) {
    const dest = stashCorrupt(file)
    warnOnce(file, `状态文件解析失败(${error.message}),已留档为 ${dest || '(留档失败)'} 并按空处理——原内容没有被覆盖,可从该文件恢复:${file}`)
    return fallback
  }
}

/** 异步版(与同步版同语义)。 */
export async function readJsonSafe(file, fallback) {
  if (!existsSync(file)) return fallback
  let raw = ''
  try {
    if (statSync(file).size === 0) return fallback
    raw = await readFile(file, 'utf8')
  } catch {
    return fallback
  }
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const dest = stashCorrupt(file)
      warnOnce(file, `状态文件形状异常(不是对象),已留档为 ${dest || '(留档失败)'}:${file}`)
      return fallback
    }
    return parsed
  } catch (error) {
    const dest = stashCorrupt(file)
    warnOnce(file, `状态文件解析失败(${error.message}),已留档为 ${dest || '(留档失败)'} 并按空处理——原内容没有被覆盖,可从该文件恢复:${file}`)
    return fallback
  }
}

/** 原子替换 JSON，保留原始写入错误。 */
export function writeJsonAtomicSync(file, value) {
  const tmp = join(dirname(file), `.${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.tmp`)
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
    renameSync(tmp, file)
  } catch (error) {
    try { unlinkSync(tmp) } catch { /* 清理失败不影响报错 */ }
    throw error
  }
}

/** 异步版原子写:写临时文件后 rename。 */
export async function writeJsonAtomic(file, value) {
  const { writeFile, rename } = await import('node:fs/promises')
  const tmp = join(dirname(file), `.${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.tmp`)
  try {
    await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
    await rename(tmp, file)
  } catch (error) {
    try { await (await import('node:fs/promises')).unlink(tmp) } catch { }
    throw error
  }
}
