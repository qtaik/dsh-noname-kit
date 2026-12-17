import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, readdir, truncate } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { readProject, readHeroSource, readProjectImage, readProjectSource } from '../src/project.js'
import { indexProject, projectKeys } from '../src/project-ui.js'
import * as acorn from 'acorn'
import { heroDocument, sourceRows, sourceColors, findSource } from '../src/project-source.js'
import { listEntries, listEntrySkills, readExtension } from '../src/write.js'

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
await check('工作台按 DSH 实际占键显示和响应快捷键，不覆盖自定义命令',()=>{
  const pressed={ctrlKey:true,shiftKey:false,altKey:false,metaKey:false,code:'KeyP',key:'p'}
  const bound=(code,...modifiers)=>({binding:{code,modifiers},issue:null,conflicts:[]})
  const defaults=[
    {...bound('KeyP','control'),id:'workspace.files',modified:false},
    {...bound('KeyB','control'),id:'sidebar.left.toggle',modified:false},
  ]
  const desktop=projectKeys(defaults,false,true)
  assert.equal(desktop.search.label,'Ctrl+P')
  assert.equal(desktop.tree.label,'Ctrl+B')
  assert.equal(desktop.bottom.label,'Ctrl+J')
  assert.ok(desktop.search.matches(pressed))
  assert.ok(desktop.tree.matches({...pressed,code:'KeyB',key:'b'}))
  assert.ok(!desktop.search.matches({...pressed,shiftKey:true}))
  const reserved={...defaults[0],conflicts:[desktop.search.reserve]}
  assert.ok(desktop.search.reserve && desktop.tree.reserve)
  assert.equal(projectKeys([reserved],false,true).search.reserve,desktop.search.reserve)
  const custom=projectKeys([{...defaults[0],modified:true}],false,true)
  assert.equal(custom.search.label,'Ctrl+Shift+P')
  assert.ok(!custom.search.matches(pressed))
  assert.ok(custom.search.matches({...pressed,shiftKey:true}))
  assert.ok(!custom.search.matches({...pressed,shiftKey:true,altKey:true}))
  assert.equal(projectKeys([reserved,{...bound('KeyP','control'),id:'other.command',modified:true}],false,true).search.label,'Ctrl+Shift+P')
  assert.equal(projectKeys(defaults).search.label,'Ctrl+Shift+P')
  assert.equal(projectKeys([...defaults,bound('KeyP','shift','control')]).search,undefined)
  const legacy=projectKeys(null)
  assert.equal(legacy.search.label,'Ctrl+P')
  assert.ok(legacy.search.matches(pressed))
  assert.ok(!legacy.search.matches({...pressed,shiftKey:true}))
  assert.equal(projectKeys([bound('KeyP','meta')],true).search.label,'Cmd+Shift+P')
  assert.equal(projectKeys([bound('KeyP','alt','control')]).search.label,'Ctrl+P')
  assert.equal(projectKeys([bound('KeyF','control')]).find.label,'Ctrl+Shift+F')
})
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
await check('旧包把翻译放在卡牌表内时，大纲和搜索读取同表的静态译名，定位仍指向卡牌定义',async()=>{
  const folder='旧卡牌包'
  const code=`throw Error("不得执行扩展")
game.import("extension",function(){return {
  content(config,pack){pack.card.translate=pack.card.card.translate;delete pack.card.card.translate},
  package:{
    card:{card:{
      lantern:{type:"trick"},
      "paper_kite":{type:"equip"},
      mirror:{type:"basic"},
      translate:{lantern:"灯笼",lantern_info:"照明","paper_kite":"纸鸢","paper_kite_info":"飞行",mirror:"旧名",mirror_info:"旧说明",echo:"同名"}
    },translate:{mirror:"明镜",mirror_info:"新说明"}},
    skill:{skill:{echo:{}}}
  }
}})`
  const file=await put(folder,'extension.js',code)
  const view=indexProject(await readProject(game,folder))
  const [lamp,kite]=view.lists.card
  assert.deepEqual(view.lists.card.map(r=>[r.id,r.name,r.description,r.line]),[
    ['lantern','灯笼','照明',6],['paper_kite','纸鸢','飞行',7],['mirror','明镜','新说明',8],
  ])
  assert.match(view.search.get(kite),/纸鸢 paper_kite/)
  assert.equal(view.skills.get('echo').name,'echo')
  assert.equal(code.slice(lamp.start,lamp.end+1),'lantern:{type:"trick"}')
  assert.equal((await listEntries(game,folder,'card')).entries.find(r=>r.id===lamp.id).name,'')
  assert.equal(await readFile(file,'utf8'),code)
})
await check('内嵌卡牌翻译不能覆盖冲突译名、猜测动态值或串用其他表的翻译',async()=>{
  const folder='卡牌译名边界'
  await put(folder,'extension.js',`export default {package:{
    card:{card:{
      a:{type:'basic'},b:{type:'trick'},c:{type:'equip'},d:{type:'basic'},
      translate:{a:'甲',a:'乙',b:choose(),c:'丙',d:'丁',d_info:'旧说明',e:'戊'}
    },translate:{c:'牌名',d_info:'正式说明'}},
    skill:{skill:{},translate:{c:'技能名'}}
  }}`)
  await put(folder,'card.js',`export default {e:{type:'basic'}}`)
  const cards=indexProject(await readProject(game,folder)).lists.card
  assert.deepEqual(cards.map(r=>r.id).sort(),['a','b','c','d','e'])
  for(const r of cards) if(r.id!=='d') assert.equal(r.name,r.id)
  const d=cards.find(r=>r.id==='d')
  assert.deepEqual([d.name,d.description],['丁','正式说明'])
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
await check('卡图按 image、共享卡图和引擎默认文件取图，图名不必等于卡牌 ID',async()=>{
  const folder='星 舟'
  await put(folder,'extension.js',`import cards from './card.js'
    export default {name:'星 舟',package:{card:{card:cards}}}`)
  await put(folder,'paths.js','export const pack="星 舟", base="extension/"+pack+"/image/"')
  await put(folder,'card.js',[
    'import {pack,base} from "./paths.js"',
    'export default {',
    '  map:{type:"trick",image:`ext:${pack}/image/card/舆图.png`,img:"image/map.jpg"},',
    '  ship:{type:"equip",image:base+"楼船.jpg"},',
    '  tide:{type:"delay",image:"./extension/星%20舟/image/落%20潮.png?v=2"},',
    '  copy:{type:"basic",cardimage:"map",image:"image/copy.jpg"},',
    '  self:{type:"basic",cardimage:"self",image:"ext:星 舟/image/楼船.jpg"},',
    '  original:{type:"trick",fullimage:true},',
    '  skin:{type:"trick",fullskin:true},',
    '  legacy:{type:"basic",img:"ext:星 舟/image/楼船.jpg"},',
    '  plain:{type:"basic"}',
    '}',
  ].join('\n'))
  for(const f of ['image/card/舆图.png','image/map.jpg','image/楼船.jpg','image/落 潮.png','image/copy.jpg',
    'original.jpg','image/original.jpg','skin.png','skin.jpg','image/skin.jpg','image/card/plain.webp']) await put(folder,f,png)
  const cards=indexProject(await readProject(game,folder)).lists.card
  assert.deepEqual(Object.fromEntries(cards.map(r=>[r.id,r.picture])),{
    map:'image/card/舆图.png',ship:'image/楼船.jpg',tide:'image/落 潮.png',copy:'image/card/舆图.png',
    self:'image/楼船.jpg',original:'original.jpg',skin:'skin.png',legacy:'image/楼船.jpg',plain:'image/card/plain.webp',
  })
  assert.ok(cards.every(r=>r.art==='ready'))
})
await check('卡图指向外包、动态值或缺失文件时不拿同名图顶替，不执行扩展',async()=>{
  const folder='孤舟'
  await put(folder,'extension.js',`throw Error('不执行扩展')
    const cards={
      abroad:{image:'ext:远方/image/abroad.jpg'},
      dynamic:{image:choose(),img:'image/dynamic.jpg'},
      alias:{cardimage:'sha',image:'image/alias.jpg'},
      unknown:{cardimage:pick()},
      broken:{image:'ext:孤舟/image/%ZZ.jpg'},
      escape:{image:'extension/孤舟/image/%2E%2E/escape.jpg'},
      overridden:{image:'image/overridden.jpg',...runtime},
      absent:{image:'ext:孤舟/image/else.jpg'},
      missing:{},
    }`)
  for(const id of ['abroad','dynamic','alias','unknown','broken','escape','overridden','absent']) await put(folder,'image/'+id+'.jpg',png)
  const view=indexProject(await readProject(game,folder))
  assert.deepEqual(view.lists.card.filter(r=>r.art==='unknown').map(r=>r.id),['abroad','dynamic','alias','unknown','broken','escape','overridden'])
  assert.deepEqual(view.lists.card.filter(r=>r.art==='missing').map(r=>r.id),['absent','missing'])
  assert.ok(view.lists.card.every(r=>!r.picture))
  assert.deepEqual(view.issues,[])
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
await check('加载扩展时跨文件注册武将包，图鉴、编辑目标、技能和源码指向同一份定义',async()=>{
  const folder='夜航'
  await put(folder,'extension.js',`import {init as precontent} from './hooks.js'
    export default function(){return {name:'夜航',precontent,package:{character:{character:{}}}}}`)
  await put(folder,'hooks.js',`import {install} from './main/start.js'
    export async function init(config){install(config)}`)
  await put(folder,'main/start.js',`import {game} from '../../../noname.js'
    import {build as deck} from '../data/roster.js'
    export function install(config){
      game.import('character',deck)
      if(config.extra)game.import('character',deck)
    }`)
  const source=`throw Error('不要执行扩展')
    export const build=function(){
      var roster={name:'南岛',character:{
        pilot:['female','wu','3/4',['sail']],
        guide:{sex:'male',group:'wei',hp:4,skills:[]}
      },skill:{sail:{}},translate:{pilot:'领航',guide:'向导',sail:'扬帆',sail_info:'移动'}}
      if(online)delete roster.character.guide
      return roster
    }`
  const path=await put(folder,'data/roster.js',source)
  await put(folder,'image/character/pilot.jpg','photo')
  const view=await readProject(game,folder)
  const heroes=indexProject(view).lists.character
  assert.deepEqual(heroes.map(h=>[h.name,h.faction,h.hp,h.ambiguous]),[['领航','吴','3/4',false],['向导','魏',4,false]])
  assert.equal(heroes[0].picture,'image/character/pilot.jpg')
  assert.equal(view.coverage.runtimeEvaluated,false)
  const doc=heroDocument(await inspectHero(folder,view,heroes[0]))
  assert.deepEqual(doc.groups.map(g=>g.id),['pilot','sail'])
  assert.match(doc.code,/扬帆/)
  assert.doesNotMatch(doc.code,/guide|向导|delete/)
  const choices=await listEntries(game,folder,'character')
  assert.deepEqual(choices.entries.map(e=>[e.name,e.file]),[['领航','data/roster.js'],['向导','data/roster.js']])
  assert.deepEqual((await listEntrySkills(game,folder,'pilot')).skills,[{id:'sail',name:'扬帆'}])
  const blocks=await readExtension(game,folder,{listBlocks:true,query:'character:pilot'})
  assert.equal(blocks.blocks.blocks.length,1)
  assert.equal(blocks.blocks.blocks[0].readOnly,true)
  assert.equal(await readFile(path,'utf8'),source)
})
await check('只追踪扩展加载时的直接调用，跳过伪接口、遮蔽绑定、死分支和未调用函数',async()=>{
  const folder='注册边界'
  await put(folder,'extension.js',`import {install} from './other.js'
    game.import('extension',function(lib,game){
      function shadow(game){game.import('character',()=>({character:{wrong1:['male','wu',3,[]]}}))}
      function unused(){game.import('character',()=>({character:{wrong2:['male','wu',3,[]]}}))}
      function loop(){loop()}
      return {name:'注册边界',content(){
        install(); shadow({}); loop()
        if(false)unused()
        if(false)game.import('character',()=>({character:{wrong3:['male','wu',3,[]]}}))
        game.import('character',()=>({character:{real:['male','wu',3,[]]}}))
      }}
    })`)
  await put(folder,'other.js',`import {game} from './noname.js'
    export function install(){game.import('character',()=>({character:{wrong4:['male','wu',3,[]]}}))}`)
  assert.deepEqual((await listEntries(game,folder,'character')).entries.map(e=>e.id),['real'])
})
await check('武将详情按静态常量关联技能，加载时补充的势力名只作回退，外部立绘不借用同名图',async()=>{
  const folder='归帆'
  await put(folder,'extension.js',`import {lib} from '../../noname.js'
    import {show} from './labels.js'
    export default {precontent(){
      show()
      lib.translate.wind = lib.translate.wind || '旧名'
      lib.translate.bad = lib.translate.other || '误'
      lib.translate.sea = lib.translate.sea || '海'
      if(false)lib.translate.sea = lib.translate.sea || '错'
    }}`)
  await put(folder,'labels.js',`import {lib} from './fake.js'
    export function show(){lib.translate.sea = lib.translate.sea || '伪'}`)
  await put(folder,'data.js',`const KEY='wave'
    let changed='stale';changed=choose()
    const skills={[KEY]:{audio:false},[changed]:{},[unknown()]:{}}
    const translate={wind:'风',wave:'弄潮',wave_info:'乘风'}
    const characters={
      boat:['female','sea',4,[KEY],['img:extension/归帆/image/other.jpg']],
      cloud:['male','wind',3,[],['img:https://example.invalid/photo.jpg']],
      tower:{sex:'male',group:'bad',hp:5,skills:[],img:'image/mode/story/character/other.jpg'}
    }`)
  for(const id of ['other','boat','cloud','tower']) await put(folder,'image/'+id+'.jpg','photo')
  const data=await readProject(game,folder), view=indexProject(data)
  assert.deepEqual(view.lists.character.map(h=>[h.faction,h.art,h.picture]),[
    ['海','ready','image/other.jpg'],['风','unknown',''],['bad','unknown',''],
  ])
  assert.deepEqual(view.lists.skill.map(s=>s.id),['wave'])
  const doc=heroDocument(await inspectHero(folder,data,view.lists.character[0]))
  assert.match(doc.code,/\[KEY\]:\{audio:false\}/)
  assert.match(doc.code,/弄潮/)
  const result=await readExtension(game,folder,{listBlocks:true,query:'skill:wave'})
  assert.equal(result.blocks.blocks[0].readOnly,true)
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
await check('加载函数复用参数名时只取初始化后的武将和卡牌注册，保留实际文件位置',async()=>{
  const folder='海陆'
  await put(folder,'extension.js',`import {game,lib} from '../../noname.js'
    export default function(){return {precontent:function(options){
      if(!options.enable)return
      if(options.enable){
        var cardsToLoad={name:'pieces',card:{pearl:{type:'basic'}},translate:{pearl:'珍珠'}}
        var options={name:'mariners',character:{pilot:['male','tide',4,['sail']]},
          skill:{sail:{forced:true}},translate:{pilot:'领航员',sail:'远航'},
          initGroup(){lib.group.add('tide');lib.translate.tide='潮';lib.translate.tide2='潮汐'}}
        options.initGroup()
        game.import('character',function(){return options})
        game.import('card',()=>cardsToLoad)
        if(false)game.import('card',()=>({card:{trap:{type:'basic'}}}))
      }
    }}}`)
  await put(folder,'character/pilot.jpg',png)
  const data=await readProject(game,folder), view=indexProject(data)
  assert.deepEqual(view.lists.character.map(h=>[h.name,h.faction,h.picture]),[['领航员','潮汐','character/pilot.jpg']])
  assert.deepEqual(view.lists.card.map(c=>c.name),['珍珠'])
  assert.deepEqual((await listEntries(game,folder,'card')).entries.map(c=>c.id),['pearl'])
  assert.match(heroDocument(await inspectHero(folder,data,view.lists.character[0])).code,/sail:\{forced:true\}/)
  const blocks=await readExtension(game,folder,{listBlocks:true,query:'card:pearl'})
  assert.equal(blocks.blocks.blocks[0].readOnly,true)
})
await check('已确认的表按顶层合并，循环立绘按当前键、切片和唯一目录匹配，跳过伪调用',async()=>{
  const folder='旅途'
  await put(folder,'extension.js',`export default {name:"旅途"}`)
  await put(folder,'card/card.js',`const card={}
    const gear={bell:{type:'equip',content(){card=cards[0]}}}
    Object.assign(card,gear)
    if(false)Object.assign(card,{fake:{type:'trick'}})
    function later(){ Object.assign(card,{later:{type:'basic'}}) }
    const other={}
    Object.assign(other,{unused:{type:'basic'}})
    export default card`)
  await put(folder,'extra.js',`import card from "./card/card.js"
    const Object={assign(){}}
    Object.assign(card,{shadow:{type:'trick'}})`)
  await put(folder,'character.js',[
    "import {lib} from 'noname'",
    "const characters={pilot:{sex:'male',skills:[],hp:3}}",
    'for(const key in characters){characters[key].img=`extension/旅途/image/character/${lib.config.style}/${key}.jpg`}',
    "const more={old_pilot:{sex:'male',skills:[],trashBin:[]},old_moon:{sex:'female',skills:[],trashBin:[]}}",
    "for(let i in more){const name='draw_'+i.slice('old_'.length)",
    '  more[i].trashBin.push(`ext:旅途/image/character/${lib.config.style}/${name}.jpg`)}',
    "const unsafe={trap:{sex:'female',skills:[]}}",
    "for(let id in unsafe){unsafe[id].img=getImage(id)}",
    "Object.assign(characters,more,unsafe)",
    "export default characters"
  ].join('\n'))
  await put(folder,'translate.js',`const translate={};Object.assign(translate,{bell:"铃",old_pilot:"舵手"});export default translate`)
  for(const file of ['full/pilot.jpg','full/draw_pilot.jpg','full/draw_moon.jpg','half/draw_moon.jpg']) await put(folder,'image/character/'+file,png)
  await put(folder,'image/trap.jpg',png)
  const data=await readProject(game,folder), view=indexProject(data)
  assert.deepEqual(view.lists.character.map(r=>[r.name,r.art,r.picture]),[
    ['pilot','ready','image/character/full/pilot.jpg'],['舵手','ready','image/character/full/draw_pilot.jpg'],
    ['old_moon','unknown',''],['trap','unknown','']])
  assert.deepEqual(view.lists.card.map(c=>c.name),['铃'])
  assert.deepEqual((await listEntries(game,folder,'card')).entries.map(c=>c.id),['bell'])
  assert.equal((await listEntries(game,folder,'character')).entries.length,4)
})
await check('循环导入武将包时关联翻译、转发的势力和 assets 图片，保留冲突与外部引用',async()=>{
  const folder='星光'
  await put(folder,'extension.js',`import {game} from 'noname'
    import {bundle} from './pack.js'
    const packs={bundle}
    for(const k in packs){const p=packs[k];game.import("character",()=>p)}
    const wrong={xx:{character:{bogus:['male','wu',4,[]]}}}
    for(const k in packs){game.import('character',()=>wrong[k])}`)
  await put(folder,'bridge.js',`import {game} from 'noname'
    export const helper={addGroup(id,short,name,options){game.addGroup(id,short,name,options)}}
    export const unused={addGroup(id,short,name){game.addGroup(id,name,short)}}`)
  await put(folder,'pack.js',`import {helper,unused} from './bridge.js'
    helper.addGroup('star','星','星海',{color:'#2456cc'})
    unused.addGroup('star','错','误')
    export const bundle={name:'stars',character:{
      sun:{sex:'female',group:'star',skills:['rise'],img:'light.jpg'},
      moon:{sex:'male',skills:[],img:'image/character/someone.jpg'},
      rock:{sex:'male',skills:[],img:'https://example.invalid/rock.jpg'},
      dup:['male','wu',4,[]],dup:['female','shu',3,[]]},
      skill:{rise:{}},card:{fire:{type:"basic",image:true}},translate:{sun:'曙光',rise:'升起'}}`)
  for(const path of ['assets/character/light.jpg','assets/card/fire.png','assets/character/rock.jpg','assets/character/moon.jpg']) await put(folder,path,png)
  const data=await readProject(game,folder), view=indexProject(data)
  const [sun,moon,rock,one,two]=view.lists.character
  assert.equal(view.lists.character.length,5)
  assert.deepEqual([sun.name,sun.faction,sun.picture],['曙光','星海','assets/character/light.jpg'])
  assert.equal(view.skills.get('rise').name,'升起')
  assert.equal(view.lists.card[0].picture,'assets/card/fire.png')
  assert.equal(moon.art,'unknown')
  assert.equal(rock.art,'unknown')
  assert.ok(one.ambiguous&&two.ambiguous)
  assert.equal((await listEntrySkills(game,folder,'dup')).ok,false)
  assert.equal((await readProjectImage(game,folder,sun.picture)).type,'image/png')
  await assert.rejects(readProjectImage(game,folder,'assets/../image/other.png'),/无效/)
  assert.deepEqual((await listEntrySkills(game,folder,'sun')).skills,[{id:'rise',name:'升起'}])
  assert.equal(data.coverage.runtimeEvaluated,false)
})
console.log(passed+' project checks passed')
