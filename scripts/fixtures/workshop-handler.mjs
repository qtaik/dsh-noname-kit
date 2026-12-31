import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { Script } from 'node:vm'
import { nodes } from './source-functions.mjs'
import { readNonameVersion } from '../../src/history-notes.js'
import pkg from '../../package.json' with { type: 'json' }
import { phoneEngine } from '../../src/detect.js'

const { parse } = createRequire(import.meta.url)('acorn')
const entry = new URL('../../index.js', import.meta.url)
const source = readFileSync(entry, 'utf8')
const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })

const handlers = [...nodes(ast)]
  .filter(node => node.type === 'ObjectExpression' && node.properties.some(p =>
    p.key?.name === 'path' && p.value?.value === '/noname-kit-api'))
  .flatMap(route => route.properties.filter(p => p.key?.name === 'handler').map(p => p.value))
if (handlers.length !== 1) throw new Error('Expected one workshop HTTP handler in index.js')

// A VM Script has no module metadata. Bind the entry URL only at import.meta nodes.
const [handler] = handlers
let body = source.slice(handler.start, handler.end)
for (const node of [...nodes(handler)].reverse()) {
  if (node.type === 'MetaProperty' && node.meta.name === 'import' && node.property.name === 'meta') {
    body = body.slice(0, node.start - handler.start) + 'entryMeta' + body.slice(node.end - handler.start)
  }
}
const script = new Script('(' + body + ')', { filename: entry.href, lineOffset: source.slice(0, handler.start).split('\n').length - 1 })

export function workshopHandler(context) {
  return script.runInNewContext({
    URL, Buffer, Date, console, readFileSync, createHash, iconResource: undefined, dshHomeDir: undefined,
    pkg, readNonameVersion, onlineGameVersion: undefined,
    entryMeta: Object.freeze({ url: entry.href }), phoneEngine, ...context,
  })
}
