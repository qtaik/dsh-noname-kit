#!/usr/bin/env node
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('./', import.meta.url))
const root = fileURLToPath(new URL('../', import.meta.url))
const all = readdirSync(dir).filter(name => /^test-.*\.mjs$/.test(name) && name !== 'test-all.mjs').sort()
const base = [
  'test-paths', 'guard', 'validation-files', 'b1-write-safety', 'write-context',
  'read-flow', 'client-form', 'tasks', 'media-delivery',
]

function selectSuites([mode, ...names]) {
  if (mode === undefined) return all
  const valid = mode === '--base' ? names.length === 0 : mode === '--focus' && names.length > 0
  if (!valid) {
    throw Error('用法: node scripts/test-all.mjs [--base | --focus <套件名> ...]')
  }
  return [...new Set([...base, ...names])].map(name => {
    const file = 'test-' + name + '.mjs'
    if (!all.includes(file)) throw Error('找不到测试套件 ' + name)
    return file
  })
}

// Use Node's module rules without importing the plugin or starting a game.
function checkSyntax() {
  const files = ['index.js', 'client.js'].map(file => join(root, file))
  for (const folder of ['src', 'online-kernel', 'presets']) {
    for (const entry of readdirSync(join(root, folder), { recursive: true, withFileTypes: true })) {
      if (entry.isFile() && /\.[cm]?js$/.test(entry.name)) files.push(join(entry.parentPath, entry.name))
    }
  }
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit', windowsHide: true })
    if (result.error || result.status !== 0) throw result.error || Error('语法检查失败 ' + file)
  }
  console.log('语法检查通过 ' + files.length + ' 个文件')
}

// Count reported checks only. A diagnostic line or an expected error is not a test result.
function summary(stdout) {
  const text = stdout.replaceAll('\r\n', '\n').trim()
  const tail = text.slice(text.lastIndexOf('\n{') + 1)
  if (tail.startsWith('{') && tail.endsWith('}')) {
    const data = JSON.parse(tail)
    const passed = data.passed ?? data.checks
    const skipped = Array.isArray(data.skipped) ? data.skipped.length : data.skipped
    return { passed, skipped, failed: data.ok === false || data.failed > 0 || (data.total != null && data.total !== passed) }
  }
  const count = /(?:全部通过:\s*|B0:\s*)(\d+)\s*项/.exec(text)
    || /^(?:ℹ |# )pass (\d+)$/m.exec(text)
    || /^(\d+) [\w/ -]+(?:tests|checks) passed\b/m.exec(text)
    || /^PASS (\d+) .* cases$/m.exec(text)
    || /^[^\r\n:]+: (\d+)(?:\/\d+)? passed\b/m.exec(text)
  const skipped = /^(?:ℹ |# )skipped (\d+)$/m.exec(text)
  return { passed: count && Number(count[1]), skipped: skipped && Number(skipped[1]) }
}

const suites = selectSuites(process.argv.slice(2))
if (!suites.length) throw Error('未发现测试套件')
for (const [flag, file] of [['NNK_B7_TEST_FILTER', 'test-b7-files.mjs'], ['NNK_PUBLICATION_FILTER', 'test-publication-safety.mjs']]) {
  if (process.env[flag] && suites.includes(file)) throw Error('请清除 ' + flag + ' 后再执行完整套件')
}
console.log('本轮执行 ' + suites.length + '/' + all.length + ' 个套件')
checkSyntax()
const failed = []
let assertions = 0
for (const suite of suites) {
  console.log('\n[套件] ' + suite)
  const flags = suite === 'test-singleplayer-isolation.mjs' ? ['--experimental-vm-modules'] : []
  const result = spawnSync(process.execPath, [...flags, join(dir, suite)], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true,
  })
  process.stdout.write(result.stdout || '')
  process.stderr.write(result.stderr || '')
  try {
    if (result.error || result.status !== 0) throw result.error || Error('退出 ' + (result.signal || result.status))
    const { passed, skipped, failed: reportedFailure } = summary(result.stdout)
    if (skipped) throw Error('有 ' + skipped + ' 个跳过项，覆盖不完整')
    if (reportedFailure) throw Error('套件报告失败或执行不完整')
    if (!Number.isInteger(passed) || passed <= 0) throw Error('缺少有效的通过项数')
    assertions += passed
  } catch (error) {
    failed.push(suite)
    console.error(suite + ': ' + error.message)
  }
}
console.log('\n' + suites.length + ' 个套件, ' + failed.length + ' 个失败')
console.log('完整通过的套件共 ' + assertions + ' 项通过')
if (failed.length) {
  console.error('未通过的套件 ' + failed.join(', '))
  process.exitCode = 1
}
