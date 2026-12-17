import { sourceStructure } from './module-parser.js'

function skillDescriptions(model) {
  const byId = new Map()
  for (const row of model?.tables || []) {
    if (row.kind !== 'translate' || !row.id.endsWith('_info')) continue
    const id = row.id.slice(0, -5)
    // 同一个 ID 有多个来源时不猜测哪一条生效。
    byId.set(id, byId.has(id) ? null : row)
  }
  return byId
}

// 只检查本次组装改到的翻译。已有技能按内部 ID 对应，新技能只认唯一的显示名。
export function checkSkillTexts(before, after, file, specs) {
  const errors = [], warnings = []
  if (!specs?.length || before === after) return { errors, warnings }
  const prior = before ? sourceStructure(before, { file }) : null
  const current = sourceStructure(after, { file })
  const oldInfo = skillDescriptions(prior), newInfo = skillDescriptions(current)
  const ids = new Set([...oldInfo.keys(), ...newInfo.keys()])
  const names = new Map()
  for (const id of ids) {
    const label = current.displayNames.get(id) ?? prior?.displayNames.get(id)
    if (!label) continue
    const key = label.normalize('NFKC').trim()
    if (!names.has(key)) names.set(key, [])
    names.get(key).push(id)
  }
  const changed = id => oldInfo.get(id)?.text !== newInfo.get(id)?.text || oldInfo.get(id) === null || newInfo.get(id) === null
  for (const spec of specs) {
    const matches = spec.skillId ? [spec.skillId] : names.get(spec.name)
    if (!matches?.some(changed)) continue
    const id = matches[0], old = oldInfo.get(id), next = newInfo.get(id)
    const original = spec.textMode === 'keep' ? old?.literalValue : spec.desc
    if (matches.length !== 1 || old === null || next === null || typeof original !== 'string' ||
        (next && typeof next.literalValue !== 'string')) {
      warnings.push({ message: '「' + spec.name + '」的局内文本无法唯一静态核对，请检查实际生效的翻译和动态描述，勿带入实现注释。' })
      continue
    }
    if (next?.literalValue !== original) {
      errors.push({ message: '「' + spec.name + '」的 ' + id + '_info 与' +
        (spec.textMode === 'keep' ? '原有局内文本' : '表单指定的局内原文') +
        '不一致。请逐字保留原文、标点、空格和换行，注释只供实现。' })
    }
  }
  return { errors, warnings }
}

// These are literal declarations for comparison with the user's rules.
// Dynamic conditions, modifiers and inherited defaults still require source review.
const fields = new Set([
  'enable', 'position', 'selectCard', 'selectTarget', 'usable', 'round',
  'forced', 'direct', 'frequent', 'limited', 'discard', 'lose', 'multitarget',
  'notarget', 'toself', 'modTarget', 'targetFixed', 'complexCard', 'complexTarget',
])

const scalar = /^(?:true|false|-?\d+|"[\w.$-]{1,48}"|'[\w.$-]{1,48}')$/

function literal(code, prop) {
  if (prop.valueType !== 'Literal' && prop.valueType !== 'ArrayExpression' && prop.valueType !== 'UnaryExpression') return
  if (prop.end - prop.start > 120) return
  const source = code.slice(prop.start, prop.end + 1)
  const colon = source.indexOf(':')
  if (colon < 0) return
  const value = source.slice(colon + 1).trim()
  if (scalar.test(value)) return value
  if (value.startsWith('[') && value.endsWith(']')) {
    const items = value.slice(1, -1).split(',').map(item => item.trim())
    if (!items.at(-1)) items.pop()
    if (items.length && items.length <= 6 && items.every(item => scalar.test(item))) return '[' + items.join(',') + ']'
  }
}

function describe(code, objects, entry) {
  const parts = []
  for (const prop of objects.get(entry.end) || []) {
    if (prop.name === 'trigger' && prop.valueType === 'ObjectExpression') {
      for (const event of objects.get(prop.end) || []) {
        if (!/^\w{1,32}$/.test(event.name)) continue
        const value = literal(code, event)
        if (value) parts.push('trigger.' + event.name + '=' + value)
      }
    } else if (fields.has(prop.name)) {
      const value = literal(code, prop)
      if (value) parts.push(prop.name + '=' + value)
    }
  }
  return parts.join(' ')
}

// Preserve word order across alternatives. Only quote game terms, never entire
// prompt strings. These words do not prove a link between a card and an action.
function cardWords(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/使用|打出|响应|视为/.test(value)) return
  const words = value.match(/【[\p{L}\p{N}·]{1,12}】|不能|仅限|只能|不得|不可|红桃|黑桃|方块|梅花|手牌|装备区|判定区|特殊区|扩展区|弃置|视为|使用|打出|响应/gu)
  return words.slice(0, 24).join(' ') + (words.length > 24 ? ' …' : '')
}

// Use the same parsed source as the write checks. No extension code is executed.
export function changedRuleFacts(before, after, file) {
  if (before === after) return []
  const current = sourceStructure(after, { file })
  const prior = before ? sourceStructure(before, { file }).tables : []
  const key = item => item.kind + '\0' + item.id + '\0' + item.text
  const unchanged = new Set(prior.map(key))
  const objects = new Map()
  for (const obj of current.objects.values()) objects.set(obj.close, obj.properties)
  // An edit may touch just the description or just the implementation.
  const ruleId = entry => {
    if (['skill', 'card', 'mode'].includes(entry.kind)) return entry.id
    if (entry.kind === 'translate' && entry.id.endsWith('_info')) return entry.id.slice(0, -5)
  }
  const touched = new Set()
  for (const entry of current.tables) {
    const id = ruleId(entry)
    if (id && !entry.indirect && !unchanged.has(key(entry))) touched.add(id)
  }
  const facts = []
  const wording = []
  let remaining = 480
  function append(line) {
    if (line.length > remaining) return
    remaining -= line.length
    facts.push(line)
  }
  function add(id, entry) {
    if (remaining < 8 || !/^[\p{L}\p{N}.$_-]{1,96}$/u.test(id)) return
    if (entry.kind === 'translate') {
      const terms = cardWords(entry.literalValue)
      if (terms) wording.push(id + ' 用词 ' + terms)
      return
    }
    if (entry.valueType !== 'ObjectExpression') return
    const text = describe(after, objects, entry)
    if (text) append(id + ' ' + text)
    const prompt = objects.get(entry.end)?.find(prop => prop.name === 'prompt')
    const terms = cardWords(prompt?.literalValue)
    if (terms) wording.push(id + '.prompt 用词 ' + terms)
  }
  for (const entry of current.tables) {
    if (entry.indirect || !touched.has(ruleId(entry))) continue
    add(entry.id, entry)
    if (entry.kind === 'translate') continue
    for (const prop of objects.get(entry.end) || []) {
      if (prop.name !== 'subSkill' || prop.valueType !== 'ObjectExpression') continue
      for (const child of objects.get(prop.end) || []) add(entry.id + '.' + child.name, child)
    }
    if (remaining < 8) break
  }
  // Do not displace literal declarations when the excerpt is full.
  for (const line of wording) append(line)
  return facts
}
