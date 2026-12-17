import { isAbsolute, resolve } from 'node:path'

// Keep line coordinates only. The model still receives every tool result unchanged.
export function beginRead(env, args) {
  if (!env?.active || typeof args?.file_path !== 'string' || !isAbsolute(args.file_path)) return
  const path = resolve(args.file_path)
  const stamp = env.sourceStamp?.(path)
  if (!stamp) return
  const offset = args.offset ?? 1
  const limit = args.limit ?? Number.MAX_SAFE_INTEGER
  if (![offset, limit].every(value => Number.isSafeInteger(value) && value > 0)) return
  return { ...stamp, root: env.nonameDir, path, offset, limit }
}

// Only a complete, numbered native read is evidence of a continuous interval.
// Search hits, shell output, truncated lines and unfamiliar host formats are not.
export function recordRead(ranges, call, text) {
  if (text.length > 256 * 1024 || text.includes('(line truncated to ')) return
  const lines = text.trimEnd().split(/\r?\n/)
  const path = /^<path>(.+)<\/path>$/.exec(lines[0])?.[1]
  if (!path || !isAbsolute(path) || resolve(path) !== call.path ||
      lines[1] !== '<type>file</type>' || lines[2] !== '<content>' || lines.pop() !== '</content>') return
  const footer = lines.pop()
  if (lines.pop() !== '') return
  const start = call.offset, count = lines.length - 3, end = start + count - 1
  if (count < 1 || count > call.limit || !Number.isSafeInteger(end)) return
  const page = /^\(Showing lines (\d+)-(\d+) of (\d+)\. Use offset=(\d+) to continue\.\)$/.exec(footer)
  if (page) {
    if (+page[1] !== start || +page[2] !== end || +page[3] <= end || +page[4] !== end + 1) return
  } else if (footer !== '(End of file - total ' + end + ' lines)') return
  for (let i = 0; i < count; i++) if (!lines[i + 3].startsWith((start + i) + ': ')) return

  const prior = ranges.get(call.path)
  const spans = prior?.version === call.version && prior.root === call.root ? prior.spans : []
  let from = start, to = end
  const other = []
  for (const [a, b] of spans) {
    if (b < start - 1 || a > end + 1) other.push([a, b])
    else { from = Math.min(a, from); to = Math.max(b, to) }
  }
  ranges.delete(call.path)
  ranges.set(call.path, { ...call, spans: [[from, to], ...other.slice(0, 2)] })
  if (ranges.size > 6) ranges.delete(ranges.keys().next().value)
}

export function readSummary(env, ranges, onlyNew = false) {
  const locations = []
  let changed = false
  for (const [path, entry] of ranges) {
    const current = env.active && entry.root === env.nonameDir && env.sourceStamp?.(path)
    if (!current || current.version !== entry.version || current.file !== entry.file) {
      ranges.delete(path)
      changed = true
      continue
    }
    if (onlyNew && entry.reported) continue
    entry.reported = true
    locations.unshift(entry.file + ':' + entry.spans.map(([a, b]) => a + '–' + b).join(','))
  }
  const note = locations.length ? '已返回行段 ' + locations.slice(0, 4).join('、') + '。先复用上下文，缺什么补读什么。' : ''
  return note + (changed ? '部分文件已变化或无法核对，使用前重新查证。' : '')
}
