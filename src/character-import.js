import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { builtinRoot } from './detect.js'
import { characterPacks, supplementTips } from './catalog.js'
import { describe, readIndexedPortrait, readProject, simulateProject } from './project.js'
import { inspectReadFile } from './package-read.js'
import { isEntryId } from './entry-id.js'
import { extensionRevision } from './write.js'
import { IMAGE, readImage, validFile } from './project-images.js'

function candidates(entries, names) {
  return entries.filter(e => e.kind === 'character' && isEntryId(e.id))
    .map(({ id, name, picture }) => ({ id, name: name || names?.get(id) || id, ...(picture ? { picture } : {}) }))
}

// 同包优先。跨包只取唯一定义，不用同名技能猜测原武将。
function register(map, row) {
  map.set(row.id, row.ambiguous || map.has(row.id) ? null : row)
}

function indexRows(rows) {
  const heroes = new Map(), skills = new Map()
  for (const row of rows) {
    if (row.kind === 'character') register(heroes, row)
    if (row.kind === 'skill') register(skills, row)
  }
  return { heroes, skills }
}

function tipName({ name, type }) {
  return type === 'skill' ? '〖' + name + '〗' : type === 'card' ? '【' + name + '】' : name
}

function description(value, tips) {
  if (!Array.isArray(value)) return value
  let text = ''
  for (const part of value) {
    const word = typeof part === 'string' ? part : part.name ? tipName(part) : tips.get(part.id)
    if (word === undefined) return
    text += word
  }
  return text
}

// 第一次解析时同时收集本体武将、技能和跨包译名。缓存只留表单所需数据，不持有源码或语法树。
async function buildIndex(dir, source) {
  const builtin = source === 'builtin', rows = new Map()
  function collect(data, pack) {
    if (data.kind !== 'character' && !(builtin && data.kind === 'skill')) return
    const row = describe(data, { forImport: true })
    if (!row) return
    if (!rows.has(pack)) rows.set(pack, [])
    rows.get(pack).push(row)
  }
  const { root, packages, coverage } = await characterPacks(dir, source, collect)
  const names = new Map(), skills = new Map(), byPack = new Map()
  for (const [pack, entries] of rows) byPack.set(pack, indexRows(entries))
  if (builtin) {
    const texts = new Map(), tips = new Map(), refs = new Set(), labels = new Map()
    for (const p of packages) {
      p.descriptions = new Map()
      for (const [id, label] of p.characterText || []) if (!labels.has(id)) labels.set(id, label)
      for (const [id, name] of p.names) if (name && !names.has(id)) names.set(id, name)
      for (const t of p.tables) {
        if (t.kind === 'skill' || t.kind === 'card') {
          if (t.name) tips.set(t.id, tipName({ name: t.name, type: t.kind }))
        } else if (t.kind === 'translate' && t.id.endsWith('_info')) {
          const text = t.literalValue ?? t.displayParts
          p.descriptions.set(t.id, text)
          if (!texts.has(t.id)) texts.set(t.id, text)
          for (const part of t.displayParts || []) {
            if (!part.id) continue
            if (part.name) tips.set(part.id, tipName(part))
            else refs.add(part.id)
          }
        }
      }
    }
    const missing = [...refs].filter(id => !tips.has(id) && !names.has(id))
    if (missing.length) await supplementTips(root, missing, tips)
    for (const id of refs) if (!tips.has(id) && names.has(id)) tips.set(id, names.get(id))
    for (const p of packages) {
      for (const row of rows.get(p.pack) || []) {
        row.name = p.names.get(row.id) || names.get(row.id) || row.id
        if (row.kind === 'character') {
          Object.assign(row, p.characterText?.get(row.id) || labels.get(row.id))
        } else {
          // 与本体完成技能注册时相同，只在缺少自己的译名、说明时沿用 inherit。
          if (row.inherit && !names.has(row.id)) row.name = names.get(row.inherit) || row.name
          let key = row.id + '_info'
          if (row.inherit && !texts.has(key)) key = row.inherit + '_info'
          const text = p.descriptions.has(key) ? p.descriptions.get(key) : texts.get(key)
          row.description = description(text, tips)
          register(skills, row)
        }
      }
    }
  }
  const packs = packages.map(p => ({ pack: p.pack, entries: candidates(p.tables, names) }))
  return { listing: { ok: true, partial: !coverage.complete, packs }, byPack, skills }
}

// 每种来源只保留当前游戏的一份，打开和导入共用进行中的读取。包内的外部编辑可手动刷新。
const indexes = new Map()
async function characterIndex(dir, source, refresh = false) {
  const folder = source === 'builtin' ? 'character' : 'extension'
  const base = source === 'builtin' ? builtinRoot(dir) : dir
  const stamp = (await lstat(join(base, folder)).catch(() => null))?.mtimeMs
  const revision = source === 'extension' ? extensionRevision : 0
  const cached = indexes.get(source)
  if (!refresh && cached?.dir === dir && cached.base === base && cached.stamp === stamp && cached.revision === revision) return cached.promise
  const promise = buildIndex(dir, source)
  indexes.set(source, { dir, base, stamp, revision, promise })
  try { return await promise } catch (error) {
    if (indexes.get(source)?.promise === promise) indexes.delete(source)
    throw error
  }
}

export async function listCharacters(dir, source, refresh) {
  if (!['builtin', 'extension'].includes(source)) throw Error('请选择武将来源。')
  return (await characterIndex(dir, source, refresh)).listing
}

function builtinPortrait(hero) {
  return hero.img?.replace(/^character:(.+)$/, 'image/character/$1.jpg') || (!hero.customImage && 'image/character/' + hero.id + '.jpg')
}

// 只查选择器已有的索引。图片请求不能触发建表，也不接受客户端指定的本体文件路径。
export async function readCharacterImage(dir, source, pack, id) {
  const index = indexes.get(source)
  const hero = index?.dir === dir && (await index.promise).byPack.get(pack)?.heroes.get(id)
  if (!hero) throw Error('未找到对应的武将。')
  return source === 'builtin' ? readImage(dir, index.base, builtinPortrait(hero)) : readIndexedPortrait(dir, pack, hero)
}

function portraitPath(pack, hero) {
  if (!pack) return builtinPortrait(hero)
  if (hero.art === 'ready') return hero.picture?.startsWith('ref:') ? hero.artPath : 'extension/' + pack + '/' + hero.picture
}

// 只将能定位到的本地 MP3 放进原有配音字段。动态选音由 AI 看源码判断。
async function voices(local, paths, label, warnings) {
  const files = []
  for (const path of paths.slice(0, 10)) {
    const file = typeof path === 'string' && /\.mp3$/i.test(path) && await local(path)
    if (file) files.push(file)
  }
  if (paths.length !== files.length) warnings.add(label + '配音未完全定位')
  return files
}

// 部分扩展在触发时直接调用 playAudio，沿用工作台已扫描的素材清单，不执行技能。
function namedVoices(media, pack, kind, id, warnings) {
  const prefix = 'audio/' + kind + '/' + id
  const files = media.filter(path => path.startsWith(prefix) && /^\d*\.mp3$/i.test(path.slice(prefix.length)))
  if (files.length) warnings.add('部分配音按来源包内文件名匹配，请核对')
  return files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(f => 'extension/' + pack + '/' + f)
}

function voiceAlias(row, hero) {
  return row?.audioname2?.[hero.id] || (isEntryId(row?.audio) && !/^(?:true|false|\d+)$/.test(row.audio) ? row.audio : '')
}

function skillPaths(row, hero, pack, media, warnings) {
  const id = row.id + (row.audioname?.includes(hero.id) ? '_' + hero.id : '')
  if (pack && row.voice === 'ready' && id === row.id) return row.audioFiles.map(f => 'extension/' + pack + '/' + f)
  const audio = row.audio
  if (audio === false) return []
  if (audio === undefined) return namedVoices(media, pack, 'skill', id, warnings)
  if (typeof audio === 'string' && /^ext:.+\.mp3$/i.test(audio)) return [audio.replace(/^ext:/, 'extension/')]
  const match = /^(?:(ext:[^:]+|skill):)?(true|\d+)$/.exec(audio)
  if (!match) return [null]
  const prefix = match[1]?.startsWith('ext:') ? match[1].replace(/^ext:/, 'extension/') : 'audio/skill'
  return numbered(prefix, id, match[2])
}

function numbered(prefix, id, count) {
  if (count === 'true') return [prefix + '/' + id + '.mp3']
  // 多保留一项供表单提示超出十句上限。
  return Array.from({ length: Math.min(11, Number(count)) }, (_, i) => prefix + '/' + id + (i + 1) + '.mp3')
}

function deathPaths(hero, pack, media, warnings) {
  if (!hero.dieAudios?.length) {
    const files = namedVoices(media, pack, 'die', hero.id, warnings)
    return files.length ? files : ['audio/die/' + hero.id + '.mp3']
  }
  return hero.dieAudios.flatMap(ref => {
    if (!ref) return
    if (isEntryId(ref)) return 'audio/die/' + ref + '.mp3'
    if (typeof ref === 'string' && ref.startsWith('ext:')) {
      const path = ref.replace(/^ext:/, 'extension/')
      const match = /^(.+):(true|\d+)$/.exec(path)
      if (!match) return path
      return numbered(match[1], hero.id, match[2])
    }
    if (typeof ref === 'string' && ref.endsWith('.mp3')) return 'audio/' + (ref.includes('/') ? '' : 'die/') + ref
  })
}

export async function importCharacter(dir, { source, pack, id, automatic }, signal, home) {
  if (!['extension', 'builtin'].includes(source) || !pack) throw Error('请选择来源包。')
  const extension = source === 'extension' ? pack : ''
  const warnings = new Set()
  let entries, builtin, media = []
  if (extension) {
    let project = await readProject(dir, pack, home)
    if (automatic && project.supplement) {
      try {
        project = await simulateProject(dir, pack, { snapshot: project.coverage.snapshot, mode: 'identity', automatic: true }, signal, home)
      } catch (error) { warnings.add('仅使用静态结果，' + error.message) }
    }
    if (!id) return { ok: true, entries: candidates(project.entries), warnings: [...warnings] }
    media = project.media
    entries = indexRows(project.entries)
  } else {
    builtin = await characterIndex(dir, 'builtin')
    entries = builtin.byPack.get(pack)
  }

  const hero = entries?.heroes.get(id)
  if (!hero) throw Error('未能唯一定位这名武将，请核对来源包及 ID。')
  async function findSkill(key) {
    if (entries.skills.has(key)) return entries.skills.get(key)
    builtin ??= await characterIndex(dir, 'builtin')
    return builtin.skills.get(key)
  }
  const game = builtinRoot(dir)
  async function local(file) {
    if (!validFile(file)) return
    const base = file.startsWith('extension/') ? dir : game
    const path = join(base, file)
    try { if ((await inspectReadFile(base, path)).size) return path } catch {}
  }
  const picture = portraitPath(extension, hero)
  const image = IMAGE.test(picture) && await local(picture)
  if (!image) warnings.add('未定位本地立绘')
  if (hero.dynamic) warnings.add('部分技能由运行时生成')
  const dieAudios = await voices(local, deathPaths(hero, extension, media, warnings), '阵亡', warnings)
  const skills = []
  for (const key of hero.skills) {
    const skill = await findSkill(key)
    const name = skill?.name || key
    if (!skill?.description) warnings.add(name + '的实现或原文需要核对')
    const alias = voiceAlias(skill, hero)
    const voice = alias ? await findSkill(alias) : skill
    const paths = voice ? skillPaths(voice, hero, extension, media, warnings) : alias ? [null] : []
    const audios = await voices(local, paths, name, warnings)
    skills.push({ name, sourceId: key, desc: skill?.description || '', audios,
      builtinAudio: !!audios.length && paths.every(path => path?.startsWith('audio/')) })
  }
  const sex = { male: '男', female: '女', double: '双性', none: '无性' }[hero.sex] || hero.sex
  const info = [hero.faction || hero.group, sex, hero.hp != null && '体力 ' + hero.hp,
    hero.maxHp != null && '体力上限 ' + hero.maxHp, hero.hujia && '护甲 ' + hero.hujia,
    hero.isZhugong && '主公', hero.characterTitle && '称号 ' + hero.characterTitle,
    hero.characterIntro && '简介 ' + hero.characterIntro].filter(Boolean).join('，')
  return { ok: true, origin: { source, pack, id, name: hero.name, file: hero.file }, title: hero.name,
    charInfo: info, skills, picture: hero.picture, image: image || '', dieAudios, warnings: [...warnings] }
}
