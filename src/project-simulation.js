import { spawn } from 'node:child_process'
import { opendir } from 'node:fs/promises'
import { join, dirname, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertNoLinkPath } from './write.js'
import { readBoundedUtf8 } from './package-read.js'
import { isEntryId } from './entry-id.js'

const bin = fileURLToPath(new URL('./simulation/', import.meta.url))
const short = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '')
const id = k => isEntryId(k) && k.length <= 180
const scalar = v => typeof v === 'boolean' || (typeof v === 'string' && v.length <= 160)
const bad = () => {
  throw Error('模拟结果格式无效，请使用静态扫描。')
}

export function simulationSettings(request) {
  const { mode, options = {}, snapshot } = request || {}
  if (!['identity', 'connect'].includes(mode) || typeof snapshot !== 'string' || !/^[0-9a-f]{64}$/.test(snapshot))
    throw Error('请刷新项目后选择模拟环境。')
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).length > 128 ||
    Object.entries(options).some(([k, v]) => !id(k) || !scalar(v))
  )
    throw Error('模拟选项无效。')
  return { mode, options, snapshot, automatic: request.automatic === true }
}

// 只把已读取的代码、相对路径和小型配置文本送入子进程。脚本不能按需向宿主请求文件。
async function virtualFiles(root, signal) {
  const list = [],
    texts = []
  let remaining = 4 * 1024 * 1024,
    count = 0
  async function walk(rel, depth) {
    const path = join(root, rel)
    assertNoLinkPath(path)
    for await (const ent of await opendir(path)) {
      signal?.throwIfAborted()
      if (++count > 24000 || depth > 12) throw Error('扩展目录超过模拟读取上限。')
      if (
        ent.name.startsWith('.') ||
        /^(backup|node_modules)$/i.test(ent.name) ||
        /[\\:\x00-\x1f]/.test(ent.name) ||
        ent.isSymbolicLink()
      )
        continue
      const file = posix.join(rel, ent.name)
      if (ent.isDirectory()) {
        await walk(file, depth + 1)
        continue
      }
      if (!ent.isFile() || file.length > 1024) continue
      list.push(file)
      if (!/\.(json|css)$/i.test(file) || /^(image|audio|video|font|skin)\//i.test(file)) continue
      try {
        const data = await readBoundedUtf8(root, join(root, file), Math.min(remaining, 2 * 1024 * 1024))
        remaining -= data.bytes
        texts.push([file, data.code])
      } catch (error) {
        if (error.code !== 'resource-limit') throw error
      }
    }
  }
  await walk('', 0)
  return { list, texts }
}

async function gameVersion(dir) {
  try {
    const { code } = await readBoundedUtf8(dir, join(dir, 'package.json'), 256 * 1024)
    const version = JSON.parse(code)?.version
    if (typeof version === 'string' && /^\d+\.\d+\.\d+[-.\w]{0,35}$/.test(version)) return version
  } catch {}
  return ''
}

async function run(input, signal) {
  signal?.throwIfAborted()
  let library, wasm
  try {
    library = import.meta.resolve('quickjs-wasi')
    wasm = import.meta.resolve('quickjs-wasi/quickjs.wasm')
  } catch {
    throw Error('模拟组件缺失，请检查插件安装。')
  }
  const body = JSON.stringify(input)
  if (Buffer.byteLength(body) > 80 * 1024 * 1024) throw Error('扩展快照过大。')
  // 每次使用全新的进程和虚拟机。仅放行执行器与依赖目录，不继承宿主环境变量或 Node 参数。
  const args = [
    '--permission',
    '--allow-fs-read=' + bin,
    '--allow-fs-read=' + dirname(fileURLToPath(wasm)),
    '--max-old-space-size=216',
    join(bin, 'worker.mjs'),
    library,
    wasm,
  ]
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: bin,
      windowsHide: true,
      env: process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {},
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    const chunks = []
    let failure = '',
      size = 0
    function stop(reason) {
      failure = reason
      child.kill()
    }
    const cancel = () => stop('已取消模拟。')
    const timer = setTimeout(() => stop('模拟超时，已停止加载。'), 6500)
    signal?.addEventListener('abort', cancel, { once: true })
    child.on('error', () => {
      failure = '无法启动模拟进程。'
    })
    child.stdin.on('error', () => {})
    child.stdout.on('data', chunk => {
      size += chunk.length
      if (size > 6 * 1024 * 1024) stop('模拟结果过大。')
      else chunks.push(chunk)
    })
    child.on('close', code => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      if (failure || code !== 0) return reject(Error(failure || '模拟进程已退出，请检查安装及 Node 环境。'))
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(Error('模拟结果无法读取。'))
      }
    })
    child.stdin.end(body)
  })
}

export async function simulatePackage(dir, root, folder, modules, request, signal) {
  if (!modules.has('extension.js')) throw Error('当前扩展缺少 extension.js 入口。')
  const files = await virtualFiles(root, signal)
  const version = await gameVersion(dir)
  const out = await run({ folder, sources: [...modules], ...files, settings: request, version: version || '1.11.6' }, signal)
  if (out?.error) throw Error('未完成模拟加载。' + short(out.error, 200))
  if (!Array.isArray(out?.rows) || out.rows.length > 16000 || !Array.isArray(out.controls) || out.controls.length > 128)
    bad()
  const controls = []
  for (const item of out.controls) {
    if (!id(item?.key) || !scalar(item.value) || !scalar(item.init) || !Array.isArray(item.choices)) continue
    const choices = item.choices
      .slice(0, 80)
      .filter(a => Array.isArray(a) && typeof a[0] === 'string' && a[0].length <= 160)
      .map(([v, label]) => [v, short(label) || v])
    if (controls.some(c => c.key === item.key)) continue
    controls.push({ key: item.key, name: short(item.name) || item.key, value: item.value, init: item.init, choices })
  }
  return {
    rows: out.rows,
    mode: request.mode,
    version,
    controls,
    ready: Number.isSafeInteger(out.ready) ? out.ready : 0,
    notes: Array.isArray(out.ignored) ? out.ignored.slice(0, 12).map(s => short(s, 80)) : [],
  }
}

// 动态结果只补充展示字段。源码位置和编辑目标始终由静态索引决定。
export function combineRegistrations(entries, result, automatic = false) {
  const { rows, ...summary } = result
  const registered = new Map(),
    sources = new Map()
  const counts = { character: 0, card: 0, skill: 0, mode: 0 }
  let extra = 0,
    skipped = 0,
    absent = 0
  for (const item of rows) {
    if (
      !id(item?.id) ||
      typeof item.kind !== 'string' ||
      !Object.hasOwn(counts, item.kind) ||
      (item.scope !== '' && !id(item.scope))
    ) {
      skipped++
      continue
    }
    const key = item.kind + ':' + item.id
    if (!registered.has(key)) {
      registered.set(key, { item, scopes: new Set() })
      counts[item.kind]++
    }
    registered.get(key).scopes.add(item.scope)
  }
  for (const row of entries) {
    const key = row.kind + ':' + row.id
    if (!sources.has(key)) sources.set(key, [])
    sources.get(key).push(row)
  }
  for (const key of sources.keys()) if (!registered.has(key)) absent++
  for (const [key, { item, scopes }] of registered) {
    const { kind, id: identifier } = item
    const matches = sources.get(key) || []
    if (!matches.length) {
      const row = { kind, id: identifier, name: identifier, runtimeOnly: true }
      if (kind === 'skill') row.mechanismIds = []
      if (kind === 'character' || kind === 'card') Object.assign(row, { img: '', skills: [], dynamic: true })
      entries.push(row)
      matches.push(row)
      extra++
    }
    const labels = [...scopes].map(s => (s ? short(registered.get('mode:' + s)?.item.name) || s : '常规'))
    for (const row of matches) row.scopes = labels
    // 不把一个模式的实现、标签或立绘套到同名的其他定义上。
    if (scopes.size > 1 || matches.length > 1) continue
    const row = matches[0]
    const preserve = automatic && !row.runtimeOnly
    if (!preserve || row.name === identifier) row.name = short(item.name) || row.name
    if (!preserve || !row.description) row.description = short(item.description, 3500) || row.description
    if (kind === 'skill') {
      const flags = values => (Array.isArray(values) ? values.slice(0, 64).filter(id) : [])
      row.flags = [...flags(item.flags), ...flags(item.ai).map(k => 'ai.' + k)]
      if (
        typeof item.audio === 'boolean' ||
        typeof item.audio === 'number' ||
        (typeof item.audio === 'string' && item.audio.length <= 260)
      )
        row.audio = item.audio
    }
    if (kind === 'character' || kind === 'card') {
      if (Array.isArray(item.skills) && (!preserve || row.dynamic || !row.skills.length)) {
        const ids = item.skills.slice(0, 128).filter(id)
        row.skills = [...new Set(preserve ? [...ids, ...row.skills] : ids)]
        row.dynamic = item.partial === true || ids.length !== item.skills.length
      } else if (row.runtimeOnly) row.dynamic = false
      // 加载脚本可能把自带图片换成网络地址。保留该引用，离线预览仍可回退到本包图片。
      const fixedLocal = preserve && row.picture && row.img && !row.styleImage
      if (typeof item.img === 'string' && item.img && item.img.length <= 1024 && (!fixedLocal || /^https?:\/\//i.test(item.img))) {
        row.img = item.img
        row.customImage = true
        delete row.styleImage
      }
    }
    if (kind === 'character') {
      if (short(item.group) && (!preserve || !row.group || row.group === item.group)) {
        if (row.group !== item.group) {
          row.group = short(item.group)
          row.faction = row.group
          delete row.factionColor
          delete row.factionShort
        }
        if (!preserve || row.faction === row.group) row.faction = short(item.faction) || row.faction
      }
      if (!preserve || !row.sex) row.sex = short(item.sex) || row.sex
      for (const key of ['hp', 'maxHp']) {
        if (preserve && row[key] != null) continue
        if (Number.isFinite(item[key]) || short(item[key], 40))
          row[key] = typeof item[key] === 'number' ? item[key] : short(item[key], 40)
      }
      row.special = item.special === true
    }
    if (kind === 'card') {
      if (!preserve || !row.type) row.type = short(item.type) || row.type
      if (preserve && row.picture && !row.styleImage) continue
      if (item.assetImage === true) row.assetImage = true
      if (id(item.cardimage) && item.cardimage !== identifier) row.cardimage = item.cardimage
      if (id(item.modeimage)) row.modeimage = item.modeimage
      if (!row.img && (item.fullskin === true || item.fullimage === true))
        row.defaultImage = identifier + (item.fullskin === true ? '.png' : '.jpg')
    }
  }
  if (skipped) summary.notes.push('有 ' + skipped + ' 个模拟条目标识不受支持')
  return { ...summary, counts, extra, absent }
}
