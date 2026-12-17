import { createRequire } from 'node:module'

const { parse } = createRequire(import.meta.url)('acorn')
const parsed = new WeakMap()
const identifier = /^[A-Za-z_$][\w$]*$/

// Keep offsets, not syntax trees. A new source snapshot supplies new file objects.
function symbols(file) {
  if (parsed.has(file)) return parsed.get(file)
  const objects = new Map(), methods = new Map(), calls = new Map()
  function add(table, path, node, local = false) {
    if (!path) return
    const key = path.split('.').at(-1)
    if (!identifier.test(key)) return
    let entries = table.get(key)
    if (!entries) table.set(key, entries = [])
    if (entries.length < 32) entries.push({ path, local, start: node.start, end: node.end, line: node.loc.start.line })
  }
  function member(node) {
    if (node?.type === 'Identifier') return node.name
    if (node?.type !== 'MemberExpression') return ''
    const key = node.computed ? node.property.value : node.property.name
    return key ? [member(node.object), key].filter(Boolean).join('.') : ''
  }
  function visit(node, owner = '', inFunction = false) {
    if (!node?.type) return
    if (node.type === 'CallExpression') {
      add(calls, member(node.callee), node)
    } else if (node.type === 'FunctionDeclaration') {
      add(methods, node.id?.name, node, inFunction)
    } else if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      owner = node.id?.name || owner
    } else {
      let path, value
      if (['MethodDefinition', 'PropertyDefinition', 'Property'].includes(node.type)) {
        const key = node.computed ? node.key.value : node.key.name ?? node.key.value
        if (typeof key === 'string') path = owner ? owner + '.' + key : key
        value = node.value
      } else if (node.type === 'VariableDeclarator') {
        path = member(node.id)
        value = node.init
      } else if (node.type === 'AssignmentExpression' && node.operator === '=') {
        path = member(node.left)
        value = node.right
      }
      if (path && value) {
        if (value.type === 'ObjectExpression' || value.type === 'ArrayExpression') {
          add(objects, path, value)
          owner = path
        } else if (value.type === 'FunctionExpression' || value.type === 'ArrowFunctionExpression') {
          add(methods, path, node, !path.includes('.') && (inFunction || node.type === 'Property'))
        }
      }
    }
    // Options passed inside a method belong to the call, not to the surrounding class.
    if (node.type === 'FunctionExpression' || node.type === 'FunctionDeclaration' || node.type === 'ArrowFunctionExpression') {
      owner = ''
      inFunction = true
    }
    for (const key of Object.keys(node)) {
      const child = node[key]
      if (Array.isArray(child)) {
        for (const item of child) visit(item, owner, inFunction)
      } else if (child?.type) visit(child, owner, inFunction)
    }
  }
  let result = null
  for (const sourceType of ['module', 'script']) {
    try {
      const tree = parse(file.text, { sourceType, ecmaVersion: 'latest', locations: true, allowHashBang: true })
      visit(tree)
      result = { objects, methods, calls }
      break
    } catch {
      // Unsupported syntax can still be located as text. Never execute a game module.
      objects.clear(); methods.clear(); calls.clear()
    }
  }
  parsed.set(file, result)
  return result
}

export function findDefinition(index, entry, id) {
  // A translation can be in a different module, even a different pack.
  const origin = index.loaded.find(file => file.rel === entry.file)
  const files = origin ? [origin, ...index.loaded.filter(file => file !== origin)] : index.loaded
  const key = id.replaceAll('$', '\\$')
  const possible = new RegExp('(?:^|[^\\w$])' + key + '["\\x27]?\\s*\\]?\\s*[:=]\\s*[\\[{]')
  for (const file of files) {
    if (!file.text.includes(id) || !possible.test(file.text)) continue
    const defs = symbols(file)?.objects.get(id)
    if (!defs) continue
    const def = defs.find(d => /(?:^|\.)(skills?|cards?|characters?)\.[^.]+$/i.test(d.path)) ?? defs[0]
    return { file: file.rel, line: def.line, code: file.text.slice(def.start, def.end) }
  }
  return null
}

function canonical(path) {
  return path.toLowerCase().replace(/^library\./, 'lib.').replace(/^lib\.element\./, '').replace(/^gameevent\./, 'event.')
}

function fits(path, query) {
  return !query.includes('.') || canonical(path) === canonical(query)
}

function locate(index, query) {
  const key = query.split('.').at(-1)
  const definitions = [], examples = []
  let hint
  for (const file of index.loaded) {
    if (!file.text.includes(key)) continue
    const officialPack = /^(?:character|card)\//.test(file.rel)
    if (officialPack && examples.some(e => e.officialPack)) break
    const data = symbols(file)
    if (!data) {
      if (!officialPack && !hint) {
        const name = key.replaceAll('$', '\\$')
        const hit = new RegExp('^[\\t ]*(?:(?:export|async|public|private|static|function|get|set)[\\t ]+)*'+name+'[\\t ]*\\(', 'm').exec(file.text)
        if (hit) hint = { file, start: hit.index }
      }
      continue
    }
    if (!officialPack) {
      for (const def of data.methods.get(key) || []) {
        if (!fits(def.path, query)) continue
        if (def.local || (!query.includes('.') && /(?:^|\.)skills?\.[^.]+\./i.test(def.path))) {
          hint ??= { file, ...def, callback: true }
        } else definitions.push({ file, ...def })
      }
    }
    for (const call of data.calls.get(key) || []) {
      if (fits(call.path, query) || (query.startsWith('player.') && /^(?:player\d+|target|source|current)\./.test(call.path))) {
        examples.push({ file, ...call, officialPack })
        break
      }
    }
  }
  // A standalone loader and a method on Game can share a name but do different jobs.
  definitions.sort((a, b) => Number(b.path === query) - Number(a.path === query) ||
    Number(b.path.startsWith('Player.')) - Number(a.path.startsWith('Player.')))
  return { definitions, example: examples.find(c => c.officialPack) ?? examples[0], hint }
}

export function searchEngine(index, raw, maxMatches, excerpt, around) {
  const terms = [...new Set(raw.split(/[\s,，]+/u).filter(Boolean))]
  const names = terms.filter(term => !/^\p{Script=Han}+$/u.test(term))
  if (!names.length || names.length > 4 || names.some(x => x.length > 128 || !x.split('.').every(part => identifier.test(part)))) {
    return { matches: [], error: '请用空格分隔 1 至 4 个接口名，例如 player.chooseToRespond get.autoViewAs。' }
  }
  const matches = [], warnings = []
  if (names.length !== terms.length) warnings.push('仅按接口名检索，已跳过中文说明')
  for (const name of names.slice(0, maxMatches)) {
    const { definitions, example, hint } = locate(index, name)
    const def = definitions[0]
    if (!def && !example && !hint) {
      warnings.push(name + ' 未定位到，请核对名称或按源码继续查证')
      continue
    }
    const at = def ?? hint ?? example
    const kind = def ? 'definition' : hint ? 'candidate' : 'call'
    const line = at.line ?? at.file.text.slice(0, at.start).split('\n').length
    const snippet = def ? excerpt(at.file.text.slice(at.start, at.end), line, names.length === 1 ? 5500 : 2500) : around(at.file.text, at.start)
    const match = { id: name, file: at.file.rel, line, kind, snippet }
    if (def) match.name = def.path
    else warnings.push(name + ' 仅定位到' + (hint?.callback ? '局部函数或技能回调' : hint ? '未解析的源码线索' : '调用点') + '，未确认定义')
    if (definitions.length > 1) warnings.push(name + ' 有同名定义，另见 ' + definitions.slice(1, 4).map(d => d.file.rel + ':' + d.line).join('、'))
    if (example && example !== at) {
      match.example = { file: example.file.rel, line: example.line, snippet: excerpt(example.file.text.slice(example.start, example.end), example.line, 600) }
    }
    matches.push(match)
  }
  if (names.length > maxMatches) warnings.push('受 limit 限制，部分接口尚未查询')
  return { matches, warning: warnings.join('。') }
}
