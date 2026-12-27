/**
 * noname-kit 校验器:纯静态检查,不执行任何用户代码。
 *
 * 模块语法使用静态语法树解析;经典脚本使用 new Function 编译
 * (只编译不执行函数体),能抓住漏括号等语法级错误。
 * 结构规则来自官方教程与实战:全角标点、name 一致性、translate
 * 补齐、enable 技的 ai 字段、新旧写法混用。
 */
import { createRequire } from 'node:module'
import { STRUCTURAL_NAMES, findAllSections, sectionProperties } from './blocks.js'
import { isEntryId } from './entry-id.js'
import { sourceStructure } from './module-parser.js'
import { entryFileType } from './entry-file.js'
import { triggerWarnings } from './rule-review.js'
import { checkSkillIds } from './skill-ids.js'
import { inspectMechanics, hasMechanicCandidates } from './mechanics.js'

/** 代码区(字符串/注释之外)不允许出现的全角标点。 */
const FULLWIDTH = /[，。；：？！“”‘’【】（）〈〉《》、※]/

/** 标记字符串、注释和正则字面量，供代码区的标点检查跳过。 */
/* '/' 是正则起点还是除号:看前一个有效字符(运算符/开括号/行首 = 正则起点) */
function isRegexStart(code, i) {
  let k = i - 1
  while (k >= 0 && (code[k] === ' ' || code[k] === '	')) k--
  if (k < 0) return true
  return code[k] === '\n' || '(,=:[!&|?{};+-*%<>~^'.indexOf(code[k]) >= 0
}

function buildCodeMask(code) {
  const mask = new Uint8Array(code.length) // 1 = 字符串或注释内
  let i = 0
  while (i < code.length) {
    const c = code[i]
    const n = code[i + 1]
    if (c === '/' && n === '/') {
      while (i < code.length && code[i] !== '\n') mask[i++] = 1
    } else if (c === '/' && n === '*') {
      mask[i++] = 1; mask[i++] = 1
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) mask[i++] = 1
      if (i < code.length) { mask[i++] = 1; mask[i++] = 1 }
    } else if (c === '/' && isRegexStart(code, i)) {
      /* 遮罩正则字面量中的引号与标点，避免它们影响代码掩码及全角标点校验。 */
      mask[i++] = 1
      let cls = false
      while (i < code.length) {
        const rc = code[i]
        if (rc === '\\') { mask[i++] = 1; if (i < code.length) mask[i++] = 1; continue }
        if (rc === '[') cls = true
        else if (rc === ']') cls = false
        else if (rc === '/' && !cls) { mask[i++] = 1; break }
        else if (rc === '\n') break
        mask[i++] = 1
      }
    } else if (c === '"' || c === "'" || c === '`') {
      const quote = c
      mask[i++] = 1
      while (i < code.length) {
        if (code[i] === '\\') { mask[i++] = 1; if (i < code.length) mask[i++] = 1; continue }
        if (code[i] === quote) { mask[i++] = 1; break }
        mask[i++] = 1
      }
    } else {
      i++
    }
  }
  return mask
}

function lineOf(code, index) {
  let line = 1
  for (let i = 0; i < index && i < code.length; i++) if (code[i] === '\n') line++
  return line
}

/** 找出代码区的全角标点(最多报 10 处)。 */
function scanFullwidth(code) {
  const mask = buildCodeMask(code)
  const found = []
  for (let i = 0; i < code.length; i++) {
    if (mask[i]) continue
    if (FULLWIDTH.test(code[i])) {
      found.push({ line: lineOf(code, i), message: `代码区出现全角标点「${code[i]}」(第 ${lineOf(code, i)} 行)。字符串里的中文标点没问题,但语法区必须用半角。` })
      if (found.length >= 10) break
    }
  }
  return found
}

const { parse } = createRequire(import.meta.url)('acorn')

function localImports(ast) {
  return ast.body.map(node => node.source?.value).filter(path => typeof path === 'string' && /^\.{1,2}\//.test(path))
}

export function localModuleImports(code) {
  return localImports(parse(code, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }))
}

// 只向工坊提供入口的静态线索，动态加载或未能解析的旧包仍须核对实际源码。
export function entryLayoutHint(code) {
  const detected = detectStyle(code)
  const entryStyle = detected.module ? 'module' : detected.classic ? 'classic' : undefined
  if (!entryStyle) return {}
  const layoutHint = detected.importsLocal
    ? 'ES Module 入口引用了包内模块，按实际导入关系定位文件。'
    : (entryStyle === 'classic' ? 'game.import' : 'ES Module') + ' 入口未识别到本地静态导入，核对有无其他加载方式。'
  return { entryStyle, layoutHint }
}

// 只检查直接声明的扩展对象。动态组装或自行注册的包须按其实际加载路径核实。
function packageWithoutEntry(ast) {
  const field = prop => prop.key?.name ?? prop.key?.value
  return ast.body.some(stmt => {
    let entry = stmt.type === 'ExportDefaultDeclaration' ? stmt.declaration : null
    const call = stmt.expression
    if (call?.type === 'CallExpression' && call.callee.object?.name === 'game' &&
        !call.callee.computed && call.callee.property?.name === 'import' && call.arguments[0]?.value === 'extension') {
      const body = call.arguments[1]?.body
      entry = body?.type === 'BlockStatement' ? body.body.find(node => node.type === 'ReturnStatement')?.argument : body
    }
    if (entry?.type !== 'ObjectExpression') return false
    if (entry.properties.some(p => p.type !== 'Property' || p.computed ||
        ['content', 'precontent', 'prepare', 'arenaReady', '__proto__'].includes(field(p)))) return false
    const pkg = entry.properties.find(p => field(p) === 'package')?.value
    if (pkg?.type !== 'ObjectExpression' || pkg.properties.some(p => p.computed || p.type !== 'Property' || field(p) === 'nopack')) return false
    return pkg.properties.some(p => ['character', 'skill', 'card'].includes(field(p)) &&
      p.value.type === 'ObjectExpression' && p.value.properties.some(t => !t.computed && field(t) === field(p) &&
        t.value.type === 'ObjectExpression' && t.value.properties.length > 0))
  })
}

function detectStyle(code) {
  const mask = buildCodeMask(code)
  const classic = [...code.matchAll(/\bgame\s*\.\s*import\s*\(\s*['"]extension['"]/g)].some(m => !mask[m.index])
  let module = false, importsLocal = false, missingEntry = false
  // 与模块解析器使用相同语法选项；声明可位于同行任意位置，文本和注释不算声明。
  try {
    const options = { ecmaVersion: 'latest', allowHashBang: true }
    const ast = parse(code, { ...options, sourceType: 'module' })
    importsLocal = localImports(ast).some(path => path.startsWith('./'))
    missingEntry = packageWithoutEntry(ast)
    module = ast.body.some(node => node.type === 'ImportDeclaration' || node.type.startsWith('Export'))
    if (!module) {
      // import.meta、顶层 await 等也只能按模块解析；普通脚本不会因此被升级。
      try { parse(code, { ...options, sourceType: 'script' }) } catch { module = true }
    }
  } catch { /* 语法错误由选定格式的编译门禁报告。 */ }
  return { classic, module, importsLocal, missingEntry }
}

/**
 * 纯语法检查:模块使用静态解析,经典脚本仅编译而不执行。
 * 用于迁移自检与多文件包模块文件的写入门禁——
 * 这两类场景只有语法在变化/需要验证,扩展语义规则(name 必有等)不适用。
 */
export function syntaxCheck(code, style) {
  return compileCheck(code, style)
}

function compileCheck(code, style) {
  if (typeof code !== 'string') return { ok: false, message: '代码必须是字符串' }
  if (style === 'classic') {
    try { new Function(code); return { ok: true } } catch (error) {
      return { ok: false, message: `语法错误: ${error.message}` }
    }
  }
  const parsed = sourceStructure(code)
  if (parsed.syntaxOk && (style !== 'module' || parsed.parseSourceType === 'module')) return { ok: true }
  return { ok: false, message: '语法错误: ' + (parsed.parseError || parsed.error || '无法静态解析模块源码') }
}

/** 识别扩展名时跳过已定位的机制对象，机制显示名可以出现在扩展入口之前。 */
function extractName(code, excluded) {
  const mask = buildCodeMask(code)
  for (const m of code.matchAll(/\bname\s*:\s*(['"])([^'"]+)\1/g)) {
    if (!mask[m.index] && !excluded.some(([start, end]) => m.index >= start && m.index < end)) return m[2]
  }
  return null
}

/**
 * 启发式收集代码里定义的内部 ID(技能/武将/卡牌键名)。
 * 主路径=静态语法树区段枚举(skill/character/card 各区段的直接属性,
 * 兼容裸键/引号键及受信任描述符的结构嵌套;与区块扫描器共用实现)。
 * 附带静态可定位的 pack/lib 属性赋值,兼容 Unicode 与字符串键。
 * 不用逐键正则的原因:嵌套容器会让 lastIndex 争抢漏收真实 ID,裸键则完全
 * 不识别——区段枚举对两种布局都可靠。
 * 注意:**不收 translate 条目**——防丢护栏关心的是「定义」;若并入翻译键,
 * 改技能键而残留旧翻译时护栏会失明。
 */
export function collectDefinedIds(code, options = {}) {
  const ids = new Set()
  for (const id of sourceStructure(code, options).assignedIds || []) if (isEntryId(id)) ids.add(id)
  for (const section of ['skill', 'character', 'card']) {
    for (const sec of findAllSections(code, section, options)) {
      for (const p of sectionProperties(code, sec.open, sec.close, options)) {
        if (!isEntryId(p.name) || STRUCTURAL_NAMES.has(p.name)) continue
        ids.add(p.name)
      }
    }
  }
  return [...ids]
}

function checkJavaScript(code, file, before, context, errors, warnings) {
  const result = checkSkillIds(file, code, before, context)
  errors.push(...result.errors)
  warnings.push(...result.warnings)
  if (!errors.length) warnings.push(...triggerWarnings(before, code, file))
}

/**
 * 校验一份无名杀扩展代码。
 * @param {object} input
 * @param {string} input.code - 扩展代码全文。
 * @param {'classic'|'module'} [input.style] - 显式指定时按该格式校验且不自动降级；省略时根据语法探测。
 * @param {'character'|'card'|'mechanic'|'mode'} input.kind - 任务类型。
 * @param {string} [input.folder] - 目标文件夹名(用于 name 一致性检查)。
 * @returns {{ok:boolean, style:string, errors:Array, warnings:Array}}
 */
export function validateExtensionCode({ code, file, style, kind, folder, idPrefix }, before = null, context) {
  const errors = []
  const warnings = []
  if (typeof code !== 'string' || code.trim().length === 0) {
    return { ok: false, style: style === 'module' ? 'module' : 'classic', errors: [{ message: '代码为空' }], warnings }
  }

  const detected = detectStyle(code)
  if (detected.classic && detected.module) {
    errors.push({ message: '检测到 game.import 扩展注册与 ES Module 语法（静态 import/export、import.meta 或顶层 await）同时存在：老式/新式写法混用会导致扩展无法加载，请按目标包支持的格式统一后重新校验。' })
  }
  const inferred = detected.module ? 'module' : 'classic'
  const effective = style === 'module' || style === 'classic' ? style : inferred
  if ((style === 'module' && detected.classic && !detected.module) || (style === 'classic' && detected.module)) {
    warnings.push({ message: `指定格式是${style === 'module' ? '新版 ES Module' : '老版 game.import'}，但代码使用${inferred === 'module' ? '新式' : '老式'}写法。请按目标包支持的格式修复并重新校验，通过后再交付，不要让用户排查格式问题。` })
  }

  const compile = compileCheck(code, effective)
  if (!compile.ok) errors.push({ message: compile.message })

  errors.push(...scanFullwidth(code))

  if (idPrefix && isEntryId(idPrefix)) {
    const ids = collectDefinedIds(code)
    const offenders = ids.filter((id) => !id.startsWith(idPrefix))
    if (offenders.length > 0) {
      warnings.push({
        message: `以下内部 ID 未使用前缀「${idPrefix}」:${offenders.slice(0, 8).join(', ')}${offenders.length > 8 ? ' 等' : ''}——lib.skill/character/card 与 translate 键是全局命名空间,不加前缀容易与其他扩展包冲突。`,
      })
    }
  }

  // audio 数组可引用另一技能的配音。自带配音字符串用 ext: 定位扩展内文件。
  {
    const mask = buildCodeMask(code)
    let masked = ''
    for (let i = 0; i < code.length; i++) masked += mask[i] ? ' ' : code[i]
    const bareAudio = (masked.match(/\baudio\s*:\s*(?:true\b|\d+)/g) || []).length
    if (bareAudio > 0) {
      warnings.push({
        message: `检测到 ${bareAudio} 处 audio 字段未用 ext: 路径(如 audio: 2)——引擎会去游戏本体 audio/skill/ 找文件,扩展的音频只放扩展包内。请写成 audio: "ext:<包名>/audio/skill:<句数>",并把 mp3 放进包内 audio/skill/(命名:<技能内部ID>从1连号.mp3)。`,
      })
    }
    if (folder) {
      const pkgRefs = new Set()
      for (const m of code.matchAll(/["']([^"']*)["']/g)) {
        for (const mm of m[1].matchAll(/ext:([^/\\'":]+)/g)) pkgRefs.add(mm[1].trim())
      }
      const wrong = [...pkgRefs].filter((p) => p && p !== folder)
      if (wrong.length > 0) {
        warnings.push({
          message: `检测到跨包 ext: 资源引用(${wrong.slice(0, 3).join('、')})，本包是「${folder}」。它可能是有效的共享图片、音频或其他素材，不能仅凭包名不同认定错误；请核对目标资源与本地引擎解析规则，保留有意共享引用，不要统一改成本包路径或 audio 路径。`,
        })
      }
    }
  }

  const mechanisms = compile.ok && hasMechanicCandidates(code) ? inspectMechanics(code, { file, includeRanges: true }) : null
  if (mechanisms && !mechanisms.ok) errors.push(...mechanicErrors(mechanisms))
  const name = extractName(code, mechanisms?.objectRanges || [])
  if (!name) {
    errors.push({ message: '没有找到扩展的 name 字段(返回对象里的 name: "扩展名")。' })
  } else if (folder && name !== folder) {
    const msg = `扩展 name 为「${name}」,与目标文件夹名「${folder}」不一致——新式写法要求二者完全一致,否则不加载。`
    if (effective === 'module') errors.push({ message: msg })
    else warnings.push({ message: msg + '(老式写法建议也保持一致)' })
  }

  if (detected.missingEntry && (!before || !detectStyle(before).missingEntry)) {
    warnings.push({
      code: 'package-loader',
      message: '扩展的 package 内有定义，入口却没有 content。请核对当前引擎将扩展加入加载队列的条件。若依赖入口的 content，缺少它会导致扩展已启用却没有注册内容，技能内的 content 不能替代。按实际加载方式修正后复验。',
    })
  }

  const separateModules = effective === 'module' && detected.importsLocal
  const missingTranslate = kind !== 'mechanic' && !/lib\s*\.\s*translate\s*\.\s*\w+\s*=|translate\s*:/.test(code)
  const missingCharacter = kind === 'character' && (!/\bsex\s*:/.test(code) || !/\bhp\s*:/.test(code) || !/\bskills\s*:/.test(code))
    && !sourceStructure(code).tables.some(row => row.characterTuple)
  if (separateModules && (missingTranslate || missingCharacter)) {
    warnings.push({ message: '入口引用了包内模块。请在对应模块核对' + [missingCharacter && '武将属性与技能引用', missingTranslate && '名称和说明翻译'].filter(Boolean).join('、') + '，无需在入口重复定义。' })
  }
  if (missingTranslate && !separateModules) {
    warnings.push({ message: '没有发现任何 translate(翻译)定义——游戏里技能/武将/卡牌会显示原始 ID。每个 id 需要 <id> 与 <id>_info 两条。' })
  }

  const enableCount = (code.match(/\benable\s*:/g) || []).length
  const aiCount = (code.match(/\bai\s*:\s*\{/g) || []).length
  if (enableCount > 0 && aiCount === 0) {
    warnings.push({ message: '检测到 enable(主动技)但没有 ai 字段——AI 角色不会正确使用该技能,主动技必须写 ai。' })
  }

  if (missingCharacter && !separateModules) {
    warnings.push({ message: '武将条目通常需要 sex / group / hp / skills 四个字段,请核对。' })
  } else if (kind === 'card' && !separateModules) {
    if (!/\btype\s*:\s*['"]/.test(code)) {
      warnings.push({ message: '请核对卡牌 type 字段(basic/trick/equip/delay)；图片字段应按目标引擎 loader 与 renderer 配置，不要求统一添加 fullskin。' })
    }
    if (!/list\s*:/.test(code)) {
      warnings.push({ message: '未发现 package.card.list：仅设计上需要进入实体牌堆的卡牌才需配置牌堆条目；技能创建、派生或视为牌不一概加入，不要为消除提示改变玩法。' })
    }
  }

  if (effective === 'module' && !/from\s*(['"])[^'"]*noname\.js\1/.test(code)) {
    warnings.push({ message: '未发现直接从 noname.js 导入的语句。常见入口使用 "../../noname.js"。若已核实当前游戏的 import map、模块转发或其他导入方式可用，保留原写法。' })
  }

  if (!errors.length) checkJavaScript(code, file || 'extension.js', before, context, errors, warnings)
  return { ok: errors.length === 0, style: effective, errors, warnings }
}

/** Validate the actual file type; never require entry-only fields in a module. */
export function validateFileCode(input, before = null, context) {
  let target
  try { target = entryFileType(input.file) } catch (error) {
    return { ok: false, errors: [{ message: error.message }], warnings: [] }
  }
  if (target.fileType === 'entry') return { ...validateExtensionCode({ ...input, file: target.file }, before, context), ...target }
  const style = target.fileType === 'json' ? 'json' : 'module'
  const verdict = { ok: true, style, errors: [], warnings: [], ...target }
  if (typeof input.code !== 'string') {
    verdict.errors.push({ message: '待校验内容必须是字符串' })
  } else if (style === 'json') {
    try { JSON.parse(input.code) } catch (error) { verdict.errors.push({ message: 'JSON 格式错误: ' + error.message }) }
  } else {
    const syntax = syntaxCheck(input.code, 'module')
    if (!syntax.ok) verdict.errors.push({ message: syntax.message })
    else if (hasMechanicCandidates(input.code)) {
      const mechanisms = inspectMechanics(input.code, { file: target.file })
      if (!mechanisms.ok) verdict.errors.push(...mechanicErrors(mechanisms))
    }
  }
  if (!verdict.errors.length && style === 'module') checkJavaScript(input.code, target.file, before, context, verdict.errors, verdict.warnings)
  verdict.ok = verdict.errors.length === 0
  return verdict
}

function mechanicErrors(result) {
  return [result.error, ...(result.warnings || [])].filter(Boolean).map(message => ({ message }))
}
