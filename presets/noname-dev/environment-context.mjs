import { join } from 'node:path'
import { beginRead, recordRead, readSummary } from './read-ranges.mjs'

function bashPath(value) { return String(value).replace(/^([A-Za-z]):[\\/]/, (_, drive) => '/' + drive.toLowerCase() + '/').replaceAll('\\', '/') }

export const name = 'noname-environment-context'
export const inject = ['systemPrompt', 'nonameKitEnvironment']

/** Register this context in the active Noname preset's scope. */
export function apply(ctx) {
  if (typeof ctx.nonameKitEnvironment !== 'function') return false
  if (typeof ctx.on === 'function') registerResearchHints(ctx)
  return registerPresetContext(ctx, () => ctx.nonameKitEnvironment())
}

// Only the Noname preset observes research steps.
const lookupTools = new Set(['noname_search_reference', 'noname_read_extension', 'noname_list_catalog', 'noname_read_catalog', 'read', 'glob', 'grep'])
const progressTools = new Set(['noname_validate', 'noname_write_extension', 'noname_skills_written'])

function trackLookup(ctx, state, data) {
  const shell = data.name === 'bash' || data.name === 'pwsh'
  if (!shell && !lookupTools.has(data.name)) return
  let args = data.arguments
  if (typeof args === 'string') {
    try { args = JSON.parse(args) } catch { args = undefined }
  }
  if (shell) {
    if (!/(?:^|[;&|\n])\s*(?:rg|grep|sed|head|tail|cat|ls|find|Get-Content|Select-String|Get-ChildItem)(?:\s|$)/i.test(args?.command || '')) return
    state.shellLookups++
  }
  if (!state.paused) state.lookup = true
  if (!data.callId) return
  if (data.name === 'noname_search_reference' && args) {
    state.calls.set(data.callId, { engine: args.type === 'engine' })
  } else if ((data.name === 'grep' || data.name === 'glob') && !state.narrowed && !state.paused) {
    state.calls.set(data.callId, { search: data.name })
  } else if (data.name === 'read') {
    const read = beginRead(ctx.nonameKitEnvironment(), args)
    if (read) state.calls.set(data.callId, { read })
  }
}

// Retain only source locations from this preset's own successful tool results.
// A checklist is a cue for reading context, never permission to write.
function rememberLookup(state, message) {
  const call = state.calls.get(message?.toolCallId)
  if (!call) return
  state.calls.delete(message.toolCallId)
  if (message.isError || message.content?.length !== 1 || message.content[0]?.type !== 'text') return
  const text = message.content[0].text
  if (typeof text !== 'string') return
  if (call.search) {
    // Native search headers are enough. Never inject a match or a user path into the hint.
    const counts = call.search === 'grep'
      ? /^Found (\d+) of (\d+) matches(?:\r?\n|$)/.exec(text)
      : /(?:^|\n)\(Showing (\d+) of (\d+) paths\b/.exec(text)
    if (!state.narrowed && counts && Number(counts[1]) < Number(counts[2])) state.wide = true
    return
  }
  if (call.read) {
    recordRead(state.ranges, call.read, text)
    return
  }
  const { engine } = call
  let result
  try { result = JSON.parse(text) } catch { return }
  const snapshot = result?.coverage?.snapshot
  if (!result?.ok || !Array.isArray(result.matches) || typeof snapshot !== 'string' || !/^[a-f0-9]{64}$/.test(snapshot)) return
  let group = state.refs.get(engine)
  if (group?.snapshot !== snapshot) {
    group = { snapshot, locations: new Map() }
    state.refs.set(engine, group)
  }
  for (const match of result.matches) {
    if (match?.kind !== 'definition' || typeof match.snippet !== 'string' || !match.snippet.trim()) continue
    const { id, file, line } = match
    if (typeof id !== 'string' || typeof file !== 'string' || !/^[\w$.]{1,80}$/.test(id) || !/^(?:character|card|noname|game)\/[\w./-]{1,140}$/.test(file) ||
        file.includes('..') || !Number.isSafeInteger(line) || line < 1) continue
    const owner = engine && typeof match.name === 'string' && /^[\w$.]{1,80}$/.test(match.name) ? match.name : id
    const key = owner + ' ' + file + ':' + line
    const clipped = match.snippet.includes('片段已截断')
    if (group.locations.size < 8 || group.locations.has(key)) {
      group.locations.set(key, clipped && group.locations.get(key) !== false)
    }
  }
}

function isConfirmation(messages) {
  const users = messages.filter(m => m?.source?.kind === 'user')
  if (users.length !== 1) return false
  const message = users[0]
  return message.role === 'user' && message.content?.length === 1 && message.content[0]?.type === 'text' &&
    typeof message.content[0].text === 'string' && /^确认[。！!]?$/.test(message.content[0].text.trim())
}

async function reuseHint(ctx, { refs, ranges }) {
  const env = ctx.nonameKitEnvironment()
  if (!env.active || (refs.size && typeof env.referenceSnapshot !== 'function')) return
  const sources = []
  for (const [engine, group] of refs) {
    if (!group.locations.size) continue
    if (await env.referenceSnapshot(engine) !== group.snapshot) {
      return '游戏目录或源码快照已变。沿用已确认的玩法，按当前版本重新核对受影响的入口、接口和目标文件，勿沿用旧位置。'
    }
    for (const [location, clipped] of group.locations) {
      sources.push(location + (clipped ? '（截断）' : ''))
    }
  }
  const current = ctx.nonameKitEnvironment()
  if (!current.active || current.nonameDir !== env.nonameDir) return
  const rows = readSummary(current, ranges)
  if (!sources.length && !rows) return
  const definitions = sources.length ? '上轮清单前已返回的源码位置（本机文件快照未变）：' + sources.slice(0, 8).join('、') + '。' : ''
  return definitions + rows + '按确认清单实现。不要用相近动作的限制替换原条件。核对选项与后续动作的实际限制是否一致，避免选了却无法执行。缺失、截断或冲突处只补查影响结果的分支。保留写入前检查和成品验证。'
}

function registerResearchHints(ctx) {
  const turns = new WeakMap()
  const reviews = new WeakMap()
  ctx.on('session/event', (session, event) => {
    if (!session || (session.header?.delegationDepth ?? 0) > 0) return
    if (event.type === 'turn/start') {
      turns.set(session, { start: event.seq, steps: 0, lookup: false, shellLookups: 0, calls: new Map(), refs: new Map(), ranges: new Map() })
      return
    }
    const state = turns.get(session)
    const data = event.data
    if (event.type === 'turn/end' || event.type === 'compaction/end' || event.type === 'agent-preset/selected') {
      reviews.delete(session)
      if (event.type === 'turn/end' && data?.reason?.kind === 'completed' && state?.checklist && (state.refs.size || state.ranges.size)) {
        reviews.set(session, { refs: state.refs, ranges: state.ranges })
      }
      turns.delete(session)
      return
    }
    if (!state) return
    if (event.type === 'assistant/message') {
      const content = data?.message?.content
      state.checklist = Array.isArray(content) && content.some(part => part?.type === 'text' && /【需求理解确认】[\s\S]*确认/.test(part.text))
    } else if (event.type === 'tool/call') {
      state.checklist = false
      if (data.name === 'ask_user_question') {
        delete state.pending
        state.paused = true
        return
      }
      if (progressTools.has(data.name)) {
        turns.delete(session)
        return
      }
      trackLookup(ctx, state, data)
    } else if (event.type === 'tool/result') {
      rememberLookup(state, data.message)
    } else if (event.type === 'step/end' && !state.paused && state.lookup) {
      state.lookup = false
      state.steps++
      if (state.steps === 4 || state.steps === 9 || state.wide) state.pending = event.seq
    }
  })
  ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    const decision = await next()
    const session = agent.session
    const state = turns.get(session)
    if (!state || decision?.kind === 'reject' || !Array.isArray(decision?.messages)) return decision
    const review = reviews.get(session)
    reviews.delete(session)
    let text, seq
    if (review && isConfirmation(decision.messages)) {
      try { text = await reuseHint(ctx, review) } catch {
        text = '未能核对清单前的源码快照。使用旧片段前，请按当前游戏目录核实相关实现。'
      }
      if (!text || signal?.aborted || turns.get(session) !== state) return decision
      state.resuming = true
      seq = state.start
    } else if (state.pending != null) {
      seq = state.pending
      delete state.pending
      if (state.steps !== 4 && state.steps !== 9) text = ''
      else if (state.resuming) {
        text = state.steps === 4
          ? '继续对照已确认的玩法。若同类实现和已查分支能解释本次调用，就开始实现。需要补查时将相关方法合并定位，不必从扩展入口重新追完整调用链。'
          : '逐项判断剩余疑点是否会改变实现或验证结果。只追查仍会影响正确性的分支，已解决的部分继续制作并校验。'
      } else {
        text = state.steps === 4
          ? '本轮已多次查阅源码。先判断还有哪个具体问题会改变当前结论。制作任务若玩法已清楚，确认前现在就给出完整清单，确认后用已核实的实现继续开发。只为尚未解决的接口、规则或风险继续查证。'
          : '请收拢本轮调研。已有依据能支撑当前步骤时，直接完成该步骤。仍有影响正确性的缺口时，针对缺口定位定义或调用点，避免沿依赖逐层通读。保留用户要求的审查范围和必要验证。'
      }
      if (state.wide) {
        state.narrowed = true
        delete state.wide
        text += '检索只返回部分结果。先看已有命中能否回答问题。仍有缺口时用相关路径、文件类型或具体符号缩小范围，必要时再扩大。'
      }
      if (state.shellLookups >= 2 && !state.routed) {
        state.routed = true
        text += '查原文优先直接调列表里的 grep 工具，按行补读用 read。缺少工具或需要特殊命令时可继续用命令行。'
      }
      if (state.ranges.size) text += readSummary(ctx.nonameKitEnvironment(), state.ranges, true)
    } else return decision
    return { ...decision, messages: [...decision.messages, {
      id: 'noname-research-' + session.id + '-' + seq,
      role: 'user', content: [{ type: 'text', text }], source: { kind: 'instruction-hint', form: 'hint' },
    }] }
  }, { prepend: true })
}

/** Keep configured game paths visible inside the preset's complete persona. */
export function registerPresetContext(ctx, state) {
  if (typeof ctx.systemPrompt.context !== 'function') return false
  ctx.systemPrompt.context({
    name: 'noname-kit:environment', order: 205, required: true, interpolate: false,
    text: () => {
      const { active, nonameDir } = state()
      if (!active) return '无名杀工坊尚未配置游戏目录。新建扩展可手动校验并交付完整源码及素材放置清单。本机引擎检索、已有扩展读写和素材复制需要配置有效目录。未配置时不要在盘符根或用户目录搜索安装位置。'
      const extension = join(nonameDir, 'extension')
      return [
        '无名杀工坊当前环境（以本次配置为准；会话工作目录可能与游戏目录不同）：',
        '游戏目录：' + nonameDir,
        '游戏目录（Git Bash）：' + bashPath(nonameDir),
        '扩展目录：' + extension,
        '扩展目录（Git Bash）：' + bashPath(extension),
        '官方目录与游戏源码只读；扩展改动仍经 noname_write_extension 校验及原有写入门禁。',
        '查已有扩展用 noname_read_extension，查参考实现用 noname_search_reference，已知接口用 type=engine 合查。路径不确定用 glob 定位。grep 优先搜具体符号，用 path 或 include 限定范围，read 按行补读。只调用当前列表中的工具，缺少所需命令行工具时先通过 dev_tool_search 的 toolNames 调出 bash 或 pwsh。',
        '工具结果的 coverage/分页说明优先：未解析、受限、歧义和未搜完都不能当作内容不存在。只按当前问题需要用 nextCursor 或 pagination.nextOffset 续读；已有足够参考不因 coverage.partial 强迫穷举。snapshot 变化时重新查询。',
        'reference 支持单文件至 5 GiB 的分块续搜；条目静态解析与全文读取有独立资源上限，以工具返回为准。',
        '手动生成的大成品按 draftId 用 noname_read_extension 续读，完整交付仍须读到 pagination.complete=true；草稿不会写入游戏文件。',
      ].join('\n')
    },
  })
  return true
}
