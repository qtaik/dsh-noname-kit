import { createRequire } from 'node:module'

const { parse } = createRequire(import.meta.url)('acorn')

export function* nodes(node) {
  if (!node?.type) return
  yield node
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) yield* nodes(child)
    } else if (value?.type) yield* nodes(value)
  }
}

// Extract whole declarations without depending on comments or adjacent functions.
export function functionSources(source, ...names) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
  const declarations = [...nodes(ast)].filter(node => node.type === 'FunctionDeclaration')
  return names.map(name => {
    const matches = declarations.filter(node => node.id?.name === name)
    if (matches.length !== 1) throw new Error('Expected exactly one function named ' + name)
    return source.slice(matches[0].start, matches[0].end)
  }).join('\n')
}
