/**
 * Search the current callable tool catalog and unlock names for later requests.
 * Unlocks are recorded in session events so they survive resume and compaction.
 */


export const name = 'dev-tool-search'

export const inject = ['tools']

const MAX_RESULTS = 25

function toJsonSchema(spec) {
  const properties = {}
  const required = []
  for (const [key, meta] of Object.entries(spec || {})) {
    const prop = { type: meta.type }
    if (meta.description) prop.description = meta.description
    if (meta.items) prop.items = meta.items
    properties[key] = prop
    if (meta.required) required.push(key)
  }
  return { type: 'object', properties, required, additionalProperties: false }
}

/** Describe capabilities outside the resident set so the model can discover tools on demand. */
const UNLOCKABLE_INDEX = [
  'web_search — internet search and web retrieval',
  'subagent / subagent_fork — delegate work to sub-agents',
  'workflow — run multi-agent workflow scripts',
  'ralph — fresh-agent iterative loop',
  'create_goal / get_goal / update_goal — long-running goals',
  'read_image — read image files',
  'job_list / job_output / job_kill — background jobs',
  'interrupt_agent / send_message / list_agents — multi-agent control',
  'todo_write — task tracking',
]

export function apply(ctx) {
  // On registry hosts the preset registers discovery alongside its scoped catalog.
  if (typeof ctx.tools.setRoot === 'function') return
  registerToolSearch(ctx, (exec) => ctx.tools.schemas(exec?.agent, exec?.toolSet).filter(({ name }) => {
    if (typeof ctx.tools.executable === 'function') {
      return ctx.tools.executable(name, exec?.agent, exec?.toolSet) !== undefined
    }
    if (typeof ctx.tools.resolveExecution === 'function') {
      return ctx.tools.resolveExecution(name, exec?.agent, exec?.parent !== undefined) !== undefined
    }
    return typeof ctx.tools.get !== 'function' || ctx.tools.get(name, exec?.agent) !== undefined
  }))
}

export function registerToolSearch(ctx, catalogFor) {
  ctx.tools.register({
    name: 'dev_tool_search',
    description: [
      'Discover and unlock tools that are NOT currently available.',
      '',
      '当前工具列表没有所需命令行工具时，传 toolNames: ["bash"] 或 ["pwsh"]，下一步再调用。查源码时可直接用已列出的工坊工具及 grep、glob、read。',
      '',
      'Other capabilities available on some hosts:',
      ...UNLOCKABLE_INDEX.map((line) => `- ${line}`),
      '',
      'Use query to find names, or pass known names directly in toolNames. Available tools requested by name appear on the next model step for this session.',
    ].join('\n'),
    parameters: toJsonSchema({
      query: { type: 'string', required: false, description: 'search keywords (e.g. "web", "subagent")' },
      toolNames: { type: 'array', required: false, description: 'exact tool names to unlock', items: { type: 'string' } },
      offset: { type: 'integer', required: false, description: 'zero-based matching result offset; use nextOffset to continue' },
      limit: { type: 'integer', required: false, description: 'results per page, 1–25; default 25' },
    }),
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          text: { type: 'string' }, total: { type: 'integer' }, offset: { type: 'integer' }, limit: { type: 'integer' },
          hasMore: { type: 'boolean' }, nextOffset: { type: 'integer' },
          unlocked: { type: 'array', items: { type: 'string' } }, unavailable: { type: 'array', items: { type: 'string' } },
        }, required: ['text'],
      },
      render: (_a, v) => [{ type: 'text', text: v.text }],
    },
    async execute(args, exec) {
      const query = typeof args.query === 'string' ? args.query.trim() : ''
      const unlock = [...new Set(Array.isArray(args.toolNames) ? args.toolNames.filter((name) => typeof name === 'string' && name.length > 0) : [])]
      const offset = args.offset ?? 0
      const limit = args.limit ?? MAX_RESULTS
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
        return { text: 'Provide offset as a nonnegative safe integer and limit as an integer from 1 to 25.' }
      }
      if (query.length === 0 && unlock.length === 0) {
        return { text: 'Provide `query` to search the catalog, or `toolNames` to unlock tools.' }
      }
      try {
        // Resolve tools in the caller's scope so search results respect access rules.
        const schemas = catalogFor(exec)
        const available = new Set(schemas.map((schema) => schema.name))
        const unlocked = unlock.filter((name) => available.has(name))
        const unavailable = unlock.filter((name) => !available.has(name))
        const result = { text: '', unlocked, unavailable }
        const lines = []
        if (unlocked.length > 0) lines.push(`Unlocked for the next request: ${unlocked.join(', ')}`)
        if (unlocked.some(name => name === 'bash' || name === 'pwsh')) {
          const readers = []
          if (available.has('noname_search_reference')) readers.push('已知接口用 noname_search_reference 的 type=engine 合查')
          if (available.has('grep')) readers.push('搜文本直接调 grep 工具（pattern、path，可选 include），无需拼 shell 命令')
          if (available.has('read')) readers.push('补读缺口用 read（file_path、offset、limit）')
          if (readers.length) lines.push('命令行适合脚本、环境检查和工具无法完成的操作。' + readers.join('，') + '。')
        }
        if (unavailable.length > 0) lines.push(`Unavailable in this calling scope; not unlocked: ${unavailable.join(', ')}`)
        if (query.length > 0) {
          const normalized = query.toLocaleLowerCase()
          const wanted = normalized.match(/[\p{L}\p{N}_-]+/gu) ?? [normalized]
          const matches = schemas.filter((schema) => {
            const haystack = `${schema.name} ${schema.description ?? ''}`.toLocaleLowerCase()
            return wanted.every((token) => haystack.includes(token))
          })
          const page = matches.slice(offset, offset + limit)
          const hasMore = offset + page.length < matches.length
          Object.assign(result, { total: matches.length, offset, limit, hasMore, ...(hasMore ? { nextOffset: offset + page.length } : {}) })
          if (matches.length === 0) lines.push(`No tools match "${query}".`)
          else if (page.length === 0) lines.push(`No tools at offset ${offset}; ${matches.length} total matches.`)
          else {
            lines.push(`Matching tools (${offset + 1}–${offset + page.length} of ${matches.length}):`)
            for (const schema of page) {
              const desc = (schema.description || '').split('\n')[0].slice(0, 90)
              lines.push(`- ${schema.name}: ${desc}`)
            }
          }
          if (hasMore) lines.push(`Continue with the same query, offset=${result.nextOffset} and limit=${limit}.`)
          if (matches.length > 0) lines.push('Unlock with dev_tool_search({"toolNames": ["<exact name>"]}).')
        }
        result.text = lines.join('\n')
        return result
      } catch (error) {
        return { text: `Catalog search/unlock unavailable: ${String((error && error.message) || error)}`, unlocked: [], unavailable: unlock }
      }
    },
  })
}
