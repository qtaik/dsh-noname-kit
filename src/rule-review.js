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

// 确认框只展示目标翻译，因此存量文件其余部分必须逐段保持原样。
export function onlySkillTextChanges(before, after, file, changes) {
  const oldInfo = skillDescriptions(sourceStructure(before, { file }))
  const newInfo = skillDescriptions(sourceStructure(after, { file }))
  const pairs = changes.map(({ id }) => [oldInfo.get(id), newInfo.get(id)])
  if (pairs.some(([old, next]) => !old || !next)) return false
  let a = 0, b = 0
  for (const [old, next] of pairs.sort((x, y) => x[0].start - y[0].start)) {
    if (old.start < a || next.start < b || before.slice(a, old.start) !== after.slice(b, next.start)) return false
    a = old.end + 1
    b = next.end + 1
  }
  return before.slice(a) === after.slice(b)
}

// 只检查本次组装改到的翻译。已有技能按内部 ID 对应，新技能只认唯一的显示名。
export function checkSkillTexts(before, after, file, specs) {
  const errors = [], warnings = [], revisions = []
  if (!specs?.length || before === after) return { errors, warnings, revisions }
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
    const previous = old?.literalValue ?? old?.poptipSource
    const original = spec.textMode === 'keep' ? previous : spec.desc
    const wasPoptip = spec.textMode === 'keep' ? !!old?.poptipSource : !!spec.poptip
    const proposed = next?.literalValue ?? next?.poptipSource
    if (matches.length !== 1 || old === null || next === null || typeof original !== 'string' ||
        (next && typeof proposed !== 'string')) {
      const report = wasPoptip ? errors : warnings
      report.push({ message: '「' + spec.name + '」的局内文本无法唯一静态核对，请检查实际生效的翻译和动态描述，勿带入实现注释。' })
      continue
    }
    if (proposed !== original || !!next?.poptipSource !== wasPoptip) {
      const editable = !!proposed?.trim() && (!old || typeof previous === 'string')
      if (editable) revisions.push({ name: spec.name, id, original, previous, proposed, poptip: !!next.poptipSource })
      errors.push({ message: '「' + spec.name + '」的 ' + id + '_info 与' +
        (spec.textMode === 'keep' ? '原有局内文本' : '任务约定的局内原文') +
        '不一致。请逐字保留原文、标点、空格和换行，注释只供实现。' +
        (editable ? '用户明确要求改文案时，保留 taskId，带 reviseSkillText=true 提交，工坊会请用户确认新旧文本。' : '') })
    }
  }
  return { errors, warnings, revisions }
}

// These are literal declarations for comparison with the user's rules.
// Dynamic conditions, modifiers and inherited defaults still require source review.
const fields = new Set([
  'enable', 'position', 'selectCard', 'selectTarget', 'usable', 'round',
  'forced', 'locked', 'direct', 'frequent', 'limited', 'discard', 'lose', 'multitarget',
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

// 只核对有直接声明的技能。子技能可以有不同的发动方式，不继承主技能的文案。
function* skillObjects(model) {
  const objects = new Map()
  for (const obj of model.objects.values()) objects.set(obj.close, obj)
  for (const entry of model.tables) {
    if (entry.kind !== 'skill' || entry.indirect || entry.valueType !== 'ObjectExpression') continue
    const object = objects.get(entry.end)
    if (!object) continue
    yield { id: entry.id, entry, object }
    for (const prop of object.properties) {
      if (prop.name !== 'subSkill' || prop.valueType !== 'ObjectExpression') continue
      for (const child of objects.get(prop.end)?.properties || []) {
        const nested = objects.get(child.end)
        if (child.valueType === 'ObjectExpression' && nested) {
          yield { id: entry.id + '.' + child.name, entry: child, object: nested }
        }
      }
    }
  }
}

export function triggerWarnings(before, code, file) {
  if (before === code || !code.includes('trigger') || !/locked|锁定技/.test(code)) return []
  try {
    return reviewTriggers(before, code, file)
  } catch {
    return [{ message: '未能静态核对触发技的发动方式，请按当前引擎核实是否允许取消发动。' }]
  }
}

function reviewTriggers(before, code, file) {
  const model = sourceStructure(code, { file })
  const descriptions = skillDescriptions(model)
  const previous = new Map()
  if (before) {
    for (const { id, entry } of skillObjects(sourceStructure(before, { file }))) {
      previous.set(id, before.slice(entry.start, entry.end + 1))
    }
  }
  const risks = []
  for (const { id, entry, object } of skillObjects(model)) {
    if (object.unknownKeys || previous.get(id) === code.slice(entry.start, entry.end + 1)) continue
    const props = new Map(object.properties.map(p => [p.name, p]))
    for (const name of object.methods || []) props.set(name, { valueType: 'FunctionExpression' })
    if (props.size !== object.properties.length + (object.methods?.length || 0)) continue
    if (props.get('trigger')?.valueType !== 'ObjectExpression' || !props.has('content')) continue
    if (props.has('inherit') || props.has('cost') || props.has('enable')) continue
    // 自行处理选择、静默触发或开关值运行时才确定的声明不推断默认询问。
    if (['forced', 'direct', 'silent'].some(key => props.has(key) && literal(code, props.get(key)) !== 'false')) continue
    const info = descriptions.get(id)
    const desc = info?.literalValue ?? info?.poptipSource?.slice(1)
    // 混合技能的锁定前缀可能只描述常驻效果，不据此要求另一段也自动发动。
    const locked = props.get('locked')
    if (locked) {
      if (literal(code, locked) !== 'true') continue
    } else if (props.has('mod') || !/^\s*锁定技(?:[，。；：、,.:;\s]|$)/u.test(desc || '')) continue
    if (/(?:^|[，。；：,;:])\s*你可(?!能)/u.test(desc || '')) continue
    risks.push(id.slice(0, 96))
  }
  if (!risks.length) return []
  const names = risks.slice(0, 5).join('、') + (risks.length > 5 ? '等 ' + risks.length + ' 项' : '')
  return [{ message: '请核对「' + names + '」的发动方式。仅有锁定属性仍可能询问是否发动。若约定必须发动，按当前引擎核对 forced: true 并修正，保留结算中的选择。允许放弃发动时保留原交互。' }]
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
