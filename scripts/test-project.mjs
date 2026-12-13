import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, readdir, truncate } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { readProject, readHeroSource, readProjectImage, readProjectSource } from '../src/project.js'
import { indexProject } from '../src/project-ui.js'
import * as acorn from 'acorn'
import { heroDocument, sourceRows, sourceColors, findSource } from '../src/project-source.js'
import { listEntries } from '../src/write.js'

const game=testPaths.assertTestPath(await mkdtemp(testPaths.tempPrefix('project-')))
async function put(folder,file,body) {
  const path=join(game,'extension',folder,file)
  await mkdir(join(path,'..'),{recursive:true})
  await writeFile(path,body)
  return path
}
let passed=0
async function check(label,run) {
  await run()
  console.log(label)
  passed++
}
const code=`
throw new Error('Do not execute')
game.import("extension",function(lib,game){
 const nnkMechanic_reserve={id:"reserve",kind:"skill-type",name:"预约技",description:"每轮定时机",createSkill(o){return o}}
 const timed=nnkMechanic_reserve.createSkill({})
 return {name:"绘世",precontent(){ game.addGroup("hs_m","测","测"); game.addMode("night",{start(){}}) },
 package:{
 character:{character:{
  hs_a:["female","wu","3/4",["wave","timed"],["ext:绘世/image/other.png"]],
  hs_b:{sex:"male",group:"hs_m",hp:4,skills:["timed","external"],img:"ext:别包/image/hs_a.png"},
  hs_c:{sex:"male",group:"shu",hp:4,skills:["wave"]}},
  translate:{hs_a:"听澜",hs_b:"海月",hs_c:"海月"}},
 card:{card:{letter:{type:"trick"}},translate:{letter:"雁书"}},
 skill:{skill:{timed,wave:{audio:'ext:绘世/audio/skill:2',content(){/* nnkMechanic_reserve.resolve() */}}},translate:{wave:"听潮",wave_info:"说明",timed:"回澜"}}
 }}
})`
const file=await put('绘世','extension.js',code)
const png=Buffer.from('89504e470d0a1a0a','hex')
await put('绘世','image/other.png',png)
await put('绘世','audio/skill/wave1.mp3','audio')
await put('绘世','info.json','{"version":"1.2"}')
const before=await readdir(join(file,'..'),{recursive:true})
const data=await readProject(game,'绘世')
const index=indexProject(data), [a,b,c]=index.lists.character
await check('数组和对象武将、卡牌、模式、自定义势力和翻译',()=>{
  assert.equal(data.version,'1.2')
  assert.deepEqual([a.name,a.faction,a.hp,b.faction],['听澜','吴','3/4','测'])
  assert.equal(index.lists.mode[0].id,'night')
  assert.equal(index.lists.card[0].name,'雁书')
  assert.equal(index.skills.get('wave').description,'说明')
})
await check('机制关联排除注释且支持变量引用',()=>{
  assert.deepEqual(index.links(index.rules.get('reserve')).map(x=>x.id),['timed'])
  assert.deepEqual(index.related(index.skills.get('timed')).map(x=>x.name),['听澜','海月'])
  assert.ok(index.search.get(a).includes('预约技'))
})
await check('素材分清外部引用、本地缺失和已识别',async()=>{
  assert.equal(a.picture,'image/other.png')
  assert.equal(b.art,'unknown')
  assert.equal(c.art,'missing')
  assert.equal(a.voice,'missing')
  assert.equal((await readProjectImage(game,'绘世',a.picture)).type,'image/png')
  assert.equal((await readProjectSource(game,'绘世',a.file,a.line)).code.startsWith('  hs_a:'),true)
  assert.deepEqual(await readdir(join(file,'..'),{recursive:true}),before)
  assert.equal(await readFile(file,'utf8'),code)
})
await check('任务只按同包同类型引用匹配，改名不丢失目标，重名和纯生成不猜选',()=>{
  const t={folder:'绘世',type:'character',title:'海月',displayName:'改名'}
  assert.equal(index.forTask(b,t),'')
  t.target={kind:'character',id:'hs_b'}
  assert.equal(index.forTask(b,t),'target')
  assert.equal(index.forTask(b,{...t,folder:'其他'}),'')
  assert.equal(index.forTask(b,{...t,generationOnly:true}),'')
  assert.equal(index.forTask(c,t),'')
})
await check('多文件项目保留来源并标记歧义，动态项不伪装成空列表',async()=>{
  await put('Split','extension.js',"export default {name:'Split',package:{character:{character:{same:['male','wei',4,['x']]}}}}")
  await put('Split','character/character.js',"export default {same:{sex:'female',group:'wu',hp:3,skills:fromRuntime()}}")
  await put('Split','bad.js','const x = (')
  const split=await readProject(game,'Split')
  assert.equal(split.coverage.complete,false)
  assert.equal(split.entries.length,2)
  assert.ok(split.entries.every(e=>e.ambiguous))
  assert.ok(split.entries.find(e=>e.file==='character/character.js').dynamic)
  assert.deepEqual((await listEntries(game,'Split','character')).entries.map(t=>t.file),split.entries.map(t=>t.file))
})
const inspectHero=(folder,view,row)=>readHeroSource(game,folder,{...row,snapshot:view.coverage.snapshot})
await check('武将源码只带本人的声明、技能、翻译和引用定义，不带同一行的其他条目',async()=>{
  const result=await inspectHero('绘世',data,a)
  const doc=heroDocument(result)
  assert.deepEqual(doc.groups.map(g=>g.id),['hs_a','wave','timed'])
  assert.equal(doc.origins[0].line,a.line)
  assert.match(doc.code,/听澜/)
  assert.match(doc.code,/wave_info:"说明"/)
  assert.match(doc.code,/nnkMechanic_reserve\.createSkill/)
  assert.doesNotMatch(doc.code,/hs_b|hs_c|海月|letter|Do not execute|game\.import/)
  const other=await inspectHero('绘世',data,b)
  assert.ok(other.warnings.some(w=>w.includes('external')))
  assert.doesNotMatch(heroDocument(other).code,/wave|听澜/)
})
await check('跨文件收集授予、分组和子技能，循环引用不重复，保留 UTF-8 字节位置与原行号',async()=>{
  const folder='Segments'
  await put(folder,'extension.js',`export default {name:'Segments',package:{character:{character:{one:['male','wu',3,['base']],two:['male','wu',3,['omit']]}}}}`)
  const text=[
    '// 先有中文与𠮷',
    'export default {',
    'base:{',
    '\t\t\tgroup:["base_mark","extra"],subSkill:{mark:{forced:true}},',
    '\t\t\tcontent(){player.addSkill("grant")}',
    '\t\t},',
    'omit:{audio:4},extra:{group:"base"},grant:{audio:1}',
    '}'
  ].join('\r\n')
  const file=await put(folder,'skill.js',text)
  await put(folder,'translate.js','export default {base:"本技",base_info:"说明",base_mark:"标记",omit:"其他"}')
  const view=await readProject(game,folder)
  const row=view.entries.find(r=>r.id==='one')
  const result=await inspectHero(folder,view,row)
  const doc=heroDocument(result)
  assert.deepEqual(doc.groups.map(g=>[g.id,g.kind]),[['one','character'],['base','skill'],['extra','linked'],['grant','linked']])
  assert.deepEqual(result.warnings,[])
  assert.equal(doc.groups.at(-1).via,'本技')
  assert.match(doc.code,/base_mark:"标记"/)
  assert.doesNotMatch(doc.code,/omit|其他|two/)
  const i=doc.rows.indexOf('base:{')
  assert.deepEqual(doc.origins[i],{file:'skill.js',line:3})
  assert.ok(doc.rows[i+1].startsWith('\tgroup:'))
  assert.ok(doc.code.includes('\r\n\t\t\tgroup:'))
  assert.equal(doc.origins.length,doc.rows.length)
  await assert.rejects(inspectHero(folder,view,{...row,file:'../绘世/extension.js'}),/刷新/)
  await assert.rejects(inspectHero(folder,view,{...row,start:row.start+1}),/刷新/)
  await assert.rejects(readHeroSource(game,folder,{...row,snapshot:'old'}),/刷新/)
  await writeFile(file,'// 此处已改动\r\n'+text)
  await assert.rejects(inspectHero(folder,view,row),/刷新/)
})
await check('直接技能同名时显示未定位提示，不拼入任一候选实现',async()=>{
  const folder='Ambiguous'
  await put(folder,'extension.js',`export default {name:'Ambiguous',package:{character:{character:{one:['female','wu',3,['dup']]}},skill:{skill:{dup:{audio:7}}}}}`)
  await put(folder,'skill.js','export default {dup:{audio:3}}')
  const view=await readProject(game,folder)
  const result=await inspectHero(folder,view,view.entries.find(r=>r.id==='one'))
  assert.ok(result.warnings.some(w=>w.includes('dup')))
  assert.doesNotMatch(heroDocument(result).code,/audio/)
})
await check('只读目录名与写入边界分离，拒绝越界、伪图和目录链接',async()=>{
  await put('含 空格·包','extension.js',code)
  assert.equal((await readProject(game,'含 空格·包')).editable,false)
  await put('绘世','image/code.png','not image')
  await assert.rejects(readProjectImage(game,'绘世','image/code.png'))
  await assert.rejects(readProjectImage(game,'绘世','image/../image/other.png'))
  await assert.rejects(readProjectSource(game,'绘世','../Split/extension.js',1))
  await assert.rejects(readProject(game,'..'))
  await symlink(join(game,'extension','绘世'),join(game,'extension','linked'),process.platform==='win32'?'junction':'dir')
  await assert.rejects(readProject(game,'linked'))
  await assert.rejects(readProjectImage(game,'linked','image/other.png'))
})
await check('浏览整份源码保留原始换行和尾部内容，短摘录仍然从指定行开始',async()=>{
  const lines=Array.from({length:400},(_,i)=>'\t// '+i+' '+ '注释'.repeat(100))
  lines[311]='\tgame.log("A+b[1]."); // a+B[1].'
  const raw=lines.join('\r\n')+'\r\n'
  const path=await put('Reader','extension.js',raw)
  const doc=await readProjectSource(game,'Reader','extension.js',null)
  assert.equal(doc.code,raw)
  assert.equal(doc.clipped,false)
  const rows=sourceRows(doc.code)
  assert.deepEqual(rows,lines)
  assert.deepEqual(findSource(rows,'a+b[1].').map(m=>[m.line,rows[m.line].slice(m.start,m.end)]),[[311,'A+b[1].'],[311,'a+B[1].']])
  assert.ok((await readProjectSource(game,'Reader','extension.js',312)).code.startsWith(lines[311]))
  assert.equal(await readFile(path,'utf8'),raw)
})
await check('高亮区分跨行注释、函数、正则、字符串和 JSON 键，残缺代码仍可查看',async()=>{
  const lines=['/* let sample',' * 中文 */','game.log("/* 字符串 */", /a\\/b/);','const s = "']
  const spans=await sourceColors(acorn,lines)
  const names=index=>spans.get(index).filter((_,k)=>k%3===2)
  assert.deepEqual(names(0),['comment'])
  assert.deepEqual(names(1),['comment'])
  assert.deepEqual(names(2),['id','call','b0','string','string','b0'])
  const json=await sourceColors(acorn,['{"name": "示例", "hp": 3}'])
  assert.deepEqual(json.get(0).filter((_,k)=>k%3===2),['b0','prop','string','prop','num','b0'])
  assert.equal(lines[3],'const s = "')
  assert.deepEqual(sourceRows('a\rb\nc\r\n'),['a','b','c'])
})
await check('大立绘按图片上限读取原始字节，源码和超大文件仍受限',async()=>{
  const signature=Buffer.from('89504e470d0a1a0a','hex')
  const file=await put('Images','image/portrait.jpg',signature)
  const source=await put('Images','extension.js','')
  try {
    await truncate(file,13*1024*1024)
    const {bytes,type}=await readProjectImage(game,'Images','image/portrait.jpg')
    assert.equal(type,'image/png')
    assert.equal(bytes.length,13*1024*1024)
    assert.ok(bytes.subarray(0,signature.length).equals(signature))
    await truncate(source,13*1024*1024)
    await assert.rejects(readProjectSource(game,'Images','extension.js',1),{code:'resource-limit'})
    await assert.rejects(readProjectSource(game,'Images','extension.js',null),{code:'resource-limit'})
    await truncate(file,64*1024*1024+1)
    await assert.rejects(readProjectImage(game,'Images','image/portrait.jpg'),{code:'resource-limit'})
  } finally {
    await truncate(file,0)
    await truncate(source,0)
  }
})
console.log(passed+' project checks passed')
