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
await check('按势力注册表读取简称、全名和颜色，武将归属不受分包影响',async()=>{
  const folder='群岛'
  await put(folder,'extension.js',`import {register} from './character/groups.js'
    export default {name:'群岛',precontent(){register()}}`)
  await put(folder,'character/defs.js',`
    export const SEA = 'sea_people', WIND = 'wind_people'
    export const groups = {
      [SEA]: {badge:'海', title:'海民', color:[43,160,255,1], sort:'南岛', characters:['a']},
      [WIND]: {badge:'风', title:'风族', sort:'北岛', characters:['b']},
    }`)
  await put(folder,'character/groups.js',`
    import {game,lib} from '../../../noname.js'
    import {groups as data} from './defs.js'
    export function register(){
      for(const key in data){
        const row = data[key]
        if(!lib.group.includes(key)){
          const options = {}
          if(row.color) options.color = row.color
          game.addGroup(key,row.badge,row.title,options)
        }
      }
      game.addGroup('leaf','叶','叶族',{color:'#6688AA'})
      lib.characterSort.isles={'东岛':['c']}
    }`)
  await put(folder,'character/character.js',`
    import {SEA,WIND} from './defs.js'
    export default {a:{sex:'male',group:SEA,skills:[]},b:['female',WIND,3,[]],c:['male',SEA,4,[]],d:['male','leaf',3,[]]}`)
  const view=indexProject(await readProject(game,folder))
  assert.deepEqual(view.factions.map(f=>[f.id,f.name,f.n]),[['sea_people','海民',2],['wind_people','风族',1],['leaf','叶族',1]])
  assert.deepEqual(view.lists.character.map(r=>[r.factionShort,r.factionColor]),[
    ['海','#2ba0ff'],['风',undefined],['海','#2ba0ff'],['叶','#6688aa'],
  ])
})
await check('不采用无关表、被遮蔽的注册、动态名称或不可信颜色',async()=>{
  const folder='GroupChecks'
  await put(folder,'extension.js',`
    import {game} from '../../noname.js'
    const data={x:{short:'甲',full:'甲方'}},other={x:{short:'乙',full:'乙方'}}
    for(const id in data){ const info=other[id]; game.addGroup(id,info.short,info.full) }
    function ignored(game){ game.addGroup('x','误','错误') }
    game.addGroup('y','乙',getLabel(),{color:'url(https://invalid.example)'})
    if(false)game.addGroup('x','误','错误')
    const characters={a:['male','x',3,[]],b:['male','y',3,[]]}
  `)
  await put(folder,'fake.js',`import {game} from './noname.js'; game.addGroup('x','误','错误')`)
  const [one,two]=indexProject(await readProject(game,folder)).lists.character
  assert.equal(one.faction,'x')
  assert.equal(two.faction,'乙')
  assert.equal(two.factionColor,undefined)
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
await check('跨文件常量、模板和字符串拼接可定位立绘，空技能列表不产生配音提醒',async()=>{
  const folder='云海'
  await put(folder,'extension.js',`import heroes from './character/character.js'
    export default {name:'云海',package:{character:{character:heroes}}}`)
  await put(folder,'character/paths.js',[
    'export const PACK_NAME = "云海"',
    'export const base = "extension/" + PACK_NAME + "/image/character/"',
    'export const tags = [`ext:${PACK_NAME}/image/character/other.jpg`]',
  ].join('\n'))
  await put(folder,'character/character.js',[
    'import {PACK_NAME as pack, base, tags} from "./paths.js"',
    'import * as paths from "./paths.js"',
    'const PACK_NAME = "别包"',
    'export default {',
    '  sky:{sex:"male",skills:[],img:`extension/${pack}/image/character/sky.jpg`},',
    '  sea:{sex:"female",skills:[],img:base+"other.jpg"},',
    '  old:["male","wu",3,[],tags],',
    '  alt:{sex:"male",skills:[],img:"ext:"+paths.PACK_NAME+"/image/character/sky.jpg"},',
    '  absent:{sex:"female",skills:[],img:base+"missing.jpg"}',
    '}',
  ].join('\n'))
  for(const name of ['sky','other']) await put(folder,'image/character/'+name+'.jpg',png)
  const view=indexProject(await readProject(game,folder))
  const heroes=view.lists.character
  assert.deepEqual(heroes.map(h=>[h.id,h.art,h.picture]),[
    ['sky','ready','image/character/sky.jpg'],['sea','ready','image/character/other.jpg'],
    ['old','ready','image/character/other.jpg'],['alt','ready','image/character/sky.jpg'],
    ['absent','missing',''],
  ])
  assert.ok(heroes.every(h=>h.voice==='noSkills'))
  assert.deepEqual(view.issues.map(h=>h.id),['absent'])
  assert.equal((await readProjectImage(game,folder,heroes[0].picture)).type,'image/png')
})
await check('动态路径、循环、越界和外包引用不借用同名图，动态技能仍待核对',async()=>{
  const folder='StaticOnly'
  await put(folder,'extension.js',[
    'const base = "image/", cycle = cycle + "/"',
    'let pack = "StaticOnly"; pack = getPack()',
    'const characters = {',
    '  foreign:{sex:"male",skills:[],img:`extension/${"Other"}/image/foreign.jpg`},',
    '  escape:{sex:"male",skills:[],img:base+"../image/escape.jpg"},',
    '  call:{sex:"male",skills:[],img:`${pickDir()}/call.jpg`},',
    '  loop:{sex:"male",skills:[],img:cycle+"loop.jpg"},',
    '  changed:{sex:"male",skills:[],img:`ext:${pack}/image/changed.jpg`},',
    '  tag:["male","wu",3,[],[`ext:${getPack()}/image/tag.jpg`]],',
    '  dynamic:{sex:"male",skills:getSkills()},',
    '  partial:{sex:"male",skills:["unknownSkill"]},',
    '}',
  ].join('\n'))
  const unresolved=['foreign','escape','call','loop','changed','tag']
  for(const id of [...unresolved,'dynamic','partial']) await put(folder,'image/'+id+'.jpg',png)
  const view=indexProject(await readProject(game,folder))
  const heroes=view.lists.character
  assert.deepEqual(heroes.filter(h=>h.art==='unknown'&&!h.picture).map(h=>h.id),unresolved)
  assert.deepEqual(heroes.filter(h=>h.art==='ready'&&h.voice==='unknown').map(h=>h.id),['dynamic','partial'])
  assert.equal(view.issues.length,heroes.length)
})
await check('本包配音路径可用常量拼接，未配置、禁用与缺文件保持区分',async()=>{
  const folder='Voices'
  await put(folder,'extension.js',[
    'const name="Voices", prefix=`ext:${name}/audio/skill:`',
    'const skill={one:{audio:prefix+1},two:{audio:prefix+2},mute:{audio:false},unset:{},live:{audio:getAudio()}}',
    'const character={',
    ...['one','two','mute','unset','live'].map(id=>`  h_${id}:["male","wei",4,["${id}"],null],`),
    '}',
  ].join('\n'))
  for(const id of ['one','two','mute','unset','live']) await put(folder,'image/h_'+id+'.jpg',png)
  for(const id of ['one','two']) await put(folder,'audio/skill/'+id+'1.mp3','audio')
  const view=indexProject(await readProject(game,folder))
  assert.ok(view.lists.character.every(h=>h.art==='ready'))
  assert.deepEqual(view.lists.character.map(h=>h.voice),['ready','missing','off','none','unknown'])
  assert.deepEqual(view.issues.map(h=>h.id),['h_two','h_unset','h_live'])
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
