import { createReadStream } from 'node:fs'
import { mkdir, open, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import { withBatchWrite } from './batch.js'
import { assertNoLinkPath, safeFolderPath, withPackageWriteLock } from './write.js'

// 游戏从 ZIP 根层读取扩展入口。按实际文件收集，源码索引会跳过 backup/ 和素材。
async function collect(dir, files, prefix, signal) {
  signal?.throwIfAborted()
  assertNoLinkPath(dir)
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = entry.name
    if (/^\.(?:git$|env(?:\.|$)|.+\.tmp$)/i.test(name) ||
        name === 'noname-kit.history.json.lock' || /\.nnk-tmp-\d+-\d+$/.test(name)) continue
    const path = join(dir, name), file = prefix + name
    if (/[\\:]/.test(name) || (!entry.isFile() && !entry.isDirectory())) {
      throw Error('无法打包链接、特殊文件或不兼容的路径：' + file)
    }
    if (entry.isDirectory()) await collect(path, files, file + '/', signal)
    else files.set(file, path)
  }
}

export async function exportProject(dir, folder, signal) {
  const { full } = safeFolderPath(dir, folder)
  return withBatchWrite(dir, () => withPackageWriteLock(full, async () => {
    const files = new Map()
    await collect(full, files, '', signal)
    if (!files.has('extension.js') && !files.has('extension.ts')) throw Error('扩展包缺少 extension.js 或 extension.ts 入口。')
    const output = join(dir, 'export')
    assertNoLinkPath(output)
    await mkdir(output, { recursive: true })
    const path = join(output, folder + '-' + Date.now() + '.zip')
    assertNoLinkPath(path)
    const target = await open(path, 'wx')
    const zip = new ZipFile()
    let current
    const fail = error => zip.outputStream.destroy(error)
    zip.on('error', fail)
    try {
      // 按需打开一个文件，手机端无需一次读入整包图片、音频和历史版本。
      for (const [file, source] of files) {
        const compress = !/\.(?:jpe?g|png|webp|gif|mp3|ogg|mp4|webm|zip)$/i.test(file)
        zip.addReadStreamLazy(file, { compress }, callback => {
          try {
            assertNoLinkPath(source)
            current = createReadStream(source, { signal })
            current.on('error', fail)
            callback(null, current)
          } catch (error) { callback(error) }
        })
      }
      zip.end()
      await pipeline(zip.outputStream, target.createWriteStream(), { signal })
      return { ok: true, path, count: files.size }
    } catch (error) {
      current?.destroy()
      await target.close()
      assertNoLinkPath(path)
      await unlink(path)
      throw error
    }
  }))
}
