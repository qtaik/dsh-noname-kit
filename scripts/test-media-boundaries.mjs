#!/usr/bin/env node
/** Exercise real media filesystem boundaries with publication leases isolated.
 * Fixtures are retained below the configured test root; no ACL or game runs.
 */
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import testPaths from './fixtures/test-paths.cjs'

testPaths.requiredSourceRoot()
const home = await fs.mkdtemp(testPaths.tempPrefix('media-boundaries-'))
let passed = 0
const check = (value, label) => { assert.ok(value, label); passed++; console.log('ok', label) }
async function media(name) {
  const file = join(testPaths.sourceRoot(), 'src', name + '.js')
  let code = await fs.readFile(file, 'utf8')
  assert.match(code, /import \{withBatchWrite\} from '\.\/batch.js'/)
  code = code.replace(/import \{withBatchWrite\} from '\.\/batch.js'/, 'const withBatchWrite = async (_root, run) => run()')
    .replace(/from '(\.\/[^']+)'/g, (_, relative) => `from '${new URL(relative, pathToFileURL(file)).href}'`)
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
const { copyImages } = await media('images')
const { copyAudios } = await media('audio')
const source = join(home, 'source.bin')
await fs.writeFile(source, 'NEW_MEDIA')
for (const [name, copy, key, target, components] of [
  ['image', copyImages, 'images', 'art.png', ['image']],
  ['skill', copyAudios, 'audios', 'skill/voice.mp3', ['audio', 'skill']],
  ['die', copyAudios, 'audios', 'die/voice.mp3', ['audio', 'die']],
]) {
  for (let level = 0; level < components.length; level++) {
    const game = join(home, `${name}-link-${level}`), pack = join(game, 'extension', 'Pack')
    const outside = join(home, `${name}-outside-${level}`)
    await fs.mkdir(join(pack, ...components.slice(0, level)), { recursive: true })
    await fs.mkdir(outside)
    await fs.writeFile(join(outside, 'sentinel'), 'UNCHANGED')
    await fs.symlink(outside, join(pack, ...components.slice(0, level + 1)), process.platform === 'win32' ? 'junction' : 'dir')
    const result = await copy(game, { folder: 'Pack', [key]: [{ source, target }] })
    check(!result.ok && !result.copied?.length, `${name}: linked component ${components[level]} is refused`)
    assert.deepEqual(await fs.readdir(outside), ['sentinel'])
    check(await fs.readFile(join(outside, 'sentinel'), 'utf8') === 'UNCHANGED', `${name}: outside contents are untouched`)
  }
  const game = join(home, `${name}-ordinary`), pack = join(game, 'extension', 'Pack')
  const args = { folder: 'Pack', [key]: [{ source, target }] }
  const destination = join(pack, ...(name === 'image' ? ['image', target] : ['audio', ...target.split('/')]))
  let result = await copy(game, args)
  check(result.ok && result.copied.length === 1, `${name}: ordinary copy succeeds`)
  check(await fs.readFile(destination, 'utf8') === 'NEW_MEDIA', `${name}: copied bytes match`)
  const outside = join(home, `${name}-hardlink-original`)
  await fs.writeFile(outside, 'ORIGINAL')
  const linkedName = name === 'image' ? 'linked.png' : components[1] + '/linked.mp3'
  const linked = join(pack, name === 'image' ? 'image' : 'audio', ...linkedName.split('/'))
  await fs.link(outside, linked)
  result = await copy(game, { folder: 'Pack', [key]: [{ source, target: linkedName }] })
  check(result.ok && await fs.readFile(linked, 'utf8') === 'NEW_MEDIA', `${name}: target entry can be replaced`)
  check(await fs.readFile(outside, 'utf8') === 'ORIGINAL', `${name}: replacing a hard-linked entry does not overwrite its other name`)
  check(!(await fs.readdir(join(pack, ...components))).some(name => name.startsWith('.nnk-media-')), `${name}: successful publication leaves no private temporary file`)
}
for (const [name, copy, key, target] of [['image', copyImages, 'images', 'a.png'], ['audio', copyAudios, 'audios', 'skill/a.mp3']]) {
  const outside = join(home, name + '-linked-game-outside'), game = join(home, name + '-linked-game')
  await fs.mkdir(outside)
  await fs.symlink(outside, game, process.platform === 'win32' ? 'junction' : 'dir')
  const result = await copy(game, { folder: 'Pack', [key]: [{ source, target }] })
  check(!result.ok && !(await fs.readdir(outside)).length, `${name}: linked game root is rejected before lease or media work`)
}
console.log(JSON.stringify({ passed, failed: 0, fixture: home }))
