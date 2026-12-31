import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { isEntryId } from './entry-id.js'

const { parse } = createRequire(import.meta.url)('acorn')
const aliases = new Map([
  ['skill', 'skill'], ['skills', 'skill'], ['card', 'card'], ['cards', 'card'],
  ['character', 'character'], ['characters', 'character'], ['translate', 'translate'], ['translates', 'translate'],
])
const kinds = new Set(['character', 'card', 'skill', 'translate'])
const lifecycle = new Set(['content', 'precontent', 'arenaReady'])
const translationName = /^(?:character|card|skill)?translat(?:e|es|ion|ions)$/i
const auxiliary = new Set(['sort', 'rank', 'replace', 'perfectpairs', 'intro', 'filter', 'characterfilter', 'dynamictranslate', 'pinyin'])
const parseCache = new Map()
const structureCache = new Map()
export const MAX_SOURCE_BYTES = 12 * 1024 * 1024
const MAX_DEPTH = 40

function keyOf(prop) {
  if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init' || prop.method) return null
  const id = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value
  return isEntryId(id) ? id : null
}
function fieldOf(prop) {
  if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init') return null
  const id = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value
  return isEntryId(id) ? id : null
}
// Legacy display labels are read separately from editable translation blocks.
function translationLabel(value) {
  if (value.type === 'ArrayExpression') value = value.elements[0]
  else if (value.type === 'ObjectExpression') {
    if (value.properties.some(p => p.type === 'SpreadElement' || p.computed || p.kind !== 'init' || p.method)) return null
    const fields = value.properties.filter(p => keyOf(p) === 'name')
    if (fields.length !== 1) return null
    value = fields[0].value
  }
  return staticText(value) ?? null
}

function staticText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked
}

// 只读取静态的提示参数。对象式引用还负责注册词条，不能被同 ID 的普通链接替代。
function poptipReference(arg) {
  const id = staticText(arg)
  if (id !== undefined) return { key: JSON.stringify(id), label: id }
  if (arg.type !== 'ObjectExpression') return
  const values = new Map()
  for (const prop of arg.properties) {
    const key = keyOf(prop), text = staticText(prop.value)
    if (!['id', 'name', 'info', 'type'].includes(key) || text === undefined || values.has(key)) return
    values.set(key, text)
  }
  if (!values.has('name') || !values.has('info')) return
  return { key: JSON.stringify([...values].sort()), label: values.get('id') || values.get('name') }
}

// 导入表单只需提示词的可见名称，不求值 info、dialog，也不把它当成可直接改写的原文。
function displayTip(arg) {
  const id = staticText(arg)
  if (id !== undefined) return { id }
  if (arg.type !== 'ObjectExpression') return
  const tip = {}
  for (const prop of arg.properties) {
    if (prop.computed || prop.type === 'SpreadElement') return
    const key = keyOf(prop)
    if (['id', 'name', 'type'].includes(key)) tip[key] = staticText(prop.value)
  }
  if (tip.name) return tip
}

function isPoptip(node) {
  const call = node.callee
  return node.type === 'CallExpression' && call.type === 'MemberExpression' && !call.computed && call.object.type === 'Identifier' &&
    call.object.name === 'get' && call.property.name === 'poptip' && node.arguments.length === 1
}

// 本体有两类静态列表：用提示词列出技能，或为选项加序号。仅展开字面数组，不调用回调。
function expandDisplayList(node, pending) {
  const map = node.callee?.object, array = map?.callee?.object
  if (array?.type !== 'ArrayExpression' || map.callee.computed || map.callee.property.name !== 'map' ||
      node.callee.computed || node.callee.property.name !== 'join') return
  const sep = staticText(node.arguments[0]), fn = map.arguments[0]
  if (sep === undefined || fn?.type !== 'ArrowFunctionExpression' || fn.async) return
  const { body, params: [item, index] } = fn
  if (item?.type !== 'Identifier') return
  const tips = isPoptip(body) && body.arguments[0].name === item.name
  const [number, text] = body.expressions || []
  const numbered = body.type === 'TemplateLiteral' && body.expressions.length === 2 &&
    index?.type === 'Identifier' && number.type === 'BinaryExpression' && number.operator === '+' &&
    number.left.name === index.name && number.right.value === 1 && text.name === item.name
  if (!tips && !numbered) return
  for (let i = array.elements.length - 1; i >= 0; i--) {
    const entry = array.elements[i]
    if (!entry) return
    if (tips) pending.push({ ...body, arguments: [entry] })
    else {
      const [a, b, c] = body.quasis
      pending.push(c, entry, b, String(i + 1), a)
    }
    if (i) pending.push(sep)
  }
  return true
}

// 只允许字符串、模板和 get.poptip 的静态组合，不执行扩展代码。
function poptipText(value, code, displayOnly = false) {
  const pending = [value], refs = []
  while (pending.length) {
    const node = pending.pop()
    if (typeof node === 'string') {
      refs.push(node)
    } else if (node.type === 'Literal' && typeof node.value === 'string') {
      if (displayOnly) refs.push(node.value)
    } else if (node.type === 'TemplateElement') {
      refs.push(node.value.cooked)
    } else if (node.type === 'BinaryExpression' && node.operator === '+') {
      pending.push(node.right, node.left)
    } else if (node.type === 'TemplateLiteral') {
      for (let i = node.expressions.length; i >= 0; i--) {
        if (displayOnly) pending.push(node.quasis[i])
        if (i) pending.push(node.expressions[i - 1])
      }
    } else if (isPoptip(node)) {
      const ref = displayOnly ? displayTip(node.arguments[0]) : poptipReference(node.arguments[0])
      if (!ref) return
      refs.push(ref)
    } else if (displayOnly && node.type === 'CallExpression') {
      if (!expandDisplayList(node, pending)) return
    } else return
  }
  if (displayOnly) return { displayParts: refs }
  if (refs.length) return { poptipSource: code.slice(value.start, value.end), poptipRefs: refs }
}

// 本体公共提示词和战法的名称存放在引擎的静态表，随游戏版本读取。
export function builtinTipNames(code, names) {
  for (const statement of parseSource(code).ast?.body || []) {
    for (const { id, init } of statement.declarations || []) {
      if (id.name === '_poptipMap' && init?.callee?.name === 'Map') {
        for (const pair of init.arguments[0]?.elements || []) {
          const key = staticText(pair?.elements?.[0]), label = pair?.elements?.[1]
          const name = label && translationLabel(label)
          if (key && name) names.set(key, name)
        }
      } else if (id.name === '_zhanfa' && init?.type === 'ObjectExpression') {
        for (const prop of init.properties) {
          const name = staticText(prop.value?.properties?.find(p => keyOf(p) === 'translate')?.value)
          if (keyOf(prop) && name) names.set(keyOf(prop), name)
        }
      }
    }
  }
}

// 手动复制的上一版可能只存在于任务里，按相同语法读取它的引用。
export function savedPoptips(source) {
  const code = '(' + source + ')'
  const expr = parseSource(code).ast?.body[0]?.expression
  return expr ? poptipText(expr, code)?.poptipRefs : undefined
}

// Some old packs move card.card.translate to card.translate at startup.
// Keep these labels local to the project view, outside the editable translation tables.
function nestedCardText(table) {
  const fields = table.properties.filter(p => keyOf(p) === 'translate')
  if (fields.length !== 1 || fields[0].value.type !== 'ObjectExpression') return
  const values = new Map()
  for (const prop of fields[0].value.properties) {
    const key = keyOf(prop)
    if (!key) return
    const value = translationLabel(prop.value)
    values.set(key, values.has(key) || !value?.trim() ? null : value)
  }
  return values
}
function members(node) {
  if (node?.type !== 'MemberExpression') return null
  const rest = members(node.object) || (node.object.type === 'Identifier' ? [node.object.name] : null)
  const key = node.computed ? node.property.type === 'Literal' && node.property.value : node.property.name
  return rest && typeof key === 'string' ? [...rest, key] : null
}
function parseSource(code) {
  if (parseCache.has(code)) return parseCache.get(code)
  const result = { ast: null, comments: [], error: '', sourceType: null }
  if (Buffer.byteLength(code, 'utf8') > MAX_SOURCE_BYTES) result.error = 'Source exceeds static parser size limit'
  else for (const sourceType of ['module', 'script']) {
    const comments = []
    try {
      result.ast = parse(code, { ecmaVersion: 'latest', sourceType, allowHashBang: true, onComment: comments })
      result.comments = comments
      result.sourceType = sourceType
      result.error = ''
      break
    } catch (error) { result.error = error.message }
  }
  if (parseCache.size >= 8) parseCache.delete(parseCache.keys().next().value)
  parseCache.set(code, result)
  return result
}
function hintFor(file, checkSkillDirs = false) {
  const parts = String(file || '').replaceAll('\\', '/').toLowerCase().split('/')
  const base = (parts.pop() || '').replace(/\.js$/i, '')
  if (aliases.has(base)) return aliases.get(base)
  if (translationName.test(base)) return 'translate'
  if (auxiliary.has(base)) return null
  if (checkSkillDirs && ['skill', 'skills'].includes(parts.at(-1))) return 'skill'
  for (let i = 0; i < parts.length; i++) if (kinds.has(parts[i])) return parts[i]
  return null
}
function patternNames(node, out = []) {
  if (!node) return out
  if (node.type === 'Identifier') out.push(node.name)
  else if (node.type === 'RestElement') patternNames(node.argument, out)
  else if (node.type === 'AssignmentPattern') patternNames(node.left, out)
  else if (node.type === 'ArrayPattern') node.elements.forEach(n => patternNames(n, out))
  else if (node.type === 'ObjectPattern') node.properties.forEach(p => patternNames(p.type === 'RestElement' ? p.argument : p.value, out))
  return out
}
function moduleModel(code, file) {
  const parsed = parseSource(code)
  let scopeSequence = 0
  const root = { id: scopeSequence++, parent: null, functionScope: null, bindings: new Map(), controlled: false, fn: null }
  root.functionScope = root
  const model = { code, file, ...parsed, root, nodeScopes: new WeakMap(), parents: new WeakMap(), objects: new Map(), calls: [], imports: [], exports: [], assignments: [], propertyMutations: [], topDeclarations: [] }
  if (!parsed.ast) return model
  const mutations = []
  function bind(scope, name, node, imported = null) {
    if (scope.bindings.has(name)) scope.bindings.set(name, { node: null, scope, mutated: true })
    else scope.bindings.set(name, { node, scope, imported, mutated: false })
  }
  function walk(node, scope, parent = null) {
    if (!node || typeof node !== 'object') return
    if (parent) model.parents.set(node, parent)
    model.nodeScopes.set(node, scope)
    if (/^(?:FunctionExpression|FunctionDeclaration|ArrowFunctionExpression)$/.test(node.type)) {
      if (node.type === 'FunctionDeclaration' && node.id) bind(scope, node.id.name, node)
      const inner = { id: scopeSequence++, parent: scope, bindings: new Map(), controlled: false, fn: node }
      inner.functionScope = inner
      if (node.id) bind(inner, node.id.name, null)
      for (const param of node.params) for (const name of patternNames(param)) bind(inner, name, null)
      for (const param of node.params) walk(param, inner, node)
      walk(node.body, inner, node)
      return
    }
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      if (node.type === 'ClassDeclaration' && node.id) bind(scope, node.id.name, null)
      const inner = { id: scopeSequence++, parent: scope, bindings: new Map(), functionScope: scope.functionScope, controlled: true, fn: scope.fn }
      if (node.id) bind(inner, node.id.name, null)
      walk(node.superClass, scope, node); walk(node.body, inner, node)
      return
    }
    if (['BlockStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'SwitchStatement', 'CatchClause', 'StaticBlock', 'WithStatement'].includes(node.type)) {
      scope = { id: scopeSequence++, parent: scope, bindings: new Map(), functionScope: scope.functionScope, controlled: true, fn: scope.fn }
      model.nodeScopes.set(node, scope)
      if (node.type === 'CatchClause') for (const name of patternNames(node.param)) bind(scope, name, null)
    }
    if (node.type === 'VariableDeclaration') {
      for (const decl of node.declarations) {
        const at = node.kind === 'var' ? scope.functionScope : scope
        for (const name of patternNames(decl.id)) {
          const prior = at.bindings.get(name)
          bind(at, name, decl.id.type === 'Identifier' ? decl.init : null)
          if (node.kind === 'var' && prior && !prior.mutated && decl.id.type === 'Identifier' &&
              decl.init?.type === 'ObjectExpression' && parent?.type === 'BlockStatement' &&
              at.fn?.params.some(p => p.type === 'Identifier' && p.name === name)) {
            Object.assign(at.bindings.get(name), {paramObject: decl.init, blockEnd: parent.end})
          }
        }
      }
    }
    if (node.type === 'ImportDeclaration') {
      for (const spec of node.specifiers) {
        const imported = spec.type === 'ImportDefaultSpecifier' ? 'default' : spec.type === 'ImportNamespaceSpecifier' ? '*' : spec.imported.name || spec.imported.value
        const data = { source: node.source.value, imported, local: spec.local.name }
        model.imports.push(data); bind(scope, spec.local.name, null, data)
      }
    }
    if (node.type === 'ExportDefaultDeclaration') model.exports.push({ name: 'default', node: node.declaration })
    if (node.type === 'ExportNamedDeclaration') {
      for (const spec of node.specifiers || []) model.exports.push({ name: spec.exported.name || spec.exported.value, node: spec.local, source: node.source?.value })
      if (node.declaration?.type === 'VariableDeclaration') for (const decl of node.declaration.declarations) {
        if (decl.id.type === 'Identifier') model.exports.push({ name: decl.id.name, node: decl.id })
      }
      if (node.declaration?.type === 'FunctionDeclaration' && node.declaration.id) model.exports.push({ name: node.declaration.id.name, node: node.declaration })
    }
    if (node.type === 'ObjectExpression') model.objects.set(node.start, node)
    if (node.type === 'CallExpression') model.calls.push({ node, scope })
    if (node.type === 'AssignmentExpression') {
      model.assignments.push(node)
      if (node.left.type === 'Identifier') mutations.push({ name: node.left.name, scope, node })
    }
    if (node.type === 'UpdateExpression' && node.argument.type === 'Identifier') mutations.push({ name: node.argument.name, scope, node })
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') model.propertyMutations.push({ target: node.left.object, node })
    if ((node.type === 'UpdateExpression' || node.type === 'UnaryExpression' && node.operator === 'delete') && node.argument.type === 'MemberExpression') model.propertyMutations.push({ target: node.argument.object, node })
    for (const [key, value] of Object.entries(node)) {
      if (key === 'id' && /Declaration$/.test(node.type)) continue
      if (Array.isArray(value)) value.forEach(child => { if (child?.type) walk(child, scope, node) })
      else if (value?.type) walk(value, scope, node)
    }
  }
  walk(parsed.ast, root)
  for (const item of mutations) {
    let at = item.scope
    while (at && !at.bindings.has(item.name)) at = at.parent
    if (at) {
      const binding = at.bindings.get(item.name)
      binding.mutated = true
      if (!binding.mutationNodes) binding.mutationNodes = []
      binding.mutationNodes.push(item.node)
    }
  }
  for (const statement of parsed.ast.body) {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type === 'VariableDeclaration') for (const d of node.declarations) if (d.id.type === 'Identifier') model.topDeclarations.push(d)
  }
  return model
}

/** Static module graph over caller-supplied sources. No filesystem or extension execution. */
export function sourceModel(code, options = {}) {
  const file = String(options.file || '').replaceAll('\\', '/')
  const supplied = options.modules instanceof Map ? options.modules : new Map(Object.entries(options.modules || {}))
  const sources = new Map(supplied)
  sources.set(file, code)
  const models = new Map()
  const sections = new Map()
  const tables = []
  const displayNames = new Map()
  const modeTitles = new Map()
  const characterText = new Map()
  const characterLabelTables = new Set()
  const registrations = []
  const cardPackages = []
  const seenCardPackages = new Set()
  let snapshotBudget = 50000
  let cardCheckIncomplete = false
  const unresolved = []
  const physical = new Set(), visitedTables = new Set(), activeTables = new Set(), activeGroups = new Set(), visitedDescriptors = new Set(), registered = new Set()
  const allowedFunctions = new Set()
  const engineFactories = new Set()
  const entryRoots = []
  const derivedProperties = new Set()
  const addIssue = (m, reason, kind) => {
    if (!unresolved.some(x => x.file === m.file && x.reason === reason && x.kind === kind)) unresolved.push({ file: m.file, reason, ...(kind ? { kind } : {}) })
  }
  const getModel = name => {
    if (!models.has(name)) models.set(name, moduleModel(sources.get(name), name))
    return models.get(name)
  }
  const main = getModel(file)
  function importedModel(m, source) {
    if (typeof source !== 'string' || !source.startsWith('.')) return null
    const target = posix.normalize(posix.join(posix.dirname(m.file), source))
    if (target.startsWith('../') || target.startsWith('/') || !sources.has(target)) return null
    return getModel(target)
  }
  function exportRef(m, name, trail) {
    const token = 'export:' + m.file + ':' + name
    if (trail.has(token) || trail.size > MAX_DEPTH) { if (options.cardChecks) cardCheckIncomplete = true; addIssue(m, 'Cyclic or deep export reference'); return null }
    trail = new Set(trail).add(token)
    const ex = m.exports.filter(e => e.name === name)
    if (ex.length !== 1) return null
    if (ex[0].source) {
      const target = importedModel(m, ex[0].source)
      return target ? exportRef(target, ex[0].node.name || ex[0].node.value, trail) : null
    }
    const node = ex[0].node
    return resolve(node.type === 'FunctionDeclaration' && node.id ? node.id : node, m, trail)
  }
  // 仅在全包读取时推导表的来源，单文件写入与卡牌校验仍使用原有边界。
  function inferredBinding(binding, node, m) {
    if (!options.allModules || options.cardChecks) return null
    // 加载函数有时把同名参数重新声明为 var。只认同一块中初始化后的引用。
    const init = binding.paramObject
    if (init && !binding.mutationNodes && node.start >= init.end && node.end <= binding.blockEnd) return init
    // 有些旧包在技能回调中把外层 const 表名当作临时变量使用。
    // 该赋值不可能重绑定常量，读取声明不代表回调执行成功。
    if (binding.scope !== m.root || binding.node?.type !== 'ObjectExpression' || !binding.mutationNodes?.length) return null
    const declaration = m.parents.get(m.parents.get(binding.node))
    return declaration?.kind === 'const' && binding.mutationNodes.every(n => m.nodeScopes.get(n)?.fn) ? binding.node : null
  }
  function resolve(node, m, trail = new Set()) {
    if (trail.size > MAX_DEPTH) { if (options.cardChecks) cardCheckIncomplete = true; return null }
    if (!node) return null
    if (node.type !== 'Identifier') return { node, m }
    let scope = m.nodeScopes.get(node) || m.root
    while (scope && !scope.bindings.has(node.name)) scope = scope.parent
    const token = m.file + ':' + scope?.id + ':' + node.name
    if (!scope) return null
    if (trail.has(token)) { if (options.cardChecks) cardCheckIncomplete = true; return null }
    const binding = scope.bindings.get(node.name)
    if (binding.mutated) {
      const init = inferredBinding(binding, node, m)
      return init ? { node: init, m } : null
    }
    const next = new Set(trail).add(token)
    if (binding.imported) {
      const target = importedModel(m, binding.imported.source)
      return target ? exportRef(target, binding.imported.imported, next) : null
    }
    return resolve(binding.node, m, next)
  }
  function valueOf(node, m) {
    const ref = resolve(node, m)
    return ref?.node.type === 'Literal' ? ref.node.value : null
  }
  function bindingOf(node, m) {
    if (node?.type !== 'Identifier') return
    let scope = m.nodeScopes.get(node) || m.root
    while (scope && !scope.bindings.has(node.name)) scope = scope.parent
    return scope?.bindings.get(node.name)
  }
  function namespaceExport(node, m, key) {
    if (typeof key !== 'string') return null
    const binding = bindingOf(node.object, m)
    if (binding?.mutated || binding?.imported?.imported !== '*') return null
    const target = importedModel(m, binding.imported.source)
    return target && exportRef(target, key, new Set())
  }
  // Nested expressions in an imported field belong to its defining module.
  function projectField(m) {
    return (node, read) => {
      let ref = resolve(node, m)
      if (!read) return ref?.node
      if (ref?.node.type === 'MemberExpression') {
        const member = ref.node
        const key = member.computed ? valueOf(member.property, ref.m) : member.property.name
        ref = namespaceExport(member, ref.m, key)
      }
      if (ref) return read(ref.node, projectField(ref.m))
    }
  }
  function primitive(node, m) {
    const ref = resolve(node, m)
    if (!ref) return { known: false }
    if (ref.node.type === 'Literal' && !ref.node.regex && typeof ref.node.value !== 'bigint') return { known: true, value: ref.node.value }
    if (ref.node.type === 'UnaryExpression' && ref.node.operator === '!') {
      const argument = primitive(ref.node.argument, ref.m)
      if (argument.known) return { known: true, value: !argument.value }
    }
    return { known: false }
  }
  function registrationFlow(m, call) {
    let child = call, conditional = false
    for (let parent = m.parents.get(child); parent; child = parent, parent = m.parents.get(child)) {
      if (/^(?:FunctionExpression|FunctionDeclaration|ArrowFunctionExpression)$/.test(parent.type)) break
      if (parent.type === 'IfStatement' || parent.type === 'ConditionalExpression') {
        if (child === parent.test) continue
        const test = primitive(parent.test, m), positive = child === parent.consequent
        if (test.known && !!test.value !== positive) return { reachable: false, conditional: false }
        if (!test.known) conditional = true
      } else if (parent.type === 'LogicalExpression' && child === parent.right) {
        const test = primitive(parent.left, m)
        if (!test.known) conditional = true
        else if (parent.operator === '&&' && !test.value || parent.operator === '||' && test.value || parent.operator === '??' && test.value != null) return { reachable: false, conditional: false }
      } else if (['ForStatement', 'WhileStatement'].includes(parent.type) && child === parent.body) {
        const test = parent.test ? primitive(parent.test, m) : { known: true, value: true }
        if (test.known && !test.value) return { reachable: false, conditional: false }
        if (!test.known) conditional = true
      } else if (['ForInStatement', 'ForOfStatement', 'SwitchCase', 'CatchClause'].includes(parent.type)) conditional = true
    }
    return { reachable: true, conditional }
  }
  function hostBinding(m, scope, name, allowEnginePath = false) {
    let at = scope
    while (at && !at.bindings.has(name)) at = at.parent
    if (!at) return true
    const binding = at.bindings.get(name)
    if (binding.mutated) return false
    if (binding.imported) {
      const {source, imported} = binding.imported
      return imported === name && (source === 'noname' || allowEnginePath && source.startsWith('.') &&
        posix.join(posix.dirname(m.file), source) === (options.engineFile ?? '../../noname.js'))
    }
    const param = at.fn?.params?.[name === 'game' ? 1 : 0]
    return binding.node == null && param?.type === 'Identifier' && param.name === name
      && engineFactories.has(m.file + ':' + at.fn.start)
  }
  function directMethod(member, m) {
    if (member.type !== 'MemberExpression' || member.computed || member.object.type !== 'Identifier') return
    const ref = resolve(member.object, m)
    if (ref?.node.type !== 'ObjectExpression') return
    const props = ref.node.properties.filter(p => p.computed || p.type === 'SpreadElement' || (p.key.name ?? p.key.value) === member.property.name)
    if (props.length !== 1 || fieldOf(props[0]) !== member.property.name || props[0].value.type !== 'FunctionExpression') return
    return {m:ref.m, node:props[0].value}
  }
  // 同名工具方法只有原样转发参数到引擎，才能用调用处的名称和颜色。
  function forwardsGroup(call, m) {
    const method = directMethod(call.callee, m)
    const first = method?.node.body.body[0]?.expression
    if (first?.type !== 'CallExpression' || members(first.callee)?.join('.') !== 'game.addGroup' ||
        !hostBinding(method.m, method.m.nodeScopes.get(first), 'game', true)) return false
    const {params} = method.node
    return first.arguments.length === params.length && params.length >= 3 && call.arguments.length <= params.length &&
      params.every((p,i) => p.type === 'Identifier' && first.arguments[i].type === 'Identifier' && first.arguments[i].name === p.name)
  }
  function legacyGroups(m, fn) {
    // 旧式注册要在同一函数中同时找到势力 ID 和它的译名。
    const values = new Map(), groups = new Set()
    for (const statement of fn.body.body || []) {
      const expr = statement.expression
      if (statement.type !== 'ExpressionStatement' || !hostBinding(m, m.nodeScopes.get(expr), 'lib', true)) continue
      if (expr.type === 'CallExpression' && members(expr.callee)?.join('.') === 'lib.group.add') {
        const id = valueOf(expr.arguments[0], m)
        if (isEntryId(id)) groups.add(id)
      } else if (expr.type === 'AssignmentExpression' && expr.operator === '=') {
        const path = members(expr.left)
        if (path?.length === 3 && path[0] === 'lib' && path[1] === 'translate') values.set(path[2],expr.right)
      }
    }
    for (const id of groups) if (values.has(id)) options.projectGroup(id,values.get(id),values.get(id+'2'),null,projectField(m))
  }
  function readProjectGroup(call, m) {
    const [key, short, full, config] = call.arguments
    const id = valueOf(key, m)
    if (isEntryId(id)) {
      options.projectGroup(id, short, full, config, projectField(m))
      return
    }
    // A table can supply labels only if addGroup uses that table and the same loop key.
    const binding = bindingOf(key, m)
    if (!binding || binding.mutated) return
    let loop = m.parents.get(call)
    while (loop && (loop.type !== 'ForInStatement' || m.nodeScopes.get(loop) !== binding.scope)) loop = m.parents.get(loop)
    if (loop?.left.declarations?.[0]?.id.name !== key.name) return
    const table = resolve(loop.right, m)
    if (table?.node.type !== 'ObjectExpression') return
    function column(arg) {
      const ref = resolve(arg, m)
      if (ref?.m !== m || ref.node.type !== 'MemberExpression') return
      const row = resolve(ref.node.object, m)
      if (row?.m !== m || row.node.type !== 'MemberExpression' || !row.node.computed ||
          bindingOf(row.node.property, m) !== binding) return
      const source = resolve(row.node.object, m)
      if (source?.m !== table.m || source.node !== table.node) return
      return ref.node.computed ? valueOf(ref.node.property, m) : ref.node.property.name
    }
    const shortKey = column(short), fullKey = column(full)
    if (!shortKey && !fullKey) return
    for (const prop of table.node.properties) {
      if (prop.type !== 'Property' || prop.kind !== 'init') continue
      const name = prop.computed ? valueOf(prop.key, table.m) : keyOf(prop)
      const row = resolve(prop.value, table.m)
      if (!isEntryId(name) || row?.node.type !== 'ObjectExpression') continue
      const cell = key => {
        if (!key) return
        for (let i = row.node.properties.length - 1; i >= 0; i--) {
          const p = row.node.properties[i]
          if (p.computed || p.type === 'SpreadElement') return
          if (keyOf(p) === key) return p.value
        }
      }
      options.projectGroup(name, cell(shortKey), cell(fullKey), row.node, projectField(row.m))
    }
  }
  function characterConstructor(node, m) {
    if (node.type !== 'NewExpression' || node.arguments.length !== 1 || !['ObjectExpression', 'ArrayExpression'].includes(node.arguments[0]?.type)) return false
    const provenance = (callee, at, trail = new Set()) => {
      if (!callee || trail.size > MAX_DEPTH) return false
      if (callee.type === 'Identifier') {
        let scope = at.nodeScopes.get(callee) || at.root
        while (scope && !scope.bindings.has(callee.name)) scope = scope.parent
        const key = at.file + ':' + scope?.id + ':' + callee.name
        if (!scope || trail.has(key)) return false
        const binding = scope.bindings.get(callee.name)
        if (binding.mutated) return false
        if (binding.imported) {
          const imported = binding.imported
          const target = imported.source.startsWith('.') ? posix.normalize(posix.join(posix.dirname(at.file), imported.source)) : imported.source
          const engineDir = posix.dirname(options.engineFile || 'noname.js')
          return imported.imported === 'Character' && ['noname', posix.join(engineDir, 'noname/library/element/index.js')].includes(target)
        }
        return provenance(binding.node, at, new Set(trail).add(key))
      }
      const chain = members(callee)
      if (!chain || chain.length !== 3 || chain[1] !== 'element' || chain[2] !== 'Character') return false
      let scope = at.nodeScopes.get(callee) || at.root
      while (scope && !scope.bindings.has(chain[0])) scope = scope.parent
      const binding = scope?.bindings.get(chain[0])
      return !binding?.mutated && binding?.imported?.source === 'noname' && binding.imported.imported === 'lib'
    }
    return provenance(node.callee, m)
  }
  function propertyData(prop, m, name = keyOf(prop)) {
    if (name == null) return null
    let value = prop.value
    if (characterConstructor(value, m)) value = value.arguments[0]
    let skills = value.type === 'ObjectExpression' ? value.properties.find(p => keyOf(p) === 'skills')?.value
      : value.type === 'ArrayExpression' ? value.elements[3] : null
    const hasSkills = !!skills
    const resolvedSkills = skills && resolve(skills, m)
    skills = resolvedSkills?.node
    const skillIds = skills?.type === 'ArrayExpression' ? skills.elements.map(n => valueOf(n, resolvedSkills.m)).filter(isEntryId) : []
    const skillsDynamic = hasSkills && (!skills || skills.type !== 'ArrayExpression' || skillIds.length !== skills.elements.length)
    return { name, start: prop.start, end: prop.end - 1, valueType: prop.value.type, skillIds, skillsDynamic,
      ...(prop.value.type === 'Literal' && typeof prop.value.value === 'string' ? { literalValue: prop.value.value } : {}),
      ...(prop.value.type === 'NewExpression' ? { readOnly: true, characterConstructor: characterConstructor(prop.value, m) } : {}) }
  }
  function contentShape(prop, m, kind, inferred = false) {
    if (!keyOf(prop)) return false
    const value = prop.value
    if (kind === 'translate') return value.type !== 'ObjectExpression' && value.type !== 'FunctionExpression' && value.type !== 'ArrowFunctionExpression'
    if (kind === 'character' && characterConstructor(value, m)) return true
    if (kind === 'skill') return value.type === 'ObjectExpression'
    if (value.type === 'ObjectExpression') {
      if (!inferred || kind !== 'character' || !value.properties.length) return true
      return value.properties.some(p => ['sex', 'group', 'hp', 'skills'].includes(keyOf(p)))
    }
    if (value.type !== 'ArrayExpression') return false
    return !inferred || kind !== 'character' || value.elements.length >= 4 && value.elements[3]?.type === 'ArrayExpression'
  }
  function intrinsic(m, node, name) {
    let scope = m.nodeScopes.get(node) || m.root
    while (scope) {
      if (scope.bindings.has(name)) return false
      scope = scope.parent
    }
    return !m.assignments.some(assignment => {
      const chain = members(assignment.left)
      return chain?.[0] === name || assignment.left.type === 'Identifier' && assignment.left.name === name
    })
  }
  function staticObjects(node, m, trail = new Set()) {
    const ref = resolve(node, m)
    if (!ref || trail.size > MAX_DEPTH) return null
    node = ref.node; m = ref.m
    if (node.type === 'ObjectExpression') return [ref]
    const token = m.file + ':' + node.start
    if (trail.has(token)) return null
    // 分文件入口常从汇总模块读取 data.skill 等表。只在冲突检查中追踪明确的静态导出。
    if (options.skillDefinition && node.type === 'MemberExpression' && bindingOf(node.object, m)?.imported) {
      const key = node.computed ? valueOf(node.property, m) : node.property.name
      if (!isEntryId(key)) return null
      const next = new Set(trail).add(token)
      const exported = namespaceExport(node, m, key)
      if (exported) return staticObjects(exported.node, exported.m, next)
      const base = resolve(node.object, m)
      if (base?.node.type !== 'ObjectExpression' || base.node.properties.some(p => !keyOf(p))) return null
      const fields = base.node.properties.filter(p => keyOf(p) === key)
      return fields.length === 1 ? staticObjects(fields[0].value, base.m, next) : null
    }
    if (node.type !== 'CallExpression' || !intrinsic(m, node, 'Object')) return null
    const next = new Set(trail).add(token), chain = members(node.callee)?.join('.')
    if (chain === 'Object.freeze' && node.arguments.length === 1) return staticObjects(node.arguments[0], m, next)
    if (chain === 'Object.defineProperty' && node.arguments.length === 3 && intrinsic(m, node, 'Symbol')
      && members(node.arguments[1])?.join('.') === 'Symbol.toStringTag') {
      const meta = node.arguments[2]
      if (meta.type === 'ObjectExpression' && meta.properties.length === 1 && keyOf(meta.properties[0]) === 'value'
        && meta.properties[0].value.type === 'Literal' && meta.properties[0].value.value === 'Module') return staticObjects(node.arguments[0], m, next)
      return null
    }
    if (chain !== 'Object.assign' || !node.arguments.length) return null
    const result = []
    for (const arg of node.arguments) {
      const objects = arg.type === 'SpreadElement' ? mappedModuleObjects(arg.argument, m, next) : staticObjects(arg, m, next)
      if (!objects) return null
      result.push(...objects)
      if (result.length > 512) return null
    }
    return result
  }
  function mappedModuleObjects(node, m, trail) {
    const ref = resolve(node, m)
    if (!ref || ref.node.type !== 'CallExpression') return null
    node = ref.node; m = ref.m
    const map = node.callee, callback = node.arguments[0]
    if (map.type !== 'MemberExpression' || map.computed || map.property.name !== 'map' || node.arguments.length !== 1
      || callback?.type !== 'ArrowFunctionExpression' || callback.async || callback.params.length !== 1 || callback.params[0].type !== 'Identifier') return null
    const selected = members(callback.body)
    if (selected?.length !== 2 || selected[0] !== callback.params[0].name || selected[1] !== 'default') return null
    const values = resolve(map.object, m)
    if (values?.node.type !== 'CallExpression' || members(values.node.callee)?.join('.') !== 'Object.values'
      || values.node.arguments.length !== 1 || !intrinsic(values.m, values.node, 'Object')) return null
    const containers = staticObjects(values.node.arguments[0], values.m, trail)
    if (!containers) return null
    const modules = new Map()
    for (const container of containers) for (const prop of container.node.properties) {
      if (prop.type !== 'Property' || prop.computed || prop.method || prop.kind !== 'init') return null
      const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value
      if (typeof key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(key)) return null
      modules.set(key, { node: prop.value, m: container.m })
    }
    const result = []
    for (const module of modules.values()) {
      const namespaces = staticObjects(module.node, module.m, trail)
      if (namespaces?.length !== 1) return null
      const namespace = namespaces[0], props = namespace.node.properties
      if (props.some(p => p.type !== 'Property' || p.computed || p.method || p.kind !== 'init')) return null
      const defaults = props.filter(p => fieldOf(p) === 'default')
      if (defaults.length !== 1) return null
      const objects = staticObjects(defaults[0].value, namespace.m, trail)
      if (!objects) return null
      result.push(...objects)
      if (result.length > 512) return null
    }
    return result
  }
  // Opt-in advisory projection. It uses the same lexical/import graph as the editor,
  // but retains unknown values instead of treating unresolved data as absent.
  const nodeSignature = node => JSON.stringify(node, (key, value) => ['start', 'end', 'raw'].includes(key) ? undefined : typeof value === 'bigint' ? String(value) : value)
  const packageProjection = { card: { card: true, translate: true }, character: { translate: true }, skill: { translate: true } }
  // Unknown expressions need dependency-aware change keys, not only their own
  // AST (e.g. d.image=art and makeCard(art)). Hash incrementally under the same
  // bounded advisory budget; never evaluate a binding or call.
  const fingerprints = new WeakMap()
  function exportFingerprint(m, name, trail) {
    const token = `fingerprint-export:${m.file}:${name}`
    if (--snapshotBudget < 0 || trail.size > MAX_DEPTH || trail.has(token)) { cardCheckIncomplete = true; return 'limit-or-cycle' }
    const next = new Set(trail).add(token), exports = m.exports.filter(entry => entry.name === name)
    if (exports.length !== 1) return 'unresolved-export:' + name
    const entry = exports[0]
    if (!entry.source) return fingerprint(entry.node, m, next)
    const target = importedModel(m, entry.source)
    return target ? exportFingerprint(target, entry.node.name || entry.node.value, next) : 'unresolved-source:' + entry.source
  }
  function fingerprint(node, m, trail = new Set()) {
    if (!node) return 'absent'
    if (--snapshotBudget < 0 || trail.size > MAX_DEPTH) { cardCheckIncomplete = true; return 'limit' }
    const token = `${m.file}:${node.type}:${node.start}:${node.end}`
    if (trail.has(token)) {
      if (trail.has('mutation-backref:' + token)) return 'mutation-backref'
      cardCheckIncomplete = true
      return 'cycle'
    }
    // parseSource intentionally reuses ASTs for identical text in different
    // files; relative import dependencies still belong to their own model.
    if (!fingerprints.has(m)) fingerprints.set(m, new WeakMap())
    const cache = fingerprints.get(m)
    if (cache.has(node)) return cache.get(node)
    const next = new Set(trail).add(token), hash = createHash('sha256')
    for (const [key, value] of Object.entries(node)) {
      if (['start', 'end', 'raw'].includes(key)) continue
      hash.update(key)
      // Noncomputed member/property names are labels, not lexical references.
      const label = key === 'key' && ['Property', 'MethodDefinition'].includes(node.type) && !node.computed
        || key === 'property' && node.type === 'MemberExpression' && !node.computed
      if (value?.type) hash.update(label ? nodeSignature(value) : fingerprint(value, m, next))
      else if (Array.isArray(value)) for (const child of value) hash.update(child?.type ? fingerprint(child, m, next) : JSON.stringify(child) || 'null')
      else hash.update(typeof value === 'bigint' ? String(value) : JSON.stringify(value) || 'null')
    }
    if (node.type === 'Identifier') {
      let scope = m.nodeScopes.get(node) || m.root
      while (scope && !scope.bindings.has(node.name)) scope = scope.parent
      const binding = scope?.bindings.get(node.name)
      if (binding?.imported) {
        const target = importedModel(m, binding.imported.source)
        hash.update(target && binding.imported.imported !== '*' ? exportFingerprint(target, binding.imported.imported, next) : JSON.stringify(binding.imported))
      } else if (binding?.node) hash.update(fingerprint(binding.node, m, next))
      if (binding?.mutated) {
        hash.update('mutated')
        for (const mutation of binding.mutationNodes || []) {
          hash.update(mutation.operator)
          hash.update(mutation.right ? fingerprint(mutation.right, m, next) : nodeSignature(mutation))
        }
      }
    }
    if (node.type === 'MemberExpression' && node.object.type === 'Identifier') {
      let scope = m.nodeScopes.get(node.object) || m.root
      while (scope && !scope.bindings.has(node.object.name)) scope = scope.parent
      const binding = scope?.bindings.get(node.object.name)
      if (binding?.imported?.imported === '*') {
        const target = importedModel(m, binding.imported.source)
        const key = node.computed ? valueOf(node.property, m) : node.property.name
        if (target && typeof key === 'string') hash.update(exportFingerprint(target, key, next))
        else if (target) for (const entry of target.exports) {
          if (snapshotBudget < 0) { cardCheckIncomplete = true; break }
          hash.update(exportFingerprint(target, entry.name, next))
        }
      }
    }
    if (node.type === 'ObjectExpression') hash.update(objectMutationSignature(node, m, next))
    const result = hash.digest('hex')
    cache.set(node, result)
    return result
  }
  // Resolve member aliases to the actual referenced object. If a dynamic key or
  // spread prevents that, taint every reachable candidate, not just its holder.
  function mutationTargets(node, m, trail = new Set(), descendants = false) {
    if (!node || --snapshotBudget < 0 || trail.size > MAX_DEPTH) { cardCheckIncomplete = true; return [] }
    const ref = resolve(node, m)
    if (!ref) return []
    node = ref.node; m = ref.m
    // Nested reads such as _status.event.player share a start offset with their receiver.
    const token = m.file + ':' + node.start + ':' + node.end
    if (trail.has(token)) { cardCheckIncomplete = true; return [] }
    const next = new Set(trail).add(token)
    if (node.type === 'MemberExpression') {
      const key = node.computed ? valueOf(node.property, m) : node.property.name
      if (node.object.type === 'Identifier' && typeof key === 'string') {
        let scope = m.nodeScopes.get(node.object) || m.root
        while (scope && !scope.bindings.has(node.object.name)) scope = scope.parent
        const binding = scope?.bindings.get(node.object.name)
        if (!binding?.mutated && binding?.imported?.imported === '*') {
          const target = importedModel(m, binding.imported.source), exported = target && exportRef(target, key, new Set())
          if (exported) return mutationTargets(exported.node, exported.m, next, descendants)
        }
      }
      const bases = mutationTargets(node.object, m, next), result = []
      for (const base of bases) {
        let selected = null, uncertain = typeof key !== 'string'
        for (const prop of base.node.properties) {
          if (prop.type === 'SpreadElement' || !fieldOf(prop)) uncertain = true
          if (fieldOf(prop) === key) { selected = prop.value; uncertain = false }
        }
        if (selected && !uncertain) result.push(...mutationTargets(selected, base.m, next, descendants))
        else result.push(...mutationTargets(base.node, base.m, next, true))
      }
      return result
    }
    const objects = staticObjects(node, m)
    if (!objects) return []
    const result = [...objects]
    if (descendants) for (const object of objects) for (const prop of object.node.properties) {
      const child = prop.type === 'SpreadElement' ? prop.argument : prop.value
      if (child) result.push(...mutationTargets(child, object.m, next, true))
    }
    return result
  }
  let mutationIndex = null, mutationModelCount = -1
  function mutationCauseSignature(node, m, trail) {
    if (--snapshotBudget < 0 || trail.size > MAX_DEPTH) { cardCheckIncomplete = true; return 'limit' }
    if (!['AssignmentExpression', 'UpdateExpression', 'UnaryExpression'].includes(node.type)) return fingerprint(node, m, trail)
    // The write target is already identified by the index. Re-expanding its
    // binding would manufacture a cycle for every ordinary d.image=value write.
    const hash = createHash('sha256').update(nodeSignature(node))
    if (node.right) hash.update(fingerprint(node.right, m, trail))
    let target = node.left || node.argument
    while (target?.type === 'MemberExpression') {
      if (target.computed) hash.update(fingerprint(target.property, m, trail))
      target = target.object
    }
    return hash.digest('hex')
  }
  function objectMutationSignature(node, m, trail = new Set()) {
    if (!mutationIndex || mutationModelCount !== models.size) {
      mutationIndex = new Map()
      const record = (target, model, cause, descendants = false) => {
        if (--snapshotBudget < 0) { cardCheckIncomplete = true; return }
        const refs = mutationTargets(target, model, new Set(), descendants)
        if (!refs.length) return
        for (const ref of refs) {
          const key = ref.m.file + ':' + ref.node.start
          if (!mutationIndex.has(key)) mutationIndex.set(key, [])
          mutationIndex.get(key).push({ node: cause, m: model })
        }
      }
      for (const model of models.values()) {
        for (const mutation of model.propertyMutations) record(mutation.target, model, mutation.node)
        for (const { node: call } of model.calls) {
          const chain = members(call.callee)?.join('.')
          const native = intrinsic(model, call, 'Object')
          if (native && ['Object.freeze', 'Object.values'].includes(chain)) continue
          if (native && chain === 'Object.assign') {
            // A fresh inline target has no earlier identity to mutate. Alias
            // targets, including standalone assign calls, are conservatively unknown.
            if (call.arguments[0] && call.arguments[0].type !== 'ObjectExpression') record(call.arguments[0], model, call)
            continue
          }
          if (native && chain === 'Object.defineProperty' && staticObjects(call, model)) continue
          for (const arg of call.arguments) record(arg.type === 'SpreadElement' ? arg.argument : arg, model, call, true)
          if (call.callee.type === 'MemberExpression') record(call.callee.object, model, call, true)
        }
      }
      mutationModelCount = models.size
    }
    // Index construction above only registers causes. Fingerprinting happens
    // afterwards, so object dependencies can include their own writes without
    // depending on source traversal order or recursively rebuilding the index.
    const next = new Set(trail).add(`mutation-backref:${m.file}:${node.type}:${node.start}:${node.end}`)
    return mutationIndex.get(m.file + ':' + node.start)?.map(cause => {
      const token = `${cause.m.file}:${cause.node.type}:${cause.node.start}:${cause.node.end}`
      return trail.has(token) ? 'mutation-backref' : mutationCauseSignature(cause.node, cause.m, next)
    }).join('\n') || ''
  }
  function snapshot(node, m, trail = new Set(), projection = null) {
    if (!node || --snapshotBudget < 0 || trail.size > MAX_DEPTH) {
      cardCheckIncomplete = true
      return { type: 'unknown', signature: 'limit' }
    }
    const ref = resolve(node, m)
    if (!ref) return { type: 'unknown', signature: fingerprint(node, m) }
    node = ref.node; m = ref.m
    const token = m.file + ':' + node.start
    if (trail.has(token)) { cardCheckIncomplete = true; return { type: 'unknown', signature: 'cycle' } }
    const next = new Set(trail).add(token)
    if (node.type === 'Literal' && !node.regex && typeof node.value !== 'bigint') return { type: node.value === null ? 'null' : typeof node.value, value: node.value }
    if (node.type === 'TemplateLiteral' && !node.expressions.length) return { type: 'string', value: node.quasis[0].value.cooked }
    if (node.type === 'MemberExpression') {
      const key = node.computed ? valueOf(node.property, m) : node.property.name
      const exported = namespaceExport(node, m, key)
      if (exported) return snapshot(exported.node, exported.m, next, projection)
      const object = snapshot(node.object, m, next, typeof key === 'string' ? { [key]: projection || true } : null)
      if (typeof key === 'string' && object.type === 'object') return object.properties.find(([name]) => name === key)?.[1] || { type: 'unknown', signature: fingerprint(node, m) }
    }
    const objects = staticObjects(node, m)
    if (objects) {
      const properties = new Map(), unknownSources = []
      let uncertain = false
      const invalidate = signature => {
        uncertain = true
        unknownSources.push(signature)
        for (const [name] of properties) properties.set(name, { type: 'unknown', signature })
      }
      const mutations = []
      for (const object of objects) {
        for (const prop of object.node.properties) {
          const name = fieldOf(prop)
          if (projection && name && !Object.hasOwn(projection, name)) continue
          if (--snapshotBudget < 0) { cardCheckIncomplete = true; invalidate('limit'); break }
          if (prop.type === 'SpreadElement') {
            const spread = snapshot(prop.argument, object.m, next, projection)
            if (spread.type !== 'object') { invalidate(spread.signature || 'dynamic-spread'); continue }
            if (spread.uncertain) invalidate(JSON.stringify(spread.unknownSources || spread))
            for (const [key, value] of spread.properties) properties.set(key, value)
            continue
          }
          if (!name) { invalidate(fingerprint(prop, object.m)); continue }
          properties.set(name, snapshot(prop.value, object.m, next, projection?.[name] === true ? null : projection?.[name] || null))
        }
        const signature = objectMutationSignature(object.node, object.m)
        if (signature) { mutations.push(signature); invalidate(signature) }
      }
      return { type: 'object', properties: [...properties], uncertain, ...(unknownSources.length ? { unknownSources } : {}), ...(mutations.length ? { mutations } : {}) }
    }
    // Function bodies are never evaluated, but lexical dependencies participate
    // in unknown call/function keys so dependency-only edits are not lost.
    return { type: 'unknown', signature: fingerprint(node, m) }
  }
  function collectCardDescriptor(node, m, registration = null, binding = null, trail = new Set()) {
    if (!options.cardChecks) return
    if (!node || --snapshotBudget < 0 || trail.size > MAX_DEPTH) { cardCheckIncomplete = true; return }
    const original = node, origin = m, ref = resolve(node, m)
    if (!ref) {
      // Even a deep/cyclic descriptor must be visible as unresolved evidence.
      cardPackages.push({ file: m.file, data: { type: 'unknown', signature: fingerprint(node, m) }, identity: typeof registration === 'string' ? registration : null, identityEvidence: { registration, name: null, binding, source: null, uncertain: true } })
      return
    }
    node = ref.node; m = ref.m
    const token = m.file + ':' + node.start
    if (trail.has(token)) { cardCheckIncomplete = true; return }
    const next = new Set(trail).add(token)
    if (/^(?:FunctionExpression|FunctionDeclaration|ArrowFunctionExpression)$/.test(node.type)) {
      if (node.body.type === 'ObjectExpression') collectCardDescriptor(node.body, m, registration, binding, next)
      else {
        const visit = n => {
          if (!n || --snapshotBudget < 0) { cardCheckIncomplete = true; return }
          if (n.type === 'ReturnStatement') { collectCardDescriptor(n.argument, m, registration, binding, next); return }
          if (/Function/.test(n.type || '')) return
          for (const value of Object.values(n)) {
            if (Array.isArray(value)) value.forEach(child => { if (child?.type) visit(child) })
            else if (value?.type) visit(value)
          }
        }
        visit(node.body)
      }
      return
    }
    if (seenCardPackages.has(token)) return
    seenCardPackages.add(token)
    // Snapshot the effective descriptor first. Traversing spreads independently
    // collects dead packages and ignores last-property-wins semantics.
    const descriptor = snapshot(node, m, new Set(), { name: true, package: packageProjection })
    const entry = key => descriptor.type === 'object' ? descriptor.properties.find(([name]) => name === key)?.[1] : null
    const name = entry('name'), data = entry('package')
    if (descriptor.type !== 'object' && descriptor.type !== 'unknown') return
    if (!data && descriptor.type === 'object' && !descriptor.uncertain) return
    let local = original.type === 'Identifier' ? original.name : null
    if (!local) for (const [name, bound] of origin.root.bindings) if (bound.node === original && !bound.mutated) { local = name; break }
    const staticName = name?.type === 'string' ? name.value : null
    const identity = typeof registration === 'string' ? registration
      : registration?.type === 'import' && staticName ? `import:${registration.file}:${registration.kind}:name:${staticName}`
      : registration?.type === 'addMode' && registration.id ? `addMode:${registration.file}:${registration.id}`
      : local && registration ? `${registration.type}:${registration.file}:${registration.kind || ''}:binding:${origin.file}:${local}` : null
    cardPackages.push({ file: m.file, data: data || { type: 'unknown', signature: JSON.stringify(descriptor) }, identity,
      identityEvidence: { registration, name: staticName,
        binding: local ? origin.file + ':' + local : binding,
        source: { file: m.file, start: node.start, end: node.end - 1 },
        uncertain: descriptor.type !== 'object' || descriptor.uncertain || data?.type === 'unknown' } })
  }
  // 只追踪表自身的顶层 for...in，不执行包里的函数或读取用户的游戏配置。
  const portraitTables = new WeakMap()
  function portraitPattern(m, table, id) {
    if (!portraitTables.has(m)) {
      const templates = new Map()
      portraitTables.set(m, templates)
      for (const loop of m.ast.body) {
        if (loop.type !== 'ForInStatement' || loop.body.type !== 'BlockStatement' || loop.left.type !== 'VariableDeclaration') continue
        const key = loop.left.declarations[0].id
        const binding = bindingOf(key, m), source = resolve(loop.right, m)
        if (!binding || binding.mutated || binding.scope !== m.nodeScopes.get(loop) ||
            source?.m !== m || source.node.type !== 'ObjectExpression' || source.node.end > loop.start) continue
        for (const statement of loop.body.body) {
          const expr = statement.expression
          if (statement.type !== 'ExpressionStatement') continue
          let target, image
          if (expr.type === 'AssignmentExpression' && expr.operator === '=' && expr.left.type === 'MemberExpression' &&
              !expr.left.computed && expr.left.property.name === 'img') {
            target = expr.left.object
            image = expr.right
          } else if (expr.type === 'CallExpression' && expr.arguments.length === 1 && expr.callee.type === 'MemberExpression' &&
              !expr.callee.computed && expr.callee.property.name === 'push' && expr.callee.object.type === 'MemberExpression' &&
              !expr.callee.object.computed && expr.callee.object.property.name === 'trashBin') {
            target = expr.callee.object.object
            image = expr.arguments[0]
          }
          if (target?.type !== 'MemberExpression' || !target.computed || bindingOf(target.property, m) !== binding ||
              resolve(target.object, m)?.node !== source.node) continue
          templates.set(source.node, templates.has(source.node) ? null : {binding, image})
        }
      }
    }
    const patterns = portraitTables.get(m)
    if (!patterns.has(table)) return
    const pattern = patterns.get(table)
    if (!pattern) return {}
    const field = (node, read) => {
      if (bindingOf(node, m) === pattern.binding) return read({type:'Literal', value:id}, field)
      const ref = resolve(node, m)
      if (!ref || ref.m !== m || ref.node.end > pattern.image.end) return
      const n = ref.node
      if (n.type === 'MemberExpression') {
        const path = members(n)
        if (path?.length === 3 && path[0] === 'lib' && path[1] === 'config' && hostBinding(m, m.nodeScopes.get(n), 'lib', true)) {
          return read({type:'Literal', value:'*'}, field)
        }
      }
      return read(n, field)
    }
    return {image:pattern.image, field}
  }
  function addDisplayName(id, label) {
    if (id.endsWith('_info') || !label?.trim()) return
    displayNames.set(id, displayNames.has(id) && displayNames.get(id) !== label ? '' : label)
  }
  // skill/ 下既可能是技能表，也可能是单技能模块。后者的字段名不能靠文件名推断为技能 ID。
  function individualSkill(node) {
    if (node?.type !== 'ObjectExpression') return false
    let hasField = false
    for (const prop of node.properties) {
      if (['trigger', 'mod', 'subSkill', 'ai', 'intro', 'chooseButton', 'content', 'filter', 'enable', 'viewAs'].includes(fieldOf(prop))) hasField = true
      else if (prop.value?.type === 'ObjectExpression') return false
    }
    return hasField
  }
  // 冲突检查按实现对象的来源去重。别名、展开和重复导入同一个对象都指向同一处实现。
  function recordSkill(id, node, m, sub = false) {
    const objects = staticObjects(node, m), ref = objects?.[0]
    if (!isEntryId(id) || !ref) {
      addIssue(m, '技能 ID 或实现由运行时生成。', 'skill')
      return
    }
    options.skillDefinition(id, ref.m.file, ref.node.start, ref.node.end)
    // finishSkill 只展开一层 subSkill，局部键要加上各自主技能的 ID。
    if (sub) return
    for (const source of objects) for (const prop of source.node.properties) {
      if (keyOf(prop) !== 'subSkill') continue
      const children = staticObjects(prop.value, source.m)
      if (!children) { addIssue(source.m, '子技能由运行时生成。', 'skill'); continue }
      for (const child of children) for (const entry of child.node.properties) {
        const suffix = entry.computed ? valueOf(entry.key, child.m) : keyOf(entry)
        if (!isEntryId(suffix)) { addIssue(child.m, '子技能 ID 无法静态确认。', 'skill'); continue }
        recordSkill(id + '_' + suffix, entry.value, child.m, true)
      }
    }
  }
  function addTable(node, m, kind, inferred = false, depth = 0, derived = false) {
    if (depth > MAX_DEPTH) { addIssue(m, 'Static table depth limit', kind); return }
    const ref = resolve(node, m)
    if (!ref || ref.node.type !== 'ObjectExpression') {
      const objects = staticObjects(node, m)
      if (objects) for (const object of objects) addTable(object.node, object.m, kind, inferred, depth + 1, true)
      else addIssue(m, 'Unresolved content table', kind)
      return
    }
    if (node.type === 'Identifier' && bindingOf(node, m)?.mutated) derived = true
    node = ref.node; m = ref.m
    const token = m.file + ':' + node.start + ':' + kind
    if (activeTables.has(token)) { addIssue(m, 'Cyclic table spread', kind); return }
    const explicit = node.properties.filter(p => p.type !== 'SpreadElement' && keyOf(p))
    if (kind === 'translate' && !visitedTables.has(token)) {
      for (const prop of explicit) {
        const id = keyOf(prop)
        addDisplayName(id, translationLabel(prop.value))
      }
    }
    const own = explicit.filter(p => contentShape(p, m, kind, inferred))
    const checkingSkills = options.skillDefinition && kind === 'skill'
    if (inferred && !checkingSkills && explicit.length && !own.length && !node.properties.some(p => p.type === 'SpreadElement')) return
    if (derived) {
      for (const prop of node.properties) derivedProperties.add(m.file + ':' + prop.start)
      if (visitedTables.has(token)) for (const table of tables) {
        if (table.file === m.file && table.sectionStart === node.start) table.readOnly = table.indirect = true
      }
    }
    if (visitedTables.has(token)) return
    visitedTables.add(token)
    activeTables.add(token)
    if (!sections.has(kind)) sections.set(kind, new Map())
    sections.get(kind).set(m.file + ':' + node.start, { open: node.start, close: node.end - 1, file: m.file })
    const wrapper = node.properties.some(p => keyOf(p) === kind && (checkingSkills || p.value.type === 'ObjectExpression'))
    const cardText = options.projectEntry && kind === 'card' && !wrapper ? nestedCardText(node) : undefined
    for (const prop of node.properties) {
      if (prop.type === 'SpreadElement') { addTable(prop.argument, m, kind, inferred, depth + 1, derived); continue }
      // 技能表的 [常量] 可静态定位，但原文不是可直接改写的字面键。
      const computed = options.allModules && kind === 'skill' && prop.computed && prop.kind === 'init' &&
        !prop.method && prop.key.type === 'Identifier' && prop.value.type === 'ObjectExpression'
      const id = computed ? valueOf(prop.key, m) : keyOf(prop)
      if (computed && (!isEntryId(id) || kinds.has(id))) {
        if (checkingSkills) addIssue(m, '技能 ID 无法静态确认。', 'skill')
        continue
      }
      if (wrapper && kind === 'character' && (id === 'characterIntro' || id === 'characterTitle')) {
        characterLabelTables.add(prop)
        if (options.projectEntry) characterLabels(prop.value, m, id)
        continue
      }
      if (wrapper && kinds.has(id)) {
        if (derived && kind === 'translate' && id !== 'translate') { addIssue(m, 'Non-translation field in a derived translation table', 'translate'); continue }
        addTable(prop.value, m, id, false, depth + 1, derived); continue
      }
      if (id === kind && prop.value.type === 'ObjectExpression') { addTable(prop.value, m, kind, false, depth + 1, derived); continue }
      if (kinds.has(id) || ['package', 'help', 'config', 'content', 'precontent', 'name', 'author', 'version', 'connect', 'type', 'list', 'editable', 'arenaReady'].includes(id)) continue
      if (checkingSkills && prop.kind === 'init' && !prop.method) {
        recordSkill(prop.computed ? valueOf(prop.key, m) : id, prop.value, m)
      }
      // The project browser may inspect indirect entries without making them writable blocks.
      if (options.projectEntry && kind !== 'translate') {
        const ref = resolve(prop.value, m)
        const value = ref && characterConstructor(ref.node, ref.m) ? ref.node.arguments[0] : ref?.node
        options.projectEntry({ kind, id, file: m.file, start: prop.start, end: prop.end - 1, value, cardText,
          portrait: kind === 'character' && isEntryId(id) ? portraitPattern(m, node, id) : undefined,
          field: projectField(ref?.m || m), source: ref?.m.file || m.file })
      }
      if (!computed && !contentShape(prop, m, kind, inferred)) continue
      const key = m.file + ':' + prop.start + ':' + kind
      if (physical.has(key)) continue
      physical.add(key)
      const data = propertyData(prop, m, id)
      const indirect = !!computed || derived || m.file !== file
      tables.push({ kind, id, file: m.file, start: prop.start, end: prop.end - 1, sectionStart: node.start, sectionEnd: node.end - 1, valueType: prop.value.type,
        readOnly: !!data.readOnly || indirect, indirect, skillIds: data.skillIds, skillsDynamic: data.skillsDynamic,
        ...(kind === 'character' && prop.value.type === 'ArrayExpression' && prop.value.elements[3] &&
          prop.value.elements.slice(0, 4).every(Boolean) ? { characterTuple: true } : {}),
        ...(data.literalValue !== undefined ? { literalValue: data.literalValue }
          : kind === 'translate' && prop.value.type === 'TemplateLiteral' && !prop.value.expressions.length
            ? { literalValue: translationLabel(prop.value) }
            : kind === 'translate' && id.endsWith('_info') ? poptipText(prop.value, m.code, options.catalog && !!options.projectEntry) : {}), text: m.code.slice(prop.start, prop.end) })
    }
    activeTables.delete(token)
  }
  function grouped(node, m, kind) {
    const ref = resolve(node, m)
    if (!ref || ref.node.type !== 'ObjectExpression') { addIssue(m, 'Unresolved grouped content table', kind); return }
    const token = ref.m.file + ':' + ref.node.start + ':' + kind
    if (activeGroups.has(token)) { addIssue(ref.m, 'Cyclic grouped table spread', kind); return }
    activeGroups.add(token)
    for (const p of ref.node.properties) {
      if (p.type === 'SpreadElement') { grouped(p.argument, ref.m, kind); continue }
      if (!keyOf(p) || p.value.type === 'ArrayExpression') continue
      addTable(p.value, ref.m, kind)
    }
    activeGroups.delete(token)
  }
  // 传记与称号是只读资料，不是可写的翻译条目。
  function characterLabels(node, m, name, seen = new Set()) {
    for (const ref of staticObjects(node, m) || []) {
      if (seen.has(ref.node)) continue
      seen.add(ref.node)
      for (const p of ref.node.properties) {
        if (p.type === 'SpreadElement') { characterLabels(p.argument, ref.m, name, seen); continue }
        const id = keyOf(p), text = valueOf(p.value, ref.m)
        if (isEntryId(id) && typeof text === 'string') {
          if (!characterText.has(id)) characterText.set(id, {})
          characterText.get(id)[name] = text
        }
      }
    }
  }
  function descriptor(node, m, depth = 0, required = false) {
    if (depth > MAX_DEPTH) { if (required) addIssue(m, 'Package descriptor depth limit'); return }
    const ref = resolve(node, m)
    if (!ref) { if (required) addIssue(m, 'Unresolved package descriptor'); return }
    node = ref.node; m = ref.m
    if (['FunctionExpression', 'FunctionDeclaration', 'ArrowFunctionExpression'].includes(node.type)) {
      allowedFunctions.add(m.file + ':' + node.start)
      if (node.body.type === 'ObjectExpression') descriptor(node.body, m, depth + 1, required)
      else {
        let returns = 0
        const visit = n => {
          if (!n || typeof n !== 'object') return
          if (n.type === 'ReturnStatement') { returns++; descriptor(n.argument, m, depth + 1, required); return }
          if (/Function/.test(n.type || '')) return
          for (const v of Object.values(n)) {
            if (Array.isArray(v)) v.forEach(x => { if (x?.type) visit(x) })
            else if (v?.type) visit(v)
          }
        }
        visit(node.body)
        if (!returns && required) addIssue(m, 'Package factory has no static return')
      }
      return
    }
    if (node.type !== 'ObjectExpression') { if (required) addIssue(m, 'Package descriptor requires runtime evaluation'); return }
    const token = m.file + ':' + node.start + ':' + required
    if (visitedDescriptors.has(token)) return
    visitedDescriptors.add(token)
    for (const prop of node.properties) {
      const name = fieldOf(prop)
      if (prop.type === 'SpreadElement') { descriptor(prop.argument, m, depth + 1, required); continue }
      if (kinds.has(name)) addTable(prop.value, m, name)
      else if (name === 'package') {
        descriptor(prop.value, m, depth + 1, true)
      }
      else if (options.projectEntry && (name === 'characterIntro' || name === 'characterTitle')) characterLabels(prop.value, m, name)
      else if (name === 'characterPack') grouped(prop.value, m, 'character')
      else if (name === 'cardPack') grouped(prop.value, m, 'card')
      else if (lifecycle.has(name) && /Function/.test(prop.value?.type || '')) allowedFunctions.add(m.file + ':' + prop.value.start)
    }
  }
  function objectDescriptors(node, m) {
    const ref = resolve(node, m)
    if (!ref) return []
    if (ref.node.type === 'ObjectExpression') return [ref]
    const found = []
    if (/Function/.test(ref.node.type)) {
      if (ref.node.body.type === 'ObjectExpression') return [{ node: ref.node.body, m: ref.m }]
      if (options.allModules && !options.cardChecks && ref.node.body.type === 'Identifier') {
        const result = resolve(ref.node.body, ref.m)
        return result?.node.type === 'ObjectExpression' ? [result] : []
      }
      const visit = n => {
        if (!n || typeof n !== 'object') return
        if (n.type === 'ReturnStatement') { const r = resolve(n.argument, ref.m); if (r?.node.type === 'ObjectExpression') found.push(r); return }
        if (/Function/.test(n.type || '')) return
        for (const v of Object.values(n)) {
          if (Array.isArray(v)) v.forEach(x => { if (x?.type) visit(x) })
          else if (v?.type) visit(v)
        }
      }
      visit(ref.node.body)
    }
    return found
  }
  // addMode's menu label belongs to the mode, even if a card or skill shares the ID.
  function recordModeTitle(id, options) {
    if (!id || options?.type !== 'ObjectExpression') return
    if (options.properties.some(p => p.type === 'SpreadElement' || p.computed)) return
    const fields = options.properties.filter(p => p.key.name === 'translate' || p.key.value === 'translate')
    if (fields.length !== 1 || keyOf(fields[0]) !== 'translate') return
    const value = fields[0].value
    if (value.type !== 'Literal' && value.type !== 'TemplateLiteral') return
    const title = translationLabel(value)?.trim()
    if (title) modeTitles.set(id, modeTitles.has(id) && modeTitles.get(id) !== title ? '' : title)
  }
  function register(m, call, kind, idNode, arg, flow = { conditional: false }) {
    const idValue = valueOf(idNode, m)
    const id = isEntryId(idValue) ? idValue : null
    if (options.cardChecks) collectCardDescriptor(arg, m, { type: members(call.callee)?.join('.') === 'game.import' ? 'import' : 'addMode', file: m.file, kind, id })
    const targets = objectDescriptors(arg, m)
    const token = m.file + ':' + call.start
    if (registered.has(token)) return
    registered.add(token)
    if (kind === 'mode' && members(call.callee)?.join('.') === 'game.addMode') recordModeTitle(id, call.arguments[2])
    if (flow.conditional) addIssue(m, 'Registration depends on a runtime condition', kind)
    if (!targets.length) {
      registrations.push({ kind, id, file: m.file, descriptor: null, start: call.start, end: call.end - 1, dynamic: true })
      if (kind === 'mode') addIssue(m, 'Dynamic or unresolved mode registration', kind)
      if (kind === 'character') addIssue(m, '武将包在运行时组装，仅列出可静态定位的定义。', kind)
    } else for (const target of targets) {
      const isImport = members(call.callee)?.join('.') === 'game.import'
      const named = valueOf(target.node.properties.find(p => keyOf(p) === 'name')?.value, target.m)
      const effectiveId = isImport ? (isEntryId(named) ? named : null) : id
      if (kind === 'mode' && !effectiveId) addIssue(m, 'Mode identifier is dynamic', kind)
      registrations.push({ kind, id: effectiveId, file: m.file,
        descriptor: { file: target.m.file, open: target.node.start, close: target.node.end - 1 }, start: call.start, end: call.end - 1, dynamic: !effectiveId || flow.conditional,
        ...(flow.conditional ? { conditional: true } : {}) })
      descriptor(target.node, target.m)
    }
  }
  // for (const k in packs) { const p = packs[k]; game.import('character', () => p) }
  // 只接受循环本身的键和同一张静态包表，不从变量名猜测归属。
  function loopPackages(m, call, scope) {
    if (scope.fn || !hostBinding(m, scope, 'game', true) || !registrationFlow(m, call).reachable) return
    const factory = resolve(call.arguments[1], m)
    if (!factory || factory.m !== m || factory.node.type !== 'ArrowFunctionExpression') return
    const entry = resolve(factory.node.body, m)
    if (!entry || entry.m !== m || entry.node.type !== 'MemberExpression' || !entry.node.computed) return
    const key = bindingOf(entry.node.property, m)
    if (!key || key.mutated) return
    let loop = m.parents.get(call)
    while (loop && (loop.type !== 'ForInStatement' || m.nodeScopes.get(loop) !== key.scope)) loop = m.parents.get(loop)
    if (!loop || loop.left.declarations?.[0]?.id.name !== entry.node.property.name) return
    const collection = resolve(loop.right, m), source = resolve(entry.node.object, m)
    if (collection?.node.type !== 'ObjectExpression' || collection.node !== source?.node || collection.m !== source.m) return
    for (const p of collection.node.properties) {
      if (keyOf(p)) descriptor(p.value, collection.m)
    }
  }

  // 只沿已经确认的表合并模块顶层 Object.assign 的静态来源。
  function readMergedTables() {
    for (const m of models.values()) for (const {node, scope} of m.calls) {
      if (scope !== m.root || m.parents.get(node)?.type !== 'ExpressionStatement' ||
          m.parents.get(m.parents.get(node)) !== m.ast || members(node.callee)?.join('.') !== 'Object.assign' || !intrinsic(m, node, 'Object')) continue
      const [target, ...parts] = node.arguments
      if (target?.type !== 'Identifier') continue
      const dest = resolve(target, m)
      if (dest?.node.type !== 'ObjectExpression' || dest.m !== m || dest.node.end > node.start) continue
      for (const kind of kinds) {
        if (!visitedTables.has(m.file + ':' + dest.node.start + ':' + kind)) continue
        for (const part of parts) {
          const src = resolve(part, m)
          if (src?.node.type !== 'ObjectExpression' || (src.m === m && part.type === 'Identifier' && src.node.end > node.start)) {
            addIssue(m, '部分合并项由运行时生成。', kind)
            continue
          }
          if (!visitedTables.has(src.m.file + ':' + src.node.start + ':' + kind)) addTable(src.node, src.m, kind, false, 0, true)
        }
      }
    }
  }
  // 加载钩子可能跨文件调用注册函数。仅追踪直接调用，不把回调或未调用的示例当成包定义。
  function readLifecycleRegistrations() {
    const pending = [], seen = new Set()
    const key = (m, fn) => m.file + ':' + fn.start
    function enqueue(node, m, depth, conditional) {
      const ref = resolve(node, m)
      if (!ref || !/Function/.test(ref.node.type) || ref.node.generator) return
      const id = key(ref.m, ref.node)
      if (seen.has(id)) return
      if (depth > MAX_DEPTH) { addIssue(m, '武将包的注册调用层级过深。', 'character'); return }
      seen.add(id)
      pending.push({ m: ref.m, id, depth, conditional })
    }
    for (const {node, m} of entryRoots) {
      for (const target of objectDescriptors(node, m)) {
        for (const p of target.node.properties) {
          if (lifecycle.has(fieldOf(p))) enqueue(p.value, target.m, 0, false)
        }
      }
    }
    const first = tables.length
    const calls = new Map(), groupMethods = new Set()
    if (options.projectGroup) for (const m of models.values()) for (const {node, scope} of m.calls) {
      if (scope.fn && members(node.callee)?.join('.') === 'lib.group.add') groupMethods.add(scope.fn)
    }
    for (const m of models.values()) for (const call of m.calls) {
      const {node, scope} = call
      if (node.callee.type !== 'Identifier') {
        if (members(node.callee)?.join('.') === 'game.import') {
          if (!['character','card'].includes(valueOf(node.arguments[0], m))) continue
          if (!scope.fn && scope !== m.root) loopPackages(m, node, scope)
        } else if (!groupMethods.size || !scope.fn || node.callee.object?.type !== 'Identifier') continue
      }
      if (!scope.fn || !pending.length) continue
      const id = key(m, scope.fn)
      if (!calls.has(id)) calls.set(id, [])
      calls.get(id).push(call)
    }
    for (const {m, id, depth, conditional} of pending) {
      for (const {node, scope} of calls.get(id) || []) {
        const flow = registrationFlow(m, node)
        if (!flow.reachable) continue
        if (node.callee.type === 'Identifier') {
          enqueue(node.callee, m, depth + 1, conditional || flow.conditional)
        } else if (members(node.callee)?.join('.') === 'game.import') {
          if (hostBinding(m, scope, 'game', true)) register(m, node, valueOf(node.arguments[0], m), node.arguments[0], node.arguments[1], {conditional: conditional || flow.conditional})
        } else {
          const method = directMethod(node.callee, m)
          if (method && groupMethods.delete(method.node)) legacyGroups(method.m, method.node)
        }
      }
    }
    if (options.skillDefinition) {
      // 只检查顶层和明确执行的加载钩子。对局中临时赋值、条件分支和 player.addSkill 均不算独立定义。
      const certain = new Set(pending.filter(item => !item.conditional).map(item => item.id))
      function active(m, scope, node) {
        if (scope.fn && !certain.has(key(m, scope.fn)) && !engineFactories.has(key(m, scope.fn))) return false
        const flow = registrationFlow(m, node)
        return flow.reachable && !flow.conditional
      }
      function skillTable(m, scope, dest) {
        if (members(dest)?.join('.') === 'lib.skill') return hostBinding(m, scope, 'lib', true)
        let ref = resolve(dest, m)
        if (ref?.node.type === 'MemberExpression' && !ref.node.computed && ref.node.property.name === 'skill') {
          const pack = resolve(ref.node.object, ref.m)
          if (pack?.node.type !== 'ObjectExpression') return false
          ref = resolve(pack.node.properties.find(p => keyOf(p) === 'skill')?.value, pack.m)
        }
        return ref?.node.type === 'ObjectExpression' && visitedTables.has(ref.m.file + ':' + ref.node.start + ':skill')
      }
      for (const m of models.values()) {
        for (const node of m.assignments) {
          const {left, right} = node
          const scope = m.nodeScopes.get(node)
          if (node.operator !== '=' || !left.object || !active(m, scope, node) || !skillTable(m, scope, left.object)) continue
          recordSkill(left.computed ? valueOf(left.property, m) : left.property.name, right, m)
        }
        for (const {node, scope} of m.calls) {
          const method = members(node.callee)?.join('.')
          if ((method !== 'game.addSkill' && method !== 'Object.assign') || !active(m, scope, node)) continue
          const [firstArg, ...rest] = node.arguments
          if (method === 'game.addSkill' && rest.length && hostBinding(m, scope, 'game', true)) {
            recordSkill(valueOf(firstArg, m), rest[0], m)
          } else if (method === 'Object.assign' && intrinsic(m, node, 'Object') && skillTable(m, scope, firstArg)) {
            for (const part of rest) addTable(part, m, 'skill')
          }
        }
      }
    }
    // 这一路径只补足项目和任务的读取，不扩大单文件可写区块。
    for (let i = first; i < tables.length; i++) tables[i].readOnly = tables[i].indirect = true
    // 一个包可以同时有完整的静态表和额外的加载期注册。只向工作台报告需要核对，不把调用当成可编辑定义。
    if (options.projectDynamic) {
      const tables = new Set(['lib.character','lib.skill','lib.card'])
      const add = new Set(['game.addCharacter','game.addCharacterPack','game.addSkill','game.addCard','game.addCardPack'])
      const active = (m,scope,node,host) => (scope.fn ? seen.has(key(m,scope.fn)) : m.file===file) &&
        hostBinding(m,scope,host,true) && registrationFlow(m,node).reachable
      for (const m of models.values()) {
        const writes = m.assignments.some(node=>tables.has(members(node.left.object)?.join('.')) &&
          active(m,m.nodeScopes.get(node),node,'lib'))
        if (writes || m.calls.some(({node,scope})=>{
          const method = members(node.callee)?.join('.')
          if (add.has(method)) return active(m,scope,node,'game')
          return method==='Object.assign' && tables.has(members(node.arguments[0])?.join('.')) &&
            intrinsic(m,node,'Object') && active(m,scope,node,'lib')
        })) {
          options.projectDynamic()
          break
        }
      }
    }
    if (!options.projectGroupFallback) return
    // lib.translate[id] = lib.translate[id] || '名称' 只能补充同一势力的缺省译名。
    for (const m of models.values()) for (const node of m.assignments) {
      const {left, right} = node
      if (node.operator !== '=' || right.type !== 'LogicalExpression' || right.operator !== '||') continue
      const parts = members(left)
      if (parts?.length !== 3 || parts[0] !== 'lib' || parts[1] !== 'translate' || !isEntryId(parts[2])) continue
      const prior = members(right.left), scope = m.nodeScopes.get(node)
      if (prior?.length !== 3 || !prior.every((p, i) => p === parts[i])) continue
      if (!scope.fn || !seen.has(key(m, scope.fn)) || !hostBinding(m, scope, 'lib', true) || !registrationFlow(m, node).reachable) continue
      const name = valueOf(right.right, m)
      if (typeof name === 'string' && name.trim()) options.projectGroupFallback(parts[2], name)
    }
  }
  function process(m) {
    if (!m.ast) { addIssue(m, 'Parse failed: ' + m.error); return }
    for (const d of m.topDeclarations) {
      if (!aliases.has(d.id.name) || !d.init) continue
      if (options.skillDefinition && d.id.name === 'skill' && individualSkill(d.init)) continue
      addTable(d.id, m, aliases.get(d.id.name))
    }
    if (hintFor(m.file) === 'translate') for (const exported of m.exports) {
      if (exported.name === 'default' || !translationName.test(exported.name)) continue
      if (aliases.has(exported.name) && m.topDeclarations.some(d => d.id.name === exported.name)) continue
      const target = exportRef(m, exported.name, new Set())
      if (target && visitedTables.has(target.m.file + ':' + target.node.start + ':translate')) continue
      if (target?.node.type === 'ObjectExpression') addTable(target.node, target.m, 'translate', true, 0, true)
      else addIssue(m, 'Unresolved named translation export', 'translate')
    }
    const exported = m.exports.find(e => e.name === 'default')
    if (exported) {
      if (options.cardChecks) collectCardDescriptor(exported.node, m, `export:${m.file}:default`)
      const target = exportRef(m, 'default', new Set())
      if (target) {
        descriptor(target.node, target.m)
        if (m === main) entryRoots.push(target)
        const node = target.node
        const isDescriptor = node.type === 'ObjectExpression' && node.properties.some(p => ['name', 'package', 'start', 'precontent', 'content', 'characterPack', 'cardPack'].includes(keyOf(p)))
        const hint = hintFor(m.file, !!options.skillDefinition)
        if (options.skillDefinition && hint === 'skill' && node.type === 'CallExpression') {
          addTable(node, target.m, hint, true)
        }
        if (hint && node.type === 'ObjectExpression' && !isDescriptor &&
            !(options.skillDefinition && hint === 'skill' && individualSkill(node))) {
          const base = posix.basename(m.file).replace(/\.js$/i, '')
          const derived = hint === 'translate' && !aliases.has(base.toLowerCase()) && translationName.test(base)
          if (!derived || !visitedTables.has(target.m.file + ':' + node.start + ':translate')) addTable(node, target.m, hint, true, 0, derived)
        }
        const typeBinding = m.root.bindings.get('type')
        const type = typeBinding && valueOf(typeBinding.node, m)
        const modeFile = /(?:^|\/)mode\/(?:[^/]+\.js|[^/]+\/index\.js)$/.test(m.file)
        if (type === 'mode' || modeFile) {
          for (const d of objectDescriptors(target.node, target.m)) {
            const id = valueOf(d.node.properties.find(p => keyOf(p) === 'name')?.value, d.m)
            registrations.push({ kind: 'mode', id: isEntryId(id) ? id : null, file: d.m.file, descriptor: { file: d.m.file, open: d.node.start, close: d.node.end - 1 },
              start: d.node.start, end: d.node.end - 1, dynamic: !isEntryId(id) })
          }
        }
      } else addIssue(m, 'Unresolved default export')
    }
    for (const { node, scope } of m.calls) {
      const chain = members(node.callee)
      if (chain?.join('.') === 'game.import' && scope === m.root && hostBinding(m, scope, 'game', options.catalog)) {
        const kind = valueOf(node.arguments[0], m)
        if (['extension', 'character', 'card', 'mode'].includes(kind)) {
          const factory = resolve(node.arguments[1], m)
          if (factory && /Function/.test(factory.node.type)) engineFactories.add(factory.m.file + ':' + factory.node.start)
          if (m === main && kind === 'extension') entryRoots.push({ node: node.arguments[1], m })
          descriptor(node.arguments[1], m)
          register(m, node, kind, node.arguments[0], node.arguments[1])
        }
      }
    }
  }
  // Advisory mutation indexing must see writes in every supplied module before
  // projecting any package, including writes through imported object aliases.
  if (options.cardChecks && options.allModules) for (const name of sources.keys()) getModel(name)
  process(main)
  if (options.allModules) for (const name of sources.keys()) if (name !== file) process(getModel(name))
  // Roots reached by imports are registered too, without opening unrelated files.
  for (const m of models.values()) {
    const scopeDepth = scope => { let n = 0; for (; scope; scope = scope.parent) if (scope.fn) n++; return n }
    for (const { node, scope } of [...m.calls].sort((a, b) => scopeDepth(a.scope) - scopeDepth(b.scope) || a.node.start - b.node.start)) {
      const callee = members(node.callee)
      if (options.projectGroup && callee?.length === 2 && callee[1] === 'addGroup' && registrationFlow(m, node).reachable) {
        if (callee[0] === 'game' ? hostBinding(m, scope, 'game', true) : forwardsGroup(node, m)) readProjectGroup(node, m)
      }
      if (callee?.join('.') !== 'game.addMode') continue
      const flow = registrationFlow(m, node)
      if (!flow.reachable) continue
      if (tables.some(t => t.file === m.file && t.kind !== 'translate' && node.start > t.start && node.end - 1 < t.end)) continue
      const allowed = (scope === m.root || scope.fn && allowedFunctions.has(m.file + ':' + scope.fn.start)) && hostBinding(m, scope, 'game', true)
      if (allowed) register(m, node, 'mode', node.arguments[0], node.arguments[1], flow)
      else addIssue(m, 'Registration outside a trusted direct lifecycle or using a shadowed game binding', 'mode')
    }
  }
  if (options.allModules && !options.cardChecks) {
    readLifecycleRegistrations()
    readMergedTables()
  }
  // 老式扩展也会在初始化时直接赋值。仅文案核对使用赋值右侧的范围，不为它建立可编辑区块。
  if (options.textReview) for (const m of models.values()) {
    for (const node of m.assignments) {
      const path = members(node.left)
      if (path?.length !== 3 || path[0] !== 'lib' || path[1] !== 'translate' || !isEntryId(path[2])) continue
      const scope = m.nodeScopes.get(node)
      if (scope.fn && !allowedFunctions.has(m.file + ':' + scope.fn.start)) continue
      if (!hostBinding(m, scope, 'lib', true)) continue
      const flow = registrationFlow(m, node)
      if (!flow.reachable) continue
      const id = path[2], value = node.right
      const known = !flow.conditional && node.operator === '='
      if (!id.endsWith('_info')) {
        if (known) addDisplayName(id, translationLabel(value))
        continue
      }
      const literalValue = known ? staticText(value) : undefined
      tables.push({ kind: 'translate', id, file: m.file, start: value.start, end: value.end - 1,
        text: m.code.slice(node.start, node.end), literalValue,
        ...(known && literalValue === undefined ? poptipText(value, m.code) : {}) })
    }
  }
  // A standalone export and its registration may describe the same physical mode.
  for (const r of registrations) {
    if (r.kind === 'mode' && modeTitles.get(r.id)) r.menuName = modeTitles.get(r.id)
  }
  const assignedIds = []
  for (const node of main.assignments) {
    const chain = members(node.left)
    if (chain?.length === 3 && ['pack', 'lib'].includes(chain[0]) && ['skill', 'character', 'card'].includes(chain[1]) && isEntryId(chain[2])) assignedIds.push(chain[2])
  }
  const ownObjects = new Map()
  // 只读目录用不到为源码编辑生成的对象属性索引。
  if (!options.catalog) for (const [open, node] of main.objects) {
    const object = { close: node.end - 1, properties: [] }
    for (const p of node.properties) {
      if (characterLabelTables.has(p)) continue
      const data = propertyData(p, main)
      if (data) {
        object.properties.push(derivedProperties.has(main.file + ':' + p.start) ? { ...data, readOnly: true, indirect: true } : data)
      } else if (p.type === 'Property' && p.method && !p.computed) {
        // 简写方法不作可编辑条目，核对字段是否缺失时仍须计入。
        object.methods ??= []
        object.methods.push(p.key.name ?? p.key.value)
      } else {
        object.unknownKeys = true
      }
    }
    ownObjects.set(open, object)
  }
  const ownSections = new Map()
  for (const [kind, values] of sections) ownSections.set(kind, new Map([...values].filter(([,s]) => s.file === file).map(([,s]) => [s.open, { open: s.open, close: s.close }])))
  const errors = [...models.values()].filter(m => !m.ast).map(m => ({ file: m.file, message: m.error }))
  return { parsed: !!main.ast, syntaxOk: !!main.ast, parseError: main.error, parseSourceType: main.sourceType, errors,
    objects: ownObjects, sections: ownSections, comments: main.comments, assignedIds: [...new Set(assignedIds)],
    imports: main.imports, exports: main.exports.map(e => ({ name: e.name, ...(e.node.type === 'Identifier' ? { local: e.node.name } : {}) })),
    registrations, tables, displayNames, unresolved, ...(options.projectEntry ? { characterText } : {}), ...(options.cardChecks ? { cardPackages, cardCheckIncomplete } : {}) }
}

export function sourceStructure(code, options = {}) {
  if (options.modules || options.allModules || options.cardChecks) return sourceModel(code, options)
  const file = options.file || ''
  const key = (options.textReview ? 'review\0' : '') + file + '\0' + code
  if (structureCache.has(key)) return structureCache.get(key)
  const model = sourceModel(code, options)
  if (structureCache.size >= 8) structureCache.delete(structureCache.keys().next().value)
  structureCache.set(key, model)
  return model
}
export function sourceSections(code, name, options = {}) {
  return [...(sourceStructure(code, options).sections.get(aliases.get(name) || name)?.values() || [])].sort((a, b) => a.open - b.open)
}
export function sourceProperties(code, open, close, options = {}) {
  const object = sourceStructure(code, options).objects.get(open)
  return object?.close === close ? object.properties : []
}
export function commentTrivia(code, start, end, comma = false, options = {}) {
  const comments = new Map(sourceStructure(code, options).comments.map(c => [c.start, c.end]))
  let commas = 0
  for (let i = start; i < end;) {
    if (/\s/.test(code[i])) i++
    else if (comma && code[i] === ',' && commas++ === 0) i++
    else if (comments.has(i) && comments.get(i) <= end) i = comments.get(i)
    else return false
  }
  return true
}

