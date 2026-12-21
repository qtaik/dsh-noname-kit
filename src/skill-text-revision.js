import { randomUUID } from 'node:crypto'
import { commitSkillTexts } from './tasks.js'
import { resolveWriteContext } from './write-context.js'
import { writeExtension } from './write.js'

const refuse = error => ({ ok: false, wrote: false, error })

// 宿主用 Markdown 渲染详情，原文里的链接和反引号都按字面显示。
function verbatim(text) {
  let fence = '`'
  for (const [run] of text.matchAll(/`+/g)) {
    if (run.length >= fence.length) fence = run + '`'
  }
  return fence + ' ' + text + ' ' + fence
}

function revisionQuestion(task, preview) {
  const action = task.writeMode === 'manual' ? '生成手动复制的代码，不写入游戏目录' : '写入这个文件'
  const lines = [verbatim(task.folder + '/' + preview.file) + '　确认后会' + action + '。本任务以后按新文案校验。']
  const owner = task.target?.id || task.title
  if (owner) lines.push((task.type === 'card' ? '卡牌' : '武将') + '　' + verbatim(owner))
  const confirmId = preview.changes.some(c => c.confirmId)
  const removes = preview.changes.some(c => c.removed.length)
  const accept = removes ? (confirmId ? '确认目标并移除或替换引用' : '移除或替换引用并采用新文案')
    : confirmId ? '确认技能 ID 并采用新文案' : '采用新文案'
  const actionHint = removes ? '新稿会移除或替换原有提示引用。' : ''
  for (const change of preview.changes) {
    lines.push(verbatim('【' + change.name + '】 ' + change.id + '_info'), '原文　' + verbatim(change.wasPoptip ? change.original : JSON.stringify(change.original)))
    if (change.confirmId) lines.push('**同名技能的归属尚未确定。请核对上面的技能 ID，采用后将与本任务绑定。**')
    if (change.removed.length) lines.push('**将移除或替换原有 poptip 引用**　' + change.removed.map(verbatim).join('、'))
    if (change.previous !== undefined && change.previous !== change.original) {
      lines.push('文件现有文本　' + verbatim(change.previousPoptip ? change.previous : JSON.stringify(change.previous)))
    }
    lines.push(change.poptip ? '**新文案（含提示引用）**　' + verbatim(change.proposed) : '**新文案**　' + verbatim(JSON.stringify(change.proposed)))
  }
  return {
    id: randomUUID(), header: '核对局内技能文本',
    question: actionHint + '任务「' + task.id + '」要采用这 ' + preview.changes.length + ' 条新文案吗？',
    detail: lines.join('\n\n'),
    options: [{ label: '保留原文', description: '取消本次文件写入或生成' }, { label: accept }],
  }
}

// 模型只能提出修改。确认来自当前会话的宿主提问，不能由写入参数代替。
export async function reviseSkillText({ home, root, task, args, exec, ask, isCurrent }) {
  if (task?.status !== 'open' || !args.skillTexts?.length || task.id !== args.taskId) {
    return refuse('请使用当前扩展包进行中任务的 taskId。仅在明确要求改动受保护的局内文本时申请改稿。')
  }
  const first = await writeExtension(root, args, { preview: true })
  if (!first.preview) return first
  const question = revisionQuestion(task, first.preview)
  const accept = question.options[1].label
  const unavailable = '当前会话无法弹出文案确认，未修改原文。请在无名杀开发主会话中重试。'
  if (!exec?.agent || exec.signal?.aborted) return refuse(unavailable)
  let reply
  try {
    reply = await ask({ agent: exec.agent, signal: exec.signal, questions: [question] })
  } catch {
    return refuse(unavailable)
  }
  if (!reply) return refuse(unavailable)
  const answer = reply.answers?.[0]
  if (reply.answers?.length !== 1 || answer?.id !== question.id || answer.custom ||
      !Array.isArray(answer.selected) || answer.selected.length !== 1 || answer.selected[0] !== accept) {
    return refuse('用户未同意本次文案修改，保留原文。请勿重新申请同一修改或绕开任务校验。')
  }
  return commitSkillTexts(home, task, first.preview.changes, current => {
    if (exec.signal?.aborted || !isCurrent()) return refuse('本次操作已取消或游戏目录已切换，未修改原文。')
    const context = resolveWriteContext({ args, task: current, active: root !== null })
    if (context.error) return refuse(context.error)
    return writeExtension(root, context.args, { expected: first.preview })
  })
}
