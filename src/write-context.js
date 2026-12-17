/** Apply a task's write policy only to its actual target package; never change the requested folder. */
export function resolveWriteContext({ args, task, active, platform = process.platform }) {
  const sameFolder = typeof args.folder === 'string' && args.folder.length > 0 &&
    typeof task?.folder === 'string' &&
    (platform === 'win32' ? args.folder.toLowerCase() === task.folder.toLowerCase() : args.folder === task.folder)
  const applicableTask = args.taskId && sameFolder && task.status !== 'done' ? task : null
  const resolvedArgs = applicableTask?.writeMode ? { ...args, writeMode: applicableTask.writeMode } : args
  const layout = applicableTask?.packageLayout ?? applicableTask?.characterLayout
  const generationOnly = applicableTask?.generationOnly === true || !active
  // Missing, completed or unrelated task IDs do not turn a standalone draft into an existing-task edit.
  const blocked = generationOnly && (resolvedArgs.writeMode !== 'manual' || (applicableTask && !applicableTask.generationOnly))
  return {
    args: layout === 'split' ? {
      ...resolvedArgs,
      splitPackage: {
        type: applicableTask.type || 'character',
        mechanicId: applicableTask.mechanic?.id,
        includePile: applicableTask.pile?.join === true,
      },
    } : resolvedArgs,
    generationOnly,
    error: blocked ? '请在工坊「设置」配置有效的游戏目录后再编辑已有扩展或自动写入。' : null,
  }
}
