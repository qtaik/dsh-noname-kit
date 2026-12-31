import { createHash, createHmac, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { readBoundedBytes, inspectReadFile } from './package-read.js'
import { localImagePath } from './card-checks.js'
import { isEntryId } from './entry-id.js'
import { assertNoLinkPath } from './write.js'
import { builtinRoot } from './detect.js'

export const IMAGE = /\.(?:jpe?g|png|gif|webp)$/i
export const mediaKey = s => process.platform === 'win32' ? s.toLowerCase() : s
export const mediaRoot = s => ['image','images','audio','video','character','card','assets'].includes(mediaKey(s))
export const validPart = s => s && s.length <= 255 && !/^[.]|[. ]$|[\\/:*?"<>|\x00-\x1f]/.test(s) && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(s)
export const validFile = s => typeof s === 'string' && s.length <= 1024 && s.split('/').every(validPart)
const imageFile = file => validFile(file) && IMAGE.test(file) && (!file.includes('/') || mediaRoot(file.split('/')[0]))
const maxImage = 64 * 1024 * 1024

// 外部预览只接受本次宿主为当前扩展签发的路径，普通 file 参数仍然只读本包。
const secret = randomBytes(32)
function signed(...parts) {
  return createHmac('sha256',secret).update(JSON.stringify(parts)).digest('base64url')
}

function previewId(root, path, kind = 'ref') {
  return kind+':'+signed(kind,root,path)+':'+path
}

export function imageType(bytes) {
  const format = bytes.subarray(0,8).toString('hex')
  return format === '89504e470d0a1a0a' ? 'png' : format.startsWith('ffd8ff') ? 'jpeg'
    : /^GIF8[79]a/.test(bytes.toString('ascii',0,6)) ? 'gif'
    : bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP' ? 'webp' : null
}

export async function readImage(dir, root, file, home) {
  let base = root
  if (typeof file === 'string' && file.startsWith('cache:')) {
    const path = file.slice(file.indexOf(':',6)+1)
    if (!home || !/^[a-f0-9]{64}$/.test(path) || file !== previewId(root,path,'cache')) throw new Error('无效的缓存图片。')
    base = join(home,'noname-kit-images')
    assertNoLinkPath(base)
    file = path
  } else if (typeof file === 'string' && file.startsWith('ref:')) {
    const path = file.slice(file.indexOf(':', 4) + 1)
    if (!validFile(path) || !IMAGE.test(path) || file !== previewId(root, path)) throw new Error('无效的图片引用，请刷新项目。')
    base = path.startsWith('extension/') ? dir : builtinRoot(dir)
    file = path
  } else if (!imageFile(file)) throw new Error('无效的立绘路径。')
  const bytes = await readBoundedBytes(base,join(base,file),maxImage)
  const mime = imageType(bytes)
  if (!mime) throw new Error('不支持的立绘格式。')
  return {bytes,type:'image/'+mime}
}

// 下载凭据绑定游戏目录、当前扩展和源码快照，客户端不能自行指定地址或保存路径。
export function remoteImage(root, snapshot, ref) {
  if (typeof ref !== 'string' || ref.length > 2048 || !/^https:\/\//i.test(ref)) return
  let url
  try { url = new URL(ref) } catch { return }
  if (url.username || url.password || url.port || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) || url.hostname.endsWith('.local')) return
  url.hash = ''
  const href = url.href
  if (href.length > 2048) return
  const hash = createHash('sha256').update(href).digest('hex')
  return { href, hash, host:url.hostname, ticket:signed('download',root,snapshot,href) }
}

export const downloadDir = 'image/nnk-downloads'

function remotePreview(row, remote, root, found, cached) {
  if (!remote) {
    row.artNote = '引用网络图片，仅支持下载标准 HTTPS 图床地址。'
    return
  }
  const {hash,host} = remote
  const path = ['jpg','png','gif','webp'].map(ext=>found.get(mediaKey(downloadDir+'/'+hash+'.'+ext))).find(Boolean)
  if (path) {
    row.picture = path
    row.art = 'ready'
    row.artNote = '已下载至本包，来源：'+host
  } else {
    row.remote = remote
    if (cached.has(hash)) {
      row.remote.cached = true
      row.picture = previewId(root,hash,'cache')
      row.art = 'ready'
      row.artPath = '工坊本地缓存'
      row.artNote = '网络图片已缓存，来源：'+host
    } else row.artNote = '引用网络图片，尚未下载。来源：'+host
  }
}

const gameImage = /^image\/(?:character|card|mode\/[^/]+\/(?:character|card))\//i
function reference(owner, folder, alias) {
  if (!owner) {
    if (isEntryId(alias)) return { source:'游戏卡图', paths:['image/card/'+alias+'.png','image/card/'+alias+'.jpg'] }
    return
  }
  let ref = owner.img.trim().replaceAll('\\','/').replace(/^img:/,'').replace(/^\.\//,'')
  if (ref.startsWith('character:') && isEntryId(ref.slice(10))) ref = 'image/character/'+ref.slice(10)+'.jpg'
  if (ref.startsWith('mode:') && isEntryId(ref.slice(5))) ref = 'image/mode/'+ref.slice(5)+'/'+owner.kind+'/'+owner.id+'.jpg'
  if (!ref && owner.modeimage && owner.defaultImage) ref = 'image/mode/'+owner.modeimage+'/card/'+owner.defaultImage
  const target = /^(?:ext:|extension\/)([^/]+)\//.exec(ref)
  try {
    if (target) {
      const name = decodeURIComponent(target[1])
      if (!validPart(name) || mediaKey(name) === mediaKey(folder)) return
      const file = localImagePath(ref, name)
      if (imageFile(file)) return { source:'扩展「'+name+'」', paths:['extension/'+name+'/'+file] }
    } else if (gameImage.test(ref)) {
      const path = ref.split(/[?#]/,1)[0].split('/').map(part=>{
        const value = decodeURIComponent(part)
        if (!validPart(value)) throw Error()
        return value
      }).join('/')
      if (gameImage.test(path)) return { source:path.startsWith('image/mode/')?'游戏模式':'游戏本体', paths:[path] }
    }
  } catch {
    // 无法还原的 URL 不参与文件匹配。
  }
}

// 每次扫描只探测明确引用的文件，不遍历游戏素材库或其他扩展。
export function externalPreviews(dir, root, folder, snapshot, found, home) {
  const builtin = builtinRoot(dir)
  const checked = new Map()
  const cached = new Set()
  async function probe(path) {
    if (!validFile(path) || !IMAGE.test(path) || path.split('/').some(p=>/^(backup|node_modules)$/i.test(p))) return 'blocked'
    if (checked.has(path)) return checked.get(path)
    if (checked.size >= 4096) return 'blocked'
    const base = path.startsWith('extension/') ? dir : builtin
    const result = inspectReadFile(base,join(base,path)).then(
      info=>info.size > 0 && info.size <= maxImage ? 'ready' : 'blocked',
      error=>error.code === 'ENOENT' ? 'missing' : 'blocked'
    )
    checked.set(path,result)
    return result
  }
  return async (row, owner, alias) => {
    const url = owner?.img.trim()
    if (/^https?:\/\//i.test(url)) {
      const remote = remoteImage(root,snapshot,url)
      if (home && remote && !cached.has(remote.hash)) {
        try {
          const path = join(home,'noname-kit-images',remote.hash)
          assertNoLinkPath(path)
          const info = await inspectReadFile(home,path)
          if (info.size > 0 && info.size <= maxImage) cached.add(remote.hash)
        } catch {}
      }
      remotePreview(row,remote,root,found,cached)
      return
    }
    const ref = reference(owner,folder,alias)
    if (!ref) return
    const {paths,source} = ref
    const states = await Promise.all(paths.map(probe))
    const matches = paths.filter((_,i)=>states[i]==='ready')
    if (matches.length===1 && !states.includes('blocked')) {
      row.artPath = matches[0]
      row.picture = previewId(root,row.artPath)
      row.art = 'ready'
      row.artNote = '引用来源：'+source+(paths.length>1?'（按卡牌 ID 匹配）':'')
    } else {
      row.art = 'unknown'
      row.artPath = paths.length===1 ? paths[0] : 'cardimage: '+alias
      row.artNote = source+(states.includes('blocked')?'的引用路径或图片无法读取。':matches.length?'有多张同名卡图，无法确定使用哪张。':'中未找到引用的图片。')
    }
  }
}
