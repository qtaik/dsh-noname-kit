#!/usr/bin/env node
/** Read-only source plus disposable kernels: no installed plugin or real game is changed. */
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { join } from 'node:path'
import { kernelContentHash, installKernelFiles } from '../src/kernel-install.js'
import { bundledKernelDir, bundledKernelVersion, bundledKernelBuild, hashKernelDir, kernelStatus, kernelRuntimeStatus } from '../src/online.js'
import testPaths from './fixtures/test-paths.cjs'

const home = fs.mkdtempSync(testPaths.tempPrefix('kernel-comparison-'))
const portable = dir => kernelContentHash(dir, { normalizeTextLineEndings: true })
let passed = 0, sequence = 0
function test(name, body) { body(); passed++; console.log('  ✓ ' + name) }
function pair(name, left, right) {
  const base = join(home, String(++sequence)), a = join(base, 'a'), b = join(base, 'b')
  for (const [dir, content] of [[a, left], [b, right]]) {
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(join(dir, name), content)
  }
  return { a, b }
}
function game() {
  const root = join(home, 'game-' + (++sequence)), target = join(root, 'extension', '联机助手')
  fs.cpSync(bundledKernelDir(), target, { recursive: true })
  return { root, target }
}
function convertLines(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) convertLines(path)
    else if (/\.(?:[cm]?js|json|html|css|md|txt|ya?ml|ps1|svg)$/i.test(entry.name)) {
      const bytes = fs.readFileSync(path), text = bytes.toString('utf8')
      if (!bytes.includes(0) && Buffer.from(text, 'utf8').equals(bytes)) fs.writeFileSync(path, text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'))
    }
  }
}
try {
  // A plugin-only update must not force a sync for users of this published kernel.
  if (bundledKernelVersion() === '0.3.99' && bundledKernelBuild() === 'keepalive-1.10.8') {
    test('the unchanged kernel build matches the 1.11.2 release across checkout line endings', () => {
      assert.equal(portable(bundledKernelDir()), '721a9dac4ddc7387f21935e0c1bb33a13747de8ffc2e77f5c4e431c9d8387bf0')
    })
  }
  for (const suffix of ['js', 'cjs', 'mjs', 'json', 'html', 'css', 'md', 'txt', 'yml', 'yaml', 'ps1', 'svg', 'JS']) {
    test(suffix + ': CRLF/LF compare equal but raw installation hashes remain different', () => {
      const { a, b } = pair('example.' + suffix, '中文\nline\n', '中文\r\nline\r\n')
      assert.notEqual(kernelContentHash(a), kernelContentHash(b))
      assert.equal(hashKernelDir(a), kernelContentHash(a))
      assert.equal(portable(a), portable(b))
    })
  }
  for (const [label, name, a, b] of [
    ['unknown suffix', 'data.bin', 'a\nb', 'a\r\nb'],
    ['no suffix', 'data', 'a\nb', 'a\r\nb'],
    ['backup suffix', 'data.js.bak', 'a\nb', 'a\r\nb'],
    ['NUL bytes', 'data.js', Buffer.from([0, 10]), Buffer.from([0, 13, 10])],
    ['invalid UTF-8', 'data.js', Buffer.from([255, 10]), Buffer.from([255, 13, 10])],
    ['lone CR', 'data.js', 'a\rb', 'a\nb'],
    ['BOM', 'data.js', '\ufeffa\n', 'a\n'],
    ['spaces', 'data.js', 'a \n', 'a\n'],
    ['actual source edit', 'data.js', 'const x=1;\n', 'const x=2;\r\n']
  ]) test(label + ' remains a meaningful difference', () => {
    const { a: left, b: right } = pair(name, a, b)
    assert.notEqual(portable(left), portable(right))
  })
  test('file names, missing files and extra files remain significant', () => {
    const { a, b } = pair('same.js', 'a\n', 'a\r\n')
    fs.renameSync(join(b, 'same.js'), join(b, 'other.js'))
    assert.notEqual(portable(a), portable(b))
    fs.unlinkSync(join(b, 'other.js'))
    assert.notEqual(portable(a), portable(b))
    fs.writeFileSync(join(b, 'same.js'), 'a\r\n'); fs.writeFileSync(join(b, 'extra.txt'), '')
    assert.notEqual(portable(a), portable(b))
  })
  test('only root bridge configuration and installation stamp are excluded', () => {
    const { a, b } = pair('same.js', 'a\n', 'a\r\n')
    fs.writeFileSync(join(b, 'nnk-bridge.json'), 'fixture configuration')
    fs.writeFileSync(join(b, '.nnk-kernel.json'), 'fixture stamp')
    assert.equal(portable(a), portable(b))
    fs.mkdirSync(join(b, 'nested')); fs.writeFileSync(join(b, 'nested', 'nnk-bridge.json'), '{}')
    assert.notEqual(portable(a), portable(b))
  })
  test('missing directories stay missing and directory links are rejected in both modes', () => {
    assert.equal(portable(join(home, 'missing')), null)
    const { a, b } = pair('same.js', 'a\n', 'a\r\n')
    fs.symlinkSync(a, join(b, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
    assert.throws(() => portable(b), /链接|非常规/)
    assert.throws(() => kernelContentHash(b), /链接|非常规/)
  })
  const k = game()
  test('exact installed contents return exact comparison', () => {
    const status = kernelStatus({ nonameDir: k.root })
    assert.equal(status.state, 'ok'); assert.equal(status.comparison, 'exact')
    assert.equal(status.bundledHash, status.installedHash)
  })
  test('line-endings-only installed kernel is ok while raw evidence remains different', () => {
    convertLines(k.target)
    // The source checkout may itself use CRLF. Force the entry to the opposite convention.
    const path = join(k.target, 'extension.js'), original = fs.readFileSync(join(bundledKernelDir(), 'extension.js'), 'utf8')
    fs.writeFileSync(path, original.includes('\r\n') ? original.replace(/\r\n/g, '\n') : original.replace(/\n/g, '\r\n'))
    const status = kernelStatus({ nonameDir: k.root })
    assert.equal(status.state, 'ok'); assert.equal(status.comparison, 'line_endings_only')
    assert.notEqual(status.bundledHash, status.installedHash)
  })
  test('format equivalence does not hide missing bridge binding or token mismatch', () => {
    assert.equal(kernelStatus({ nonameDir: k.root }).bridgeConfig, 'missing')
    fs.writeFileSync(join(k.target, 'nnk-bridge.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:45678/noname-kit-api', token: 'fixture-only' }))
    const status = kernelStatus({ nonameDir: k.root, token: 'different-fixture' })
    assert.equal(status.state, 'ok'); assert.equal(status.tokenMatches, false)
    assert.equal(status.bridgeConfig, 'ok')
  })
  test('actual source differences are still stale after line-ending normalization', () => {
    fs.appendFileSync(join(k.target, 'extension.js'), '\n// meaningful fixture difference\n')
    const status = kernelStatus({ nonameDir: k.root })
    assert.equal(status.state, 'stale'); assert.equal(status.comparison, 'different')
  })
  test('an interrupted install stays recoveryPending even with exact files', () => {
    const other = game(), work = join(other.root, 'nnk-kernel-install')
    fs.mkdirSync(work); fs.writeFileSync(join(work, 'active.json'), '{}')
    const status = kernelStatus({ nonameDir: other.root })
    assert.equal(status.state, 'stale'); assert.equal(status.recoveryPending, true)
    assert.match(status.error, /中断/)
  })
  test('runtime version, build, protocol, online and disk checks remain enforced', () => {
    const ready = { online: true, kernelVersion: bundledKernelVersion(), kernelBuild: bundledKernelBuild(), transferProtocol: 'nnk-transfer/2', bootStage: 'ready' }
    assert.equal(kernelRuntimeStatus({ state: 'ok', comparison: 'line_endings_only' }, ready), 'b0_active')
    for (const override of [{ kernelVersion: 'old' }, { kernelBuild: 'old' }, { transferProtocol: 'legacy' }]) assert.equal(kernelRuntimeStatus({ state: 'ok' }, { ...ready, ...override }), 'restart_required')
    assert.equal(kernelRuntimeStatus({ state: 'stale' }, ready), 'restart_required')
    assert.equal(kernelRuntimeStatus({ state: 'ok' }, { ...ready, online: false }), 'offline')
  })
  test('normalized read failures keep source unknown / installed stale and never escape', () => {
    const source = fs.readFileSync(new URL('../src/online.js', import.meta.url), 'utf8')
    const body = source.slice(source.indexOf('export function kernelStatus('), source.indexOf('/** 将文件系统错误')).replace('export function', 'function')
    const make = new Function('dependencies', 'const { bundledKernelDir, hashKernelDir, existsSync, join, kernelDirOf, kernelInstallPending, kernelContentHash, readFileSync, readManifest } = dependencies; ' + body + '; return kernelStatus;')
    const sourceDir = join(home, 'fake-source'), targetDir = join(home, 'fake-target')
    for (const [failing, failure] of [[sourceDir, 'throw'], [targetDir, 'throw'], [sourceDir, 'missing']]) {
      const status = make({
        bundledKernelDir: () => sourceDir, hashKernelDir: dir => dir === sourceDir ? 'raw-source' : 'raw-installed',
        existsSync: () => true, join, kernelDirOf: () => targetDir, kernelInstallPending: () => false,
        kernelContentHash: dir => { if (dir === failing) { if (failure === 'missing') return null; throw new Error('injected read failure') } return 'same-normalized-hash' },
        readFileSync: () => '{}', readManifest: () => null
      })({ nonameDir: home })
      assert.equal(status.state, failing === sourceDir ? 'unknown' : 'stale')
      assert.match(status.error, failing === sourceDir ? /读取自带内核失败/ : /读取已安装内核失败/)
      assert.equal(status.comparison, undefined)
    }
  })
  test('real installer keeps raw hash in stamp and receipt, not the normalized hash', () => {
    const { a: source } = pair('extension.js', 'const x=1;\r\n', 'unused')
    const root = join(home, 'install-' + (++sequence)); fs.mkdirSync(root)
    const result = installKernelFiles({ root, source, version: 'fixture', build: 'fixture', baseUrl: 'http://127.0.0.1:45678/noname-kit-api', token: 'fixture-only' })
    assert.equal(result.ok, true, result.error)
    assert.equal(result.hash, kernelContentHash(source)); assert.notEqual(result.hash, portable(source))
    assert.equal(JSON.parse(fs.readFileSync(join(result.target, '.nnk-kernel.json'), 'utf8')).hash, result.hash)
    assert.equal(kernelContentHash(result.target), result.hash)
  })
} finally {
  // Resolve and check the exact owned fixture before recursive removal.
  fs.rmSync(testPaths.assertTestPath(home, { parent: testPaths.tempDir(), prefix: 'kernel-comparison-' }), { recursive: true, force: true })
}
console.log(`全部通过: ${passed} 项`)
