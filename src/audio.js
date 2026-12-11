/**
 * 将本地 MP3 复制到扩展包 audio/skill/ 或 audio/die/。
 * 源文件必须存在；目标只接受配音子目录中的 MP3 文件名，并检查路径范围。
 */
import { stat } from 'node:fs/promises'
import { copyMediaFile } from './media-file.js'
import { join } from 'node:path'
import { safeFolderPath, assertNoLinkPath } from './write.js'
import {withBatchWrite} from './batch.js'

/**
 * 复制一批配音到扩展包的 audio/ 子目录。
 * @param {string} nonameDir - 游戏本体目录。
 * @param {object} input
 * @param {string} input.folder - 扩展文件夹名。
 * @param {Array<{source:string, target:string}>} input.audios - source=本地 mp3 绝对路径;target=存入 audio/ 的相对路径,必须是 `skill/<名>.mp3` 或 `die/<名>.mp3`。
 * @returns {{ok:boolean, copied?:Array, errors?:Array}}
 */
export async function copyAudios(nonameDir, args) {
  try { assertNoLinkPath(nonameDir); return await withBatchWrite(nonameDir,()=>copyAudiosInner(nonameDir,args)) }
  catch (error) { return { ok: false, copied: [], errors: [{ source: '', error: error.message }] } }
}
async function copyAudiosInner(nonameDir, { folder, audios }) {
  if (!Array.isArray(audios) || audios.length === 0) {
    return { ok: false, errors: [{ source: '', error: 'audios 不能为空' }] }
  }
  let root
  try { ({ full: root } = safeFolderPath(nonameDir, folder)) } catch (error) {
    return { ok: false, errors: [{ source: '', error: error.message }] }
  }
  const audioDir = join(root, 'audio')
  const copied = []
  const errors = []
  for (const item of audios) {
    try {
      const source = String(item.source || '')
      const target = String(item.target || '')
      if (!/^(skill|die)[/\\][\w\u4e00-\u9fff-]+\.mp3$/i.test(target)) {
        throw new Error(`目标路径「${target}」不合法:必须是 skill/或die/ 开头 + 纯文件名(.mp3),如 skill/my_skill1.mp3 或 die/my_general.mp3`)
      }
      if (target.includes('..')) throw new Error('目标路径不允许 ..')
      await stat(source)
      const dest = join(audioDir, ...target.split(/[\\/]/))
      await copyMediaFile(source, dest)
      copied.push(target.replace(/\\/g, '/'))
    } catch (error) {
      errors.push({ source: item.source, error: error.message })
    }
  }
  return { ok: errors.length === 0, copied, errors }
}

/**
 * 识别目标所属的配音目录：skill、die 或 null。
 * 大小写匹配规则须与 copyAudios 的复制校验一致。
 */
export function audioTargetKind(target) {
  const m = String(target || '').replace(/\\/g, '/').match(/^(skill|die)\//i)
  return m ? m[1].toLowerCase() : null
}
