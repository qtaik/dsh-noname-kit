import { savedPoptips, sourceStructure } from './module-parser.js'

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

// 有些模块只导出普通对象，须沿入口的导入关系才能认出翻译表。
// 只比较单文件未识别的 _info 属性，其他代码的改动不触发二次解析。
function unclassifiedInfo(model, code) {
  const known = new Set(model?.tables.filter(t => t.kind === 'translate').map(t => t.start))
  const values = []
  for (const obj of model?.objects.values() || []) {
    for (const prop of obj.properties) {
      if (prop.name.endsWith('_info') && !known.has(prop.start)) values.push(code.slice(prop.start, prop.end + 1))
    }
  }
  return JSON.stringify(values)
}

function localSource(code, file, graph) {
  if (code == null) return null
  const local = sourceStructure(code, { file, textReview: true })
  if (!graph) return local
  const starts = new Set(local.tables.filter(row => row.kind === 'translate').map(row => row.start))
  const imported = graph.tables.filter(row => row.file === file && row.kind === 'translate' && !starts.has(row.start))
  return { ...local, tables: local.tables.concat(imported) }
}

// 确认框只展示目标翻译，因此存量文件其余部分必须逐段保持原样。
export function onlySkillTextChanges(before, after, file, changes, { owners, candidate } = {}) {
  const oldInfo = skillDescriptions(localSource(before, file, owners))
  const newInfo = skillDescriptions(localSource(after, file, candidate))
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

// 已有条目按内部 ID 定位。未绑定技能 ID 的任务还需核对武将或卡牌实际持有的技能。
export function ownerSkills(model, owner) {
  if (!model || !owner) return
  const rows = model.tables.filter(row => row.kind === owner.kind && (owner.id
    ? row.id === owner.id
    : model.displayNames.get(row.id)?.normalize('NFKC').trim() === owner.title.normalize('NFKC').trim()))
  if (rows.length === 1 && !rows[0].skillsDynamic) return rows[0].skillIds
}

// 同一引用可以出现多次，换引号、重排或改用拼接不应被误判为删引用。
function removedPoptips(old, next) {
  const remaining = new Map(), removed = []
  for (const { key } of next || []) remaining.set(key, (remaining.get(key) || 0) + 1)
  for (const { key, label } of old || []) {
    if (remaining.get(key)) remaining.set(key, remaining.get(key) - 1)
    else removed.push(label)
  }
  return removed
}

export function checkSkillTexts(before, after, file, specs, { owners, candidate, localOnly = false, approved = false, preview = false } = {}) {
  const errors = [], warnings = [], revisions = []
  if (!specs?.length || before === after) return { errors, warnings, revisions }
  const prior = localSource(before, file, owners)
  const current = localSource(after, file, candidate)
  if (!owners && !localOnly && unclassifiedInfo(prior, before) !== unclassifiedInfo(current, after)) {
    return { errors, warnings, revisions, needsOwners: true, needsTables: true }
  }
  const oldInfo = skillDescriptions(prior), newInfo = skillDescriptions(current)
  const changed = id => {
    const old = oldInfo.get(id), next = newInfo.get(id)
    if (old !== null && next !== null) return old?.text !== next?.text
    const rows = model => model?.tables.filter(t => t.kind === 'translate' && t.id === id + '_info').map(t => t.text)
    return JSON.stringify(rows(prior)) !== JSON.stringify(rows(current))
  }
  const localIds = new Set([...oldInfo.keys(), ...newInfo.keys()])
  const edits = new Set([...localIds].filter(changed))
  if (!edits.size) return { errors, warnings, revisions }

  const normalize = name => name?.normalize('NFKC').trim().slice(0, 60)
  const packageInfo = skillDescriptions(owners)
  const names = new Map()
  // 名称、描述和归属可能分属三个文件。旧名和新名都参与匹配，防止改名跳过原任务。
  for (const id of new Set([...localIds, ...packageInfo.keys()])) {
    for (const model of [owners, candidate, prior, current]) {
      const key = normalize(model?.displayNames.get(id))
      if (!key) continue
      if (!names.has(key)) names.set(key, new Set())
      names.get(key).add(id)
    }
  }
  const selected = new Set(specs.map(spec => spec.skillId).filter(Boolean))
  const needsOwners = !owners && !approved && [...edits].some(id =>
    preview || selected.has(id) || !current.displayNames.get(id) || specs.some(spec => names.get(spec.name)?.has(id)))
  for (const spec of specs) {
    const matches = spec.skillId ? [spec.skillId] : [...(names.get(spec.name) || [])]
    if (spec.skillId) {
      const other = [spec.name, ...[owners, candidate, prior, current].map(model => normalize(model?.displayNames.get(spec.skillId)))]
        .some(label => [...(names.get(label) || [])].some(id => edits.has(id) && oldInfo.has(id) && !selected.has(id)))
      if (other) {
        errors.push({ message: '「' + spec.name + '」已绑定 ' + spec.skillId + '，请保留未选中的同名技能原文。' })
        continue
      }
    }
    const touched = matches.filter(id => edits.has(id))
    if (!touched.length) continue
    const draft = spec.textMode === 'draft'
    let confirmId = false
    const id = touched[0], old = oldInfo.get(id), next = newInfo.get(id)
    if (!spec.skillId) {
      const skills = ownerSkills(owners || prior || current, spec.owner)
      const owned = skills && matches.filter(key => skills.includes(key))
      if (touched.length > 1 || (old && owned && !owned.includes(id))) {
        const report = prior || spec.poptip ? errors : warnings
        report.push({ message: '「' + spec.name + '」无法唯一静态核对本次改动。请按任务所属武将或卡牌的技能 ID，只提交对应的一条 _info，保留其他同名技能。' })
        continue
      }
      confirmId = !!old && matches.length > 1 && owned?.length !== 1
    }
    const existing = packageInfo.get(id)
    if (existing === null || (existing && existing.file !== file)) {
      errors.push({ message: id + '_info 在扩展包内有多个定义位置，请先核对实际使用的文件。' })
      continue
    }
    // 拟稿可自由改字，已有引用或无法静态识别的表达式仍需核对。
    if (draft && !preview && !confirmId && (old === undefined || typeof old?.literalValue === 'string')) continue
    const previous = old?.literalValue ?? old?.poptipSource
    const useSource = spec.textMode === 'keep' || draft
    const original = useSource ? previous : spec.desc
    const wasPoptip = useSource ? !!old?.poptipSource : !!spec.poptip
    const proposed = next?.literalValue ?? next?.poptipSource
    if (old === null || next === null || typeof original !== 'string' ||
        (old && typeof previous !== 'string') || (next && typeof proposed !== 'string')) {
      const report = wasPoptip || old !== undefined ? errors : warnings
      report.push({ message: '「' + spec.name + '」的局内文本无法唯一静态核对，请检查 ' + id + '_info 的重复定义或动态表达式。保留原有提示引用，勿用表单纯文本覆盖。' })
      continue
    }
    const removed = removedPoptips(old?.poptipRefs, next?.poptipRefs)
    // 手动模式下文件可能尚未更新，任务上次确认的链接也要保护。
    if (spec.poptip && spec.desc !== old?.poptipSource) {
      for (const label of removedPoptips(savedPoptips(spec.desc), next?.poptipRefs)) {
        if (!removed.includes(label)) removed.push(label)
      }
    }
    const losesLinks = removed.length > 0 && !approved
    if (draft && !preview && !losesLinks && !confirmId) continue
    if (proposed !== original || !!next?.poptipSource !== wasPoptip || losesLinks || confirmId) {
      const editable = !!proposed?.trim() && (!old || typeof previous === 'string')
      if (editable) revisions.push({
        name: spec.name, id, original, wasPoptip, previous, previousPoptip: !!old?.poptipSource,
        proposed, poptip: !!next.poptipSource, removed, confirmId,
      })
      const reason = losesLinks ? '与已有 poptip 引用不一致。请在原表达式上修改文字，保留每处引用。'
        : confirmId ? '有同名技能，须由用户核对目标 ID。'
        : '与' + (useSource ? '原有局内文本' : '任务约定的局内原文') + '不一致。请逐字保留原文、标点、空格和换行，注释只供实现。'
      const request = losesLinks ? '移除或替换引用' : '改文案'
      errors.push({ message: '「' + spec.name + '」的 ' + id + '_info ' + reason +
        (editable ? '用户明确要求' + request + '时，保留 taskId，带 reviseSkillText=true 提交，工坊会请用户确认新旧文本。' : '') })
    }
  }
  return { errors, warnings, revisions, needsOwners }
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
