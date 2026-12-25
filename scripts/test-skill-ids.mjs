#!/usr/bin/env node
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import testPaths from './fixtures/test-paths.cjs'
import { validateFileCode } from '../src/validate.js'
import { validatePackageFile, writeExtension } from '../src/write.js'
import { resolveWriteContext } from '../src/write-context.js'
import { migrateCode } from '../src/blocks.js'
import { createGeneratedOutputStore, generatedOutputOwner } from '../src/generated-output.js'
import { runInNewContext } from 'node:vm'

const game = await mkdtemp(testPaths.tempPrefix('skill-ids-'))
let passed = 0
async function test(label, run) {
  await run()
  console.log('  ✓ ' + label)
  passed++
}
function conflict(result, id = 'cs_panjue') {
  assert.equal(result.ok, false, JSON.stringify(result))
  assert.notEqual(result.wrote, true)
  const error = result.errors.find(e => e.message.includes('同包技能 ID 冲突「' + id + '」'))
  assert.ok(error, JSON.stringify(result))
  return error.message
}
const input = (folder, file, code) => ({ folder, file, code })
const write = (folder, file, code) => writeExtension(game, input(folder, file, code))
const root = folder => join(game, 'extension', folder)
async function fixture(folder, file, code) {
  const path = join(root(folder), file)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, code)
}
const skill = 'cs_panjue:{forced:true,content(){player.draw()}}'
const another = 'cs_panjue:{forced:true,content(){player.recover()}}'
const hero = 'first:["male","wei",4,["cs_panjue"]]'
const second = 'second:{sex:"female",group:"shu",hp:3,skills:["cs_panjue"]}'
const entry = (skills, heroes = hero, hook = '') =>
  'game.import("extension",function(lib,game){return {name:"原包",content(){' + hook + '},package:{' +
  'character:{character:{' + heroes + '},translate:{first:"甲",second:"乙"}},' +
  'skill:{skill:{' + skills + '},translate:{cs_panjue:"判决",cs_panjue_info:"摸一张牌。"}}}}})'
const draft = code => writeExtension(null, { folder:'原包', code, writeMode:'manual' })
const table = 'export default {' + skill + '}'
const taskArgs = (folder, args, target) => resolveWriteContext({
  active: true, args: { folder, taskId:'job', ...args },
  task: { folder, title:'乙', type:'character', target, skills:[{name:'判绝', textMode:'draft'}] },
}).args

try {
  await test('庞德返工：标题与翻译无关、没有 target 和 skillId，反馈前后均可修改原实现', async () => {
    const folder = '庞德返工'
    const original = entry(skill).replaceAll('first','js_pangde').replaceAll('cs_panjue','js_juesi')
      .replace('甲','庞德').replace('判决','决死')
    const task = { id:'job', folder, title:'测试任务', type:'character', status:'open', target:null,
      skills:[{ name:'决死', textMode:'draft', status:'open' }] }
    const save = changes => writeExtension(game, resolveWriteContext({ active:true, task,
      args:{ folder, taskId:task.id, ...changes } }).args)
    assert.ok((await save({code:original})).wrote)
    for (const rounds of [0,1]) {
      task.rounds = rounds
      if (rounds) task.skills[0].name = '旧表单名'
      const result = await save({ edits:[{ find:rounds ? 'draw(2)' : 'draw()', replace:rounds ? 'draw(3)' : 'draw(2)' }] })
      assert.ok(result.wrote, JSON.stringify(result))
    }
    assert.match(await readFile(join(root(folder),'extension.js'),'utf8'), /player\.draw\(3\)/)
  })
  await test('卡牌分文件：标题不匹配可返工；不带任务也不允许新增引用顺带覆盖原实现或翻译', async () => {
    const folder = '卡牌返工', file = 'card/skill.js'
    await fixture(folder,file,migrateCode(table,{file}).code)
    await fixture(folder,'card/card.js','export default {blade:{type:"equip",skills:["cs_panjue"]}}')
    await fixture(folder,'card/translate.js','export default {blade:"刀",cs_panjue:"判决"}')
    const task = { folder, type:'card', title:'任务标题', cardSkills:[{name:'判决',textMode:'draft'}] }
    const blocks = [{kind:'skill',id:'cs_panjue',code:another}]
    const {args} = resolveWriteContext({active:true,task,args:{folder,taskId:'job',file,blocks}})
    const result = await writeExtension(game,args)
    assert.ok(result.wrote,JSON.stringify(result))
    conflict(await write(folder,'character/skill.js',table))
    conflict(await write(folder,'character/translate.js','export default {cs_panjue:"覆盖旧名称"}'))
    const card = 'blade:{type:"equip",skills:["cs_panjue"]}'
    const old = entry(skill).replace('character:{character:',`card:{card:{${card}}},character:{character:`)
    const shared = old.replace(card,card + ',shield:{type:"equip",skills:["cs_panjue"]}')
    assert.ok(validateFileCode({code:shared},old).ok)
    conflict(validateFileCode({code:shared.replace(skill,another)},old))
    conflict(validateFileCode({code:shared.replace('判决','同名覆盖')},old))
    conflict(validateFileCode({code:entry(another,hero + ',' + second)},entry(skill)))
  })
  await test('老式入口拒绝重键，即便两份实现内容相同，手动复制也检查', async () => {
    const code = entry(skill + ',\n' + skill)
    const message = conflict(validateFileCode({ code }))
    assert.match(message, /extension\.js:1.*extension\.js:2/)
    conflict(await draft(code))
    conflict(await write('原包', 'extension.js', code))
    await assert.rejects(readdir(root('原包')), { code:'ENOENT' })
  })
  await test('ES Module 单文件和常量键，区分同名、同拼音与内部 ID', async () => {
    const make = pair => 'const k="cs_panjue"; const skills={' + pair + '}; export default {name:"原包",package:{skill:{skill:skills,translate:{cs_panjue:"判决",cs_other:"判决"}}}}'
    conflict(validateFileCode({ code:make(skill + ',[k]:{}') }))
    conflict(validateFileCode({ code:make(skill + ',["cs_panjue"]:{}') }))
    assert.ok((await draft(make(skill + ',cs_other:{}'))).ok)
  })
  await test('新旧武将格式引用同一技能，翻译、子技能名、调用和其他类别不占技能 ID', async () => {
    const code = entry(skill + ',other:{subSkill:{cs_panjue:{}},content(){player.addSkill("cs_panjue")}}',
      hero + ',' + second + ',cs_panjue:["male","wu",4,[]]')
    assert.ok((await draft(code)).ok)
    assert.ok(validateFileCode({ file:'card.js', code:table }).ok)
  })
  await test('不同技能可各自有 mark 子技能，完整的子技能 ID 仍不能与独立技能冲突', async () => {
    const skills = 'cs_a:{subSkill:{mark:{}}},cs_b:{subSkill:{mark:{}}}'
    assert.ok(validateFileCode({code:entry(skills)}).ok)
    conflict(validateFileCode({code:entry(skills + ',cs_a_mark:{}')}), 'cs_a_mark')
    const folder = '子技能'
    assert.ok((await write(folder,'character/skill.js','export default {' + skills + '}')).wrote)
    conflict(await write(folder,'card/skill.js','export default {cs_b_mark:{}}'), 'cs_b_mark')
  })
  await test('加载期直接注册与技能表冲突，跳过条件补齐和未调用代码', async () => {
    for (const hook of ['lib.skill.cs_panjue={}', 'game.addSkill("cs_panjue",{})', 'Object.assign(lib.skill,{cs_panjue:{}})']) {
      conflict(validateFileCode({ code:entry(skill, hero, hook) }))
    }
    const hook = 'function example(){lib.skill.cs_panjue={}} if(!lib.skill.cs_panjue)lib.skill.cs_panjue={}'
    assert.ok((await draft(entry(skill, hero, hook))).ok)
  })
  await test('武将、卡牌技能共用命名空间，预检和写入都指出两个位置，拒写不建文件', async () => {
    const folder = '分包'
    assert.ok((await write(folder, 'character/skill.js', table)).wrote)
    const args = input(folder, 'card/skill.js', 'export default {' + another + '}')
    for (const result of [await validatePackageFile(game, args), await writeExtension(game, args),
      await writeExtension(game, { ...args, writeMode:'manual' })]) {
      const message = conflict(result)
      assert.match(message, /character\/skill\.js:1/)
      assert.match(message, /card\/skill\.js:1/)
    }
    await assert.rejects(readdir(join(root(folder), 'card')), { code:'ENOENT' })
    assert.ok((await write(folder, 'card/skill.js', args.code.replace('cs_panjue','cs_second_panjue'))).wrote)
    assert.equal(await readFile(join(root(folder), 'character/skill.js'), 'utf8'), table)
  })
  await test('分文件多武将共用，重复导入、展开、同对象别名、重导出只登记一次', async () => {
    const folder = '复用'
    await fixture(folder, 'impl.js', 'export default {forced:true,content(){player.draw()}}')
    await fixture(folder, 'character/skill.js', 'import x from "../impl.js"; export default {cs_panjue:x}')
    await fixture(folder, 'card/skill.js', 'export {default} from "../character/skill.js"')
    await fixture(folder, 'character/character.js', 'export default {' + hero + ',' + second + '}')
    const code = 'import a from "./character/skill.js"; import b from "./card/skill.js"; import x from "./impl.js";' +
      'export default {name:"复用",package:{skill:{skill:{...a,...b,cs_panjue:x}}}}'
    assert.ok((await write(folder, 'extension.js', code)).wrote)
    conflict(await write(folder, 'skill/third.js', table))
  })
  await test('按技能拆文件，trigger、mod 和 subSkill 是实现字段，不能当成独立技能', async () => {
    const folder = '独立模块'
    const body = '{trigger:{player:"phaseBegin"},mod:{cardEnabled(){}},subSkill:{mark:{}},content(){}}'
    assert.ok((await write(folder, 'skill/one.js', 'const skill=' + body + ';export default skill')).wrote)
    assert.ok((await write(folder, 'skill/two.js', 'export default ' + body)).wrote)
    const imports = 'import a from "./one.js";import b from "./two.js";'
    conflict(await write(folder,'skill/index.js',imports + 'export default {cs_panjue:a,cs_panjue:b}'))
    conflict(validateFileCode({file:'skill.js', code:'export default {trigger:{},cs_panjue:{},cs_panjue:{}}'}))
    assert.ok((await write(folder,'skill/index.js',imports + 'export default {cs_first:a,cs_second:b}')).wrote)
  })
  await test('按子目录拆分的多个技能表在写入口前也能发现冲突', async () => {
    const folder = '分类技能'
    await fixture(folder, 'skills/a.js', table)
    conflict(await write(folder, 'character/skill/b.js', table))
  })
  await test('静态表直接赋值会检查冲突，普通字典和未执行的回调不参与', async () => {
    for (const code of [
      'const skills={cs_panjue:{}}; skills.cs_panjue={}',
      'const pack={skill:{cs_panjue:{}}}; pack.skill.cs_panjue={}; export default pack',
      'export default {cs_panjue:Object.freeze({}),cs_panjue:{}}',
    ]) conflict(validateFileCode({file:'skill.js',code}))
    const helper = 'const labels={};labels.cs_panjue={};function other(){lib.skill.cs_panjue={}}'
    assert.ok(validateFileCode({file:'skill.js', code:helper + table}).ok)
  })
  await test('跨文件展开和 Object.assign 组装的普通文件名也能定位，入口新增注册时检查', async () => {
    const folder = '合并'
    await fixture(folder, 'aa.js', table)
    await fixture(folder, 'bb.js', 'export default {' + another + '}')
    for (const expr of ['{...a,...b}', 'Object.assign({},a,b)']) {
      const code = 'import a from "./aa.js"; import b from "./bb.js"; export default {name:"合并",package:{skill:{skill:' + expr + '}}}'
      const message = conflict(await write(folder, 'extension.js', code))
      assert.match(message, /aa\.js:1.*bb\.js:1/)
    }
  })
  await test('精确 edits 在最终组装后检查，冲突不产生备份，修改原实现正常备份', async () => {
    const folder = '编辑'
    const file = 'character/skill.js'
    await fixture(folder, file, table)
    const update = replace => writeExtension(game, {folder, file, edits:[{ find:skill, replace }]})
    conflict(await update(skill + ',' + another))
    assert.deepEqual(await readdir(join(root(folder), 'character')), ['skill.js'])
    assert.equal(await readFile(join(root(folder), file), 'utf8'), table)
    const changed = await update(another)
    assert.ok(changed.wrote)
    assert.equal(await readFile(join(game, changed.backup), 'utf8'), table)
  })
  await test('区块添加新武将可以共用，不能顺带覆盖原实现，原持有者仍可编辑', async () => {
    const folder = '原包'
    const original = migrateCode(entry(skill)).code
    assert.ok(original)
    await fixture(folder, 'extension.js', original)
    const add = {kind:'character',id:'second',code:second}
    const replace = {kind:'skill',id:'cs_panjue',code:another}
    const save = (blocks, target) => writeExtension(game, taskArgs(folder, {blocks}, target))
    conflict(await save([add,replace]))
    assert.equal(await readFile(join(root(folder),'extension.js'),'utf8'), original)
    assert.ok((await save([add])).wrote)
    assert.ok((await save([replace], {kind:'character',id:'second'})).wrote)
    assert.match(await readFile(join(root(folder),'extension.js'),'utf8'), /player\.recover/)
  })
  await test('分文件新增武将时，先写技能区块也不能替换其他武将的实现', async () => {
    const folder = '先写技能'
    const file = 'character/skill.js'
    const original = migrateCode(table,{file}).code
    assert.ok(original)
    await fixture(folder, file, original)
    await fixture(folder, 'character/character.js','export default {' + hero + '}')
    await fixture(folder, 'character/translate.js','export default {first:"甲",cs_panjue:"判决"}')
    const blocks = [{kind:'skill',id:'cs_panjue',code:another}]
    conflict(await writeExtension(game, taskArgs(folder, {file,blocks})))
    assert.equal(await readFile(join(root(folder),file),'utf8'), original)
  })
  await test('先写新武将再写技能，新技能名不同不能冒用原 ID，实际共用同一技能可以更新', async () => {
    const folder = '先写武将'
    const file = 'character/skill.js'
    await fixture(folder, file, table)
    await fixture(folder, 'character/character.js','export default {' + hero + ',' + second + '}')
    await fixture(folder, 'character/translate.js','export default {first:"甲",second:"乙",cs_panjue:"判决"}')
    const args = taskArgs(folder, {file,edits:[{find:skill,replace:another}]})
    conflict(await writeExtension(game,args))
    assert.equal(await readFile(join(root(folder),file),'utf8'),table)
    args.skillTexts[0].name = '判决'
    assert.ok((await writeExtension(game,args)).wrote)
  })
  await test('分文件并发新增，冲突后不能单独覆盖原技能翻译，换 ID 重试不影响两名原持有者', async () => {
    const folder = '并发新增'
    const character = 'character/character.js', impl = 'character/skill.js', text = 'character/translate.js'
    const oldName = 'cs_panjue:"判决",cs_panjue_info:"摸一张牌。"'
    const third = 'third:["male","qun",3,["cs_panjue"]]'
    const seed = {
      [character]:'export default {' + hero + ',' + third + '}',
      [impl]:table, [text]:'export default {first:"甲",third:"丙",' + oldName + '}',
    }
    for (const [file, code] of Object.entries(seed)) await fixture(folder, file, migrateCode(code, {file}).code)
    const dir = root(folder)
    const read = file => readFile(join(dir,file),'utf8')
    const original = await read(text)
    const save = (file, kind, id, code) => writeExtension(game, taskArgs(folder,{file,blocks:[{kind,id,code}]}))
    const submit = id => Promise.all([
      save(impl,'skill',id,another.replace('cs_panjue',id)),
      save(character,'character','second',second.replace('cs_panjue',id)),
      save(text,'translate',id,id + ':"判绝",' + id + '_info:"回复1点体力。"'),
    ])
    const [rejected, reference, translation] = await submit('cs_panjue')
    conflict(rejected)
    assert.ok(reference.wrote)
    assert.match(conflict(translation), /名称或描述/)
    assert.equal(await read(text), original)
    const corrected = await submit('cs_other')
    assert.ok(corrected.every(r => r.wrote), JSON.stringify(corrected))
    assert.ok((await read(text)).includes(oldName))
    assert.ok((await read(impl)).includes(skill))
    const characters = await read(character)
    assert.ok(characters.includes(hero) && characters.includes(third) && characters.includes(second.replace('cs_panjue','cs_other')))
  })
  await test('单文件仅改名或仅改描述也检查，允许原持有者编辑和共用相同技能', async () => {
    const folder = '原包', file = 'extension.js', original = entry(skill,hero + ',' + second)
    await fixture(folder,file,original)
    const edit = (find, replace, target) => writeExtension(game, taskArgs(folder,{file,edits:[{find,replace}]},target))
    conflict(await edit('判决','判绝'))
    conflict(await edit('摸一张牌。','回复1点体力。'))
    assert.equal(await readFile(join(root(folder),file),'utf8'),original)
    assert.ok((await edit('摸一张牌。','摸一张牌！',{kind:'character',id:'second'})).wrote)
  })
  await test('新增另一份翻译表不能覆盖旧技能名，原包同键描述有差异时仍能原样保留', async () => {
    const folder = '跨表', file = 'character/translate.js'
    const base = 'export default {first:"甲",cs_panjue:"判决",cs_panjue_info:"摸一张牌。"}'
    await fixture(folder, 'character/character.js','export default {' + hero + '}')
    await fixture(folder, 'character/skill.js',table)
    await fixture(folder, file,base)
    const add = code => writeExtension(game,taskArgs(folder,{file:'card/translate.js',code}))
    conflict(await add('export default {cs_panjue:"判绝"}'))
    conflict(await add('export default {cs_panjue_info:"回复1点体力。"}'))
    assert.ok((await add('export default {cs_panjue:"判决"}')).wrote)
    await fixture(folder,'card/translate.js','export default {cs_panjue_info:"旧版说明"}')
    const edits = [{find:'export default',replace:'/* 保留旧版 */ export default'}]
    const ret = await writeExtension(game,taskArgs(folder,{file,edits}))
    assert.ok(ret.wrote,JSON.stringify(ret))
    assert.equal(await readFile(join(root(folder),file),'utf8'),'/* 保留旧版 */ ' + base)
  })
  await test('分文件从汇总模块读取静态技能表，重复导入不多算，真正第二份实现仍报错', async () => {
    const folder = '汇总'
    await fixture(folder,'defs.js',table)
    await fixture(folder,'group.js','import base from "./defs.js"; export default {rules:base}')
    const code = 'import data from "./group.js";export default {name:"汇总",package:{skill:{skill:data.rules}}}'
    const ret = await write(folder,'extension.js',code)
    assert.ok(ret.wrote && !ret.warnings.some(w=>w.message.includes('技能 ID 冲突检查')),JSON.stringify(ret))
    conflict(await write(folder,'card/skill.js',table))
  })
  await test('既有冲突不阻止无关写入、修复或同文件再校验，禁止增加第三份实现', async () => {
    const folder = '旧包'
    await fixture(folder, 'skill/a.js', table)
    await fixture(folder, 'skill/b.js', migrateCode(table, {file:'skill/b.js'}).code)
    const prior = await validatePackageFile(game, input(folder,'skill/a.js',table))
    assert.ok(prior.ok && prior.warnings.some(w => w.message.includes('原包已有同包技能 ID 冲突')))
    assert.ok((await write(folder, 'character/translate.js','export default {cs_panjue:"判决"}')).wrote)
    conflict(await write(folder, 'skill/c.js', table))
    const fixed = await writeExtension(game, { folder, file:'skill/b.js', deletes:['skill:cs_panjue'] })
    assert.ok(fixed.wrote, JSON.stringify(fixed))
    assert.equal(await readFile(join(root(folder),'skill/a.js'),'utf8'), table)
    assert.doesNotMatch(await readFile(join(root(folder),'skill/b.js'),'utf8'), /cs_panjue/)
  })
  await test('不同包、备份、图片目录和注释中的同名不会互相影响', async () => {
    const folder = '边界'
    await fixture(folder, 'backup/skill.js', table)
    await fixture(folder, 'image/skill.js', table)
    await fixture(folder, 'skill/old.20251215-120000.js', table)
    await fixture(folder, 'note.js', '// const skill={' + another + '}')
    assert.ok((await write(folder, 'skill.js', table)).wrote)
    assert.ok((await write('另一个包', 'skill.js', table)).wrote)
  })
  await test('并发写同一包的两个文件只能有一份占用该 ID，失败后可以换 ID 重试', async () => {
    const folder = '并发'
    const files = ['card/skill.js', 'character/skill.js']
    const results = await Promise.all(files.map(file => write(folder,file,table)))
    assert.equal(results.filter(r => r.wrote).length, 1)
    const rejected = results.findIndex(r => !r.wrote)
    conflict(results[rejected])
    assert.ok((await write(folder, files[rejected], table.replace('cs_panjue','cs_other'))).wrote)
  })
  await test('手动复制未配置游戏目录，通过实际工具检查同会话同任务的短模块，拒绝的稿件不占用 ID', async () => {
    const source = (await readFile(new URL('../index.js', import.meta.url),'utf8')).replaceAll('\r\n','\n')
    const start = source.lastIndexOf('ctx.tools.register(defineTool({', source.indexOf("name: 'noname_write_extension'"))
    const end = source.indexOf('  ctx.tools.register(defineTool({', start + 1)
    assert.ok(start >= 0 && end > start)
    let writer, time = 0
    const generatedOutputs = createGeneratedOutputStore({now:() => time})
    const folder = '草稿'
    runInNewContext(source.slice(start, end), {
      ctx:{ tools:{ register(value) { writer = value } } }, defineTool:spec => spec,
      dshHomeDir:'', active:false, writeExtension, resolveWriteContext, generatedOutputOwner, generatedOutputs,
      getTask:(_home,id) => ({ folder, id, createdAt:123, status:'open', writeMode:'manual', generationOnly:true }),
    })
    const send = (file, code, session = 's', taskId = 't') =>
      writer.execute({folder, file, code, taskId}, {agent:{session:{id:session}}})
    const a = 'character/skill.js', b = 'card/skill.js'
    const first = await send(a, table)
    assert.ok(first.ok && !first.wrote && first.code === table)
    const rejected = await send(b, table)
    conflict(rejected)
    assert.equal(rejected.code, undefined)
    assert.ok((await send(b, table, 'other')).ok)
    assert.ok((await send(b, table, 's', 'other')).ok)
    assert.ok((await send(a, table.replace('cs_panjue', 'cs_first'))).ok)
    assert.ok((await send(b, table)).ok)
    time += 16 * 60 * 1000
    assert.ok((await send(a, table)).ok)
  })
  await test('动态注册不执行扩展代码，检查范围不完整时不谎报冲突', async () => {
    const result = validateFileCode({file:'skill.js',code:'throw new Error("不可执行"); export default {[unknown()]:{},cs_panjue:{}}'})
    assert.ok(result.ok)
    assert.ok(result.warnings.some(w => w.message.includes('技能 ID 冲突检查')))
  })
} finally {
  await rm(testPaths.assertTestPath(game, {parent:testPaths.tempDir(),prefix:'skill-ids-'}), { recursive:true, force:true })
}
console.log('全部通过:' + passed + ' 项')
