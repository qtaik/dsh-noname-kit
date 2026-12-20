import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { workshopHandler } from './fixtures/workshop-handler.mjs'
import testPaths from './fixtures/test-paths.cjs'
import { readProject, readHeroSource, simulateProject } from '../src/project.js'
import { indexProject } from '../src/project-ui.js'
import { combineRegistrations } from '../src/project-simulation.js'

const dir = testPaths.assertTestPath(await mkdtemp(testPaths.tempPrefix('simulation-')))
const folder = '临时试验包',
  base = join(dir, 'extension', folder)
let passed = 0
async function check(name, run) {
  await run()
  console.log(name)
  passed++
}
async function put(file, source) {
  const target = join(base, file)
  await mkdir(join(target, '..'), { recursive: true })
  await writeFile(target, source)
}
const scan = () => readProject(dir, folder)
const run = async (mode = 'identity', options = {}, source, signal) => {
  const { coverage } = source || (await scan())
  return simulateProject(dir, folder, { mode, options, snapshot: coverage.snapshot }, signal)
}
const get = (data, id) => data.entries.find(r => r.id === id)
await put(
  'extension.js',
  `import {lib,game,_status} from 'noname'
export default {
  name:'临时试验包',connect:true,
  config:{extra:{name:'增补',init:false},style:{name:'风格',init:'ink',item:{ink:'水墨',flat:'平面'}}},
  async precontent(options) {
    const [dirs,names]=await game.promises.getFileList('extension/临时试验包/parts')
    for(const file of names.filter(f=>f.endsWith('.js'))){
      const part=await import('./parts/'+file)
      await game.import('character',()=>part.make(options,_status.connectMode))
    }
    if('undeclared' in options)throw Error('unlisted option')
  },
  content(){
    game.addMode('winter',{card:{snow:{type:'trick'}},translate:{snow:'飞雪'}},{translate:'冬日'})
    lib.arenaReady.push(()=>lib.skill.flow.visible=true)
  },
  arenaReady(){lib.skill.flow.customFlag=true;lib.skill.flow.ai={extraTag:true}}
}`
)
await put(
  'parts/make.js',
  `export function make(opts,online){
  const pack={name:'auto',character:{},skill:{},translate:{}}
  for(let i=0;i<(online?1:opts.extra?3:2);i++){
    const id='unit_'+(i*i)
    pack.character[id]={sex:'female',group:'wu',hp:3,skills:['flow'],img:'ext:临时试验包/image/'+opts.style+'/'+id+'.png'}
    pack.translate[id]='结果'+i
  }
  pack.skill.flow={forced:true}
  pack.translate.flow='流转'
  return pack
}`
)
await put('image/ink/unit_0.png', Buffer.from('89504e470d0a1a0a', 'hex'))
const initial = await scan()
assert.equal(initial.supplement,true)
await check('静态扫描不运行代码，显式模拟执行目录枚举、动态导入、跨表翻译和场景回调', async () => {
  assert.equal(initial.coverage.runtimeEvaluated, false)
  assert.equal(get(initial, 'unit_0'), undefined)
  const data = await run()
  assert.equal(data.coverage.runtimeEvaluated, true)
  assert.equal(data.simulation.counts.character, 2)
  assert.equal(data.simulation.ready, 2)
  assert.equal(data.simulation.controls.length, 2)
  const hero = get(data, 'unit_0')
  assert.equal(hero.runtimeOnly, true)
  assert.equal(hero.name, '结果0')
  assert.equal(hero.picture, 'image/ink/unit_0.png')
  assert.equal(hero.file, undefined)
  assert.equal(hero.line, undefined)
  const view = indexProject(data)
  assert.equal(view.forTask(hero, { type: 'character', folder, title: hero.name }), '')
  assert.ok(view.search.get(hero).includes('customflag'))
  assert.deepEqual(get(data, 'flow').flags, ['forced', 'visible', 'customFlag', 'ai.extraTag'])
  assert.deepEqual(get(data, 'snow').scopes, ['冬日'])
  assert.equal(get(data, 'winter').name, '冬日')
  await assert.rejects(
    readHeroSource(dir, folder, { id: hero.id, file: 'extension.js', start: 0, snapshot: data.coverage.snapshot })
  )
})
await check('相同快照按选项改变分支与路径，模拟联机、下次运行和静态读取互相独立', async () => {
  const custom = await run('identity', { extra: true, style: 'flat', undeclared: true })
  assert.equal(get(custom, 'unit_4').name, '结果2')
  assert.equal(get(custom, 'unit_0').art, 'missing')
  const network = await run('connect', { extra: true, style: 'invalid' })
  assert.equal(network.simulation.counts.character, 1)
  assert.equal(get(network, 'unit_0').picture, 'image/ink/unit_0.png')
  assert.deepEqual((await scan()).entries, initial.entries)
})
await check('旧入口保留静态行号与不在当前配置中的定义，动态标签不可修改源位置', async () => {
  const source = `game.import('extension',function(lib,game){
    return {name:'临时试验包',package:{character:{character:{leaf:['male','wu',4,['grow']]},translate:{leaf:'叶'}},skill:{skill:{grow:{}}}},
      arenaReady(){lib.skill.grow.custom=true;lib.skill.grow.file='unrelated.js'}}
  })`
  await put('extension.js', source)
  const before = await scan(),
    after = await run()
  assert.equal(get(after, 'leaf').name, '叶')
  assert.equal(get(after, 'leaf').file, 'extension.js')
  assert.equal(get(after, 'leaf').start, get(before, 'leaf').start)
  assert.equal(get(after, 'grow').file, 'extension.js')
  assert.deepEqual(get(after, 'grow').flags, ['custom'])
  const online = await run('connect')
  assert.equal(get(online, 'leaf').scopes, undefined)
  assert.equal(online.simulation.counts.character, 0)
  assert.equal(await readFile(join(base, 'extension.js'), 'utf8'), source)
})
await check('模拟不消除重复来源，也不把不同模式的内容互相覆盖', () => {
  const rows = [1, 2].map(n => ({ kind: 'skill', id: 'same', name: '静态' + n, file: 'a' + n + '.js', ambiguous: true }))
  const result = combineRegistrations(rows, {
    notes: [],
    rows: [
      { kind: 'skill', id: 'same', scope: '', name: '动态', file: 'x.js' },
      { kind: 'card', id: 'other', scope: 'a', img: 'a.png' },
      { kind: 'card', id: 'other', scope: 'b', img: 'b.png' },
      { kind: 'skill', id: '__proto__', scope: '' },
    ],
  })
  assert.equal(result.counts.skill, 1)
  assert.deepEqual(
    rows.slice(0, 2).map(r => r.name),
    ['静态1', '静态2']
  )
  assert.ok(rows[0].ambiguous && rows[1].ambiguous)
  assert.deepEqual(rows[2].scopes, ['a', 'b'])
  assert.equal(rows[2].img, '')
  assert.equal(rows.length, 3)
})
await check('拒绝过期快照、越界目录、非法配置及已经取消的请求', async () => {
  await assert.rejects(run('identity', {}, initial), /刷新/)
  await assert.rejects(simulateProject(dir, '../bad', { mode: 'identity', snapshot: initial.coverage.snapshot }), /有效/)
  await assert.rejects(run('identity', { extra: { value: true } }), /选项/)
  await assert.rejects(run('identity', JSON.parse('{"__proto__":true}')), /选项/)
  await assert.rejects(run('identity', {}, undefined, AbortSignal.abort()), { name: 'AbortError' })
})
await check('包看不到宿主文件、网络和进程接口，保存配置仅修改本次模拟', async () => {
  await put(
    'extension.js',
    `export default {name:'临时试验包',precontent(){
    if([globalThis.process,globalThis.require,globalThis.fetch,globalThis.WebSocket,lib.node.fs,game.writeFile].some(Boolean))throw Error('host exposed')
    game.saveConfig('demo',true)
    lib.skill.test={privateFlag:lib.config.demo}
  }}`
  )
  const files = await readdir(base)
  assert.ok(get(await run(), 'test').flags.includes('privateFlag'))
  assert.deepEqual(await readdir(base), files)
})
for (const path of ['node:fs', 'https://example.invalid/a.js', '../outside.js']) {
  await check('拒绝加载快照外模块 ' + path, async () => {
    await put(
      'extension.js',
      "export default {name:'临时试验包',async precontent(){await import(" + JSON.stringify(path) + ')}}'
    )
    await assert.rejects(run(), /模块/)
  })
}
await check('挂起或拒绝的加载任务不会当作完成', async () => {
  await put('extension.js', "export default {name:'临时试验包',async content(){await new Promise(()=>{})}}")
  await assert.rejects(run(), /未完成/)
  await put('extension.js', "export default {name:'临时试验包',arenaReady(){throw Error('bad hook')}}")
  await assert.rejects(run(), /arenaReady/)
  assert.equal((await scan()).coverage.runtimeEvaluated, false)
})
await check('只有本机同源的 JSON 请求能触发模拟，普通扫描不启动执行器', async () => {
  let launches = 0
  const handler = workshopHandler({
    active: true,
    nonameDir: dir,
    AbortController,
    readProject,
    simulateProject: async (target, name, body, signal) => {
      assert.equal(target, dir)
      assert.equal(name, folder)
      assert.equal(body.mode, 'identity')
      assert.ok(!signal.aborted)
      launches++
      return { ok: true }
    },
  })
  async function request(method, path, headers = {}) {
    const body = JSON.stringify({ folder, mode: 'identity' })
    const req = {
      method,
      url: '/noname-kit-api/' + path,
      headers: { host: '127.0.0.1:3123', ...headers },
      socket: { remoteAddress: '127.0.0.1' },
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(body)
      },
    }
    let status
    const res = Object.assign(new EventEmitter(), {
      writeHead(v) {
        status = v
      },
      end() {},
    })
    await handler(req, res)
    return status
  }
  const route = 'project/simulate'
  const headers = { 'content-type': 'application/json' }
  assert.equal(await request('GET', 'project/download-images'), 404)
  assert.equal(await request('POST', 'project/download-images'), 415)
  assert.equal(await request('POST', 'project/download-images', { ...headers, 'sec-fetch-site': 'cross-site' }), 403)
  assert.equal(await request('GET', 'project?folder=' + encodeURIComponent(folder)), 200)
  assert.equal(await request('GET', route), 404)
  assert.equal(await request('POST', route), 415)
  assert.equal(await request('POST', route, { ...headers, 'sec-fetch-site': 'cross-site' }), 403)
  assert.equal(await request('POST', route, { ...headers, origin: 'http://localhost:8080' }), 403)
  assert.equal(launches, 0)
  assert.equal(
    await request('POST', route, { ...headers, 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:3123' }),
    200
  )
  assert.equal(launches, 1)
})
await check('回调未结束时不提交结果，取消加载能释放执行器', async () => {
  await put(
    'extension.js',
    `export default {name:'临时试验包',content(){
    game.getFileList('extension/临时试验包',async()=>new Promise(()=>{}))
  }}`
  )
  await assert.rejects(run(), /未完成/)
  await put('extension.js', "export default {name:'临时试验包',arenaReady(){while(true){}}}")
  const snapshot = await scan()
  const stop = new AbortController()
  const ongoing = run('identity', {}, snapshot, stop.signal)
  await assert.rejects(run('identity', {}, snapshot), /正在模拟/)
  setTimeout(() => stop.abort(), 150)
  await assert.rejects(ongoing, /取消|aborted/)
})
await check('死循环可中断，下一包仍可运行', async () => {
  await put('extension.js', "export default {name:'临时试验包',precontent(){while(true){}}}")
  await assert.rejects(run(), /超时|中断|interrupted/)
  await put('extension.js', "export default {name:'临时试验包'}")
  assert.equal((await run()).simulation.counts.character, 0)
})
await check('已明确的缺图不触发补充，动态路径可以补齐且不能改写已识别的源码资料', async () => {
  const example = img => "export default {name:'临时试验包',package:{character:{character:{" +
    "hero:{sex:'male',group:'wu',hp:4,skills:[],img:" + img + "}},translate:{hero:'行者'}}}," +
    "arenaReady(){lib.character.hero.hp=1;lib.translate.hero='替换'}}"
  await put('extension.js',example("'image/character/absent.jpg'"))
  const known = await scan()
  assert.equal(get(known,'hero').art,'unknown')
  assert.equal(known.supplement,false)
  await put('extension.js',example("['ext:临时试验包/image','ink/unit_0.png'].join('/')"))
  const partial = await scan()
  assert.equal(partial.supplement,true)
  const enriched = await simulateProject(dir,folder,{mode:'identity',automatic:true,snapshot:partial.coverage.snapshot})
  const row = get(enriched,'hero')
  assert.equal(enriched.supplement,false)
  assert.equal(row.picture,'image/ink/unit_0.png')
  assert.equal(row.name,'行者')
  assert.equal(row.hp,4)
  assert.equal(row.start,get(partial,'hero').start)
})
await check('完整静态表旁的动态注册也能补齐，未调用函数和失效分支不会触发执行',async()=>{
  const mixed = body=>"export default {name:'临时试验包',package:{character:{character:{hero:['male','wu',4,[]]},translate:{hero:'行者'}}},"+
    "precontent(){function unused(){game.addCard('wrong',{})} if(false)lib.skill.none={};"+body+"}}"
  await put('extension.js',mixed(''))
  assert.equal((await scan()).supplement,false)
  for(const body of ["game.addSkill('extra',{},'额外')","const id='extra'; lib.skill[id]={}"]){
    await put('extension.js',mixed(body))
    const partial=await scan()
    assert.equal(partial.supplement,true)
    const merged=await run('identity',{},partial)
    assert.equal(get(merged,'extra').runtimeOnly,true)
    assert.equal(get(merged,'wrong'),undefined)
    assert.equal(get(merged,'none'),undefined)
  }
})
await check('加载时改用图床的武将保留本包预览和网络图片来源',async()=>{
  await put('extension.js',"export default {name:'临时试验包',package:{character:{character:{hero:{group:'wu',sex:'male',hp:4,skills:[],img:'ext:临时试验包/image/ink/unit_0.png'}}}},"+
    "arenaReady(){lib.character.hero.img='https://img.example.org/hero.jpg'}}")
  const {coverage}=await scan()
  const row=get(await simulateProject(dir,folder,{mode:'identity',automatic:true,snapshot:coverage.snapshot}),'hero')
  assert.equal(row.picture,'image/ink/unit_0.png')
  assert.equal(row.remote.host,'img.example.org')
  assert.match(row.artNote,/网络图片/)
})
console.log(passed + ' simulation checks passed')
