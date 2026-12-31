/** 模拟 DSH Go 的挂载映射，在独立目录运行目录扫描和素材复制。 */
import assert from 'node:assert/strict'
import fs, { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import paths from './fixtures/test-paths.cjs'

const home = await mkdtemp(paths.tempPrefix('dsh-go-'))
const storage = join(home, '共享存储')
const game = join(storage, 'Download', '无名杀')
const folder = '测试包'
await mkdir(join(game, 'extension', folder), { recursive: true })
await mkdir(join(game, 'game'))
process.env.HOME = join(home, 'root')
process.env.DSH_GO_RUNTIME_ROOT = home
const { detectCandidates, enginePath } = await import('../src/detect.js')
const { copyImages } = await import('../src/images.js')
const { copyAudios } = await import('../src/audio.js')
const { copyVideos } = await import('../src/videos.js')

assert.equal(enginePath('/sdcard/Download'), '/sdcard/Download')
globalThis[Symbol.for('dsh.go.direct')] = { toHost: path => join(storage, path.slice('/sdcard'.length)) }
assert.equal(enginePath('/sdcard-old/file'), '/sdcard-old/file')
assert.equal(enginePath(game), game)
const invalid = join(storage, 'Download', '错误目录')
await mkdir(invalid)
await writeFile(join(invalid, 'extension'), '')
await writeFile(join(invalid, 'noname.js'), '')
assert.deepEqual(await detectCandidates(), [game])
console.log('  ✓ 兼容引擎保留原路径，Direct 只映射共享存储，扫描接受仅有 game 和 extension 的目录')

const shared = join(storage, 'Download', '开发目录')
const builtin = join(shared, '本体')
for (const dir of ['character', 'game', 'image/character', 'audio/skill']) {
  await mkdir(join(builtin, dir), { recursive: true })
}
await writeFile(join(builtin, 'noname.js'), '')
await mkdir(join(invalid, '本体'))
await writeFile(join(invalid, '本体/noname.js'), '')
await fs.unlink(join(invalid, 'noname.js'))
await writeFile(join(builtin, 'game/update.js'), 'window.noname_update = {version:"1.11.0"}')
await writeFile(join(builtin, 'character/base.js'), `export default {
  name:'base', character:{yuan:['male','wei',4,['old']]}, skill:{old:{audio:1}},
  translate:{yuan:'原将',old:'旧技',old_info:'旧技说明。'}
}`)
await writeFile(join(builtin, 'image/character/yuan.jpg'), Buffer.from('ffd8ff', 'hex'))
await writeFile(join(builtin, 'audio/skill/old1.mp3'), 'sample')
const { readNonameVersion } = await import('../src/history-notes.js')
const { searchReference } = await import('../src/reference.js')
const { listCharacters, importCharacter, readCharacterImage } = await import('../src/character-import.js')
assert.deepEqual((await detectCandidates()).sort(), [game, shared].sort())
assert.equal(await readNonameVersion(shared), '1.11.0')
assert.equal((await searchReference(shared, {query:'旧技说明'})).matches[0].file, '本体/character/base.js')
assert.equal((await listCharacters(shared, 'builtin')).packs[0].entries[0].name, '原将')
const hero = await importCharacter(shared, { source: 'builtin', pack: 'base', id: 'yuan' })
assert.equal(hero.image, join(builtin, 'image/character/yuan.jpg'))
assert.equal((await readCharacterImage(shared, 'builtin', 'base', 'yuan')).type, 'image/jpeg')
assert.equal(hero.skills[0].desc, '旧技说明。')
assert.deepEqual(hero.skills[0].audios, [join(builtin, 'audio/skill/old1.mp3')])
await copyImages(shared, { folder, images: [{ source: hero.image, target: 'yuan.jpg' }] })
assert.deepEqual(await readFile(join(shared, 'extension', folder, 'image/yuan.jpg')), await readFile(hero.image))
assert.ok(!(await fs.readdir(builtin)).includes('extension'))
console.log('  ✓ 官方安卓版共享目录从本体子目录调研、导入和读版本，扩展写到同级目录')

for (const [copy, key, file, target, saved] of [
  [copyImages, 'images', '立绘.jpg', 'hero.jpg', 'image/hero.jpg'],
  [copyAudios, 'audios', '配音.mp3', 'skill/hero1.mp3', 'audio/skill/hero1.mp3'],
  [copyVideos, 'videos', '动态.mp4', 'hero.mp4', 'video/hero.mp4'],
]) {
  await writeFile(join(storage, file), file)
  const result = await copy(game, { folder, [key]: [{ source: '/sdcard/' + file, target }] })
  assert.ok(result.ok, JSON.stringify(result.errors))
  assert.equal(await readFile(join(game, 'extension', folder, saved), 'utf8'), file)
  console.log('  ✓ 从共享存储读取并写入目标扩展包 ' + saved)
}

// Android 共享存储拒绝硬链接。目标在复制期间出现时仍须保留原文件。
const originalLink = fs.link
try {
  fs.link = async () => { throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' }) }
  syncBuiltinESMExports()
  const copy = () => copyVideos(game, { folder, videos: [{ source: '/sdcard/动态.mp4', target: 'mobile.mp4' }] })
  const target = join(game, 'extension', folder, 'video', 'mobile.mp4')
  assert.ok((await copy()).ok)
  assert.equal(await readFile(target, 'utf8'), '动态.mp4')
  const { publishNewMedia } = await import('../src/media-file.js')
  await assert.rejects(publishNewMedia(join(storage, '立绘.jpg'), target), { code: 'EEXIST' })
  assert.equal(await readFile(target, 'utf8'), '动态.mp4')
  console.log('  ✓ 共享存储拒绝硬链接时能新建素材，不覆盖已有文件')
} finally {
  fs.link = originalLink
  syncBuiltinESMExports()
}

// 与工作台共用真实联机面板和路由。即使配置了游戏目录，也不允许绕过界面启动联机。
const { workshopHandler } = await import('./fixtures/workshop-handler.mjs')
const { mount } = await import('./fixtures/online-panel.mjs')
const handler = workshopHandler({ active: true, nonameDir: game })
async function online(route, method = 'POST') {
  let status, body
  await handler({
    method, url: '/noname-kit-api/online/' + route,
    headers: { host: '127.0.0.1:8080', origin: 'http://127.0.0.1:8080', 'content-type': 'application/json' },
    socket: { remoteAddress: '127.0.0.1' },
  }, { writeHead: code => { status = code }, end: text => { body = JSON.parse(text) } })
  return { status, body }
}
const state = await online('status', 'GET')
assert.equal(state.status, 200)
const panel = await mount(state.body)
assert.match(panel.text(), /手机本地联机已锁定/)
assert.match(panel.text(), /如需联机，请使用电脑版。/)
assert.ok(!panel.all().some(node => ['button', 'input'].includes(node.tag)))
console.log('  ✓ 手机本地引擎仅提示使用电脑版，不提供联机操作')
for (const route of ['kernel/install', 'bridge/bind', 'bridge', 'command', 'batch/recover', 'avatars']) {
  const result = await online(route, route === 'avatars' ? 'GET' : 'POST')
  assert.equal(result.status, 403, route)
  assert.equal(result.body.error, state.body.reason)
}
console.log('  ✓ 手机本地引擎拒绝直接调用联机操作')
console.log('全部通过:8 项')
