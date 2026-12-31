#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { listCharacters, importCharacter, readCharacterImage } from '../src/character-import.js'
import { createTask, withTaskMediaLock } from '../src/tasks.js'
import { resolveWriteContext } from '../src/write-context.js'
import { writeExtension, rollbackExtension } from '../src/write.js'
import { createMediaDelivery } from '../src/media-delivery.js'
import { collectDefinedIds } from '../src/validate.js'
import { virtualCharacterBlocks } from '../src/blocks.js'

const root = testPaths.assertTestPath(await mkdtemp(testPaths.tempPrefix('character-import-')))
const game = join(root, 'game')
async function put(file, contents = 'media') {
  const path = join(game, file)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, contents)
}
let passed = 0
async function check(name, fn) {
  await fn()
  passed++
  console.log(name)
}
await put('character/base.js', `throw Error('不能执行本体脚本')
const characters = {yuan:{sex:'male',group:'wei',hp:3,maxHp:4,hujia:1,isZhugong:true,skills:['old'],dieAudios:['other']}}
const intro = {yuan:'生平'}
export default {name:'base',character:characters,characterIntro:{...intro},characterTitle:{yuan:'校尉'},translate:{yuan:'原将'}}`)
await put('character/another.js', `export default {name:'another',character:{second:['male','wei',4,['old']]},
  skill:{old:{audio:2,forced:true}},translate:{second:'原将',old:'旧技',old_info:'不改原文。'}}`)
await put('image/character/yuan.jpg')
await put('audio/skill/old1.mp3')
await put('audio/skill/old2.mp3')
await put('audio/die/other.mp3')
const code = `export default {name:'原包',package:{
  character:{character:{yuan:['female','wu',3,['old'],['img:ext:原包/image/a.png','die:ext:原包/audio/die/bye.mp3']]},translate:{yuan:'原将'},characterTitle:{yuan:'都督'},characterIntro:{yuan:'武将生平'}},
  skill:{skill:{old:{forced:true,audio:'ext:原包/audio/skill:2'}},translate:{old:'变技',old_info:'按描述执行。'}}}}`
await put('extension/原包/extension.js', code)
await put('extension/原包/image/a.png')
await put('extension/原包/audio/skill/old1.mp3')
await put('extension/原包/audio/die/bye.mp3')
const source = {source:'extension',pack:'原包',id:'yuan'}
await check('同名、同 ID 按来源保留，静态目录不执行源码', async () => {
  const builtin = await listCharacters(game,'builtin')
  assert.equal(builtin.packs.flatMap(p=>p.entries).filter(e=>e.name==='原将').length,2)
  assert.equal((await listCharacters(game,'extension')).packs.find(p=>p.pack==='原包').entries[0].id,'yuan')
  const hero = await importCharacter(game,{source:'builtin',pack:'base',id:'yuan'})
  for (const word of ['魏','男','体力 3','上限 4','护甲 1','主公','校尉','生平']) assert(hero.charInfo.includes(word), word)
  assert.equal(hero.skills[0].desc,'不改原文。')
  assert(hero.skills[0].builtinAudio && hero.skills[0].audios.length===2)
  assert.deepEqual(hero.dieAudios,[join(game,'audio/die/other.mp3')])
  assert.equal(hero.image,join(game,'image/character/yuan.jpg'))
})
await check('分文件武将包只认相对路径指向游戏根目录的 noname.js', async () => {
  for (const [id, path] of [['legacy', '../../noname.js'], ['local', './noname.js']]) {
    await put(`character/${id}/index.js`, `import {game} from '${path}'
      import characters from './character.js'
      game.import('character', () => ({name:'${id}',character:{...characters}}))`)
    await put(`character/${id}/character.js`, `export default {${id}:['male','wei',4,[]]}`)
  }
  const ids = (await listCharacters(game,'builtin')).packs.flatMap(p => p.entries.map(e => e.id))
  assert(ids.includes('legacy'))
  assert(!ids.includes('local'))
})
await check('扩展包的称号与简介只填写资料，不生成额外武将、可写区块或内部 ID', async () => {
  const pack = (await listCharacters(game, 'extension')).packs.find(p => p.pack === source.pack)
  assert.deepEqual(pack.entries.map(e => e.id), ['yuan'])
  const hero = await importCharacter(game, source)
  assert.match(hero.charInfo, /称号 都督，简介 武将生平/)
  assert.deepEqual(virtualCharacterBlocks(code).map(row => row.id), ['yuan'])
  assert.deepEqual(collectDefinedIds(code).sort(), ['old', 'yuan'])
})
await check('只带回真实存在的本包素材，缺句有提示，选择武将没有写入',async()=>{
  const hero=await importCharacter(game,source)
  assert.equal(hero.skills[0].desc,'按描述执行。')
  assert.equal(hero.skills[0].sourceId,'old')
  assert.equal(hero.skills[0].audios.length,1)
  assert(hero.warnings.some(w=>w.includes('变技')))
  assert.deepEqual(hero.dieAudios,[join(game,'extension/原包/audio/die/bye.mp3')])
  assert.equal(hero.image,join(game,'extension/原包/image/a.png'))
  assert.deepEqual(await readdir(join(game,'extension')),['原包'])
  assert.equal(await readFile(join(game,'extension/原包/extension.js'),'utf8'),code)
})
await check('缩略图复用已加载的来源，同 ID 不串图，缺图和无效 ID 不回退到其他武将', async () => {
  const jpg = Buffer.from('ffd8ffe10000','hex'), png = Buffer.from('89504e470d0a1a0a','hex')
  await put('image/character/yuan.jpg',jpg)
  await put('extension/原包/image/a.png',png)
  const builtin = await listCharacters(game,'builtin')
  const ext = await listCharacters(game,'extension')
  const read = (pack,id) => readCharacterImage(game,'builtin',pack,id)
  assert.deepEqual(await read('base','yuan'),{type:'image/jpeg',bytes:jpg})
  assert.deepEqual(await readCharacterImage(game,'extension','原包','yuan'),{type:'image/png',bytes:png})
  assert.equal((await importCharacter(game,{source:'extension',pack:'原包'})).entries[0].picture,'image/a.png')
  await assert.rejects(read('another','second'))
  await assert.rejects(read('base','../yuan'))
  await assert.rejects(read('another','yuan'))
  assert.equal(await listCharacters(game,'builtin'),builtin)
  assert.equal(await listCharacters(game,'extension'),ext)
})
await check('跨包译名和武将专属配音按实际来源取值', async () => {
  await put('character/base2.js', `export default {name:'base2', character:{another:['male','wei',3,['guard']]}}`)
  await put('character/voices.js', `export default {name:'voices',skill:{guard:{audio:2,audioname2:{another:'special'}},special:{audio:1}},translate:{another:'客将',guard:'守',guard_info:'守护。'}}`)
  await put('audio/skill/special1.mp3')
  const list = await listCharacters(game,'builtin')
  assert.equal(list.packs.find(p=>p.pack==='base2').entries[0].name,'客将')
  const hero = await importCharacter(game,{source:'builtin',pack:'base2',id:'another'})
  assert.equal(hero.title,'客将')
  assert.equal(hero.skills[0].name,'守')
  assert.deepEqual(hero.skills[0].audios,[join(game,'audio/skill/special1.mp3')])
})
await check('本体提示词按可见名称填入，支持跨技能注册、规则和卡牌，不执行动态代码', async () => {
  await put('noname/library/poptip.js', `const _poptipMap = new Map([['rule_guard',{name:'护甲',info:'规则'}]])`)
  await put('card/items.js', `export default {name:'items',card:{sword:{}},translate:{sword:'宝剑'}}`)
  await put('character/linked.js', [
    "throw Error('禁止运行')",
    "export default {name:'linked',character:{linked:['male','wu',4,['first','second_tip','child','choices','unknown']]},",
    "skill:{first:{},second_tip:{},child:{inherit:'first'},choices:{},unknown:{}},",
    "translate:{linked:'测试武将',first:'初',second_tip:'次',",
    "first_info:`你可用${get.poptip({id:'term',name:'应机牌',info:'解释',type:'character'})}。`,",
    "second_tip_info:get.poptip('first')+'：'+`${get.poptip('term')}、${get.poptip('term')}、${get.poptip('rule_guard')}、${get.poptip('sword')}。`,",
    "choices_info:['摸牌','弃牌'].map((v,i)=>`${i+1}.${v}`).join('；')+'。'+['first','second_tip'].map(k=>get.poptip(k)).join('、'),",
    "unknown_info:`前缀${runGame()}`}}"
  ].join('\n'))
  const {skills,warnings} = await importCharacter(game,{source:'builtin',pack:'linked',id:'linked'})
  assert.deepEqual(skills.map(s=>s.desc), ['你可用应机牌。','〖初〗：应机牌、应机牌、护甲、【宝剑】。','你可用应机牌。','1.摸牌；2.弃牌。〖初〗、〖次〗',''])
  assert.equal(skills[2].name,'初')
  assert(warnings.some(w=>w.includes('unknown')))
})
await check('打开目录、切换来源和跨包导入复用同一索引，刷新和切换游戏目录时读取新内容', async () => {
  const [one,two] = await Promise.all([listCharacters(game,'builtin'),listCharacters(game,'builtin')])
  assert.equal(one,two)
  const extensions = await listCharacters(game,'extension')
  await importCharacter(game,{source:'builtin',pack:'base',id:'yuan'})
  assert.equal(await listCharacters(game,'builtin'),one)
  assert.equal(await listCharacters(game,'extension'),extensions)
  const path = 'character/another.js'
  const old = await readFile(join(game,path),'utf8')
  await put(path,old.replace('不改原文。','新说明。'))
  await listCharacters(game,'builtin',true)
  assert.equal((await importCharacter(game,{source:'builtin',pack:'base',id:'yuan'})).skills[0].desc,'新说明。')
  const other = join(root,'other')
  await mkdir(join(other,'character'),{recursive:true})
  const [a,b] = await Promise.all([listCharacters(other,'builtin'),listCharacters(other,'builtin')])
  assert.equal(a,b)
  assert.equal(a.packs.length,0)
  assert((await listCharacters(game,'builtin')).packs.length)
})
await check('工坊写入与回滚后只更新扩展目录', async () => {
  const builtin = await listCharacters(game,'builtin')
  const name = async () => (await listCharacters(game,'extension')).packs.find(p=>p.pack===source.pack).entries[0].name
  assert.equal(await name(),'原将')
  const result = await writeExtension(game,{folder:source.pack,kind:'character',style:'module',
    edits:[{find:"yuan:'原将'",replace:"yuan:'新名'"}]})
  assert(result.wrote,JSON.stringify(result.errors))
  assert.equal(await name(),'新名')
  await rollbackExtension(game,source.pack,result.backup.split('/').at(-1))
  assert.equal(await name(),'原将')
  assert.equal(await listCharacters(game,'builtin'),builtin)
})
await check('来源不是任务编辑目标，防止创建和交付时写回原包',async()=>{
  const item={type:'character',title:'新将',origin:source,id:'copy',folder:'新包',skills:[{name:'变技',sourceId:'old',desc:'按描述执行。',textMode:'exact'}]}
  assert.equal((await createTask(root,{...item,folder:'原包'})).ok,false)
  assert.equal((await createTask(root,{...item,target:{kind:'character',id:'yuan'}})).ok,false)
  const {task}=await createTask(root,item)
  assert(!task.target && !task.skills[0].skillId && task.skills[0].sourceId==='old')
  const args={folder:'原包',taskId:task.id}
  assert.match(resolveWriteContext({args,task,active:true}).error,/来源/)
  const media=createMediaDelivery({withTaskMediaLock,copyImages:()=>assert.fail('不能覆盖原包')})
  const rejected=await media.images(game,root,{...args,images:[{source:'file',target:'a.png'}]})
  assert.match(rejected.errors[0].error,/来源/)
})
await check('动态扩展按工作台设置补充，关闭时只读静态结果',async()=>{
  await put('extension/动态/extension.js',`import {game} from 'noname'
    export default {name:'动态',precontent(){const pack={name:'extra',character:{},skill:{},translate:{}}
      for (let i=0;i<2;i++){const key='unit_'+i;pack.character[key]=['male','shu',4,['dyn']];pack.translate[key]='动态将'+i}
      pack.skill.dyn={forced:true};pack.translate.dyn='动技';game.import('character',()=>pack)}}`)
  await put('extension/动态/audio/skill/dyn1.mp3')
  await put('extension/动态/audio/skill/dyn2.mp3')
  await put('extension/动态/audio/die/unit_1.mp3')
  const options={source:'extension',pack:'动态'}
  assert.equal((await importCharacter(game,options)).entries.length,0)
  const list=await importCharacter(game,{...options,automatic:true})
  assert.equal(list.entries.length,2,JSON.stringify(list))
  const result=await importCharacter(game,{...options,automatic:true,id:'unit_1'})
  assert.equal(result.title,'动态将1')
  assert.equal(result.skills[0].sourceId,'dyn')
  assert.equal(result.skills[0].audios.length,2)
  assert.equal(result.dieAudios.length,1)
  assert(result.warnings.some(t=>t.includes('文件名')))
})
console.log(passed+' character import checks passed')
