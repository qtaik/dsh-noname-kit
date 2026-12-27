import { normalizeMediaTarget } from './media-input.js'

/** Task association is optional for tools; task-card actions opt into strict preflight.
 * Applicable tasks keep the existing lock through copying and bookkeeping, so a
 * concurrent task edit cannot redirect delivery or register against a changed task.
 */
export function createMediaDelivery({ copyImages, copyAudios, withTaskMediaLock, setTaskImage, setSkillAudioFiles, setDieAudioFiles, archiveTask }) {
  const normalizeSkill = value => String(value || '').normalize('NFKC').trim().slice(0, 60)
  // These operations are idempotent (set/append-dedupe/archive-upsert). Retry
  // transient bookkeeping failure once, never the successful file transport.
  async function bookkeeping(operation) {
    for (let attempt = 0; ; attempt++) {
      try {
        const outcome = await operation()
        if (outcome?.ok === false) throw Error(outcome.error || '任务登记失败')
        return outcome
      } catch (error) { if (attempt >= 1) throw error }
    }
  }
  const failure = message => ({ ok: false, copied: [], errors: [{ error: message }], copyStatus: 'failed', registration: { status: 'skipped', reason: '文件未复制，未登记任务。' }, archive: { status: 'not_needed' }, autoCompleted: false, archived: 0, nextSteps: [] })

  async function deliver(kind, game, home, args, { requireTask = false } = {}) {
    const key = kind === 'image' ? 'images' : 'audios'
    const input = Array.isArray(args[key]) ? args[key] : []
    const items = input.map(item => ({ ...item, target: normalizeMediaTarget(item?.target, kind) }))
    if (requireTask && kind === 'audio' && items.some(item => !/^(skill|die)\/[\w\u4e00-\u9fff-]+\.mp3$/i.test(item.target))) return failure('目标必须是 skill/文件名.mp3 或 die/文件名.mp3')
    let result
    async function copy(task, reason = '未关联任务。') {
      // Transport owns normalization: passing already-normalized targets would
      // strip a second prefix and accidentally accept image/image/... paths.
      try { result = await (kind === 'image' ? copyImages : copyAudios)(game, { ...args, [key]: input }) }
      catch (error) { result = failure(error.message) }
      result.copied ||= []
      result.errors ||= []
      result.copyStatus = result.ok ? 'success' : result.copied.length ? 'partial' : 'failed'
      result.registration = { status: 'skipped', reason }
      result.archive = { status: 'not_needed' }
      result.autoCompleted = false
      result.archived = 0
      result.nextSteps = result.ok ? [] : ['只重试复制失败的文件；不要重复复制已成功项。']
      if (task && !result.copied.length) result.registration.reason = '没有成功复制文件，未登记任务。'
      if (!task || !result.copied.length) return result

      // Prefer indexed receipts. Legacy transports may only return copied names;
      // duplicate targets are deliberately not associated with a task.
      const resolvedItems = items.map((item, index) => ({ ...item, index, target: result.files?.find(file => file.index === index && file.ok)?.target || item.target }))
      const delivered = resolvedItems.filter(item => {
        if (resolvedItems.filter(other => other.target.toLowerCase() === item.target.toLowerCase()).length !== 1) return false
        return result.files ? result.files.some(file => file.index === item.index && file.ok)
          : result.copied.includes(item.target)
      })
      const issues = []
      let registered = 0, registrationFailed = false
      async function register(operation) {
        try {
          const done = await bookkeeping(operation)
          registered++
          result.task = done.task
          if (done.autoCompleted || done.task?.status === 'done') result.autoCompleted = true
        } catch (error) { registrationFailed = true; issues.push(error.message) }
      }
      if (kind === 'image') {
        const portrait = delivered.find(item => item.index === 0)
        if (portrait) await register(() => setTaskImage(home, { taskId: task.id, imageFile: 'image/' + portrait.target }))
        else issues.push('指定的首张任务图片未成功复制或目标重复，未用其他图片替代登记。')
      } else {
        const groups = new Map(), die = []
        for (const item of delivered) {
          if (/^die\//i.test(item.target)) { die.push(item.target); continue }
          const name = normalizeSkill(item.skill)
          const matches = (task.skills || []).filter(skill => normalizeSkill(skill.name) === name)
          if (!name || matches.length !== 1) { issues.push('配音 ' + item.target + ' 没有唯一的任务技能归属，未登记。'); continue }
          const files = groups.get(name) || []
          files.push(item.target); groups.set(name, files)
        }
        for (const [skill, files] of groups) await register(() => setSkillAudioFiles(home, { taskId: task.id, skill, files }))
        if (die.length) await register(() => setDieAudioFiles(home, { taskId: task.id, files: die }))
        if (!delivered.length) issues.push('没有可唯一关联的成功配音文件，未登记。')
      }
      result.registration = registrationFailed ? { status: 'failed', error: issues.join('; '), reason: `已登记 ${registered} 组，其余未登记。` }
        : registered ? { status: 'registered', ...(issues.length ? { reason: issues.join('; ') } : {}) }
          : { status: 'skipped', reason: issues.join('; ') || '没有适用的成功素材。' }
      // A transport error in bookkeeping must not relabel successful file copies.
      if (issues.length) result.nextSteps.push('已复制文件无需重复制；核对任务关联后，仅补登记未登记项：' + issues.join('; '))
      if (result.autoCompleted) {
        try {
          const completed = result.task
          const archived = await bookkeeping(() => archiveTask(game, { folder: completed.folder, taskId: completed.id, kind: completed.type, summary: '全部技能确认无误(媒体交付后自动完成)', rounds: completed.rounds, notes: completed.notes, noteVersions: completed.noteVersions }))
          result.archived = archived.totalTasks
          result.archive = { status: 'success' }
        } catch (error) {
          result.archive = { status: 'failed', error: error.message }
          result.nextSteps.push('文件已复制且任务已登记；只需补归档，不要重新复制文件。')
        }
      }
      return result
    }

    if (!args.taskId) return requireTask ? failure('缺少 taskId') : copy(null)
    const skillItems = items.filter(item => /^skill\//i.test(item.target))
    const binding = { taskId: args.taskId, folder: args.folder, kind: kind === 'image' ? 'image' : requireTask && skillItems.length ? 'skill' : 'die',
      ...(requireTask && skillItems.length ? { skills: [...new Set(skillItems.map(item => normalizeSkill(item.skill)))] } : {}) }
    try {
      const locked = await withTaskMediaLock(home, binding, task => copy(task))
      if (result) return result
      if (requireTask || locked.protectedSource) return failure(locked.error || '任务关联无效')
      return copy(null, locked.error || '任务不适用，未更新任务。')
    } catch (error) {
      // Never repeat a completed file operation if lock release/bookkeeping fails.
      if (!result && requireTask) return failure(error.message)
      if (!result) await copy(null)
      result.registration = { status: 'failed', error: error.message }
      result.nextSteps.push('文件操作结果已保留；任务登记失败，不要重复复制已成功项。')
      return result
    }
  }
  return {
    images: (game, home, args, options) => deliver('image', game, home, args, options),
    audios: (game, home, args, options) => deliver('audio', game, home, args, options),
  }
}

/** API callers also receive the updated task and legacy archive count. */
export function mediaToolResult({ task, archived, ...result }) { return result }
