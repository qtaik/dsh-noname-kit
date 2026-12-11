/** Keep task ownership checks, copying, registration and archival in one lock. */
export function createMediaDelivery({ copyImages, copyAudios, withTaskMediaLock, setTaskImage, setSkillAudioFiles, setDieAudioFiles, archiveTask }) {
  const failure = (message, copied = []) => ({ ok: false, copied, errors: [{ error: message }] })
  async function locked(home, binding, operation) {
    try {
      const result = await withTaskMediaLock(home, binding, operation)
      return result.ok === false && !result.errors ? failure(result.error) : result
    } catch (error) { return failure(error.message) }
  }
  async function finish(game, result, completed) {
    result.autoCompleted = Boolean(completed)
    result.archived = 0
    if (!completed) return result
    result.autoCompleted = true
    try {
      const archived = await archiveTask(game, {
        folder: completed.folder, taskId: completed.id, kind: completed.type,
        summary: '全部技能确认无误(媒体交付后自动完成)', rounds: completed.rounds, notes: completed.notes,
      })
      result.archived = archived.totalTasks
    } catch (error) {
      result.ok = false
      result.errors = [{ error: '文件已复制且任务已更新，但归档失败：' + error.message }]
    }
    return result
  }
  async function images(game, home, args) {
    if (!args.taskId) return copyImages(game, args)
    return locked(home, { taskId: args.taskId, folder: args.folder, kind: 'image' }, async task => {
      const result = await copyImages(game, { ...args, folder: task.folder })
      if (!result.ok) return result
      try {
        const done = await setTaskImage(home, { taskId: task.id, imageFile: 'image/' + result.copied[0] })
        if (!done.ok) return failure('图片已复制，但任务登记失败：' + done.error, result.copied)
        result.task = done.task
        return finish(game, result, done.autoCompleted ? done.task : null)
      } catch (error) { return failure('图片已复制，但任务登记失败：' + error.message, result.copied) }
    })
  }
  async function audios(game, home, args) {
    if (!args.taskId) return copyAudios(game, args)
    const bySkill = new Map(), dieFiles = []
    if (!Array.isArray(args.audios) || !args.audios.length) return failure('audios 不能为空')
    for (const item of args.audios) {
      const target = typeof item?.target === 'string' ? item.target.replace(/\\/g, '/') : ''
      const match = /^(skill|die)\/[\w\u4e00-\u9fff-]+\.mp3$/i.exec(target)
      if (!match) return failure('目标必须是 skill/文件名.mp3 或 die/文件名.mp3')
      if (match[1].toLowerCase() === 'die') { dieFiles.push(target); continue }
      const skill = typeof item.skill === 'string' ? item.skill.normalize('NFKC').trim().slice(0, 60) : ''
      if (!skill) return failure('技能配音需要指定归属技能(skill = 任务里的技能显示名)')
      const files = bySkill.get(skill) || []
      files.push(target); bySkill.set(skill, files)
    }
    return locked(home, {
      taskId: args.taskId, folder: args.folder,
      kind: bySkill.size ? 'skill' : 'die', ...(bySkill.size ? { skills: [...bySkill.keys()] } : {}),
    }, async task => {
      const result = await copyAudios(game, { ...args, folder: task.folder })
      if (!result.ok) return result
      let completed = null
      try {
        for (const [skill, files] of bySkill) {
          const done = await setSkillAudioFiles(home, { taskId: task.id, skill, files })
          if (!done.ok) return failure('配音已复制，但任务登记失败：' + done.error, result.copied)
          result.task = done.task
          if (done.autoCompleted) completed = done.task
        }
        if (dieFiles.length) {
          const done = await setDieAudioFiles(home, { taskId: task.id, files: dieFiles })
          if (!done.ok) return failure('配音已复制，但任务登记失败：' + done.error, result.copied)
          result.task = done.task
          if (done.autoCompleted) completed = done.task
        }
      } catch (error) { return failure('配音已复制，但任务登记失败：' + error.message, result.copied) }
      return finish(game, result, completed)
    })
  }
  return { images, audios }
}

/** Tools expose only copy metadata; API callers can also receive the task. */
export function mediaToolResult({ task, archived, ...result }) { return result }
