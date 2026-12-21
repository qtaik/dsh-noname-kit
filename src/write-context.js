/** Apply a task's write policy only to its actual target package; never change the requested folder. */
export function resolveWriteContext({ args, task, active, platform = process.platform }) {
  const sameFolder = typeof args.folder === 'string' && args.folder.length > 0 &&
    typeof task?.folder === 'string' &&
    (platform === 'win32' ? args.folder.toLowerCase() === task.folder.toLowerCase() : args.folder === task.folder)
  const applicableTask = args.taskId && sameFolder && task.status !== 'done' ? task : null
  const resolvedArgs = applicableTask?.writeMode ? { ...args, writeMode: applicableTask.writeMode } : args
  const layout = applicableTask?.packageLayout ?? applicableTask?.characterLayout
  const rows = applicableTask?.cardSkills || applicableTask?.skills
  const owner = ['character', 'card'].includes(applicableTask?.type) && (applicableTask.target || applicableTask.title)
    ? { kind: applicableTask.type, id: applicableTask.target?.id, title: applicableTask.title } : undefined
  // 只把可比对的文本传给写入工具，避免将注释和任务反馈带入源码处理。
  const skillTexts = Array.isArray(rows) ? rows
    .filter(s => s?.textMode === 'exact' || s?.textMode === 'keep' || s?.textMode === 'draft')
    .map(({ name, skillId, textMode, desc, poptip }) => ({ name, skillId, textMode, desc, poptip: poptip === true, owner })) : []
  const checkedArgs = { ...resolvedArgs }
  delete checkedArgs.skillTexts
  if (skillTexts.length) checkedArgs.skillTexts = skillTexts
  const generationOnly = applicableTask?.generationOnly === true || !active
  // Missing, completed or unrelated task IDs do not turn a standalone draft into an existing-task edit.
  const blocked = generationOnly && (resolvedArgs.writeMode !== 'manual' || (applicableTask && !applicableTask.generationOnly))
  return {
    args: layout === 'split' ? {
      ...checkedArgs,
      splitPackage: {
        type: applicableTask.type || 'character',
        mechanicId: applicableTask.mechanic?.id,
        includePile: applicableTask.pile?.join === true,
      },
    } : checkedArgs,
    generationOnly,
    error: blocked ? '请在工坊「设置」配置有效的游戏目录后再编辑已有扩展或自动写入。' : null,
  }
}
