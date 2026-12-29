function paging(value) {
  if (!value) return ''
  const next = value.nextOffset === null || value.nextOffset === undefined ? '' : `；下一页 offset=${value.nextOffset}`
  const adjusted = value.limitAdjustedForCodePoint ? '；为保留完整字符，本页含 2 个 UTF-16 单位' : ''
  return `分页：offset=${value.offset}，本页预算=${value.limit}，总量=${value.total} ${value.unit || ''}${next}${adjusted}。`
}

function warnings(value) {
  return (value || []).map(item => '- ' + (typeof item === 'string' ? item : item.message)).join('\n')
}

/** Render code and metadata independently; requesting notes must not hide the source page. */
export function renderExtensionRead(_args, value) {
  const parts = []
  if (value.error) parts.push('读取失败：' + value.error)
  if (value.noteHint) parts.push(value.noteHint)
  if (value.notes) parts.push('历史注意点 ' + value.notes.length + ' 条：\n' + value.notes.map((text, i) => `${i + 1}. ${text}`).join('\n'))
  if (value.blocks) {
    parts.push('区块目录（' + (value.file || '全包') + '，当前页 ' + value.blocks.blocks.length + ' 项）：')
    for (const block of value.blocks.blocks) parts.push(`- ${block.key}（${block.lines} 行${block.virtual ? '，虚拟' : ''}${block.readOnly ? '，只读' : ''}${block.ambiguous ? '，存在歧义' : ''}） @ ${block.file || value.file || 'extension.js'}`)
    parts.push('精确读取请传 block 和对应 file；有分页时继续读取目录，不将当前页当成全部条目。')
  }
  if (Object.hasOwn(value, 'code')) {
    const label = value.block ? `区块 ${value.block.kind}:${value.block.id}` : value.draftId ? '手动成品草稿' : '源码'
    const file = value.block?.file || value.file || 'extension.js'
    const target = file !== 'extension.js' ? value.folder + '  file=' + JSON.stringify(file) : value.folder + '/' + file
    parts.push(`── ${label} ${target} ──`, value.code)
  }
  if (value.draftId) parts.push('draftId：' + value.draftId + '（仅当前会话；闲置 15 分钟过期，可按 offset/limit 续读，不落盘）')
  if (value.files?.length) {
    parts.push('包内目录项：' + value.files.slice(0, 20).join('、') + (value.files.length > 20 ? `……另 ${value.files.length - 20} 项；条目请用 listBlocks/query 查询。` : ''))
  }
  if (value.info) {
    const info = JSON.stringify(value.info)
    parts.push('info.json：' + info.slice(0, 2048) + (info.length > 2048 ? '……（元数据预览已截断，需要具体字段时请按已知文件路径只读查询。）' : ''))
  }
  if (value.ambiguous) parts.push('歧义来源：' + JSON.stringify(value.ambiguous))
  if (value.warnings?.length) parts.push('注意：\n' + warnings(value.warnings))
  if (value.pagination) parts.push(paging(value.pagination))
  if (value.coverage) parts.push('覆盖情况：' + JSON.stringify(value.coverage))
  return [{ type: 'text', text: parts.join('\n') || '当前读取没有返回内容，请核对文件和参数。' }]
}

/** Show partial delivery failures and the actual manual output page alongside validation messages. */
export function renderExtensionWrite(_args, value) {
  const parts = []
  const cardFeedback = value.warnings?.some(item => typeof item?.code === 'string' && item.code.startsWith('card-'))
  if (value.error) parts.push('写入被拒：' + value.error)
  else if (!value.ok) parts.push('校验未通过，未写入。')
  else if (value.wrote) parts.push(`已写入 ${value.path}${value.backup ? '（旧版备份：' + value.backup + '）' : ''}。${cardFeedback ? '尚有卡牌检查反馈，请模型先核实修正；尚未验证游戏运行。' : '已完成静态校验。'}`)
  else parts.push('手动模式：代码已校验，尚未写入游戏文件。' + (value.file ? '请按包内路径保存到 ' + value.file + '。' : ''))
  if (!value.ok && value.file) parts.push('本次目标为 ' + value.file + (!_args.file && value.file === 'extension.js'
    ? '（未传 file，默认使用入口文件）。修改子模块请在顶层传 file。' : '。'))
  if (value.errors?.length) parts.push('错误：\n' + warnings(value.errors))
  if (value.warnings?.length) parts.push('警告：\n' + warnings(value.warnings))
  if (cardFeedback) {
    parts.push('给模型的卡牌修复反馈：先核实以上静态建议与配置的本地引擎，不要只复述警告或把排查交给用户。自动模式应保留其他原文，修正后再次写入并核对结果；手动模式应重新校验并交付修正后的完整代码或精确修改。不盲删共享翻译/素材，不改玩法；无法确认的项目明确说明，不将静态校验或写入成功说成游戏运行验证。')
  }
  if (value.ok && !value.error) {
    if (value.ruleFacts?.length) {
      parts.push('成品静态摘录（部分声明和用词，未推断动态条件）\n' + value.ruleFacts.join('\n'))
      if (value.ruleFacts.some(line => / 用词 |\bchooseTo(?:Use|Respond)\b/.test(line))) {
        parts.push('逐种牌核对实际用法与完整说明。响应也可能是使用。按各分支的条件和结算判断，不能只看入口或关键词。')
      }
    }
    parts.push('按确认清单核对操作、应生效和应排除的情形。反查本次改动是否额外限制选择、提供无法执行的选项或改变结算。发现自行补的规则，先按原约定修正并复验，不能只在交付时注明。确需变更先等用户确认。按已有证据说明效果和未解决的差异，不为补充解说重读源码。')
    if (value.wrote) parts.push('写入后若需回读该文件，首次省略旧 snapshot，后续分页沿用新快照。')
    if (value.wrote && value.changed && !value.infoError && !_args.taskId) {
      parts.push('直接对话无需登记任务。全部改完后如有新核实、可复用的引擎问题，用 noname_record_notes 记一次。常规改动跳过。')
    }
  }
  if (value.infoError) parts.push('元数据未完整交付：' + value.infoError + '。仅确认代码文件写入，不要报告全部成功。')
  if (value.indexedBlocks) parts.push('已为 ' + value.indexedBlocks + ' 个条目建立区块索引，后续编辑可按 file 和 block 读取。')
  if (value.revisedSkillTexts) parts.push('用户已确认 ' + value.revisedSkillTexts + ' 条局内技能文本，任务已同步。后续按新版逐字保留。')
  if (value.infoWritten === true) parts.push('info.json 已写入。')
  if (Object.hasOwn(value, 'code')) parts.push(value.code)
  if (value.draftId) parts.push(`成品较长，当前为分页；用 noname_read_extension({folder:${JSON.stringify(_args.folder)},draftId:${JSON.stringify(value.draftId)},offset:${value.pagination?.nextOffset || 0}}) 继续，直到 pagination.complete=true。`)
  if (value.pagination) parts.push(paging(value.pagination))
  return [{ type: 'text', text: parts.join('\n') }]
}

function renderMediaCopy(value, label, directory) {
  const copied = value.copied || []
  const parts = [value.ok ? `${label}复制完成。` : copied.length ? `${label}部分复制成功。` : `${label}未复制成功。`]
  if (copied.length) parts.push(`已复制到扩展包 ${directory}/：` + copied.join('、'))
  for (const error of value.errors || []) parts.push('复制失败：' + (error.target || error.source || '') + '：' + error.error)
  if (value.warning) parts.push(value.warning)
  if (value.registration?.status === 'registered') parts.push('任务已登记。' + (value.registration.reason || ''))
  if (value.registration?.status === 'skipped') parts.push('任务未登记：' + value.registration.reason)
  if (value.registration?.status === 'failed') parts.push('任务登记失败：' + value.registration.error)
  if (value.autoCompleted) parts.push('任务已自动完成。')
  if (value.archive?.status === 'success') parts.push('任务已归档。')
  if (value.archive?.status === 'failed') parts.push('归档失败：' + value.archive.error + '；文件交付和任务状态已保留，无需重新复制。')
  parts.push(...(value.nextSteps || []))
  if (copied.length) parts.push('复制成功不代表引用已接入或游戏内效果已验证；按需求核对实际素材引用。')
  return [{ type: 'text', text: parts.join('\n') }]
}

export function renderImageCopy(_args, value) { return renderMediaCopy(value, '图片', 'image') }
export function renderAudioCopy(_args, value) { return renderMediaCopy(value, '配音', 'audio') }
