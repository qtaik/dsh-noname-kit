/** 在本机常见位置探测无名杀本体目录。前两层允许任意目录名，更深层沿 noname、无名及 resources/app/www/src 等壳目录搜索。 */
import { readdir } from 'node:fs/promises'
import { existsSync, lstatSync, readdirSync, readlinkSync, statSync } from 'node:fs'
import { join } from 'node:path'

const NAME_RE = /noname|无名/i
const SHELL_DIRS = new Set(['resources', 'app', 'www', 'game', 'src'])
const SKIP_DIRS = new Set([
  'node_modules', 'Windows', 'Program Files', 'Program Files (x86)',
  '$Recycle.Bin', 'System Volume Information', 'AppData', 'assets',
  'audio', 'font', 'image', 'card', 'character', 'extension', 'noname',
])
const MAX_CANDIDATES = 8

// DSH Go 的兼容引擎直接挂载 /sdcard。Direct 引擎的 Node 使用主机路径，
// 只翻译用户填写的共享存储前缀，挂载位置由宿主提供。
export const phoneEngine = Boolean(process.env.DSH_GO_RUNTIME_ROOT)
export function enginePath(path) {
  if (!phoneEngine || typeof path !== 'string') return path
  // 宿主的目录浏览器可能返回“手机存储”快捷方式。只识别该固定链接，其他链接仍由原写入边界处理。
  const shortcut = process.env.HOME && join(process.env.HOME, '手机存储')
  if (shortcut && path.startsWith(shortcut + '/')) {
    try { if (readlinkSync(shortcut) === '/sdcard') path = '/sdcard' + path.slice(shortcut.length) }
    catch { return path }
  }
  if (path !== '/sdcard' && !path.startsWith('/sdcard/')) return path
  return globalThis[Symbol.for('dsh.go.direct')]?.toHost(path) ?? path
}

// 官方 APK 会优先读取共享目录中的同名文件。将参考源码解压到「本体」，
// 让游戏继续使用 APK 内的引擎，扩展仍写入共享目录下的 extension/。
export function builtinRoot(dir) {
  if (phoneEngine && dir) {
    const source = join(dir, '本体')
    try {
      if (lstatSync(source, { throwIfNoEntry: false })?.isDirectory() &&
          !existsSync(join(dir, 'noname.js')) && statSync(join(source, 'noname.js'), { throwIfNoEntry: false })?.isFile()) return source
    } catch { /* 扫描时跳过无权读取的目录 */ }
  }
  return dir
}

// 扫描和设置使用同一规则。仅恢复已知目录时允许批次切换中暂缺 extension/。
export function isGameDir(dir, pending) {
  if (!dir) return false
  try {
    const stat = name => statSync(join(dir, name), { throwIfNoEntry: false })
    const extension = stat('extension')
    if (extension && !extension.isDirectory()) return false
    if (builtinRoot(dir) !== dir) return true
    if (!extension && !pending?.(dir)) return false
    return stat('noname.js')?.isFile() || ['noname', 'game'].some(name => stat(name)?.isDirectory())
  } catch { return false }
}

async function scan(dir, depth, matched, out) {
  // 命名匹配可沿子目录继承，用于识别嵌套较深的整合包。
  if (depth > (matched ? 8 : 4) || out.length >= MAX_CANDIDATES) return
  let entries
  try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const name = entry.name
    // 壳目录及名字匹配 noname 或无名的目录不受 SKIP 剪枝限制，交由递归条件和游戏根标记判断。
    if (SKIP_DIRS.has(name) && !SHELL_DIRS.has(name.toLowerCase()) && !NAME_RE.test(name)) continue
    const full = join(dir, name)
    const nameMatched = matched || NAME_RE.test(name)
    if (isGameDir(full)) {
      out.push(full)
      if (out.length >= MAX_CANDIDATES) return
      continue // 游戏根本身不再往下扫
    }
    // 前两层无条件深入(游戏可能套在任意名字的文件夹里);
    // 更深的层只沿"名字匹配/祖先匹配/壳目录"走,避免全盘乱扫。
    if (depth < 2 || nameMatched || SHELL_DIRS.has(name.toLowerCase())) {
      await scan(full, depth + 1, nameMatched, out)
    }
  }
}

/**
 * 列出 extension/ 下已安装的扩展包，按包名排序。
 * @param {string} nonameDir - 游戏本体目录。
 * @param {number} [limit=100] - 设置页摘要上限；已有包选择传 Infinity 读取完整目录。
 * @returns {string[]}
 */
export function listExtensionFolders(nonameDir, limit = 100) {
  try {
    return readdirSync(join(nonameDir, 'extension'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .slice(0, limit)
  } catch {
    return []
  }
}

/**
 * 返回本机探测到的候选游戏根目录列表。
 * @param {string[]} [rootsOverride] - 测试注入:替换默认的盘符/用户目录扫描起点。
 * @returns {Promise<string[]>}
 */
export async function detectCandidates(rootsOverride) {
  const roots = [...(rootsOverride || [])]
  if (!rootsOverride && phoneEngine) {
    roots.push(enginePath('/sdcard'))
    if (process.env.HOME) roots.push(process.env.HOME)
  } else if (!rootsOverride) {
    if (process.platform === 'win32') {
      for (const letter of ['C', 'D', 'E', 'F', 'G']) roots.push(`${letter}:\\`)
    } else {
      roots.push('/')
    }
    roots.push(join(process.env.USERPROFILE || process.env.HOME || '', 'Desktop'))
    roots.push(join(process.env.USERPROFILE || process.env.HOME || '', 'Downloads'))
  }
  const out = []
  for (const root of roots) {
    if (out.length >= MAX_CANDIDATES) break
    await scan(root, 1, false, out)
  }
  return [...new Set(out)]
}
