/** Publish media through a private sibling file without following a target link. */
import { copyFile, link, mkdir, rename, stat, unlink } from 'node:fs/promises'
import { enginePath, phoneEngine } from './detect.js'
import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { assertNoLinkPath } from './write.js'

// Android 共享存储可能不支持硬链接。独占复制也不能覆盖刚出现的目标。
export async function publishNewMedia(temporary, target) {
  try { await link(temporary, target) }
  catch (error) {
    if (!phoneEngine || !['EXDEV', 'EPERM', 'EOPNOTSUPP'].includes(error.code)) throw error
    await copyFile(temporary, target, constants.COPYFILE_EXCL)
  }
}

export async function copyMediaFile(source, target) {
  source = enginePath(source)
  await stat(source)
  target = resolve(target)
  const directory = dirname(target)
  assertNoLinkPath(target)
  await mkdir(directory, { recursive: true })
  assertNoLinkPath(target)
  const temporary = join(directory, '.nnk-media-' + randomUUID() + '.tmp')
  let owned = false
  try {
    assertNoLinkPath(temporary)
    try { await copyFile(source, temporary, constants.COPYFILE_EXCL); owned = true }
    catch (error) { if (error.code !== 'EEXIST') owned = true; throw error }
    // Recheck after asynchronous work. Rename replaces the directory entry,
    // rather than overwriting bytes through an existing leaf hard link.
    assertNoLinkPath(temporary)
    assertNoLinkPath(target)
    await rename(temporary, target)
    owned = false
  } finally {
    if (owned) {
      assertNoLinkPath(temporary)
      await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
    }
  }
}
