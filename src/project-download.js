import https from 'node:https'
import dns from 'node:dns'
import { BlockList } from 'node:net'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, unlink } from 'node:fs/promises'
import { publishNewMedia } from './media-file.js'
import { assertNoLinkPath, extRootOf, safeFolderPath } from './write.js'
import { assertBatchIdle, withBatchWrite } from './batch.js'
import { loadPackageSources, readBoundedBytes } from './package-read.js'
import { validPart, imageType, remoteImage, downloadDir } from './project-images.js'

const limit = 12 * 1024 * 1024
const batchLimit = 64 * 1024 * 1024
const reserved = new BlockList()
for (const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15',
  '198.51.100.0/24','203.0.113.0/24','224.0.0.0/3','2001::/23','2001:db8::/32','2002::/16','3fff::/20']) {
  const [ip, prefix] = subnet.split('/')
  reserved.addSubnet(ip,Number(prefix),ip.includes(':')?'ipv6':'ipv4')
}

// 直接把检查过的地址交给本次 TLS 连接，域名保留用于证书校验。不跟随重定向。
function lookup(host, options, done) {
  dns.lookup(host,{all:true},(error,addresses)=>{
    if (error) return done(error)
    const match = addresses.find(({address,family})=>family===4 ? !reserved.check(address,'ipv4')
      : family===6 && /^[23][0-9a-f]{3}:/i.test(address) && !reserved.check(address,'ipv6'))
    if (!match) return done(Error('图床地址不在公网范围。'))
    done(null,match.address,match.family)
  })
}

function fetchImage(url, signal, budget) {
  return new Promise((resolve,reject)=>{
    const req = https.get(url,{
      lookup, signal, agent:false, autoSelectFamily:false, rejectUnauthorized:true,
      headers:{accept:'image/png,image/jpeg,image/gif,image/webp'},
    },res=>{
      const stop = reason=>{ reject(Error(reason)); res.destroy() }
      if (res.statusCode!==200) return stop('图床返回 HTTP '+res.statusCode)
      const overflow = budget.remaining<limit ? '本批下载总量将超过 64 MB，请分批下载。' : '图片超过 12 MB。'
      if (Number(res.headers['content-length'])>Math.min(limit,budget.remaining)) return stop(overflow)
      const chunks = []
      let size = 0
      res.on('data',chunk=>{
        size += chunk.length
        budget.remaining -= chunk.length
        if (size>limit || budget.remaining<0) return stop(overflow)
        chunks.push(chunk)
      })
      res.on('error',()=>reject(Error('图片传输中断。')))
      res.on('end',()=>resolve(Buffer.concat(chunks)))
    })
    const timeout = setTimeout(()=>req.destroy(Error('图床响应超时。')),10000)
    req.once('close',()=>clearTimeout(timeout))
    req.once('error',e=>reject(Error(e.code?'无法连接图床（'+e.code+'）。':e.message)))
  })
}

function extension(bytes) {
  const type = imageType(bytes)
  if (type==='png' && bytes.length>=45 && bytes.toString('ascii',12,16)==='IHDR' && bytes.toString('ascii',bytes.length-8,bytes.length-4)==='IEND') return 'png'
  if (type==='jpeg' && bytes.length>32 && bytes.readUInt16BE(bytes.length-2)===0xffd9) return 'jpg'
  if (type==='webp' && bytes.length>24 && bytes.readUInt32LE(4)===bytes.length-8) return 'webp'
  if (type==='gif' && bytes.length>20 && bytes.at(-1)===0x3b) return 'gif'
  throw Error('图片格式不支持或数据不完整。')
}

// 先写入临时文件。目标在下载期间被创建时保留原件。
async function save(directory, name, bytes) {
  assertNoLinkPath(directory)
  await mkdir(directory,{recursive:true})
  const file=join(directory,name), tmp=join(directory,'.nnk-'+randomUUID()+'.tmp')
  assertNoLinkPath(tmp)
  const handle=await open(tmp,'wx')
  try {
    try { await handle.writeFile(bytes) }
    finally { await handle.close() }
    assertNoLinkPath(tmp)
    assertNoLinkPath(file)
    await publishNewMedia(tmp,file)
  } finally {
    assertNoLinkPath(tmp)
    await unlink(tmp).catch(e=>{if(e.code!=='ENOENT') throw e})
  }
}

let busy = false
export async function downloadProjectImages(dir,home,body,signal) {
  const {folder,snapshot,images,destination} = body
  if (busy) throw Error('已有图片下载任务，请稍后再试。')
  if (typeof folder!=='string' || !validPart(folder) || !['cache','package'].includes(destination) ||
      !Array.isArray(images) || !images.length || images.length>32 || !/^[a-f0-9]{64}$/.test(snapshot)) throw Error('图片下载参数无效。')
  const root=join(extRootOf(dir),folder), intoPack=destination==='package'
  assertNoLinkPath(root)
  if (intoPack) {
    safeFolderPath(dir,folder)
    assertNoLinkPath(join(root,downloadDir))
    assertBatchIdle(dir)
  }
  const queue=new Map()
  for (const item of images) {
    const ref=remoteImage(root,snapshot,item?.href)
    if (!ref || ref.ticket!==item.ticket) throw Error('不是当前项目的网络图片，请刷新后重试。')
    queue.set(ref.hash,{...ref,cached:item.cached===true})
  }
  busy=true
  try {
    const stamp=await lstat(root)
    if ((await loadPackageSources(root)).coverage.snapshot!==snapshot) throw Error('扩展源码已变化，请刷新后重试。')
    const cache=join(home,'noname-kit-images')
    const results=[]
    const budget={remaining:batchLimit}
    for (const {href,hash,host,cached} of queue.values()) {
      signal?.throwIfAborted()
      try {
        assertNoLinkPath(cache)
        let bytes
        try { bytes=await readBoundedBytes(cache,join(cache,hash),limit) }
        catch (e) { if (e.code!=='ENOENT') throw e }
        if (!bytes) {
          if (cached) throw Error('本地缓存已失效，请刷新项目后重新下载。')
          if (budget.remaining<=0) throw Error('本批已达到 64 MB，请分批下载。')
          bytes=await fetchImage(href,signal,budget)
        } else if (!intoPack) {
          extension(bytes)
          results.push({hash,host,ok:true})
          continue
        }
        const ext=extension(bytes)
        signal?.throwIfAborted()
        if (intoPack) {
          await withBatchWrite(dir,async()=>{
            assertNoLinkPath(root)
            const current=await lstat(root)
            if (stamp.dev!==current.dev || stamp.ino!==current.ino) throw Error('扩展目录已经变化。')
            await save(join(root,downloadDir),hash+'.'+ext,bytes)
          })
        } else await save(cache,hash,bytes)
        results.push({hash,host,ok:true})
      } catch (e) {
        signal?.throwIfAborted()
        results.push({hash,host,ok:false,error:e.code==='EEXIST'?'目标文件已存在，未覆盖。':e.code?'读取或保存失败（'+e.code+'）。':e.message})
      }
    }
    return {ok:true,results}
  } finally { busy=false }
}
