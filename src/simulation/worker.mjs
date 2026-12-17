// 此进程只负责一个包。第三方源码始终交给独立的 WebAssembly 实例。
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
const { QuickJS } = await import(process.argv[2])
const { folder, sources, list, texts, settings, version } = JSON.parse(readFileSync(0, 'utf8'))
const root = 'extension/' + folder + '/'
const modules = new Map(sources.map(([name, code]) => [root + name, code]))
modules.set('noname.js', 'export const {lib,game,ui,get,ai,_status}=globalThis')
modules.set('noname/library/update.js', 'export function createProgress(){throw Error("update disabled")}')
modules.set('mode/identity.js', 'export default function(){return {name:"identity",game:{},skill:{},get:{},translate:{}}}')
const engine = readFileSync(new URL('./engine.js', import.meta.url), 'utf8')
const end = performance.now() + 3000
let expired = false,
  denied = false,
  jobs = 0,
  requests = 0,
  rejections = 0
const moduleLoader = {
  load(name) {
    if (!modules.has(name)) throw Error('module unavailable')
    return modules.get(name)
  },
  normalize(base, spec) {
    if (++requests <= 8192 && typeof spec === 'string' && spec.length <= 1024 && !/[\\:\0?#]/.test(spec)) {
      if (spec === 'noname') return 'noname.js'
      if (/^\.{1,2}\//.test(spec)) {
        const file = posix.normalize(posix.join(posix.dirname(base), spec))
        if (modules.has(file)) return file
      }
    }
    denied = true
    throw Error('仅允许导入本包快照和受支持的模拟模块')
  },
}
const ctx = await QuickJS.create({
  wasm: readFileSync(new URL(process.argv[3])),
  memoryLimit: 64 * 1024 * 1024,
  maxStackSize: 512 * 1024,
  interruptHandler: () => (expired ||= performance.now() > end),
  onUnhandledRejection: (_, __, handled) => {
    rejections += handled ? -1 : 1
  },
  moduleLoader,
})
let control, output
function invoke(op) {
  const arg = ctx.newString(op)
  try {
    return ctx.callFunction(control, ctx.undefined, arg)
  } finally {
    arg.dispose()
  }
}
try {
  const input = JSON.stringify({ folder, list, texts, settings, version })
  control = ctx.evalCode('(' + engine + ')(JSON.parse(' + JSON.stringify(input) + '))', root + '__simulation__.js')
  for (const op of ['entry', 'prepare', 'content', 'arena']) {
    invoke(op).dispose()
    let n
    do {
      n = ctx.executePendingJobs(64)
      if ((jobs += n) > 30000 || expired || performance.now() > end) throw Error('异步任务过多或超时')
    } while (n > 0)
  }
  const value = invoke('report')
  try {
    if (!value.isString) throw Error('未生成注册表')
    output = value.toString()
    if (Buffer.byteLength(output) > 6 * 1024 * 1024) throw Error('模拟结果过大')
  } finally {
    value.dispose()
  }
  if (denied) throw Error('扩展请求了快照之外或不支持的模块')
  if (rejections) throw Error('有未处理的异步异常')
} catch (error) {
  output = JSON.stringify({ error: expired ? '模拟执行超时' : String(error.message).slice(0, 190) })
  error.dispose?.()
} finally {
  control?.dispose()
  ctx.dispose()
}
process.stdout.write(output)
