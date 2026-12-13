import { createHash } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { isEntryId } from './entry-id.js'
import { PACKAGE_READ_LIMITS, readIndexedSlices } from './package-read.js'

// Only offsets, hashes and static links survive the scan. Do not retain the AST or source strings.
const indexes = new Map()
const refresh = () => new Error('项目索引已变化，请刷新项目后重新查看武将源码。')

function add(map, key, item) {
  const set=map.get(key)||new Set()
  set.add(item)
  map.set(key,set)
}

export function heroLinks({kind,id,file,start,end,value,source,field}, {scalar,fieldAt,propKey}) {
  const links=new Set(), nested=new Set(), candidates=new Set()
  const info={links,nested,candidates}
  if (source && (source!==file || value.start<start || value.end>end+1)) {
    info.definition={file:source,start:value.start,end:value.end-1}
  }
  if(kind!=='skill')return info

  function names(node,to) {
    const resolved=field(node)
    for(const item of resolved?.elements||[resolved]){
      const key=scalar(field(item))
      if(isEntryId(key))to.add(key)
    }
  }
  const seen=new Set()
  function metadata(node,parent,depth) {
    if(!node || seen.has(node) || depth>12)return
    seen.add(node)
    for(const key of ['group','inherit','global','derivation']) names(fieldAt(node,key),links)
    const sub=field(fieldAt(node,'subSkill'))
    for(const prop of sub?.properties||[]) {
      const key=propKey(prop)
      if(!isEntryId(key))continue
      const child=parent+'_'+key
      nested.add(child)
      metadata(field(prop.value),child,depth+1)
    }
  }
  const body=value.type==='CallExpression'?field(value.arguments[0]):value
  metadata(body,id,0)
  const pending=[value]
  let grants=false
  while(pending.length){
    const n=pending.pop()
    if(n.type==='CallExpression'&&n.callee.type==='MemberExpression'){
      const fn=n.callee.computed?scalar(n.callee.property):n.callee.property.name
      if(['addSkill','addSkills','addTempSkill','addTempSkills','addAdditionalSkill','addAdditionalSkills','addGlobalSkill','changeSkills'].includes(fn)){
        grants=true
        names(n.arguments[fn.startsWith('addAdditional')?1:0],links)
      }
    }
    for(const child of Object.values(n)) {
      if(Array.isArray(child)){for(const v of child)if(v?.type)pending.push(v)}
      else if(child?.type)pending.push(child)
    }
  }
  // Only consider a list of possible skill IDs if this skill actually grants skills.
  if(grants)names(fieldAt(body,'list'),candidates)
  return info
}

function descriptor(entry) {
  return JSON.stringify([entry.id,entry.file,entry.start])
}

export async function indexHeroSources(root,modules,snapshot,entries,tables,details) {
  const heroes=new Map(), skills=new Map(), translations=new Map(), files=new Map()
  const spans=new Map()
  function range({file,start,end}){
    const code=modules.get(file)
    if(!code || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<0 || end<start || end>=code.length) return
    const key=JSON.stringify([file,start,end])
    if(!spans.has(key)){
      const part={file,start,end}
      spans.set(key,part)
      add(files,file,part)
    }
    return spans.get(key)
  }
  for(const r of entries){
    if(!['character','skill'].includes(r.kind))continue
    const info=details.get(r)
    const parts=[range(r)]
    if(info?.definition)parts.push(range(info.definition))
    const item={id:r.id,name:r.name,parts:parts.filter(Boolean),info}
    if(r.kind==='character'){
      heroes.set(descriptor(r),{...item,skills:r.skills,dynamic:r.dynamic})
    }else skills.set(r.id,r.ambiguous?null:item)
  }
  if(!heroes.size){indexes.delete(root);return}
  for(const t of tables||[]){
    if(t.kind!=='translate')continue
    const part=range(t)
    if(part)add(translations,t.id,part)
  }
  const stamps=new Map()
  for(const [file,parts] of files){
    const code=modules.get(file)
    // AST offsets are UTF-16 code units. Convert them to UTF-8 byte offsets in one forward pass.
    let pos=0,offset=0,line=1,lineStart=0
    for(const part of [...parts].sort((a,b)=>a.start-b.start)){
      const prefix=code.slice(pos,part.start)
      offset+=Buffer.byteLength(prefix)
      for(let i=prefix.indexOf('\n');i>=0;i=prefix.indexOf('\n',i+1)){line++;lineStart=pos+i+1}
      pos=part.start
      const body=code.slice(part.start,part.end+1)
      part.line=line
      part.offset=offset
      part.length=Buffer.byteLength(body)
      part.hash=createHash('sha256').update(body).digest('hex')
      const indent=part.start-lineStart<=160?code.slice(lineStart,part.start):''
      part.indent=/^[\t ]+$/.test(indent)?Buffer.from(indent).toString():''
    }
    try { stamps.set(file,await lstat(join(root,file))) } catch { /* A stale file is reported when its source is requested. */ }
  }
  indexes.delete(root)
  indexes.set(root,{snapshot,heroes,skills,translations,stamps})
  if(indexes.size>8)indexes.delete(indexes.keys().next().value)
}

export async function heroSource(root, {snapshot,id,file,start}) {
  const index=indexes.get(root)
  const hero=index?.heroes.get(descriptor({id,file,start}))
  if(!hero || !index.snapshot || snapshot!==index.snapshot)throw refresh()
  const {skills,translations,stamps}=index
  const groups=[], files=new Map(), used=new Set(), warnings=new Set()
  let bytes=0
  function include(item,kind,via=''){
    const parts=[]
    function push(part,translation=false) {
      if(!part||used.has(part))return
      used.add(part)
      bytes+=part.length
      if(bytes>PACKAGE_READ_LIMITS.fileBytes)throw new Error('该武将的关联源码超过只读上限，请分别查看各项技能。')
      add(files,part.file,part)
      parts.push({part,translation})
    }
    function translate(key){
      const hits=translations.get(key)
      if(hits?.size===1)push(hits.values().next().value,true)
      else if(hits?.size>1)warnings.add('翻译 '+key+' 存在多个来源，已略过。')
    }
    if(kind==='character')for(const part of item.parts)push(part)
    translate(item.id)
    if(kind==='character'){
      translate(item.id+'_prefix')
      translate(item.id+'_ab')
    }else{
      translate(item.id+'_info')
      for(const part of item.parts)push(part)
      for(const key of item.info.nested){
        translate(key)
        translate(key+'_info')
      }
    }
    if(parts.length)groups.push({kind,id:item.id,name:item.name,via,parts})
  }
  include(hero,'character')
  if(hero.dynamic)warnings.add('部分技能由运行时生成，仅显示能定位的源码。')
  const queue=hero.skills.map(id=>({id,via:''})), visited=new Set()
  for(const {id,via} of queue){
    if(visited.has(id))continue
    visited.add(id)
    const skill=skills.get(id)
    if(!skill){
      warnings.add('技能 '+id+(skills.has(id)?' 存在多个定义，已略过。':' 未在本包内定位。'))
      continue
    }
    include(skill,via?'linked':'skill',via)
    const {links,nested,candidates}=skill.info
    for(const key of links)if(!nested.has(key)&&!visited.has(key))queue.push({id:key,via:skill.name})
    for(const key of candidates)if(skills.has(key)&&!visited.has(key))queue.push({id:key,via:skill.name})
  }
  if(!groups.length)throw refresh()
  const text=new Map()
  for(const [file,parts] of files){
    const stamp=stamps.get(file)
    if(!stamp)throw refresh()
    const result=await readIndexedSlices(root,join(root,file),stamp,parts)
    for(const [part,code] of result)text.set(part,code)
  }
  return {ok:true,id:hero.id,name:hero.name,warnings:[...warnings],groups:groups.map(group=>({
    ...group,parts:group.parts.map(({part,translation})=>({
      file:part.file,line:part.line,code:text.get(part),indent:part.indent,translation
    }))
  }))}
}
