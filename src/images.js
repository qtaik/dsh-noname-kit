/** 将用户选定的图片复制到扩展包的 image/，并检查源文件、目标名和路径边界。 */
import { stat } from 'node:fs/promises'
import { normalizeMediaTarget } from './media-input.js'
import { copyMediaFile } from './media-file.js'
import { join, basename } from 'node:path'
import { safeFolderPath, assertNoLinkPath } from './write.js'
import {withBatchWrite} from './batch.js'

const TARGET_NAME_RE = /^[\w\u4e00-\u9fff-]+\.(jpg|jpeg|png|gif|webp)$/i

/**
 * 复制一批图片到扩展包的 image/ 子目录。
 * @param {string} nonameDir - 游戏本体目录。
 * @param {object} input
 * @param {string} input.folder - 扩展文件夹名。
 * @param {Array<{source:string, target:string}>} input.images - source=本地图片绝对路径;target=存入 image/ 的文件名(含扩展名)。
 * @returns {{ok:boolean, copied?:Array, errors?:Array}}
 */
export async function copyImages(nonameDir, args) {
  try { assertNoLinkPath(nonameDir); return await withBatchWrite(nonameDir,()=>copyImagesInner(nonameDir,args)) }
  catch (error) { return { ok: false, copied: [], errors: [{ source: '', error: error.message }] } }
}
async function copyImagesInner(nonameDir, { folder, images }) {
  if (!Array.isArray(images) || images.length === 0) {
    return { ok: false, errors: [{ source: '', error: 'images 不能为空' }] }
  }
  let root
  try { ({ full: root } = safeFolderPath(nonameDir, folder)) } catch (error) {
    return { ok: false, errors: [{ source: '', error: error.message }] }
  }
  const imageDir = join(root, 'image')
  const copied = []
  const errors = [], files = []
  const targets = images.map(item => normalizeMediaTarget(item?.target || basename(String(item?.source || '')), 'image'))
  for (const [index, item] of images.entries()) {
    try {
      const source = String(item.source || '')
      const target = targets[index]
      if (targets.filter(other => other.toLowerCase() === target.toLowerCase()).length > 1) throw new Error('同一批次含重复目标文件，请先明确每个目标的唯一来源。')
      if (!TARGET_NAME_RE.test(target)) {
        throw new Error(`目标名「${target}」不合法:只允许中文/字母/数字/下划线/连字符 + 图片扩展名(jpg/png/gif/webp),请先重命名`)
      }
      if (target !== basename(target) || /[/\\]/.test(target)) throw new Error('目标名只能是一个文件名')
      await stat(source)
      await copyMediaFile(source, join(imageDir, target))
      copied.push(target)
      files.push({ index, source, target, ok: true })
    } catch (error) {
      const failed = { index, source: String(item?.source || ''), target: String(item?.target || ''), error: error.message }
      errors.push({ source: failed.source, target: failed.target, error: failed.error })
      files.push({ ...failed, ok: false })
    }
  }
  return { ok: errors.length === 0, copied, errors, files }
}
