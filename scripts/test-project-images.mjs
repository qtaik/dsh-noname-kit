import assert from 'node:assert/strict'
import dns from 'node:dns'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { mkdtemp, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import testPaths from './fixtures/test-paths.cjs'
import { readProject, readProjectImage } from '../src/project.js'
import { downloadProjectImages } from '../src/project-download.js'

const dir=testPaths.assertTestPath(await mkdtemp(testPaths.tempPrefix('project-images-')))
const home=join(dir,'workshop'), folder='远行', root=join(dir,'extension',folder)
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
let passed=0
async function check(title,run) {
  await run()
  console.log(title)
  passed++
}
async function put(file,bytes=png) {
  const path=join(dir,file)
  await mkdir(join(path,'..'),{recursive:true})
  await writeFile(path,bytes)
}
const scan=()=>readProject(dir,folder,home)
const image=(file,owner=folder)=>readProjectImage(dir,owner,file,home)
const get=(project,id)=>project.entries.find(row=>row.id===id)
const pack='extension/'+folder+'/'
const source="export default {name:'远行',package:{character:{character:{" +
  "a:['male','wei',4,[],['character:base']],b:['female','qun',3,[],['mode:dream']],"+
  "c:{sex:'male',group:'shu',hp:4,skills:[],img:' image/character/玉%20石.jpg?v=8'},"+
  "d:['male','wu',4,[],['ext:星%20海/assets/character/远.png']],"+
  "e:['male','wu',4,[],['ext:星%20海/assets/%2e%2e/secret.png']],"+
  "f:['male','wu',4,[],['img:image/character/absent.png']],"+
  "g:['male','wu',4,[],['ext:星 海/assets/link/escape.png']],"+
  "h:['male','wu',4,[],['img:image/character/bad.png']]}},"+
  "card:{card:{copy:{cardimage:'gift'},fog:{image:'image/card/fog.png'},"+
  "other:{image:'extension/星 海/image/card/back.png'},duplicate:{cardimage:'twins'},"+
  "moon:{modeimage:'dream',fullskin:true},mirror:{cardimage:'other'}}}}}"
await put(pack+'extension.js',source)
for(const file of ['image/character/base.jpg','image/character/玉 石.jpg','image/mode/dream/character/b.jpg',
  'image/card/gift.png','image/card/fog.png','image/mode/dream/card/moon.png','image/card/twins.png','image/card/twins.jpg',
  'extension/星 海/assets/character/远.png','extension/星 海/image/card/back.png','extension/星 海/secret.png',
  pack+'image/f.png',pack+'image/d.png','outside/escape.png']) await put(file)
await put('image/character/bad.png','invalid')
await symlink(join(dir,'outside'),join(dir,'extension','星 海','assets','link'),process.platform==='win32'?'junction':'dir')
const project=await scan()
await check('游戏本体、指定模式与其他扩展的图片按实际引用显示，不登记为本包素材',async()=>{
  const expected={a:'image/character/base.jpg',b:'image/mode/dream/character/b.jpg',c:'image/character/玉 石.jpg',
    d:'extension/星 海/assets/character/远.png',copy:'image/card/gift.png',fog:'image/card/fog.png',
    other:'extension/星 海/image/card/back.png',mirror:'extension/星 海/image/card/back.png',moon:'image/mode/dream/card/moon.png'}
  for(const [id,path] of Object.entries(expected)){
    const row=get(project,id)
    assert.equal(row.artPath,path,id)
    assert.equal(row.art,'ready')
    assert.deepEqual((await image(row.picture)).bytes,png)
    assert.ok(!project.media.includes(path))
  }
  assert.deepEqual(await readFile(join(root,'extension.js'),'utf8'),source)
})
await check('不猜测重名图，拒绝越界、目录链接、伪造预览和无效图片',async()=>{
  for(const id of ['duplicate','e','f','g']){
    assert.equal(get(project,id).picture,'')
    assert.equal(get(project,id).art,'unknown')
  }
  const target=get(project,'a').picture
  await assert.rejects(image(target,'星 海'),/无效/)
  await assert.rejects(image(target.replace('base.jpg','玉 石.jpg')),/无效/)
  await assert.rejects(image('extension/星 海/image/card/back.png'))
  await assert.rejects(image(get(project,'h').picture),/格式/)
})

const website='https://images.example.org/id?id=14'
await put(pack+'extension.js',"export default {name:'远行',package:{card:{card:{a:{image:'"+website+"'},"+
  "b:{image:'http://images.example.org/12.jpg'},c:{image:'https://localhost:5000/other'},"+
  "d:{image:'https://img.example.org/other.png'},e:{cardimage:'a'}}}}}")
const original=await readFile(join(root,'extension.js'))
const remote=await scan()
const ref=get(remote,'a').remote, alt=get(remote,'d').remote
const save=(destination,images=[ref],signal)=>downloadProjectImages(dir,home,{folder,destination,images,snapshot:remote.coverage.snapshot},signal)
const originalGet=https.get, originalLookup=dns.lookup
let address='8.8.8.8',status=200,bytes=png,requests=0
try {
  dns.lookup=(name,options,done)=>done(null,[{address,family:address.includes(':')?6:4}])
  https.get=(url,options,respond)=>{
    const req=new EventEmitter()
    queueMicrotask(()=>options.lookup(new URL(url).hostname,{},(error,ip)=>{
      if(error){req.emit('error',error);req.emit('close');return}
      assert.equal(ip,address)
      requests++
      const res=Readable.from([bytes])
      res.headers={};res.statusCode=status
      res.on('close',()=>req.emit('close'))
      respond(res)
    }))
    return req
  }
  await check('仅允许当前快照声明的 HTTPS 图片，拒绝伪造、内网地址和取消的请求',async()=>{
    assert.ok(ref && alt)
    assert.equal(get(remote,'b').remote,undefined)
    assert.equal(get(remote,'c').remote,undefined)
    assert.equal(get(remote,'e').remote.ticket,ref.ticket)
    await assert.rejects(save('package',[{...ref,href:alt.href}]),/当前项目/)
    await assert.rejects(save('cache',[ref],AbortSignal.abort()),{name:'AbortError'})
    for(address of ['127.0.0.1','169.254.169.254','192.168.0.3','::1','::ffff:192.168.1.1','fd00::1234']){
      const result=await save('cache')
      assert.equal(result.results[0].ok,false)
    }
    assert.equal(requests,0)
    address='8.8.8.8'
  })
  await check('重复引用只下载一次，缓存离线可读，明确保存后只在包内新增图片',async()=>{
    assert.ok((await save('cache',[ref,ref])).results[0].ok)
    const cached=get(await scan(),'a')
    assert.equal(cached.remote.cached,true)
    assert.deepEqual((await image(cached.picture)).bytes,png)
    await assert.rejects(image(cached.picture,'星 海'))
    assert.deepEqual(await readdir(join(root,'image')).then(a=>a.sort()),['d.png','f.png'])
    assert.ok((await save('package')).results[0].ok)
    const saved=get(await scan(),'a')
    assert.match(saved.picture,/^image\/nnk-downloads\/[a-f0-9]{64}\.png$/)
    assert.deepEqual((await image(saved.picture)).bytes,png)
    assert.equal(saved.remote,undefined)
    assert.deepEqual(await readFile(join(root,'extension.js')),original)
    await writeFile(join(root,saved.picture),'do not replace')
    assert.equal((await save('package')).results[0].ok,false)
    assert.equal(await readFile(join(root,saved.picture),'utf8'),'do not replace')
    assert.equal(requests,1)
  })
  await check('图床跳转、非图片和过期项目不写入扩展',async()=>{
    const files=await readdir(root,{recursive:true})
    status=302
    assert.equal((await save('package',[alt])).results[0].ok,false)
    status=200;bytes=Buffer.from('<html>')
    assert.equal((await save('package',[alt])).results[0].ok,false)
    assert.deepEqual(await readdir(root,{recursive:true}),files)
    await put(pack+'extension.js',source)
    await assert.rejects(save('package',[alt]),/变化/)
  })
  await check('缓存已经消失时不擅自联网，补传未结束时不往包内写入',async()=>{
    await put(pack+'extension.js',original)
    const before=requests
    const gone=await save('package',[{...alt,cached:true}])
    assert.match(gone.results[0].error,/缓存已失效/)
    await put('nnk-batches/active','pending')
    await assert.rejects(save('package',[alt]),/补传/)
    assert.equal(requests,before)
    assert.deepEqual(await readFile(join(root,'extension.js')),original)
  })
} finally {
  https.get=originalGet
  dns.lookup=originalLookup
}
console.log(passed+' project image checks passed')
