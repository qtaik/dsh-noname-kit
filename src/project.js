import { opendir, lstat } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { assertNoLinkPath, extRootOf, safeFolderPath } from './write.js'
import { readBoundedUtf8, loadPackageSources, modeDefinitions, readGap, PACKAGE_READ_LIMITS } from './package-read.js'
import { simulatePackage, simulationSettings, combineRegistrations } from './project-simulation.js'
import { sourceModel } from './module-parser.js'
import { localImagePath } from './card-checks.js'
import { externalPreviews, IMAGE, mediaKey, mediaRoot, readImage, validFile, validPart } from './project-images.js'
import { mechanicsFromSources } from './mechanics.js'
import { isEntryId } from './entry-id.js'
import { indexHeroSources, heroLinks, heroSource } from './project-hero.js'

const AUDIO = /\.(?:mp3|ogg|wav|m4a|aac|flac|opus)$/i
const groups = new Map(Object.entries({ wei: '魏', shu: '蜀', wu: '吴', qun: '群', jin: '晋', shen: '神', ye: '野', key: 'Key' }))

// Folder names allowed for browsing may be broader than names accepted by the writer.
async function folderRoot(dir, folder) {
  if (!dir || typeof folder !== 'string' || !validPart(folder)) throw new Error('请选择有效的扩展包。')
  const root = join(extRootOf(dir), folder)
  assertNoLinkPath(root)
  if (!(await lstat(root)).isDirectory()) throw new Error('请选择扩展包目录。')
  return root
}

function scalar(node) {
  if (node?.type === 'Literal' && ['number','string','boolean'].includes(typeof node.value)) return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked
}
// Bound both the expansion of repeated/cyclic constants and the resulting string.
function staticValue(node, field, portrait = false) {
  let budget = 128
  const maxLength = 2048
  function read(n, resolve) {
    if (--budget < 0) return
    if (n.type === 'Literal') {
      const v = scalar(n)
      return typeof v === 'string' && v.length > maxLength ? undefined : v
    }
    if (portrait && n.type === 'MemberExpression' && !n.computed && n.property.name === 'length') {
      const value = resolve(n.object, read)
      if (typeof value === 'string') return value.length
    }
    if (portrait && n.type === 'CallExpression' && n.callee.type === 'MemberExpression' &&
        !n.callee.computed && n.callee.property.name === 'slice' && n.arguments.length === 1) {
      const value = resolve(n.callee.object, read), start = resolve(n.arguments[0], read)
      if (typeof value === 'string' && Number.isSafeInteger(start)) return value.slice(start)
    }
    if (n.type === 'BinaryExpression' && n.operator === '+') {
      const left = resolve(n.left, read)
      if (left === undefined) return
      const right = resolve(n.right, read)
      if (right === undefined || typeof left !== 'string' && typeof right !== 'string') return
      const result = left + right
      if (result.length <= maxLength) return result
    }
    if (n.type === 'TemplateLiteral') {
      let result = n.quasis[0].value.cooked
      if (result == null || result.length > maxLength) return
      for (const [i, expr] of n.expressions.entries()) {
        const part = resolve(expr, read), suffix = n.quasis[i+1].value.cooked
        if (part === undefined || suffix == null) return
        result += part + suffix
        if (result.length > maxLength) return
      }
      return result
    }
  }
  return field(node, read)
}
const text = (v, max = 160) => typeof v === 'string' ? v.slice(0, max) : ''
const propKey = p => p.computed || p.kind !== 'init' ? null : p.key?.name ?? scalar(p.key)
function fieldAt(object, key) {
  let value
  for (const p of object?.properties || []) {
    if (p.type === 'SpreadElement' || p.computed) value = undefined
    else if (propKey(p) === key) value = p.value
  }
  return value
}

function groupColor(config, field) {
  return field(config, (object, owner) => owner(fieldAt(object, 'color'), (node, read) => {
    const color = scalar(node)
    if (typeof color === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return color.toLowerCase()
    if (node.type !== 'ArrayExpression' || ![3, 4].includes(node.elements.length)) return
    const rgb = node.elements.slice(0, 3).map(n => scalar(read(n)))
    if (rgb.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
      return '#' + rgb.map(n => n.toString(16).padStart(2, '0')).join('')
    }
  }))
}

function mechanicCalls(node) {
  const refs = new Set(), pending = [node]
  while (pending.length) {
    const item = pending.pop()
    const member = item.type === 'CallExpression' && item.callee
    if (member?.type === 'MemberExpression' && !member.computed && member.object.type === 'Identifier' &&
        member.object.name.startsWith('nnkMechanic_') && ['createSkill','resolve'].includes(member.property.name)) {
      refs.add(member.object.name.slice('nnkMechanic_'.length))
    }
    for (const value of Object.values(item)) {
      if (Array.isArray(value)) { for (const el of value) if (el?.type) pending.push(el) }
      else if (value?.type) pending.push(value)
    }
  }
  return [...refs]
}

export function describe({kind, id, file, start, end, value, field, portrait}, { forImport = false } = {}) {
  if (!value || !isEntryId(id)) return
  const row = { kind, id, file, start, end }
  const raw = (k, index) => value.type === 'ArrayExpression' ? value.elements[index] : fieldAt(value, k)
  const get = (k, index) => field(raw(k, index))
  const str = (k, index) => text(scalar(get(k, index)))
  if (kind === 'skill') {
    if (!['ObjectExpression','CallExpression'].includes(value.type)) return
    const mechanismIds = !forImport || value.type === 'CallExpression' ? mechanicCalls(value) : []
    if (value.type === 'CallExpression' && !mechanismIds.length) return
    if (forImport) row.inherit = str('inherit')
    const audio = raw('audio')
    const names = get('audioname')?.elements?.map(n => scalar(field(n)))
    const aliases = get('audioname2')?.properties?.map(p => [propKey(p), scalar(field(p.value))])
    if (names) row.audioname = names.filter(isEntryId)
    if (aliases) row.audioname2 = Object.fromEntries(aliases.filter(([key, val]) => isEntryId(key) && isEntryId(val)))
    return { ...row, mechanismIds, audio: audio ? staticValue(audio, field) ?? null : undefined }
  }
  if (value.type !== 'ObjectExpression' && !(kind === 'character' && value.type === 'ArrayExpression')) return
  const arr = get('skills', 3)
  const ids = (arr?.elements || []).map(n => scalar(field(n))).filter(isEntryId)
  row.skills = [...new Set(ids)]
  row.dynamic = !!arr && (!arr.elements || ids.length !== arr.elements.length) || !arr && (kind === 'character' || !!fieldAt(value,'skills'))
  if (kind === 'character') {
    row.group = str('group', 1)
    row.faction = groups.get(row.group) || row.group
    row.sex = str('sex', 0)
    row.hp = scalar(get('hp', 2)) ?? null
    row.maxHp = scalar(get('maxHp')) ?? null
    row.hujia = scalar(get('hujia'))
    const tags = get('trashBin', 4)?.elements?.map(n => scalar(field(n))).filter(v => typeof v === 'string') || []
    if (scalar(get('isZhugong')) || tags.includes('zhu')) row.isZhugong = true
    const die = get('dieAudios')
    row.dieAudios = die?.elements?.map(n => scalar(field(n))) || (die ? [scalar(die)] : tags.filter(v => v.startsWith('die:')).map(v => v.slice(4)))
  }
  const img = kind==='card' ? raw('image') || raw('img') : raw('img')
  const ref = staticValue(img, field)
  row.img = typeof ref === 'string' ? ref : ''
  row.customImage = !!img
  if (kind==='card') {
    row.type = str('type')
    if (ref===true) row.assetImage = true
    const alias = raw('cardimage')
    if (alias) {
      const target = staticValue(alias,field)
      if (target!==id && target!=='') row.cardimage = isEntryId(target) ? target : null
    }
    if (!img || ref==='') {
      row.customImage = value.properties.some(p=>p.computed || p.type==='SpreadElement')
      if (scalar(get('fullskin'))===true) row.defaultImage = id+'.png'
      else if (scalar(get('fullimage'))===true) row.defaultImage = id+'.jpg'
      const mode = staticValue(raw('modeimage'),field)
      if (isEntryId(mode)) row.modeimage = mode
    }
    return row
  }
  if (!img || ref === '') {
    const extra = raw('trashBin', 4)
    const tags = field(extra, (list, owner) => list.elements?.map(n => staticValue(n, owner)))
    const tag = tags?.find(t => /^(img:|ext:|db:|mode:|character:|extension\/)/.test(t))
    row.img = tag?.replace(/^img:/, '') || ''
    // An unresolved tag may point outside this package. Don't substitute a namesake.
    if (tag || tags?.includes(undefined) || (extra && !tags && extra.type !== 'Literal')) row.customImage = true
  }
  if (!row.customImage && portrait) {
    const ref = portrait.image && staticValue(portrait.image, portrait.field, true)
    row.img = typeof ref === 'string' ? ref : ''
    row.customImage = true
    if (row.img.includes('/*/')) row.styleImage = true
  }
  return row
}

async function mediaIndex(root, coverage) {
  const found = new Map(), incomplete = new Set()
  let count = 0
  async function visit(rel, depth) {
    if (depth > 6) {
      incomplete.add(rel.split('/')[0])
      readGap(coverage,'media-incomplete',rel,'素材目录层数超出扫描范围。')
      return
    }
    const dir = join(root,rel)
    assertNoLinkPath(dir)
    const iter = await opendir(dir)
    for await (const ent of iter) {
      if (++count > 24000) throw new Error('素材条目超过 24000 项。')
      if (!validPart(ent.name) || ent.name === 'backup') continue
      const file = posix.join(rel,ent.name)
      if (ent.isSymbolicLink()) { incomplete.add(rel.split('/')[0]); readGap(coverage,'media-link',file,'跳过目录链接或符号链接。'); continue }
      if (ent.isDirectory() && (rel || mediaRoot(ent.name))) await visit(file,depth+1)
      if (!ent.isFile() || !validFile(file) || !(IMAGE.test(file) || AUDIO.test(file) || /\.(?:mp4|webm|m4v|mov|ogv)$/i.test(file))) continue
      found.set(mediaKey(file),file)
    }
  }
  try { await visit('',0) }
  catch (error) { incomplete.add(''); readGap(coverage,'media-incomplete','',error.message) }
  return {found, incomplete}
}
function pictureCandidates(row, folder, variants) {
  if (!row) return []
  const ref = row.img.trim().replaceAll('\\','/').replace(/^img:/,'')
  if (/^(?:\.\/)?image\/(?:character|card|mode)\//i.test(ref) || !ref && row.modeimage) return []
  let path = ref
  if (row.styleImage) {
    const prefix = ['ext:'+folder+'/', 'extension/'+folder+'/'].find(p => ref.startsWith(p))
    const match = variants.get(mediaKey(prefix ? ref.slice(prefix.length) : path))
    return match ? [match] : []
  }
  if (/^(?:ext:|(?:\.\/)?extension\/)/.test(ref)) {
    try { path = localImagePath(ref,folder) } catch { return [] }
    if (!path) return []
  }
  if (path && validFile(path) && IMAGE.test(path) && (!path.includes('/') || mediaRoot(path.split('/')[0]))) {
    if (path !== ref || path.includes('/')) return [path]
    return [path,'assets/'+row.kind+'/'+path,variants.get(mediaKey('assets/'+row.kind+'/*/'+path))].filter(Boolean)
  }
  if (row.assetImage) return ['assets/card/'+row.id+'.png']
  if (row.customImage) return []
  const candidates = row.defaultImage ? [row.defaultImage] : []
  for (const dir of ['image/', 'image/'+row.kind+'/', row.kind+'/', 'images/', '', 'assets/'+row.kind+'/']) {
    for (const ext of ['jpg','png','webp','jpeg','gif']) candidates.push(dir+row.id+'.'+ext)
  }
  if (row.kind==='character') for (const ext of ['jpg','png','webp','jpeg','gif']) {
    const match = variants.get(mediaKey('assets/character/*/'+row.id+'.'+ext))
    if (match) candidates.push(match)
  }
  return candidates
}
async function addMedia(entries, folder, media, preview) {
  const { found, incomplete } = media, lookup = file => found.get(mediaKey(file))
  // 只在当前包里按目录层级匹配一个可变样式目录。多个样式并存时不能替玩家选择。
  const variants = new Map()
  for (const [path,file] of found) {
    if (!IMAGE.test(path) || !/^(?:assets|image|images)\/(?:character|card)\/[^/]+\/[^/]+$/.test(path)) continue
    const key = path.replace(/\/[^/]+\/([^/]+)$/, '/*/$1')
    variants.set(key,variants.has(key) ? null : file)
  }
  const skills = new Map()
  for (const s of entries.filter(t => t.kind === 'skill')) {
    const audio = s.audio
    const prefix = 'ext:'+folder+'/audio/skill:'
    const count = typeof audio === 'string' && audio.startsWith(prefix) ? Number(audio.slice(prefix.length)) : 0
    const files = []
    let state = 'unknown'
    if (Number.isInteger(count) && count > 0 && count <= 300) {
      for (let j=1;j<=count;j++) {
        const file = lookup('audio/skill/'+s.id+j+'.mp3')
        if (file) files.push(file)
      }
      state = files.length === count ? 'ready' : 'missing'
    } else if (audio === false) state = 'off'
    else if (audio === undefined) {
      const f = lookup('audio/skill/'+s.id+'1.mp3') || lookup('audio/skill/'+s.id+'.mp3')
      if (f) files.push(f)
      else state = 'none'
    }
    if (incomplete.size && state !== 'ready' && state !== 'off') state = 'unknown'
    s.voice = state
    s.audioFiles = files
    if (!s.ambiguous) skills.set(s.id,s)
  }
  const cards = new Map(entries.filter(r=>r.kind==='card').map(r=>[r.id,r.ambiguous ? null : r]))
  const probes = []
  for (const h of entries.filter(t => ['character','card'].includes(t.kind))) {
    // 引擎先用 cardimage 选定牌，再读取目标牌的 image，不递归追溯别名。
    const owner = h.cardimage===undefined ? h : cards.get(h.cardimage)
    const candidates = pictureCandidates(owner,folder,variants)
    h.picture = candidates.map(lookup).find(Boolean) || ''
    delete h.artPath
    delete h.artNote
    delete h.remote
    h.art = h.picture ? 'ready' : !candidates.length || incomplete.size || owner?.assetImage ? 'unknown' : 'missing'
    if (!h.picture && owner!==null) {
      probes.push(preview(h, owner, h.cardimage))
      if (probes.length===16) await Promise.all(probes.splice(0))
    }
    if (owner?.styleImage) h.artNote = h.picture ? '按包内唯一匹配的样式预览，游戏内以实际设置为准。' : '图片样式取决于游戏设置，无法唯一确定。'
    const states = h.skills.map(id=>skills.get(id)?.voice || 'unknown')
    h.voice = states.includes('missing') ? 'missing' : h.dynamic || states.includes('unknown') ? 'unknown'
      : !states.length ? (h.kind === 'character' ? 'noSkills' : 'unknown')
      : states.includes('none') ? 'none' : states.includes('ready') ? 'ready' : 'off'
  }
  await Promise.all(probes)
}

function lineCounter(code) {
  const positions = []
  for (let i=code.indexOf('\n');i>=0;i=code.indexOf('\n',i+1)) positions.push(i)
  return offset => {
    let lo=0, hi=positions.length
    while (lo<hi) { const mid=(lo+hi)>>1; if (positions[mid]<offset) lo=mid+1; else hi=mid }
    return lo+1
  }
}

// 只在源码快照完整、静态索引仍有缺项时补充。已明确指向缺失文件或网址不需要再运行代码。
function needsSupplement(entries, model, mechanics) {
  if (!entries.length && !mechanics.length) return true
  if (model.unresolved.length || model.errors.length || model.registrations.some(r=>r.dynamic)) return true
  const skills = new Map(entries.filter(r=>r.kind==='skill').map(r=>[r.id,r]))
  return entries.some(row=>{
    if (row.ambiguous) return false
    if (row.kind==='skill') return false
    if (row.name===row.id || row.dynamic || row.cardimage===null) return true
    if (row.kind==='character' && (!row.group || row.hp==null || !row.sex)) return true
    if ((row.customImage && !row.img && !row.assetImage) || (row.styleImage && !row.picture)) return true
    return row.skills?.some(id=>!skills.has(id) || skills.get(id).name===id)
  })
}

let simulating
export async function simulateProject(dir,folder,request,signal,home){
  const settings=simulationSettings(request)
  if(simulating?.signal?.aborted) await simulating.work.catch(()=>{})
  signal?.throwIfAborted()
  if(simulating)throw Error('已有扩展正在模拟加载，请稍后再试。')
  const work=buildProject(dir,folder,settings,signal,home)
  simulating={work,signal}
  try {return await work}
  finally {simulating=null}
}

export async function readProject(dir,folder,home){
  return buildProject(dir,folder,null,null,home)
}

async function buildProject(dir, folder, settings, signal, home) {
  const root = await folderRoot(dir,folder)
  const {modules,coverage} = await loadPackageSources(root)
  const canSupplement=modules.has('extension.js') && !coverage.gaps.length
  signal?.throwIfAborted()
  let registration
  if(settings){
    if(settings.snapshot!==coverage.snapshot)throw Error('扩展源码已经变化，请刷新项目后再模拟。')
    if(coverage.gaps.length)throw Error('未能完整读取扩展源码，暂时无法模拟。')
    registration=await simulatePackage(dir,root,folder,modules,settings,signal)
    signal?.throwIfAborted()
  }
  const warnings = [], rows = [], labels = new Map(), descriptions = new Map(), details = new Map()
  const groupFallbacks = new Map()
  const nestedCards = new Map()
  const entry = modules.has('extension.js') ? 'extension.js' : modules.keys().next().value
  let runtimeRegistration=false
  const model = entry && sourceModel(modules.get(entry), {
    file:entry, modules, allModules:true,
    projectDynamic() { runtimeRegistration=true },
    projectEntry(data) {
      const row = describe(data)
      if (!row) return
      rows.push(row)
      const name = data.cardText?.get(row.id)
      if (name) nestedCards.set(row.id,{name,description:data.cardText.get(row.id+'_info')})
      if (row.kind==='character' || row.kind==='skill') details.set(row,heroLinks(data,{scalar,fieldAt,propKey}))
    },
    projectGroupFallback(id, value) {
      const name = text(value)
      groupFallbacks.set(id, groupFallbacks.has(id) && groupFallbacks.get(id) !== name ? '' : name)
    },
    projectGroup(id, short, full, config, field) {
      const badge = text(staticValue(short, field)), name = text(staticValue(full, field)) || badge
      if (!name) return
      const previous = labels.get(id)
      if (previous === null || previous && (previous.name !== name || previous.badge !== badge)) labels.set(id, null)
      else labels.set(id, {name, badge, color:groupColor(config, field)})
    },
  })
  for (const error of model?.errors || []) readGap(coverage,'parse-failed',error.file,error.message)
  for (const gap of model?.unresolved || []) readGap(coverage,'unresolved',gap.file,gap.reason)
  for (const t of model?.tables || []) {
    if (t.kind !== 'translate') continue
    nestedCards.delete(t.id)
    if (!t.id.endsWith('_info') || !t.literalValue) continue
    const id = t.id.slice(0,-5)
    descriptions.set(id,descriptions.has(id) ? '' : text(t.literalValue,3500))
  }
  for (const mode of modeDefinitions(model)) rows.push(mode)
  const data = mechanicsFromSources(modules)
  const distinct = new Map(), counts = new Map()
  for (const row of rows) distinct.set(JSON.stringify([row.file,row.start,row.kind,row.id]),row)
  const entries = [...distinct.values()]
  const lines = new Map([...modules].map(([file,code])=>[file,lineCounter(code)]))
  for (const row of entries) {
    const key = row.kind+':'+row.id
    counts.set(key,(counts.get(key)||0)+1)
  }
  const known = new Set(data.mechanics.filter(m=>m.kind!=='global-rule').map(m=>m.id))
  for (const row of entries) {
    row.ambiguous = counts.get(row.kind+':'+row.id)>1
    const nested = row.kind==='card' && !row.ambiguous && !model.displayNames.has(row.id) ? nestedCards.get(row.id) : undefined
    row.name = text(row.menuName) || text(model.displayNames.get(row.id)) || text(nested?.name) || row.id
    row.description = descriptions.get(row.id) ?? text(nested?.description,3500)
    if (row.kind === 'character') Object.assign(row, model.characterText.get(row.id))
    row.line = lines.get(row.file)?.(row.start) || 1
    if (row.group) {
      const group = labels.get(row.group)
      const label = model.displayNames.get(row.group) ?? groupFallbacks.get(row.group)
      row.faction = group?.name || groups.get(row.group) || text(label) || row.group
      if (group?.badge) row.factionShort = group.badge
      if (group?.color) row.factionColor = group.color
    }
    if (row.mechanismIds) row.mechanismIds = row.mechanismIds.filter(id=>known.has(id))
  }
  await indexHeroSources(root,modules,coverage.snapshot,entries,model?.tables,details)
  const media = await mediaIndex(root,coverage)
  const preview = externalPreviews(dir,root,folder,coverage.snapshot,media.found,home)
  await addMedia(entries,folder,media,preview)
  const supplement = !registration && canSupplement && (runtimeRegistration || needsSupplement(entries,model,data.mechanics))
  let simulation
  if(registration){
    const previews=new Map(entries.filter(r=>r.picture).map(r=>[r,{picture:r.picture,artPath:r.artPath}]))
    simulation=combineRegistrations(entries,registration,settings.automatic)
    coverage.staticOnly=false
    coverage.runtimeEvaluated=true
    for(const row of entries){
      if(row.group&&row.group===row.faction)row.faction=groups.get(row.group)||row.group
    }
    await addMedia(entries,folder,media,preview)
    for(const [row,local] of previews){
      if(!row.picture&&/^https?:\/\//i.test(row.img)){
        Object.assign(row,local)
        row.artNote='加载时引用网络图片，当前预览本地文件。'+(row.remote?'来源：'+row.remote.host:'')
      }
    }
  }
  if (!media.found.size && !media.incomplete.size && entries.some(r => r.art === 'missing')) {
    warnings.push('本包未扫描到图片或音视频，请核对素材是否已安装到当前扩展目录。')
  }
  const files = [...modules.keys()]
  let version = ''
  try {
    const meta = await readBoundedUtf8(root,join(root,'info.json'),PACKAGE_READ_LIMITS.metadataBytes)
    files.push('info.json')
    version = text(JSON.parse(meta.code).version,60)
  } catch (error) { if (error.code !== 'ENOENT') warnings.push('无法解析 info.json。') }
  let editable = true
  try { safeFolderPath(dir,folder) } catch { editable=false }
  if (!editable) warnings.push('目录名超出工坊写入支持范围，仅供浏览。')
  if (!entry) warnings.push('没有可读取的 JavaScript 文件。')
  if (entries.some(t=>t.ambiguous)) warnings.push('部分 ID 有多个来源，已停用这些条目的编辑入口。')
  return {ok:true, folder, version, editable, entries, files, simulation, supplement, media:[...media.found.values()], mechanics:data.mechanics,
    warnings:[...warnings,...(data.warnings||[])],coverage}
}

export async function readHeroSource(dir,folder,selection) {
  return heroSource(await folderRoot(dir,folder),selection)
}

// 导入列表只按当前武将的立绘引用或常规文件名查找，不为缩略图重扫整个扩展。
export async function readIndexedPortrait(dir, folder, hero) {
  const root = await folderRoot(dir, folder)
  for (const file of pictureCandidates(hero, folder, new Map())) {
    try { return await readImage(dir, root, file) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  const preview = {}
  await externalPreviews(dir, root, folder, '', new Map())(preview, hero)
  if (preview.picture) return readImage(dir, root, preview.picture)
  throw Error('未找到本地立绘。')
}

export async function readProjectImage(dir,folder,file,home) {
  const root = await folderRoot(dir,folder)
  return readImage(dir,root,file,home)
}

export async function readProjectSource(dir,folder,file,line) {
  if (!validFile(file) || (file!=='info.json' && !file.endsWith('.js')) || file.split('/').some(p=>['backup','node_modules'].includes(p))) throw new Error('无效的源码路径。')
  const root = await folderRoot(dir,folder)
  const {code} = await readBoundedUtf8(root,join(root,file))
  // The reader scrolls and searches one bounded snapshot. A line request is a short excerpt.
  if (line === null) return {ok:true, file, first:1, code, clipped:false}
  const first = Number.isSafeInteger(line) && line>0 ? line : 1
  let offset=0
  for (let n=1;n<first;n++) {
    offset=code.indexOf('\n',offset)+1
    if (!offset) throw new Error('目标行不存在，请刷新项目。')
  }
  const part = code.slice(offset,offset+64000).split('\n',120).join('\n')
  return {ok:true, file, first, code:part, clipped:offset+part.length<code.length}
}
