/** 扩展源码读写：检查路径与代码，在覆盖前备份到包内 backup/。 */
import { copyFile as copyFileRaw, mkdir as mkdirRaw, readFile, readdir, writeFile as writeFileRaw, unlink as unlinkRaw, stat, rename as renameRaw } from 'node:fs/promises'
import { lstatSync } from 'node:fs'
import { isUtf8 } from 'node:buffer'
import {withBatchWrite} from './batch.js'
import { ENTRY_ID_SOURCE, isEntryId } from './entry-id.js'
import { join, resolve, basename, relative, sep, dirname, parse, posix } from 'node:path'
import { validateFileCode, syntaxCheck, collectDefinedIds, localModuleImports, entryLayoutHint } from './validate.js'
import { inspectMechanics, listMechanics, hasMechanicCandidates } from './mechanics.js'
import { checkChangedCards } from './card-checks.js'
import { changedRuleFacts, checkSkillTexts, onlySkillTextChanges } from './rule-review.js'
import { normalizeEntryFile } from './entry-file.js'
import { scanEffectiveAnchored, unindexedHint, scanBlocks, extractBlock, assembleBlocks, checkFidelity, migrateCode, stripAnchors, findAllSections, sectionProperties, virtualCharacterBlocks, virtualCardBlocks, virtualBlocks, BLOCK_KINDS, bodyBlocks } from './blocks.js'

import { PACKAGE_READ_LIMITS, loadPackageSources, packageBlocks, packageTables, readCoverage, readGap, readBoundedUtf8, pageRead } from './package-read.js'

const FOLDER_RE = /^[\w\u4e00-\u9fff-]{1,64}$/

/** 多文件包扫描时跳过素材、备份和依赖目录。 */
const SKIP_DIRS = new Set(['backup', 'image', 'audio', 'node_modules', '.git'])
const packageWriters = new Map()
// 供只读武将目录察觉工坊写入和回滚，外部编辑由用户手动刷新。
export let extensionRevision = 0

// 同一扩展包内，读取旧源码、检查 ID 和写入必须排队，否则并发新增的两个模块都可能看到 ID 空闲。
export async function withPackageWriteLock(folder, run) {
  const key = process.platform === 'win32' ? resolve(folder).toLowerCase() : resolve(folder)
  const previous = packageWriters.get(key)
  let release
  const ticket = new Promise(done => { release = done })
  packageWriters.set(key, ticket)
  await previous
  try { return await run() }
  finally {
    release()
    if (packageWriters.get(key) === ticket) packageWriters.delete(key)
  }
}

/** Reject links in every existing component, including the selected root and leaf.
 * A lexical path inside extension/ may otherwise follow a Windows junction outside it. */
export function assertNoLinkPath(target) {
  const full = resolve(target), root = parse(full).root
  let current = root
  for (const part of ['', ...full.slice(root.length).split(sep).filter(Boolean)]) {
    if (part) current = join(current, part)
    let entry
    try { entry = lstatSync(current) } catch (error) { if (error.code === 'ENOENT') return; throw error }
    if (entry.isSymbolicLink()) throw Object.assign(new Error('路径含目录链接或符号链接，拒绝扩展文件操作: ' + current), { code: 'NNK_UNSAFE_PATH' })
  }
}
// Recheck each mutation boundary after awaits; do not follow existing linked targets.
async function mkdir(target, options) { assertNoLinkPath(target); return mkdirRaw(target, options) }
async function copyFile(from, to) { assertNoLinkPath(from); assertNoLinkPath(to); return copyFileRaw(from, to) }
async function writeFile(target, data, options) { assertNoLinkPath(target); return writeFileRaw(target, data, options) }
async function rename(from, to) { assertNoLinkPath(from); assertNoLinkPath(to); return renameRaw(from, to) }
async function unlink(target) { assertNoLinkPath(target); return unlinkRaw(target) }

export function extRootOf(nonameDir) {
  return join(resolve(nonameDir), 'extension')
}

function assertFolderName(folder) {
  if (typeof folder !== 'string' || !FOLDER_RE.test(folder)) {
    throw new Error(`非法的扩展文件夹名「${folder}」:只允许中文/字母/数字/下划线/连字符,长度 1-64。`)
  }
}

/** 校验文件夹名并解析出安全绝对路径;逃逸直接抛错。 */
export function safeFolderPath(nonameDir, folder) {
  assertFolderName(folder)
  const root = extRootOf(nonameDir)
  const full = resolve(root, folder)
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error('路径越界:目标不在 extension 目录内。')
  }
  assertNoLinkPath(full)
  return { root, full }
}

/**
 * 解析「条目文件」参数(ES Module 多文件包的条目在子目录模块里,如
 * character/character.js)。file 缺省 = extension.js(单文件包,完全向后兼容);
 * 只允许包内相对 .js 路径,禁 ..,resolve 后必须仍在包目录内。
 * @returns {{rel:string, full:string}} rel 为 POSIX 斜杠相对路径
 */
export function safeEntryFilePath(nonameDir, folder, file) {
  const { full: folderFull } = safeFolderPath(nonameDir, folder)
  const rel = normalizeEntryFile(file)
  const full = resolve(folderFull, rel)
  if (!full.startsWith(folderFull + sep)) {
    throw new Error('路径越界:目标文件不在扩展包目录内。')
  }
  assertNoLinkPath(full)
  return { rel: relative(folderFull, full).split(sep).join('/'), full }
}

/** 递归枚举扩展包内全部 .js(POSIX 相对路径;跳过 backup/image/audio 等目录)。 */
export async function listPackageJsFiles(nonameDir, folder) {
  const { full: folderFull } = safeFolderPath(nonameDir, folder)
  const out = []
  async function walk(dir, rel) {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const childRel = rel ? rel + '/' + e.name : e.name
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue
        await walk(join(dir, e.name), childRel)
      } else if (e.isFile() && /\.js$/i.test(e.name)) {
        // 排除包根中按 extension.<时间戳>.js 命名的备份文件，不将其作为源模块。
        if (/^[\w.-]+\.(?:pre-rollback\.)?\d{8}-\d{6}(?:-\d{6})?\.js$/i.test(e.name)) continue
        out.push(childRel)
      }
    }
  }
  await walk(folderFull, '')
  return out.sort((a, b) => (a === 'extension.js' ? -1 : b === 'extension.js' ? 1 : a.localeCompare(b)))
}

let lastStampSeq = 0
/* 备份名使用毫秒时间戳与进程内递增值，避免短时间连续写入覆盖备份。 */
function timestamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  lastStampSeq = (lastStampSeq + 1) % 1000
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${ms}${String(lastStampSeq).padStart(3, '0')}`
}

/** 每个备份目录保留的最新备份数(超出按文件修改时间从旧到新删除)。 */
const BACKUP_KEEP = 3

/** 同目录临时文件 + rename 的原子写:进程中途被杀/磁盘满不会留下半截文件。 */
async function writeFileAtomic(target, content) {
  const tmp = `${target}.nnk-tmp-${process.pid}-${Date.now()}`
  try {
    await writeFile(tmp, content, 'utf8')
    await rename(tmp, target)
    if (target.endsWith('.js')) extensionRevision++
  } catch (error) {
    try { await unlink(tmp) } catch { /* 没建成 */ }
    throw error
  }
}

/** 只保留最新 BACKUP_KEEP 个 .js 备份，返回相对 nonameDir 的 POSIX 删除路径供 history.backups 同步清理。protect 中的文件不删除，确保回滚源在复制完成前保持可用。 */
async function pruneBackups(backupDir, relBase, protect) {
  assertNoLinkPath(backupDir)
  let names
  try { names = await readdir(backupDir) } catch { return [] }
  const stats = []
  for (const n of names) {
    if (!/\.js$/i.test(n)) continue
    if (protect && protect.has(n)) continue
    try { stats.push({ n, m: (await stat(join(backupDir, n))).mtimeMs }) } catch { /* 刚被并发删掉 */ }
  }
  stats.sort((a, b) => b.m - a.m)
  const removed = []
  for (const s of stats.slice(BACKUP_KEEP)) {
    try { await unlink(join(backupDir, s.n)); removed.push((relBase + '/' + s.n).replace(/\\/g, '/')) } catch { /* 已不存在 */ }
  }
  return removed
}

/** 备份文件清理后,同步清掉 history 里指向它们的登记(含「回滚自 x」类文案条目)。 */
async function pruneHistoryBackups(nonameDir, folder, removedFiles) {
  if (!removedFiles.length) return
  try {
    const h = await import('./history.js') // 动态加载避免 write↔history 循环依赖
    await h.pruneBackupRecords(nonameDir, folder, removedFiles)
  } catch { /* 登记清理失败不影响写入主流程 */ }
}


/** collect all backup/ dirs inside the package (subdir modules each keep their own). */
async function collectBackupDirs(folderFull) {
  const dirs = []
  async function walk(dir) {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue
      const child = join(dir, e.name)
      if (e.name === 'backup') { dirs.push(child); continue } // backup 内不再嵌套,不递归
      if (SKIP_DIRS.has(e.name)) continue
      await walk(child)
    }
  }
  await walk(folderFull)
  return dirs
}

/** 主动清理整个扩展包的全部 backup/(工坊历史面板按钮):
 *  每目录保留最新 3 个,并同步清除 history 里指向被删文件的登记。 */
export async function prunePackageBackups(nonameDir, folder) { assertNoLinkPath(nonameDir); return withBatchWrite(nonameDir,()=>prunePackageBackupsInner(nonameDir,folder)) }
async function prunePackageBackupsInner(nonameDir, folder) {
  const { full } = safeFolderPath(nonameDir, folder)
  try { await readdir(full) } catch { return { ok: false, error: '扩展包不存在。' } }
  const dirs = await collectBackupDirs(full)
  const allRemoved = []
  let touchedDirs = 0
  for (const d of dirs) {
    const removed = await pruneBackups(d, relative(nonameDir, d))
    if (removed.length) { touchedDirs++; allRemoved.push(...removed) }
  }
  await pruneHistoryBackups(nonameDir, folder, allRemoved)
  return { ok: true, removedCount: allRemoved.length, dirs: touchedDirs }
}

// Only a new split package needs its static imports in place before enabling the entry.
async function checkPackageModules(root, code, manual, { type, mechanicId, includePile }) {
  const required = []
  if (type === 'character') required.push('character/index.js', 'character/character.js', 'character/skill.js', 'character/translate.js')
  if (type === 'card') {
    required.push('card/index.js', 'card/card.js', 'card/translate.js')
    if (includePile) required.push('card/list.js')
  }
  if (type === 'mechanic') required.push('mechanic/' + mechanicId + '.js')
  const seen = new Set(['extension.js'])
  const pending = []
  function collect(file, text) {
    for (const source of localModuleImports(text)) {
      const path = posix.join(posix.dirname(file), source)
      if (path.startsWith('../') || !path.endsWith('.js') || seen.has(path)) continue
      seen.add(path)
      pending.push(path)
    }
  }
  collect('extension.js', code)
  if (!pending.length) throw new Error('入口未静态导入包内模块，请接入 ' + (required[0] || 'mode/<模式ID>.js') + '。')
  // Manual drafts are returned independently. Never consult an older package for their contents.
  if (manual) return
  let remaining = PACKAGE_READ_LIMITS.bytes
  for (const file of pending) {
    if (seen.size > PACKAGE_READ_LIMITS.files) throw new Error('请检查分文件包的导入数量。')
    try {
      const path = join(root, normalizeEntryFile(file))
      const loaded = await readBoundedUtf8(root, path, Math.min(remaining, PACKAGE_READ_LIMITS.fileBytes))
      remaining -= loaded.bytes
      if (type === 'mechanic' && file === required[0] &&
          !inspectMechanics(loaded.code, { file }).mechanics.some(item => item.id === mechanicId)) {
        throw new Error('未找到本次任务的机制定义 nnkMechanic_' + mechanicId + '。')
      }
      collect(file, loaded.code)
    } catch (error) {
      throw new Error('请先核对并写入子模块 ' + file + '。' + (error.code === 'ENOENT' ? '未找到该文件。' : error.message))
    }
  }
  const missing = required.filter(file => !seen.has(file))
  if (type === 'mode' && !pending.some(file => posix.dirname(file) === 'mode' && isEntryId(posix.basename(file, '.js')))) {
    missing.push('mode/<模式ID>.js')
  }
  if (missing.length) throw new Error('入口尚未加载必要模块，请核对导入路径。' + missing.join('、'))
}

/**
 * 校验并写入扩展源码。
 * code 提交全文，editScope 检查改动范围外的原文；blocks/edits/deletes 只替换指定部分。
 * @returns 失败时返回 errors/warnings；写入成功时返回 path、backup 和 infoWritten。
 * manual 模式返回校验后的代码。新增机制 ID 会和包内已有定义核对。
 */
export async function writeExtension(nonameDir, args, textReview) {
  if (nonameDir === null) {
    if (args.writeMode !== 'manual') throw new Error('请配置有效的游戏目录后再自动写入。')
    assertFolderName(args.folder)
    return writeExtensionInner(null, args, textReview)
  }
  assertNoLinkPath(nonameDir)
  const { full } = safeFolderPath(nonameDir, args.folder)
  return withBatchWrite(nonameDir, () => withPackageWriteLock(full, () => writeExtensionInner(nonameDir, args, textReview)))
}

async function readValidationSources(full) {
  if (!full) return
  try { await stat(full) } catch (error) {
    if (error.code === 'ENOENT') return { modules: new Map(), coverage: readCoverage() }
    throw error
  }
  return loadPackageSources(full)
}

export async function validatePackageFile(nonameDir, args) {
  if (!nonameDir || !args.folder || /\.json$/i.test(args.file)) return validateFileCode(args)
  try {
    const file = normalizeEntryFile(args.file)
    const { full } = safeFolderPath(nonameDir, args.folder)
    const sources = await readValidationSources(full)
    return validateFileCode(args, sources.modules.get(file), sources)
  } catch (error) {
    return { ok: false, errors: [{ message: error.message }], warnings: [] }
  }
}

const encodingError = '旧文件不是可无损读写的 UTF-8，已保留原文件。请先备份并确认编码。'
async function readSourceForWrite(target) {
  const bytes = await readFile(target)
  return isUtf8(bytes) ? bytes.toString('utf8') : null
}

async function writeExtensionInner(nonameDir, args, textReview) {
  const { folder, file, code, blocks, edits, deletes, editScope, style, kind, infoJson, idPrefix, writeMode } = args
  const blockMode = Array.isArray(blocks) || Array.isArray(edits) || Array.isArray(deletes)
  const full = nonameDir === null ? null : safeFolderPath(nonameDir, folder).full
  if (full) assertNoLinkPath(join(full, 'info.json'))
  const entryPath = full ? safeEntryFilePath(nonameDir, folder, file) : { rel: normalizeEntryFile(file) }
  const sourceOptions = { file: entryPath.rel }
  const rejected = { ok: false, wrote: false, file: entryPath.rel }
  const target = entryPath.full

  // 旧文件:两种模式都先读(区块模式组装、全文模式保真/防丢都依赖它)
  let oldCode = null
  if (target) {
    try {
      oldCode = await readSourceForWrite(target)
      if (oldCode === null) return { ...rejected, errors: [{ message: encodingError }], warnings: [] }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }

  let finalCode = code
  const preErrors = []
  if (blockMode) {
    if (oldCode === null) preErrors.push('区块模式用于已有扩展:新文件首写请用全文模式(提交 code 参数)。')
    else {
      const r = assembleBlocks(oldCode, blocks || [], edits || [], deletes || [], { ...sourceOptions, requireIndex: true })
      if (r.errors.length) preErrors.push(...r.errors)
      else finalCode = r.code
    }
    if (preErrors.length) return { ...rejected, errors: preErrors.map((m) => ({ message: m })), warnings: [] }
  } else if (oldCode !== null) {
    if (!Array.isArray(editScope)) {
      return { ...rejected, errors: [{ message: '覆盖已有文件必须显式提供 editScope(无内容条目改动时为 []);建议用 blocks 或精确 edits 保留其他原文。' }], warnings: [] }
    }
    // 比较全部未授权文本,不是只检查被识别出的内容块。
    const f = checkFidelity(oldCode, code, editScope, sourceOptions)
    if (!f.ok) {
      return {
        ...rejected,
        errors: f.changed.map((id) => ({ message: `全文保真检查拒写:「${id}」。editScope 只允许唯一的既有内容条目;范围外原文必须完全一致,其他修改请使用精确 edits。` })),
        warnings: [],
      }
    }
  }

  const sources = await readValidationSources(full)
  const verdict = validateFileCode({ code: finalCode, file: entryPath.rel, style, kind, folder, idPrefix }, oldCode,
    { ...sources, skillTexts: args.skillTexts })
  if (!verdict.ok) return { ...verdict, wrote: false }

  // 新包首写时在内存中建立索引。已有包只由用户手动迁移，手动复制返回同样的带索引源码。
  if (args.splitPackage && oldCode === null && verdict.fileType === 'module' && virtualEntryCount(finalCode, sourceOptions)) {
    const indexed = migrateCode(finalCode, { ...sourceOptions, allowPartial:true })
    if (indexed.code) {
      const checked = syntaxCheck(indexed.code, 'module')
      if (!checked.ok) return { ...verdict, ok:false, wrote:false, errors:[{ message:checked.message }] }
      finalCode = indexed.code
      verdict.indexedBlocks = indexed.blocks
    }
    if (indexed.error || indexed.skipped?.length) {
      verdict.warnings.push({ message: indexed.error || '部分条目无法安全建立索引，请核对 ' + indexed.skipped.slice(0,6).map(e=>e.key).join('、') + '。' })
    }
  }
  if (args.splitPackage?.type === 'mode' && oldCode === null && /^mode\/[^/]+\.js$/.test(entryPath.rel)
      && !scanEffectiveAnchored(finalCode, sourceOptions).some(b => b.kind === 'mode')) {
    verdict.warnings.push({ message:'未能建立模式主体索引。独立模式请默认导出带静态 name 的对象，并核对注册 ID。' })
  }
  if (args.splitPackage && verdict.fileType === 'entry' && oldCode === null) {
    try {
      await checkPackageModules(full, finalCode, writeMode === 'manual', args.splitPackage)
    } catch (error) {
      return { ...verdict, ok: false, wrote: false, errors: [{ message: '模块化分文件检查未通过。' + error.message }] }
    }
  }

  // Reject malformed metadata before creating directories, backups or source files.
  const hasInfoJson = infoJson != null && (typeof infoJson !== 'string' || infoJson.trim() !== '')
  let parsedInfo
  if (hasInfoJson) {
    const infoVerdict = validateFileCode({ code: infoJson, file: 'info.json' })
    if (!infoVerdict.ok) return { ...verdict, ok: false, wrote: false, errors: infoVerdict.errors.map(item => ({ ...item, message: 'info.json: ' + item.message })) }
    parsedInfo = JSON.parse(infoJson)
  }

  // 防丢技能护栏:旧代码里定义、新代码里消失的内部 ID → 拒写。
  // 比对前剥掉锚点注释行,保持重建索引与内容改动使用相同的 ID 语义。
  // 区块模式下 deletes[] 声明的删除豁免;多技能逐个实现时这是安全网。
  if (oldCode !== null) {
    const oldIds = collectDefinedIds(stripAnchors(oldCode, sourceOptions), sourceOptions)
    const newIds = new Set(collectDefinedIds(stripAnchors(finalCode, sourceOptions), sourceOptions))
    const declared = new Set((deletes || []).map((k) => String(k).split(':')[1] || k))
    const lost = [...oldIds].filter((id) => !newIds.has(id) && !declared.has(id))
    // 机制和模式与技能可能同名，不能用保留下来的其他类型抵消定义丢失。
    const remainingBodies = new Set(bodyBlocks(finalCode, sourceOptions).map(b => b.key))
    for (const b of bodyBlocks(oldCode, sourceOptions)) {
      if (!b.readOnly && !remainingBodies.has(b.key)) lost.push(b.key)
    }
    if (lost.length > 0) {
      return {
        ...rejected,
        errors: [{ message: `检测到 ${lost.length} 个内部 ID 在新代码中消失: ${lost.join(', ')}——直接覆盖会丢失它们。若确要删除,请在需求中明确说明后再试;否则请把它们的定义补回新代码。` }],
        warnings: [],
      }
    }
  }

  // Only newly introduced mechanism IDs require a package lookup. Rewriting a
  // definition already in this file must not turn unrelated old conflicts into a gate.
  if (full && hasMechanicCandidates(finalCode)) {
    const before = new Set(hasMechanicCandidates(oldCode)
      ? inspectMechanics(oldCode, { file: entryPath.rel }).mechanics.map(item => item.id) : [])
    const added = inspectMechanics(finalCode, { file: entryPath.rel }).mechanics.filter(item => !before.has(item.id))
    if (added.length) {
      let packageExists = false
      try { packageExists = (await stat(full)).isDirectory() } catch (error) { if (error.code !== 'ENOENT') throw error }
      if (packageExists) {
        const catalog = await listMechanics(nonameDir, folder, { excludeFile: entryPath.rel })
        const occupied = new Set([...(catalog.mechanics || []).map(item => item.id), ...(catalog.unavailableIds || [])])
        const conflicts = added.filter(item => occupied.has(item.id)).map(item => item.id)
        if (conflicts.length) return {
          ...verdict, ok: false, wrote: false,
          errors: [{ message: `新增机制 ID 已在此扩展包其他声明中占用: ${conflicts.join(', ')}。请编辑原定义或使用不同 ID。` }],
        }
        // Discovery is bounded and static; gaps remain visible without blocking an unrelated ID.
        for (const message of [catalog.error, ...(catalog.warnings || [])].filter(Boolean)) verdict.warnings.push({ message })
      }
    }
  }

  if (textReview?.expected && (oldCode !== textReview.expected.before || finalCode !== textReview.expected.after ||
      entryPath.rel !== textReview.expected.file)) {
    return { ...rejected, error: '确认期间源码或拟写内容已变化，请重新读取后再核对文案。' }
  }
  if (args.skillTexts?.length || textReview?.preview) {
    // 与技能 ID 检查共用本次读取的源码。确认后重新读取并核对快照。
    const review = { approved: !!textReview?.expected, preview: !!textReview?.preview, localOnly: !full }
    let wording = checkSkillTexts(oldCode, finalCode, entryPath.rel, args.skillTexts, review)
    let ownerSnapshot
    if (sources && (wording.needsOwners || textReview?.expected?.ownerSnapshot)) {
      ownerSnapshot = sources.coverage.snapshot
      if (textReview?.expected?.ownerSnapshot && ownerSnapshot !== textReview.expected.ownerSnapshot) {
        return { ...rejected, error: '确认期间扩展源码已变化，请重新核对同名技能归属后再提交。' }
      }
      if (wording.needsOwners) {
        review.owners = packageTables(sources, { textReview: true })
        if (wording.needsTables) {
          const modules = new Map(sources.modules).set(entryPath.rel, finalCode)
          review.candidate = packageTables({ modules, coverage: readCoverage() }, { textReview: true })
        }
        wording = checkSkillTexts(oldCode, finalCode, entryPath.rel, args.skillTexts, review)
      }
    }
    verdict.warnings.push(...wording.warnings)
    // 先返回组装后的候选，释放写入锁再等用户答复。确认后仍从磁盘重读并通过全部校验。
    if (textReview?.preview) {
      const changes = wording.revisions
      if (!changes.length || changes.length !== wording.errors.length || wording.warnings.length ||
          new Set(changes.map(change => change.id)).size !== changes.length) {
        const error = !changes.length && wording.errors.length ? wording.errors[0].message
          : '未找到可唯一核对的受保护文案修改。请核对任务和实际持有的技能 ID，单独修改对应的 _info。不能删除、清空或使用无法核对的动态表达式。'
        return { ...rejected, error, warnings: verdict.warnings }
      }
      if (hasInfoJson || (oldCode === null ? writeMode !== 'manual' : !onlySkillTextChanges(oldCode, finalCode, entryPath.rel, changes, review))) {
        return { ...rejected, error: '文案确认只用于修改已有的受保护 _info。请用 edits 单独提交这些文本，其他改动按原流程处理。' }
      }
      return { ok: false, wrote: false, preview: { before: oldCode, after: finalCode, file: entryPath.rel, changes, ownerSnapshot } }
    }
    if (wording.errors.length) return { ...verdict, ok: false, wrote: false, errors: wording.errors }
  }

  // Advisory only: inspect the fully assembled edit, not the task kind. Run before
  // either delivery mode so manual drafts receive the same model-facing feedback.
  if (/\.[cm]?js$/i.test(entryPath.rel)) {
    try {
      verdict.warnings.push(...await checkChangedCards(oldCode ?? '', finalCode, {
        folder: full, file: entryPath.rel, assertNoLinkPath,
      }))
    } catch {
      verdict.warnings.push({ code: 'card-check-incomplete', message: '卡牌静态提示未能完成，不影响原有写入校验；请核对源码与本地引擎，不能将分析失败视为卡牌缺陷。' })
    }
  }

  // Review only the final assembly, including patches and manual drafts.
  try {
    const facts = changedRuleFacts(oldCode, finalCode, entryPath.rel)
    if (facts.length) verdict.ruleFacts = facts
  } catch { /* An unsupported declaration must not change validation or delivery. */ }

  // 手动复制模式:所有门禁过了之后,返回组装/校验后的代码,不落盘
  if (writeMode === 'manual') return { ...verdict, wrote: false, code: finalCode }

  await mkdir(dirname(target), { recursive: true })

  // 覆盖前创建备份，并记录相对 nonameDir 的完整路径，供界面直接定位。
  let backup = ''
  if (oldCode !== null) {
    const backupDir = join(dirname(target), 'backup')
    await mkdir(backupDir, { recursive: true })
    backup = join(relative(nonameDir, backupDir), `${basename(target, '.js')}.${timestamp()}.js`).split(sep).join('/')
    await copyFile(target, join(backupDir, basename(backup)))
    await pruneHistoryBackups(nonameDir, folder, await pruneBackups(backupDir, relative(nonameDir, backupDir)))
  }
  await writeFileAtomic(target, finalCode)

  // 未提交且文件已存在时，infoWritten 仍为 false，以符合工具返回结构。
  let infoWritten = false
  if (hasInfoJson) {
    const infoPath = join(full, 'info.json')
    try {
      await writeFileAtomic(infoPath, JSON.stringify(parsedInfo, null, 2))
      infoWritten = true
    } catch (error) {
      return { ...verdict, wrote: true, path: relative(nonameDir, target).split(sep).join('/'), backup, infoError: `info.json 写入失败(磁盘空间/权限?): ${error.message}` }
    }
  } else if (!textReview?.expected) {
    // 普通写入可补齐缺失的 info.json，文案改稿只动确认过的文件。
    try { await readFile(join(full, 'info.json'), 'utf8') } catch {
      await writeFile(join(full, 'info.json'), JSON.stringify({ name: folder, author: '', diskURL: '', forumURL: '', version: '1.0' }, null, 2), 'utf8')
      infoWritten = true
    }
  }

  return { ...verdict, wrote: true, changed: oldCode !== finalCode, path: relative(nonameDir, target).split('\\').join('/'), backup, infoWritten }
}

/** Bounded source reads share one static package graph and preserve physical origins. */
export async function readExtension(nonameDir, folder, opts = {}) {
  const { full } = safeFolderPath(nonameDir, folder)
  const entryPath = safeEntryFilePath(nonameDir, folder, opts.file), fileRel = entryPath.rel
  const names = await readdir(full)
  const result = { folder, files: names.filter(n => !n.startsWith('.')), warnings: [] }
  const scoped = opts.file != null && opts.file !== ''
  if (scoped || !(opts.listBlocks || opts.block)) result.file = fileRel
  try {
    if (opts.listBlocks || opts.block) {
      const state = packageBlocks(await loadPackageSources(full))
      result.coverage = state.coverage
      if (opts.snapshot && opts.snapshot !== state.coverage.snapshot) throw new Error('源码快照已变化，请从 offset:0 重新读取目录。')
      if (opts.listBlocks) {
        let candidates = scoped ? state.blocks.filter(b => b.file === fileRel) : state.blocks
        const query = String(opts.query || '').trim().toLocaleLowerCase()
        if (query) candidates = candidates.filter(b => `${b.key} ${b.file}`.toLocaleLowerCase().includes(query))
        const paged = pageRead(candidates, opts, 'entries')
        const summaries = [...state.modules.keys()].filter(file => !scoped || file === fileRel).map(file => {
          const own = state.blocks.filter(b => b.file === file)
          return { file, anchored: own.some(b => !b.virtual), blocks: own.length }
        })
        result.blocks = { anchored: candidates.some(b => !b.virtual), blocks: paged.value.map(b => {
          const item = { key: b.key, kind: b.kind, id: b.id, file: b.file, start: b.start, end: b.end, lines: b.lines, virtual: b.virtual, readOnly: !!b.readOnly, ambiguous: !!b.ambiguous }
          if (b.sources) item.sources = b.sources
          return item
        }), files: summaries }
        result.pagination = paged.pagination
        if (scoped && !state.modules.has(fileRel)) result.error = `文件 ${fileRel} 未能读取，不能把未扫描视为没有条目；请查看 coverage。`
      } else {
        const match = new RegExp('^(' + BLOCK_KINDS.join('|') + '):(' + ENTRY_ID_SOURCE + ')$', 'u').exec(String(opts.block))
        if (!match || !isEntryId(match[2])) throw new Error('block 参数格式应为 kind:id，例如 skill:cs_tianfa。')
        const matches = state.blocks.filter(b => b.key === opts.block)
        const exact = scoped ? matches.filter(b => b.file === fileRel) : matches
        if (exact.length !== 1 || exact[0].ambiguous && (exact[0].sources || []).length > 0) {
          if (exact.length) {
            result.ambiguous = { key: String(opts.block), sources: exact.flatMap(b => b.sources || [{ file: b.file, start: b.start, end: b.end }]) }
            result.error = '同名区块有多个物理来源；跨文件请用 file 选择，同文件重复定义不能猜选。可按文件分页读取原文。'
          } else if (matches.length) {
            const files = [...new Set(matches.map(b => b.file))]
            result.error = `${fileRel} 中未找到区块「${opts.block}」。在 ${files.slice(0, 6).join('、')}${files.length > 6 ? ' 等文件' : ''} 中找到匹配项，请核对后指定 file 重读。`
          } else result.error = result.coverage.complete ? `未找到区块「${opts.block}」（可用 listBlocks 查看目录）。` : `已扫描部分未找到区块「${opts.block}」；扫描不完整，不能判定不存在。请查看 coverage。`
        } else {
          const block = exact[0], paged = pageRead(block.text, opts)
          result.file = block.file; result.code = paged.value; result.pagination = paged.pagination
          result.block = { kind: block.kind, id: block.id, file: block.file }
          if (block.virtual) result.warnings.push(unindexedHint(block))
        }
      }
    } else {
      result.coverage = readCoverage()
      try {
        const loaded = await readBoundedUtf8(full, entryPath.full)
        result.coverage.filesRead = 1; result.coverage.bytesRead = loaded.bytes; result.coverage.snapshot = loaded.hash
        if (opts.snapshot && opts.snapshot !== loaded.hash) throw new Error('源码快照已变化，请从 offset:0 重新读取。')
        if (opts.inspectLayout && fileRel === 'extension.js') Object.assign(result, entryLayoutHint(loaded.code))
        const paged = pageRead(loaded.code, opts)
        result.code = paged.value; result.pagination = paged.pagination
      } catch (error) { readGap(result.coverage, error.code || 'unreadable-file', fileRel, error.message); result.error = error.message }
    }
  } catch (error) { result.error = error.message }
  if (names.includes('info.json')) {
    try {
      const loaded = await readBoundedUtf8(full, join(full, 'info.json'), 256 * 1024), parsed = JSON.parse(loaded.code)
      result.info = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) result.warnings.push('info.json 顶层不是对象，仅返回空元数据；源码读取结果不受影响。')
    } catch (error) { result.warnings.push('info.json 未读取：' + error.message) }
  }
  if (result.coverage && !result.coverage.complete) result.warnings.push('静态扫描不完整；coverage.gaps 中的文件或动态内容未被确认，不代表内容不存在。')
  if (result.pagination && !result.pagination.complete) result.warnings.push('本页未显示完；请携带 coverage.snapshot 并用 pagination.nextOffset 继续。')
  return result
}

/**
 * 工坊可在指定文件建立索引。只允许增加锚点和缺少的行尾逗号。
 * 通过语法校验后才备份并写入。
 */
export async function migrateAnchors(nonameDir, folder, file) { assertNoLinkPath(nonameDir); return withBatchWrite(nonameDir,()=>migrateAnchorsInner(nonameDir,folder,file)) }
async function migrateAnchorsInner(nonameDir, folder, file) {
  let entryPath, oldCode
  try {
    entryPath = safeEntryFilePath(nonameDir, folder, file)
    oldCode = await readSourceForWrite(entryPath.full)
  } catch (error) { return { ok: false, error: error.code === 'ENOENT' ? '该文件不存在。' : error.message } }
  if (oldCode === null) return { ok: false, error: encodingError }
  const target = entryPath.full
  const r = migrateCode(oldCode, { file: entryPath.rel, allowPartial: true })
  if (r.error) return { ok: false, ...r }
  // 迁移只需语法检查，子模块无需入口的 name 等结构字段。
  const verdict = syntaxCheck(r.code)
  if (!verdict.ok) return { ok: false, error: '迁移后语法校验失败(不应发生,已放弃写入): ' + (verdict.message || '未知') }
  const summary = { ok: true, blocks: r.blocks, ...(r.partial ? { partial: true, skipped: r.skipped, totalEntries: r.totalEntries } : {}) }
  // Rebuilding a current index must not consume a slot in the backup history.
  if (r.code === oldCode) return { ...summary, inserted: 0, commas: 0, backup: '' }
  const backupDir = join(dirname(target), 'backup')
  await mkdir(backupDir, { recursive: true })
  const backup = join(relative(nonameDir, backupDir), `${basename(target, '.js')}.${timestamp()}.js`).split(sep).join('/')
  await copyFile(target, join(backupDir, basename(backup)))
  await pruneHistoryBackups(nonameDir, folder, await pruneBackups(backupDir, relative(nonameDir, backupDir)))
  await writeFile(target, r.code, 'utf8')
  extensionRevision++
  return { ...summary, inserted: r.inserted, commas: r.commas, backup }
}

/**
 * 逐文件核对索引，只备份并写入内容有变化的文件。跳过没有可索引条目的文件。
 * 返回逐文件明细;全部失败才 ok:false。
 */
export async function migrateExtension(nonameDir, folder) { assertNoLinkPath(nonameDir); return withBatchWrite(nonameDir,()=>migrateExtensionInner(nonameDir,folder)) }
async function migrateExtensionInner(nonameDir, folder) {
  const files = await listPackageJsFiles(nonameDir, folder)
  if (!files.length) return { ok: false, error: '扩展包里没有任何 .js 文件。' }
  const results = []
  for (const file of files) {
    const r = await migrateAnchorsInner(nonameDir, folder, file)
    if (r.totalEntries !== 0) results.push({ file, ...r })
  }
  const done = results.filter((r) => r.ok)
  if (!done.length) {
    const firstErr = results.find((r) => r.error)
    return { ok: false, error: firstErr ? `迁移失败: ${firstErr.file} —— ${firstErr.error}` : '包内没有可锚定的条目(所有文件均为空或无法识别)。' }
  }
  const skippedEntries = results.flatMap(r => (r.skipped || []).map(entry => ({ file: r.file, ...entry })))
  return {
    ok: true,
    ...(skippedEntries.length || done.length !== results.length ? { partial: true } : {}),
    ...(skippedEntries.length ? { skippedEntries } : {}),
    files: done.map((r) => ({ file: r.file, inserted: r.inserted, commas: r.commas, blocks: r.blocks, entries: r.totalEntries ?? r.blocks, backup: r.backup, ...(r.partial ? { partial: true, skipped: r.skipped } : {}) })),
    filesSkipped: files.length - results.filter((r) => r.ok || r.error).length,
    failed: results.filter((r) => r.error).map((r) => ({ file: r.file, error: r.error })),
    totalFiles: done.length,
    filesChanged: done.filter(r => r.backup).length,
    totalInserted: done.reduce((n, r) => n + r.inserted, 0),
    totalCommas: done.reduce((n, r) => n + r.commas, 0),
    totalBlocks: done.reduce((n, r) => n + r.blocks, 0),
  }
}

function virtualEntryCount(code, options = {}) {
  return BLOCK_KINDS.reduce((n, kind) => n + virtualBlocks(code, kind, options).length, 0)
}

// 列表和回滚共用目标文件名解析，旧备份可能没有毫秒和序号。
const backupPattern = /^(.*?)\.(?:pre-rollback\.)?(\d{8})-(\d{6})(?:-(\d{6}))?\.js$/i
function restoredName(name, fallback = name) {
  const match = backupPattern.exec(name)
  return match ? match[1] + '.js' : fallback
}

export function describeBackup(path) {
  const parts = path.split('/')
  const name = parts.pop()
  const match = backupPattern.exec(name)
  const target = [...parts.slice(0, -1), restoredName(name)].join('/')
  const stamp = match ? match[2] + match[3] + (match[4] || '') : ''
  return { path, target, stamp }
}

/** 列出某扩展的备份文件(新→旧)。 */
export async function listBackups(nonameDir, folder) {
  const { full } = safeFolderPath(nonameDir, folder)
  const out = []
  /* 递归收集模块各自的 backup 目录，使多文件扩展的全部备份均可列出与回滚。 */
  const walk = async (dir, prefix) => {
    let entries = []
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const abs = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === 'backup') {
          try {
            for (const n of (await readdir(abs)).filter((x) => x.endsWith('.js')).sort().reverse()) {
              /* 输出包含 backup 路径分量的备份位置，与回滚接口的定位规则一致。 */
              out.push((prefix ? prefix + '/' : '') + 'backup/' + n)
            }
          } catch { /* 忽略 */ }
        } else if (e.name !== 'image' && e.name !== 'audio' && e.name !== 'node_modules' && !e.name.startsWith('.')) {
          await walk(abs, prefix ? prefix + '/' + e.name : e.name)
        }
      }
    }
  }
  await walk(full, '')
  return out.sort().reverse()
}

/** 将指定备份恢复到对应源码，并保留恢复前的版本。 */
export async function rollbackExtension(nonameDir, folder, backupName) { assertNoLinkPath(nonameDir); return withBatchWrite(nonameDir,()=>rollbackExtensionInner(nonameDir,folder,backupName)) }
async function rollbackExtensionInner(nonameDir, folder, backupName) {
  /* 可传包根 backup/ 内的文件名，也可传包含 backup/ 的包内相对路径。 */
  const rel = String(backupName || '').split('\\').join('/')
  if (rel.includes('..') || rel.startsWith('/') || !/\.js$/.test(rel)) {
    throw new Error('非法的备份文件名。')
  }
  const { full } = safeFolderPath(nonameDir, folder)
  let backupPath
  let target
  const segs = rel.split('/')
  /* 拒绝绝对路径和路径穿越，只允许通过包内备份恢复 .js 文件。 */
  const safeSeg = (x) => Boolean(x) && x !== '..' && x !== '.' && !x.includes('\\') && !x.includes(':')
  const safeJsName = (x) => safeSeg(x) && /\.js$/i.test(x)
  if (segs.length === 1) {
    if (!safeJsName(segs[0])) throw new Error('非法的备份文件名。')
    backupPath = join(full, 'backup', segs[0])
    /* 备份名包含源文件名，恢复时据此确定目标，避免把模块备份写入 extension.js。 */
    target = join(full, restoredName(segs[0], 'extension.js'))
  } else {
    const backupIdx = segs.lastIndexOf('backup')
    /* backupIdx 为 0 表示包根的 backup 目录，与子模块备份路径同样可回滚。 */
    if (backupIdx < 0 || backupIdx === segs.length - 1) throw new Error('非法的备份路径。')
    const dirSegs = segs.slice(0, backupIdx)
    const nameSegs = segs.slice(backupIdx + 1)
    if (dirSegs.some((x) => !safeSeg(x)) || nameSegs.some((x) => !safeJsName(x))) {
      throw new Error('非法的备份路径。')
    }
    backupPath = join(full, ...dirSegs, 'backup', ...nameSegs)
    /* 从备份名剥离时间戳与 pre-rollback 标记，还原要恢复的源文件名。 */
    const restoredNames = nameSegs.map(n => restoredName(n))
    target = join(full, ...dirSegs, ...restoredNames)
  }
  assertNoLinkPath(backupPath)
  assertNoLinkPath(target)
  assertNoLinkPath(join(dirname(target), 'backup'))
  // 内容先读进内存:后面的 prune 有可能动到备份目录,回滚不应依赖源文件还在盘上
  let backupContent
  try { backupContent = await readFile(backupPath, 'utf8') } catch { throw new Error('备份文件读不到(可能已被清理):' + backupName) }
  // 回滚前把当前版本也备份一份,保证不丢;本次回滚源加入 prune 保护名单
  let protect = null
  try {
    await readFile(target, 'utf8')
    const backupDir = join(dirname(target), 'backup')
    await mkdir(backupDir, { recursive: true })
    const preName = `${basename(target, '.js')}.pre-rollback.${timestamp()}.js`
    await copyFile(target, join(backupDir, preName))
    protect = new Set([basename(backupPath), preName])
    await pruneHistoryBackups(nonameDir, folder, await pruneBackups(backupDir, relative(nonameDir, backupDir), protect))
  } catch (error) { if (error.code === 'NNK_UNSAFE_PATH') throw error; /* 当前不存在 */ }
  await writeFileAtomic(target, backupContent)
  return { folder, restored: backupName }
}

/** 从官方包的翻译区段尝试提取头像列表显示名。 */
function extractDisplayNames(code, sectionNames = ['translate'], options = {}) {
  const names = new Map()
  for (const secName of sectionNames) {
    for (const sec of findAllSections(code, secName, options)) {
      for (const p of sectionProperties(code, sec.open, sec.close, options)) {
        const base = p.name.replace(/_info$/, '')
        if (!isEntryId(base)) continue
        if (names.has(base)) continue
        const seg = code.slice(p.start, p.end + 1)
        const m = /name\s*:\s*(['"`])((?:\\.|(?!\1).)*?)\1/.exec(seg)
          || /[:[]\s*\[\s*(['"`])((?:\\.|(?!\1).)*?)\1/.exec(seg)
        let name = typeof p.literalValue === 'string' ? p.literalValue : m && m[2] ? m[2] : ''
        if (!name && (code[p.end] === '"' || code[p.end] === "'")) {
          // 简单字符串值(`cs_a: "甲"`):整段结尾的引号字面量就是名字
          const lit = /(['"])((?:\\.|(?!\1).)*?)\1\s*$/.exec(seg)
          if (lit) name = lit[2]
        }
        if (name) names.set(base, name)
      }
    }
  }
  return names
}

/**
 * 列出扩展包内指定种类的全部条目(工坊编辑武将、卡牌或模式的目标下拉)。
 * 聚合全包:单文件条目 + 多文件包子目录模块(const 声明形态)都认;每项带 file 归属。
 * 显示名全包聚合——多文件包的条目与它的 translate 常分处不同文件
 * (如英雄杀:条目在 character/character.js,名字在 character/translate.js)。
 * scanBlocks 合并有效锚与未锚真实条目——未迁移老包(含数组形态武将)同样可用。
 * 只读,不写任何文件。
 */
export async function listEntries(nonameDir, folder, kind) {
  if (!['character','card','mode'].includes(kind)) return { ok: false, kind, entries: [], error: 'kind 应为 character、card 或 mode。' }
  const { full } = safeFolderPath(nonameDir, folder), state = packageBlocks(await loadPackageSources(full))
  const names = state.displayNames
  const sources = kind === 'mode' ? state.modes : state.blocks.filter(b => b.kind === kind)
  const modeIds = new Map()
  if (kind === 'mode') for (const item of sources) modeIds.set(item.id, (modeIds.get(item.id) || 0) + 1)
  const entries = sources.map(b => ({ id: b.id, lines: b.lines, name: b.menuName || names.get(b.id) || '', file: b.file, ambiguous: !!b.ambiguous || modeIds.get(b.id) > 1 }))
  return { ok: entries.length > 0 || state.coverage.complete, kind, entries, coverage: state.coverage, ...(!state.coverage.complete ? { error: '静态扫描不完整，请查看 coverage；未读取的内容不能判定不存在。' } : {}) }
}

/** Read character/card skill references from the same package graph as the entry list. */
export async function listEntrySkills(nonameDir, folder, entryId, kind = '') {
  if (kind && kind !== 'character' && kind !== 'card') return { ok: false, skills: [], error: '请选择武将或卡牌。' }
  if (!isEntryId(entryId)) return { ok: false, skills: [], error: '条目 ID 格式无效。' }
  const { full } = safeFolderPath(nonameDir, folder), state = packageTables(await loadPackageSources(full))
  const choices = state.tables.filter(t => (kind ? t.kind === kind : ['character', 'card'].includes(t.kind)) && t.id === entryId)
  if (choices.length !== 1) return { ok: false, skills: [], coverage: state.coverage, error: choices.length ? '同名条目有多个物理来源，不能猜选其技能。' : state.coverage.complete ? '未找到指定条目。' : '扫描不完整，不能判定条目不存在。' }
  const names = state.displayNames
  const skills = [...new Set(choices[0].skillIds || [])].filter(isEntryId).map(id => {
    const skill = { id, name: names.get(id) || '' }
    const definitions = state.tables.filter(t => t.kind === 'skill' && t.id === id)
    if (definitions.length === 1 && definitions[0].file !== choices[0].file) skill.file = definitions[0].file
    return skill
  })
  return { ok: true, skills, coverage: state.coverage, ...(choices[0].skillsDynamic ? { warning: '技能引用包含动态内容，仅列出静态可确认的部分。' } : {}) }
}

/** 深度枚举目录下全部 .js 绝对路径;目录不存在/读不了返回空。 */
async function listJsDeepAbs(absDir) {
  const out = []
  let entries
  try { entries = await readdir(absDir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const child = join(absDir, e.name)
    if (e.isDirectory()) out.push(...await listJsDeepAbs(child))
    else if (e.isFile() && /\.js$/i.test(e.name)) out.push(child)
  }
  return out
}

/**
 * 头像列表(工坊「👤 人物标识」下拉数据源):直接扫游戏目录,不依赖游戏运行。
 * 自带包 = <nonameDir>/character/ 递归:官方 1.11.5 新版 `const characters = {}`
 * 顶层键(findAllSections/sectionProperties)与老版 game.import 武将段
 * (virtualCharacterBlocks)两种形态都认;显示名从各文件 translate 段聚合
 * (子目录 character.js 的名字常在同名 translate.js,全文件扫自然覆盖)。
 * 扩展包复用 listEntries——工坊「编辑已有武将」同款识别。国战 gz_ 变体滤掉。
 * 只读;自带包 16MB 级+全部扩展,调用方自行缓存。返回 [{id,name}],按中文名排序。
 */
export async function listAvatars(nonameDir) {
  const ids = []
  const seen = new Set()
  const add = (id) => {
    if (id && !seen.has(id) && !/^gz_/.test(id)) {
      seen.add(id)
      ids.push(id)
    }
  }
  const names = new Map()
  // 自带包(character/ 子目录也要进:sp/、offline/ 等整目录都是包)。
  // 官方 1.11.5 新版文件里名字变量是复数 const translates(导出时才展开进
  // translate:),段名集合两种都要喂。
  for (const abs of await listJsDeepAbs(join(resolve(nonameDir), 'character'))) {
    let code
    try { code = await readFile(abs, 'utf8') } catch { continue }
    for (const [id, name] of extractDisplayNames(code, ['translate', 'translates'], { file: relative(nonameDir, abs) })) if (!names.has(id)) names.set(id, name)
    for (const sec of findAllSections(code, 'characters', { file: relative(nonameDir, abs) })) {
      for (const p of sectionProperties(code, sec.open, sec.close, { file: relative(nonameDir, abs) })) add(p.name)
    }
    for (const b of virtualCharacterBlocks(code, { file: relative(nonameDir, abs) })) add(b.id)
  }
  // 扩展包(extension/<名>/:工坊同款识别;内核自身无武将,跳过省读盘)
  let folders = []
  try {
    folders = (await readdir(extRootOf(nonameDir), { withFileTypes: true }))
      .filter((d) => d.isDirectory()).map((d) => d.name)
  } catch { /* 没有 extension 目录就只出自带包 */ }
  for (const folder of folders) {
    if (folder === '联机助手') continue
    try {
      const r = await listEntries(nonameDir, folder, 'character')
      if (r.ok) {
        for (const e of r.entries) {
          add(e.id)
          if (e.name && !names.has(e.id)) names.set(e.id, e.name)
        }
      }
    } catch { /* 单个扩展解析失败不拖垮整个列表 */ }
  }
  const list = ids.map((id) => ({ id, name: names.get(id) || '' }))
  list.sort((a, b) => {
    const an = a.name || a.id
    const bn = b.name || b.id
    try { return an.localeCompare(bn, 'zh-Hans-CN') } catch { return an < bn ? -1 : 1 }
  })
  return list
}
