import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { crc32, inflateRawSync } from 'node:zlib'
import paths from './fixtures/test-paths.cjs'
import { exportProject } from '../src/project-export.js'
import { archiveTask, readHistory, recordBackup } from '../src/history.js'
import { listBackups, rollbackExtension } from '../src/write.js'

const root = await mkdtemp(paths.tempPrefix('project-export-'))
const dir = join(root, '开发'), folder = '演武', target = join(root, '导入')
const source = join(dir, 'extension', folder)
const restored = join(target, 'extension', folder)
const backup = 'source/backup/武将.20261227-080000.js'
async function put(file, data) {
  await mkdir(join(file, '..'), { recursive:true })
  await writeFile(file, data)
}
await put(join(source, 'extension.js'), 'export default {}')
await put(join(source, 'source/武将.js'), '新版')
await put(join(source, backup), '旧版')
await put(join(source, 'image/立绘.jpg'), Buffer.from([255,216,255,0]))
await put(join(source, '.git/config'), 'private')
await put(join(source, '.env.local'), 'private')
await put(join(source, 'extension.js.nnk-tmp-1-20'), 'unfinished')
await put(join(dir, 'extension/其他包/extension.js'), 'other')
await archiveTask(dir, { folder, taskId:'first', summary:'新增武将', notes:['保留旧技'] })
await recordBackup(dir, folder, 'extension/' + folder + '/' + backup)
const { path, count } = await exportProject(dir, folder)
const zip = await readFile(path)
const expected = ['extension.js','noname-kit.history.json','source/武将.js',backup,'image/立绘.jpg']
assert.equal(count, expected.length)
// 独立读取本用例的小型 ZIP 中央目录，按游戏的相对路径还原并核对字节。
let offset = zip.readUInt32LE(zip.length - 6)
assert.equal(zip.readUInt16LE(zip.length - 12), count)
for (let i = 0; i < count; i++) {
  assert.equal(zip.readUInt32LE(offset), 0x02014b50)
  const end = offset + 46 + zip.readUInt16LE(offset + 28)
  const name = zip.toString('utf8', offset + 46, end)
  assert.ok(expected.includes(name), name)
  const header = zip.readUInt32LE(offset + 42)
  const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28)
  const data = zip.subarray(start, start + zip.readUInt32LE(offset + 20))
  const bytes = zip.readUInt16LE(offset + 10) === 8 ? inflateRawSync(data) : data
  assert.equal(crc32(bytes), zip.readUInt32LE(offset + 16))
  assert.deepEqual(bytes, await readFile(join(source, name)))
  await put(join(restored, name), bytes)
  offset = end + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32)
}
assert.deepEqual(await readHistory(target, folder), await readHistory(dir, folder))
assert.deepEqual(await listBackups(target, folder), [backup])
await rollbackExtension(target, folder, backup)
assert.equal(await readFile(join(restored, 'source/武将.js'), 'utf8'), '旧版')
assert.equal(await readFile(join(source, 'source/武将.js'), 'utf8'), '新版')
console.log('  ✓ 中文目录、素材、历史和子模块备份可还原，回滚仅作用于导入副本')

await assert.rejects(exportProject(dir, '..'))
await symlink(join(dir, 'extension/其他包'), join(source, '外部'), 'junction')
await assert.rejects(exportProject(dir, folder), /链接/)
assert.deepEqual(await readdir(join(dir, 'export')), [basename(path)])
console.log('  ✓ 拒绝越界目录和跨包链接，保留已导出的 ZIP')
console.log('全部通过:2 项')
