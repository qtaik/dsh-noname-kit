import { lstat, realpath } from 'node:fs/promises'
import { resolve, relative, isAbsolute, parse, join, sep, basename } from 'node:path'
import { loadPackageSources, PACKAGE_READ_LIMITS } from './package-read.js'
import { sourceStructure } from './module-parser.js'
import { isEntryId } from './entry-id.js'

const MAX_CARDS = 512
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp']
const UNKNOWN = Object.freeze({ type: 'unknown' })
const ABSENT = Object.freeze({ type: 'absent' })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Match registrations, not their traversal order. A static identity is usable
// only when unique on BOTH sides. Duplicate/unknown identities may retain exact
// snapshots, but a leftover pair is not evidence that they are the same object.
function pairPackages(before, after) {
  const matches = new Map(), used = new Set()
  const identity = pkg => typeof pkg.identity === 'string' && pkg.identity ? pkg.identity : null
  const groupKey = pkg => identity(pkg) ? 'identity:' + identity(pkg) : 'file:' + pkg.file
  const group = packages => {
    const result = new Map()
    for (const pkg of packages) {
      const key = groupKey(pkg)
      if (!result.has(key)) result.set(key, [])
      result.get(key).push(pkg)
    }
    return result
  }
  const oldGroups = group(before), newGroups = group(after)
  const oldFiles = new Set(before.map(pkg => pkg.file))
  const unknownFiles = new Set(before.filter(pkg => !identity(pkg)).map(pkg => pkg.file))
  const exact = new Map()
  for (const pkg of before) {
    const key = groupKey(pkg)
    if (!exact.has(key)) exact.set(key, new Map())
    const snapshots = exact.get(key), signature = JSON.stringify(pkg.data)
    if (!snapshots.has(signature)) snapshots.set(signature, [])
    snapshots.get(signature).push(pkg)
  }
  const ambiguous = new Set()
  for (const [key, packages] of newGroups) {
    const oldGroup = oldGroups.get(key)
    if (!oldGroup || (oldGroup.length === 1 && packages.length === 1)) continue
    const counts = new Map([...exact.get(key)].map(([signature, items]) => [signature, items.length]))
    let identical = oldGroup.length === packages.length
    for (const pkg of packages) {
      const signature = JSON.stringify(pkg.data), count = counts.get(signature) || 0
      if (!count) identical = false
      else counts.set(signature, count - 1)
    }
    // Even an exact survivor is ambiguous when a duplicate disappears: it may
    // instead be the changed version of the other registration.
    if (!identical) ambiguous.add(key)
  }
  for (const pkg of after) {
    const key = groupKey(pkg), oldGroup = oldGroups.get(key)
    if (ambiguous.has(key)) { matches.set(pkg, null); continue }
    if (identity(pkg) && oldGroup?.length === 1 && newGroups.get(key).length === 1) {
      matches.set(pkg, oldGroup[0].data)
      used.add(oldGroup[0])
    }
  }
  for (const pkg of after) {
    if (matches.has(pkg)) continue
    const key = groupKey(pkg)
    const candidates = exact.get(key)?.get(JSON.stringify(pkg.data))
    while (candidates?.length && used.has(candidates[candidates.length - 1])) candidates.pop()
    const old = candidates?.pop()
    if (old) {
      matches.set(pkg, old.data)
      used.add(old)
    } else {
      // No predecessor in a known identity group means a genuinely new
      // registration, unless unresolved predecessors prevent that conclusion.
      const isNew = identity(pkg) ? !oldGroups.has(key) && !unknownFiles.has(pkg.file) : !oldFiles.has(pkg.file)
      matches.set(pkg, isNew ? ABSENT : null)
    }
  }
  return matches
}
const inside = (root, target) => {
  const rel = relative(root, target)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}
function get(object, key) {
  if (object?.type === 'absent') return ABSENT
  if (object?.type !== 'object') return object?.type === 'unknown' ? object : UNKNOWN
  return object.properties.find(([name]) => name === key)?.[1]
    || (object.uncertain ? { type: 'unknown', signature: JSON.stringify(object.unknownSources || object) } : ABSENT)
}

// Check every ancestor, including ancestors of the package root. Never accept a
// junction/symlink merely because its real path happens to remain inside a pack.
async function noLinks(target, assertNoLinkPath, allowMissing = false) {
  if (assertNoLinkPath) await assertNoLinkPath(target)
  const root = parse(target).root
  let at = root
  for (const part of ['', ...relative(root, target).split(sep).filter(Boolean)]) {
    if (part) at = join(at, part)
    try {
      const info = await lstat(at)
      if (info.isSymbolicLink()) throw new Error('路径含符号链接或目录链接，未跟随。')
    } catch (error) {
      if (allowMissing && error.code === 'ENOENT') return false
      throw error
    }
  }
  return true
}
// The renderer resolves ext: from extension/. Other relative assets may belong
// to the game itself. Only probe references explicitly owned by this folder.
export function localImagePath(reference, folderName) {
  const match = /^(?:ext:|(?:\.\/)?extension\/)([^/]+)\/(.*)$/.exec(reference.split(/[?#]/, 1)[0])
  if (!match || !folderName) return null
  const owner = decodeURIComponent(match[1])
  if (process.platform === 'win32' ? owner.toLowerCase() !== folderName.toLowerCase() : owner !== folderName) return null
  const parts = match[2].split('/', PACKAGE_READ_LIMITS.depth + 2)
  if (parts.length > PACKAGE_READ_LIMITS.depth + 1) throw new Error('图片引用的目录层级超过检查范围。')
  return parts.map(part => {
    const name = decodeURIComponent(part)
    if (!name || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
      throw new Error('图片引用含不安全或无法识别的路径段。')
    }
    return name
  }).join('/')
}
async function imageExists(root, file, guard) {
  const target = resolve(root, file)
  if (!inside(root, target)) throw new Error('图片检查路径越界。')
  if (!await noLinks(target, guard, true)) return false
  const info = await lstat(target), actual = await realpath(target)
  if (!inside(root, actual)) throw new Error('图片真实路径越界。')
  await noLinks(target, guard)
  return info.isFile()
}
async function findImage(root, id, guard) {
  for (const ext of IMAGE_EXTENSIONS) {
    const file = `image/${id}.${ext}`
    if (await imageExists(root, file, guard)) return file
  }
  return null
}
const loaderAdvice = '请先读取配置的本地引擎，确认目标版本实际卡牌 loader、默认图片约定及共享素材/别名机制，再决定是否修复；不要统一强灌 fullskin/image 配方，不改玩法。'

function translationWarnings(pkg, id, file) {
  const warnings = [], section = get(pkg, 'card'), local = get(section, 'translate')
  for (const key of [id, id + '_info']) {
    const value = get(local, key), label = key === id ? '名称' : '描述'
    const foreign = ['character', 'skill'].filter(kind => !['absent', 'unknown'].includes(get(get(get(pkg, kind), 'translate'), key).type))
    const emit = (code, message) => warnings.push({ code, cardId: id, file, message })
    const foreignBad = foreign.filter(kind => {
      const entry = get(get(get(pkg, kind), 'translate'), key)
      return entry.type !== 'string' || !entry.value?.trim()
    })
    if (value.type === 'absent' && foreignBad.length) {
      emit('card-translation-quality', `卡牌 ${id} 的${label} ${key} 在其他分区 ${foreignBad.join('/')} 的值不是可读的非空字符串；true/数字不能当作合格翻译。确认实际 loader 后补充 card-local 字符串，不盲删共享翻译、不改玩法。`)
    }
    if (value.type === 'unknown') {
      emit('card-translation-uncertain', `卡牌 ${id} 的${label} ${key} 在 package.card.translate 中含动态或不可解析数据，静态检查不能认定漏填。${loaderAdvice} 若版本需要 card-local 翻译，请补充可确认的字符串；不要盲删 character/skill 的共享翻译。`)
    } else if (value.type === 'absent') {
      emit(foreign.length ? 'card-translation-location' : 'card-translation-missing', `卡牌 ${id} 的${label} ${key} 未在可静态确认的 package.card.translate 中找到${foreign.length ? `，但出现在 ${foreign.map(kind => 'package.' + kind + '.translate').join('、')}（其他分区，仍需核对值是否为名称/描述字符串）` : ''}。${loaderAdvice} 确认后补充 card-local 字符串翻译，不要盲删 character/skill 共享翻译。`)
    } else if (value.type !== 'string' || !value.value?.trim()) {
      emit('card-translation-quality', `卡牌 ${id} 的${label} ${key} 在 package.card.translate 中${value.type === 'string' ? '为空字符串' : '不是字符串（' + value.type + '）'}，请核对并补充可读的 card-local 字符串；true/数字不能当作合格翻译。不要盲删其他分区的共享翻译，不改玩法。`)
    }
  }
  return warnings
}

/**
 * Non-blocking, static-only advisories for a single edited package-relative file.
 * Neither source text is executed. Every I/O/parser failure becomes a warning.
 * A null or not-yet-created folder enables source-only manual/first-write checks;
 * source graphs and image inventory are then explicitly incomplete/uncertain.
 * Definitions and card-local translations have separate change keys: editing a
 * same-ID skill translation cannot re-report old card image warnings.
 */
export async function checkChangedCards(before, after, { folder, file = 'extension.js', assertNoLinkPath } = {}) {
  const warnings = []
  const incomplete = message => ({ code: 'card-check-incomplete', file, message: `卡牌静态提示未能完整检查：${message} 写入不因此阻断；请读取配置的本地引擎并核对目标版本实际 loader 后再修复，不能将分析失败当成漏填。` })
  try {
    if (typeof before !== 'string' || typeof after !== 'string') throw new Error('before/after 必须是完整源码字符串。')
    if (before === after) return []
    if (folder != null && (typeof folder !== 'string' || !isAbsolute(folder))) throw new Error('folder 必须为扩展包绝对根目录，或在纯源码预检时为 null。')
    if (typeof file !== 'string' || !file || file.includes('\0') || file.includes(':') || isAbsolute(file) || file.split(/[\\/]/).some(p => p === '..')) throw new Error('file 必须为包内相对文件。')
    file = file.replaceAll('\\', '/')
    const root = folder == null ? null : resolve(folder)
    let readableRoot = false
    if (root) {
      const edited = resolve(root, file)
      if (!inside(root, edited)) throw new Error('编辑文件越界。')
      readableRoot = await noLinks(root, assertNoLinkPath, true)
      if (readableRoot) {
        if (!(await lstat(root)).isDirectory()) throw new Error('folder 不是目录。')
        if (await noLinks(edited, assertNoLinkPath, true)) {
          if (!(await lstat(edited)).isFile()) throw new Error('编辑目标不是普通文件。')
        }
      }
    }
    if (Buffer.byteLength(before) > PACKAGE_READ_LIMITS.fileBytes || Buffer.byteLength(after) > PACKAGE_READ_LIMITS.fileBytes) throw new Error('编辑源码超过静态解析大小上限。')
    const loaded = readableRoot ? await loadPackageSources(root) : { modules: new Map(), coverage: { gaps: [] } }
    const oldModules = new Map(loaded.modules).set(file, before), newModules = new Map(loaded.modules).set(file, after)
    const rootFile = newModules.has('extension.js') ? 'extension.js' : file
    const project = modules => sourceStructure(modules.get(rootFile), { file: rootFile, modules, allModules: true, cardChecks: true })
    const oldGraph = project(oldModules), newGraph = project(newModules)
    if (oldGraph.cardCheckIncomplete || newGraph.cardCheckIncomplete) warnings.push(incomplete('卡牌静态快照达到分析预算/深度上限，未完成的部分不能视为已通过。'))
    const gaps = loaded.coverage.gaps.length + oldGraph.errors.length + newGraph.errors.length
    if (gaps) warnings.push(incomplete(`存在 ${gaps} 个无法读取/解析的来源，以下仅是可确认部分的建议。`))
    const oldPackages = oldGraph.cardPackages || [], newPackages = newGraph.cardPackages || []
    const matched = pairPackages(oldPackages, newPackages)
    let checked = 0, pairingReported = false
    for (const pkg of newPackages) {
      const old = matched.get(pkg)
      if (old === null) {
        if (!pairingReported) warnings.push(incomplete('注册/导出对象身份重复或不可确认，无法可靠配对修改前后的包；未按文件内序号推断变更，请核对相关注册来源。'))
        pairingReported = true
        continue
      }
      const cards = get(get(pkg.data, 'card'), 'card'), oldCards = get(get(old, 'card'), 'card')
      if (cards.type !== 'object') {
        if (!same(cards, oldCards)) warnings.push(incomplete('package.card.card 为动态或不可解析对象，无法确认本次影响了哪些卡牌。'))
        continue
      }
      if (cards.uncertain && !same(cards, oldCards)) warnings.push(incomplete('package.card.card 包含动态 spread/计算字段，无法确认其生成的卡牌；仅检查本次可定位的条目。'))
      for (const [id, definition] of cards.properties) {
        if (!isEntryId(id)) continue
        const oldDefinition = get(oldCards, id), changed = !same(definition, oldDefinition)
        const local = get(get(pkg.data, 'card'), 'translate'), oldLocal = get(get(old, 'card'), 'translate')
        const translationChanged = [id, id + '_info'].some(key => !same(get(local, key), get(oldLocal, key)))
        if (!changed && !translationChanged) continue
        if (++checked > MAX_CARDS) { warnings.push(incomplete(`受影响卡牌超过 ${MAX_CARDS} 项上限。`)); return warnings }
        warnings.push(...translationWarnings(pkg.data, id, pkg.file))
        if (!changed) continue
        if (definition.type !== 'object') {
          warnings.push({ code: 'card-image-uncertain', cardId: id, file: pkg.file, message: `卡牌 ${id} 的定义是动态或不可解析表达式，无法静态确认图片引用，不能认定漏填。${loaderAdvice}` })
          continue
        }
        const imageFields = ['image', 'cardimage'].map(key => get(definition, key))
        const customImageField = ['img', 'art', 'texture', 'imagePath'].some(key => get(definition, key).type !== 'absent')
        // Unknown competing fields/mutations must take precedence over a known
        // string: a runtime alias or write may replace the apparent reference.
        if (definition.uncertain || customImageField || imageFields.some(value => value.type === 'unknown')) {
          warnings.push({ code: 'card-image-uncertain', cardId: id, file: pkg.file, message: `卡牌 ${id} 的图片字段或对象 spread 含动态/不可解析表达式，不能认定未引用图片。${loaderAdvice}` })
          continue
        }
        // cardimage selects another card before the renderer consults image.
        const [imageField, alias] = imageFields
        if (alias.type === 'string' && alias.value.trim() && alias.value !== id) continue
        try {
          const explicit = imageField.type === 'string' && imageField.value.trim().length > 0
          const path = explicit ? localImagePath(imageField.value, root ? basename(root) : pkg.identityEvidence?.name) : null
          if (explicit && !path) continue
          if (!readableRoot) {
            warnings.push({ code: 'card-image-uncertain', cardId: id, file: pkg.file, message: `卡牌 ${id} ${path ? `引用了本包图片 ${path}` : '未发现明确图片引用'}，当前为纯源码预检，无法核实包内素材，不能认定缺图。${loaderAdvice}` })
            continue
          }
          if (path && await imageExists(root, path, assertNoLinkPath)) continue
          const image = await findImage(root, id, assertNoLinkPath)
          if (path) {
            const hint = image ? `已找到 ${image}，请核对是否为目标卡图，优先修正引用，不要重复补图。`
              : '请核对目录、文件名与后缀，确认素材确实缺失后再补图。'
            warnings.push({ code: image ? 'card-image-unreferenced' : 'card-image-missing', cardId: id, file: pkg.file,
              message: `卡牌 ${id} 的 image 引用在本包中找不到对应文件「${path}」。${hint}` })
            continue
          }
          warnings.push({ code: image ? 'card-image-unreferenced' : 'card-image-missing', cardId: id, file: pkg.file,
            message: image ? `卡牌 ${id} 存在包内素材 ${image}，但静态定义中未发现 image/cardimage 等明确图片引用；这可能是默认约定或共享机制，并非已确认缺陷。${loaderAdvice}`
              : `卡牌 ${id} 未发现明确图片引用，也未找到包内 image/${id}.{jpg,jpeg,png,gif,webp}；可能使用引擎默认约定、别名或共享素材，不能据此断定缺图。${loaderAdvice}` })
        } catch (error) { warnings.push(incomplete(`卡牌 ${id} 的图片路径检查失败：${error.message}`)) }
      }
    }
  } catch (error) { warnings.push(incomplete(error?.message || String(error))) }
  return warnings
}
