// The workbench indexes the current package. Tasks and drafts stay with their original owners.
import { createSourceViewer, heroDocument } from './project-source.js'

const glyphs = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  home: 'm2 10 10-8 10 8m-18-1v12h6v-7h4v7h6V9',
  files: 'M9 2h8l4 4v12H9zM5 6H3v16h13v-1m1-19v5h4',
  folder: 'M2 19V5h7l2 2h11v13H2zM3 11h18',
  leftbar: 'M3 4h18v16H3zM9 4v16',
  rightbar: 'M3 4h18v16H3zM15 4v16',
  botbar: 'M3 4h18v16H3zM3 14h18',
  plus: 'M12 4v16M4 12h16',
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  chat: 'M3 4h18v13H9l-6 4zM7 9h10M7 12h6',
  spark: 'M9 3l2.4 8L18 13l-6.6 2.2L9 22l-2.4-6.8L1 13l5.6-2L9 3zM19 2v7m-3.5-3.5h7',
  user: 'M16.6 7.5a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 0 1 9.2 0M4 21v-2a8.3 6 0 0 1 16 0v2',
  users: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21c0-9 16-9 16 0M17 4q7 4 0 8m2 3q4 1 3 6',
  ability: 'M13 2 4 14h7l-1 8 10-13h-8z',
  list: 'M9 3h6v4H9zM8 5H4v17h16V5h-4m-8 8 3 3 5-6',
  image: 'M3 3h18v18H3zM3 17l5-5 5 5 4-4 4 4M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
  music: 'M9 17V5l11-2v12M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3',
  check: 'M4 12l5 5L20 6',
  warn: 'M12 3 1.5 21h21zM12 10v4m0 3v.2',
  x: 'M6 6l12 12M18 6 6 18',
  right: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  log: 'M4 5v6h6M4 11a9 9 0 1 1 2 7m6-11v6l3 2',
  code: 'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
  card: 'M7 3h11v16H7zM4 7l-2 1 4 14 9-1M12.5 7l2.5 4-2.5 4-2.5-4z',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  rows: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  gear: 'M9 4l1-2h4l1 2 3 2 2 .2 2 4-2 1v3l2 1-2 4-3-.4-2 1.4-1 2h-4l-1-2-2-1.4-3 .4-2-4 2-1v-3l-2-1 2-4 3 .2zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  radio: 'M5 6q-7 6 0 12M8 9q-4 3 0 6M19 6q7 6 0 12m-3-9q4 3 0 6M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  more: 'M4 12h1m6 0h1m6 0h1',
  edit: 'M14 5l5 5M4 16 17 3l4 4L8 20l-5 1z',
  up: 'M12 20V4m-7 7 7-7 7 7',
  back: 'M21 12H3l7-7m-7 7 7 7',
  refresh: 'M3 11a9 9 0 0 1 15-6l3 3m0-6v6h-6M21 13a9 9 0 0 1-15 6l-3-3m0 6v-6h6',
}
const pages = {
  home:['项目概览','home','var(--nnp-accent)'], character:['武将','users','var(--nnp-gold)'], skill:['技能','ability','var(--nnp-violet)'],
  card:['卡牌','card','var(--nnp-accent)'], mechanic:['自定义机制','cube','var(--nnp-violet)'], mode:['游戏模式','grid','var(--nnp-teal)'],
  media:['素材资源','image','var(--nnp-orange)'], tasks:['开发任务','list','var(--nnp-accent)'], source:['源文件','folder','var(--nnp-gold)'],
  new:['制作任务','edit'], history:['历史记录','log'], online:['联机助手','radio'], settings:['工坊设置','gear'],
  heroCode:['武将源码','code','var(--nnp-accent)'],
}
const types = ['character','skill','card','mechanic','mode']
const colors = {wei:'#87baf0',shu:'#e99080',wu:'#71c7a4',qun:'#dbb883',jin:'#b9a2e2',shen:'#f0cb64'}
const category = {'skill-type':'技能类型','shared-rule':'共用规则','global-rule':'全局规则'}
const states = {ready:'已有', missing:'缺少', unknown:'待核对', none:'未配置', off:'已禁用', noSkills:'暂无技能'}
const choices = { all:'全部状态', image:'缺少立绘', voice:'配音缺失或未配置', unsure:'素材待核对', stars:'收藏武将' }
const cardChoices = {all:'全部状态', ready:'已有卡图', missing:'缺少卡图', unknown:'卡图待核对'}
const cardTypes = {basic:'基本牌',trick:'锦囊牌',delay:'延时锦囊',equip:'装备牌'}
const cardType = type => Object.hasOwn(cardTypes,type)?cardTypes[type]:type && type!=='?'?type:'未分类'
const facets = {image:'缺少立绘',voice:'缺少配音',stars:'收藏武将'}
const sex = {male:'男',female:'女',double:'双',none:'无'}
const keyFor = r=>JSON.stringify([r.kind,r.id,r.file,r.ambiguous?r.start:null])
const color = g => Object.hasOwn(colors,g) ? colors[g] : '#bf9ce3'
const lower = v => String(v || '').toLowerCase()
const plain = v => (v || '').replace(/<[^>]{1,128}>/g,'')
const empty = { entries:[], mechanics:[], files:[], media:[], warnings:[], coverage:{gaps:[]} }
const request = async (path, signal, options) => {
  const response = await fetch('/noname-kit-api/'+path,{...options,signal,cache:'no-store'})
  const data = await response.json()
  if (!response.ok || data.error) throw new Error(data.error || '读取失败，请重试。')
  return data
}
function loadLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem('dsh-noname-kit.project.'+key)) ?? fallback } catch { return fallback }
}
function saveLocal(key, value) {
  try { localStorage.setItem('dsh-noname-kit.project.'+key,JSON.stringify(value)) } catch {}
}
const filterFns = {
  image: h=>h.art==='missing',
  voice: h=>h.voice==='missing'||h.voice==='none',
  unsure: h=>h.art==='unknown'||h.voice==='unknown',
}
const groupId = r => r.group || '?'
function append(map, key, value) {
  const list = map.get(key) || []
  list.push(value)
  map.set(key,list)
}
export function indexProject(data) {
  const lists = Object.fromEntries(types.map(kind=>[kind,[]]))
  const byKey = new Map(), skills = new Map(), owners = new Map(), rules = new Map(), refs = new Map(), factions = new Map()
  const counts = new Map()
  const entries = data.entries.concat(data.mechanics.map(m=>({...m,kind:'mechanic',category:m.kind})))
  for (const row of entries) {
    lists[row.kind].push(row)
    byKey.set(keyFor(row),row)
    const k = JSON.stringify([row.kind,row.name])
    counts.set(k,(counts.get(k)||0)+1)
    if (row.kind==='character') {
      const id=groupId(row), f=factions.get(id)||{ id, name:row.faction||'待核对', color:row.factionColor, n:0 }
      f.n++
      factions.set(id,f)
    }
    if (row.kind==='skill' && !row.ambiguous) {
      skills.set(row.id,row)
      for (const id of row.mechanismIds) append(refs,id,row)
    }
    if (row.kind==='mechanic') rules.set(row.id,row)
    for (const id of row.skills||[]) append(owners,id,row)
  }
  const related = row => row.ambiguous ? [] : owners.get(row.id)||[]
  const links = row => refs.get(row.id)||[]
  function tokens(row) {
    const words = [row.name,row.id,...(row.flags||[])]
    for (const id of row.skills || []) {
      const skill = skills.get(id)
      words.push(id,skill?.name,...(skill?.flags||[]))
      for (const rule of skill?.mechanismIds||[]) words.push(rule,rules.get(rule)?.name)
    }
    if (row.kind==='skill') words.push(...related(row).map(h=>h.name))
    return lower(words.join(' '))
  }
  const search = new Map(entries.map(row=>[row,tokens(row)]))
  function forTask(row,task) {
    if (!row || row.ambiguous || row.runtimeOnly || task.generationOnly || task.folder!==data.folder || task.type!==row.kind) return ''
    if (task.target) return task.target.kind===row.kind && task.target.id===row.id ? 'target' : ''
    if (row.kind==='mechanic' && task.mechanic) return task.mechanic.id===row.id?'target':''
    if (row.kind==='character' && !row.artPath && row.picture && task.imageFile===row.picture &&
      lists.character.filter(h=>h.picture===row.picture).length===1) return 'image'
    return task.title===row.name && counts.get(JSON.stringify([row.kind,row.name]))===1?'title':''
  }
  const issues=lists.character.filter(r=>filterFns.image(r)||filterFns.voice(r)||filterFns.unsure(r))
  return {lists,entries,byKey,skills,owners,rules,related,links,factions:[...factions.values()],search,forTask,issues}
}

const noCatalog=()=>null
const noSubscription=()=>()=>{}
const shortcuts={
  search:['搜索项目','KeyP'],tree:['项目树','KeyB'],bottom:['底部面板','KeyJ'],
  find:['查找源码','KeyF'],goto:['跳转到行','KeyG'],wrap:['源码自动换行','KeyZ'],
}

// 只在工作台临时接管 DSH 的两条默认键位。用户改绑的命令仍由 DSH 处理。
const localDefaults={search:'workspace.files',tree:'sidebar.left.toggle'}
export function projectKeys(catalog,mac=false,local=false) {
  const primary=mac?'meta':'control'
  const bindings=(catalog||[]).filter(row=>row.binding&&!row.issue)
  const keys={}
  for(const [action,[title,code]] of Object.entries(shortcuts)){
    const modifier=action==='wrap'?'alt':primary
    for(const shift of [false,true]){
      const assigned=bindings.filter(({binding:b})=>(b.code===code||b.secondCode===code)&&b.modifiers.includes(modifier)
        &&b.modifiers.includes('shift')===shift&&b.modifiers.length===(shift?2:1))
      let reserve
      if(assigned.length){
        const row=assigned[0], id='noname-kit.project.'+action
        if(!local||shift||!localDefaults[action]||assigned.length!==1||row.id!==localDefaults[action]
          ||row.modified||row.binding.secondCode||row.conflicts?.some(other=>other!==id))continue
        reserve=id
      }
      const prefix=modifier==='alt'?'Alt':mac?'Cmd':'Ctrl'
      keys[action]={title,reserve,label:prefix+(shift?'+Shift+':'+')+code.slice(3),
        matches:e=>(e.code||'Key'+e.key.toUpperCase())===code&&e.shiftKey===shift
          &&e.altKey===(modifier==='alt')&&e.ctrlKey===(modifier==='control')&&e.metaKey===(modifier==='meta')}
      break
    }
  }
  return keys
}

export function createProjectUI(React, parts) {
  const {createElement:h,useState:state,useEffect:effect,useMemo:memo,useRef:ref} = React
  const {WorkshopIcon,AppearanceScope,TutorialEntry,NewTaskForm,TaskListContent,HistoryPanel,OnlinePanel,SettingsPanel}=parts
  const div = (cls,...children)=>h('div',{className:'nnp-'+cls},...children)
  const icon = (name,tint,solid=false)=>h('svg',{className:'nnp-icon','aria-hidden':true,viewBox:'0 0 24 24',fill:solid?'currentColor':'none',stroke:'currentColor',strokeWidth:1.65,strokeLinecap:'round',strokeLinejoin:'round',style:{color:tint}},h('path',{d:glyphs[name]}))
  const mark = k=>icon(pages[k][1],pages[k][2])
  const b = (title,onClick,contents,cls='',props={})=>h('button',{type:'button',title,'aria-label':title,onClick,className:'nnp-btn '+cls,...props},contents??title)
  const ib = (ic,title,onClick,cls='')=>b(title,onClick,icon(ic),cls)
  const txt = (label,cls='')=>h('span',{className:'nnp-text '+cls},label)
  const tag = (t,c='')=>h('span',{className:'nnp-tag '+c},t)
  const space = ()=>h('span',{className:'nnp-space'})
  const quiet = label=>h('span',{className:'nnp-quiet'},label)
  const line = (...kids)=>div('line',...kids)
  const dot = (id,tint)=>h('span',{className:'nnp-dot',style:{background:tint||color(id)}})
  const none = label=>div('empty',label)
  const defaultTab = () => ({q:'',group:'',filter:'all',origin:'all',chosen:null,list:false,scroll:0})
  const artURL = (folder,file,version)=>'/noname-kit-api/project/image?'+new URLSearchParams({folder,file,v:version})
  function Picture({folder,row,version}) {
    const [failed,fail]=state(false)
    if (row.picture && !failed) return h('img',{src:artURL(folder,row.picture,version),alt:'',loading:'lazy',decoding:'async',onError:()=>fail(true)})
    const missing=row.kind==='card'?'待补卡图':'待补立绘'
    return div('blank',icon(row.kind==='card'?'card':'image'),h('span',null,failed?'无法预览':row.art==='missing'?missing:'待核对'))
  }
  function Life({row}) {
    const n=Number(row.hp)
    return Number.isInteger(n)&&n>0&&n<=6 ? h('span',{className:'nnp-life',title:'体力 '+n},Array.from({length:n},(_,j)=>h('i',{key:j}))) : quiet(row.hp??'—')
  }
  const Source = createSourceViewer(React, {request,loadLocal,saveLocal})
  function Split({axis,start,change}) {
    const origin=ref()
    return h('div',{className:'nnp-split nnp-split-'+axis, role:'separator','aria-orientation':axis==='bottom'?'horizontal':'vertical',
      onPointerDown:e=>{if(e.button===0){e.preventDefault();origin.current=[e.clientX,e.clientY,start];e.currentTarget.setPointerCapture(e.pointerId)}},
      onPointerMove:e=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId))return
        const [x,y,size]=origin.current
        change(size+(axis==='left'?e.clientX-x:axis==='right'?x-e.clientX:y-e.clientY))
      }})
  }

  function SourceOutline({entries,file,location,onPick,keys}) {
    const [query,change]=state('')
    const [kind,select]=state(location?.kind)
    const items=memo(()=>entries.filter(r=>r.file===file&&r.line>0).sort((a,b)=>a.line-b.line),[entries,file])
    const groups=types.map(id=>({id,count:items.filter(r=>r.kind===id).length})).filter(g=>g.count)
    const picked=groups.find(g=>g.id===kind)?.id||groups[0]?.id
    const q=lower(query.trim())
    const visible=items.filter(r=>q?lower(r.name+' '+r.id).includes(q):r.kind===picked)
    const list=ref(null)
    effect(()=>{if(list.current)list.current.scrollTop=0},[q,picked])
    effect(()=>{
      if(!location?.kind||q)return
      select(location.kind)
    },[location])
    effect(()=>{
      const current=list.current?.querySelector('[aria-current=true]')
      if(current)current.scrollIntoView({block:'nearest'})
    },[location,picked,q])
    if(!groups.length)return none('当前文件没有可定位的条目。'+(keys.find?'可按 '+keys.find.label+' 查找源码。':'可用上方的查找按钮搜索源码。'))
    return div('outline',
      h('label',{className:'nnp-input'},icon('search'),h('input',{type:'search',value:query,placeholder:'在大纲中搜索名称或 ID',onChange:e=>change(e.target.value)})),
      div('groups',q?quiet('全部分类 · '+visible.length+' 项匹配'):groups.map(g=>
        b(pages[g.id][0],()=>select(g.id),line(pages[g.id][0],quiet(g.count)),'nnp-group'+(picked===g.id?' on':''),{key:g.id}))),
      h('div',{className:'nnp-symbols',ref:list},!visible.length?none('没有匹配的条目'):visible.map(r=>
        b('定位'+r.name+' · 第 '+r.line+' 行',()=>onPick(r),
          line(mark(r.kind),txt(r.name),r.id!==r.name?quiet(r.id):null,space(),quiet(r.line)),
          'nnp-symbol',{key:keyFor(r),'aria-current':location?.line===r.line&&location?.kind===r.kind?'true':undefined}))))
  }
  function useProjectKeys(host,root) {
    const catalog=React.useSyncExternalStore(host?.catalog?.subscribe||noSubscription,host?.catalog?.getSnapshot||noCatalog)
    const mac=host?.platform==='macos'||(!host?.platform&&/mac/i.test(navigator.platform))
    const [fallback,setFallback]=state(false)
    const local=host?.runtime==='desktop'&&typeof host.registerFixed==='function'&&!fallback
    const keys=memo(()=>projectKeys(catalog,mac,local),[catalog,mac,local])
    const search=keys.search?.reserve,tree=keys.tree?.reserve
    React.useLayoutEffect(()=>{
      if(!search&&!tree)return
      const node=root.current
      const release=[]
      const clear=()=>release.splice(0).forEach(off=>off())
      function focus({target}){
        if(!node.contains(target)||target.closest('.nnp-chat,[contenteditable=true],.nnk-modal')||node.closest('[inert]')){
          clear()
          return
        }
        if(release.length)return
        try {
          for(const action of ['search','tree']){
            const key=keys[action]
            if(!key?.reserve)continue
            release.push(host.registerFixed({
              id:key.reserve,label:()=>'无名杀工作台 · '+key.title,group:'application',
              keys:key.label.split('+'),bindings:[{code:shortcuts[action][1],modifiers:['primary']}],
            }))
          }
        } catch {
          clear()
          setFallback(true)
        }
      }
      focus({target:document.activeElement})
      document.addEventListener('focusin',focus,true)
      document.addEventListener('pointerdown',focus,true)
      return ()=>{
        document.removeEventListener('focusin',focus,true)
        document.removeEventListener('pointerdown',focus,true)
        clear()
      }
    },[host,root,search,tree])
    return keys
  }
  // 旧版 Android WebView 没有 CSS 锚点定位，DSH 会把输入框菜单放在屏幕左上角。
  function placeChatMenu(event) {
    if (!document.documentElement.hasAttribute('data-dsh-app-layout') || CSS.supports('anchor-name: --menu')) return
    const button = event.target.closest('button')
    if (!button) return
    requestAnimationFrame(() => {
      const menu = document.querySelector('body > [role="menu"][data-anchor-side="top"]')
      if (!menu || !button.isConnected) return
      const { left, top } = button.getBoundingClientRect()
      menu.style.maxHeight = `calc(${top - 8}px - var(--dsh-app-inset-top,12px))`
      const x = Math.max(12, Math.min(left, innerWidth - menu.offsetWidth - 12))
      menu.style.inset = `auto auto ${innerHeight - top + 4}px ${x}px`
    })
  }
  function ExportProject({folder,phone}) {
    const [result,show]=state(null)
    const path=ref(null)
    function copyPath(){
      // DSH Go 的 WebView 拒绝 clipboard.writeText，但允许用户点击时复制所选文字。
      const selection=window.getSelection()
      let copied=false
      try {
        selection.selectAllChildren(path.current)
        copied=document.execCommand('copy')
        if(copied)selection.removeAllRanges()
      } catch { /* 保留可长按复制的路径 */ }
      show({...result,note:copied?'路径已复制':'请长按上方路径复制'})
    }
    async function pack(){
      show({pending:true})
      try {
        show(await request('project/export',undefined,{
          method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({folder}),
        }))
      } catch(error) { show({error:error.message}) }
    }
    return div('export',
      line(b('打包扩展',pack,result?.pending?'打包中…':'打包扩展','nnp-outline',{disabled:!!result?.pending}),
        div('muted','ZIP 含包内历史和备份，分享前请检查。')),
      result&&!result.pending?h('div',{role:'status',className:result.error?'nnp-warning':'nnp-saved'},
        result.error||'已打包 '+result.count+' 个文件，保存到 ',result.path?h('span',{ref:path},result.path):null,
        phone&&result.path?line(b('复制路径',copyPath,null,'nnp-outline'),
          div('muted',result.note||'从「内部存储」按路径找到 ZIP')):null):null)
  }
  function DownloadImages({selection,onSaved}) {
    const {folder,snapshot,editable,rows}=selection
    const [pack,toPack]=state(editable && rows.every(r=>r.remote.cached))
    const [pending,busy]=state(false), [report,finish]=state(null), [error,fail]=state('')
    const job=ref(null)
    effect(()=>()=>job.current?.abort(),[])
    const unique=new Map(rows.filter(r=>pack||!r.remote.cached).map(r=>[r.remote.hash,r]))
    const items=[...unique.values()].slice(0,32)
    const errors=new Map(report?.filter(r=>!r.ok).map(r=>[r.hash,r.error]))
    async function download(){
      if(job.current||!items.length)return
      const ac=job.current=new AbortController()
      busy(true);fail('')
      try {
        const {results}=await request('project/download-images',ac.signal,{
          method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({folder,snapshot,destination:pack?'package':'cache',
            images:items.map(({remote:{href,ticket,cached}})=>({href,ticket,cached}))}),
        })
        if(!ac.signal.aborted){
          finish(results)
          if(results.some(r=>r.ok))onSaved()
        }
      } catch(e) {
        if(!ac.signal.aborted)fail(e.message)
      } finally {
        job.current=null
        if(!ac.signal.aborted)busy(false)
      }
    }
    return div('downloads',
      line(h('b',null,folder),space(),txt('本次 '+items.length+' 张')),
      editable?h('label',null,h('input',{type:'checkbox',checked:pack,disabled:pending||!!report,onChange:e=>toPack(e.target.checked)}),' 保存到扩展包'):null,
      pack?div('warning','将新增文件到本包的 image/nnk-downloads/，会改变联机校验结果。保留原网址，不改写游戏代码。'):
        quiet('保存在工坊本地缓存，离线也能预览。扩展文件和联机校验结果保持不变。'),
      items.some(r=>!r.remote.cached)?quiet('下载会访问以下图床，对方可看到你的网络地址。仅下载可信来源的图片。'):null,
      unique.size>32?quiet('每批最多 32 张，其余图片可在本批完成后继续下载。'):null,
      div('results',items.map(({name,remote:r})=>h('div',{key:r.hash},
        line(txt(name),space(),quiet(r.cached?'已缓存 · '+r.host:r.host)),
        errors.has(r.hash)?div('warning',errors.get(r.hash)):null))),
      error?h('div',{role:'alert',className:'nnp-warning'},error):null,
      pending?b('停止下载',()=>{
        job.current?.abort()
        busy(false);fail('已停止下载。已保存的图片会保留。');onSaved()
      },null,'nnp-outline'):null,
      report?h('div',{role:'status'},'已保存 '+(report.length-errors.size)+' 张，失败 '+errors.size+' 张。'):
        b(pending?'正在保存…':pack?'确认保存到扩展包':'确认下载到缓存',download,null,'nnp-primary',{disabled:pending||!items.length}))
  }

  function Workbench(props) {
    const root=ref(null), view=ref(null), searchBox=ref(null)
    const reader=ref(null)
    const keys=useProjectKeys(props.host?.shortcuts,root)
    const [settings,setSettings]=state({folders:[],dir:'',pending:true})
    const [folder,setFolder]=state('')
    const [revision,revise]=state(0)
    const [configKey,readSettings]=state(0)
    const [project,setProject]=state(null)
    const [error,fail]=state('')
    const [dialog,popup]=state('')
    const [tabs,tabset]=state(['home','character'])
    const [tab,active]=state('home')
    const [views,setViews]=state({})
    const [target,setTarget]=state(null)
    const [chat,setChat]=state(!!props.startInChat)
    const [tasks,listTasks]=state([])
    const [taskTarget,focusTask]=state(null)
    const [taskRevision,reloadTasks]=state(0)
    const [bottom,setBottom]=state('')
    const [fold,collapse]=state({source:true})
    const [small,narrow]=state(false)
    const [hideLeft,hideTree]=state(false), [hideRight,hideSide]=state(false)
    const [sizes,resize]=state({left:209,right:334,bottom:226})
    const [quick,setQuick]=state('')
    const [starred,setStars]=state([])
    const [recent,remember]=state([])
    const [source,setSource]=state(null)
    const [heroKey,selectHero]=state('')
    const [heroLoad,receiveHero]=state(null)
    const [heroLocation,jumpHero]=state(null)
    const folderKey=JSON.stringify([settings.dir,folder])
    const current=project?.key===folderKey && project.revision===revision ? project : null
    const base=current?.data
    const supplement=!!base?.supplement && props.autoSupplement!==false
    const data=(supplement && current.preview)||base||empty
    const pending=supplement && !current.preview && !current.problem
    const index=memo(()=>indexProject(data),[data])
    const {lists,skills,related,rules,links,factions,entries,byKey,issues}=index
    const heroRow=byKey.get(heroKey)
    const heroQuery=tab==='heroCode'&&heroRow&&!heroRow.runtimeOnly?new URLSearchParams({
      folder,id:heroRow.id,file:heroRow.file,start:heroRow.start,snapshot:data.coverage.snapshot
    }).toString():''
    const heroResult=heroLoad?.query===heroQuery?heroLoad:null
    const heroDoc=heroResult?.doc
    const ruleTab=tab.startsWith('rule:')
    const rule=ruleTab?rules.get(tab.slice(5)):null
    const heroTab=tab==='home'||tab==='character'
    const cardTab=tab==='card', galleryTab=heroTab||cardTab
    const groupOf=cardTab ? r=>r.type||'?' : groupId
    const original=['new','history','settings','online'].includes(tab)
    const values=views[tab]||defaultTab()
    const favorites=memo(()=>new Set(starred),[starred])
    const covers=(r,k)=> k==='stars'?favorites.has(keyFor(r)):!filterFns[k]||filterFns[k](r)
    const heroes=lists.character
    const actual=heroTab?'character':tab
    const textQuery=lower(values.q.trim())
    const origins=data.simulation && Object.hasOwn(data.simulation.counts,actual)
    const byOrigin=r=>!origins||(values.origin==='extra'?r.runtimeOnly:values.origin==='static'?!r.runtimeOnly:true)
    const searched=(lists[actual]||[]).filter(r=>byOrigin(r)&&(!textQuery||index.search.get(r).includes(textQuery)))
    const pool=heroTab?searched.filter(r=>covers(r,values.filter)):
      cardTab && values.filter!=='all'?searched.filter(r=>r.art===values.filter):searched
    const visible=galleryTab && values.group?pool.filter(r=>groupOf(r)===values.group):pool
    const selected=rule||visible.find(r=>keyFor(r)===values.chosen)||visible[0]
    const mine=tasks.filter(t=>t.folder===folder&&!t.generationOnly)
    const warnings=[...data.warnings,...data.coverage.gaps.map(x=>(x.file?x.file+' · ':'')+x.message)]
    if(supplement && current.problem)warnings.push('自动补充未完成，已保留静态结果。'+current.problem)
    if(data.simulation)warnings.push(...data.simulation.notes)
    const placeholder=settings.pending?'正在读取游戏目录…':!settings.dir?'请先设置游戏目录，也可以手动创建新扩展包。':!folder?'请选择已有扩展包，或创建新扩展包。':data===empty?'正在读取项目…':''
    const graphic=(row)=>h(Picture,{key:JSON.stringify([folder,row.picture,revision]),folder,row,version:revision})
    const label=t=>t==='heroCode'&&heroRow?heroRow.name+' · 源码':pages[t]?.[0]||rules.get(t.slice(5))?.name||t.slice(5)
    const close=()=>popup('')
    const newTasks=()=>reloadTasks(n=>n+1)
    function refresh() {fail('');readSettings(n=>n+1);newTasks()}
    effect(()=>{
      const ac=new AbortController()
      request('settings?allExtensions=1',ac.signal).then(res=>{
        if(ac.signal.aborted)return
        const dir=res.nonameDir||'',folders=res.extensions||[]
        const next=folder && settings.dir===dir && folders.includes(folder)?folder:loadLocal('last:'+dir,'')
        if (!settings.pending && (dir!==settings.dir || (folder && !folders.includes(folder)))) {
          // A bound edit cannot safely continue against a different game directory.
          setViews({});setSource(null);selectHero('');focusTask(null)
          if(target?.folder)setTarget(null)
          const keepForm=target && !target.folder
          tabset(keepForm?['home','character','new']:['home','character'])
          active(current=>keepForm && current==='new'?'new':'home')
        }
        setSettings({dir,folders,pending:false,phone:res.phoneEngine})
        setFolder(folders.includes(next)?next:folders.length===1?folders[0]:'')
        revise(n=>n+1)
      }).catch(err=>{if(!ac.signal.aborted){fail(err.message);setSettings(v=>({...v,pending:false}))}})
      return ()=>ac.abort()
    },[configKey])
    effect(()=>{
      if (!folder || !settings.dir) return
      const ac=new AbortController()
      fail('')
      request('project?folder='+encodeURIComponent(folder),ac.signal).then(data=>{
        if(!ac.signal.aborted)setProject({data,key:folderKey,revision})
      }).catch(err=>{if(!ac.signal.aborted)fail(err.message)})
      return ()=>ac.abort()
    },[folderKey,revision])
    effect(()=>{
      if(!supplement || current.preview || current.problem)return
      const ac=new AbortController()
      const apply=changes=>{
        if(!ac.signal.aborted)setProject(prev=>prev?.data===base?{...prev,...changes}:prev)
      }
      // 快速切换项目时不启动旧项目的进程。结果只属于发起请求的那次静态扫描。
      const timer=setTimeout(async()=>{
        try {
          const preview=await request('project/simulate',ac.signal,{
            method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({folder:base.folder,snapshot:base.coverage.snapshot,mode:'identity',automatic:true}),
          })
          if(preview.folder!==base.folder||preview.coverage?.snapshot!==base.coverage.snapshot)throw Error('项目已变化，请刷新。')
          apply({preview})
        } catch(e) { apply({problem:e.message}) }
      },160)
      return ()=>{clearTimeout(timer);ac.abort()}
    },[base,supplement,current?.preview,current?.problem])
    effect(()=>{
      receiveHero(null)
      if(!heroQuery)return
      const ac=new AbortController()
      request('project/character-source?'+heroQuery,ac.signal).then(result=>{
        if(!ac.signal.aborted)receiveHero({query:heroQuery,doc:heroDocument(result)})
      }).catch(err=>{if(!ac.signal.aborted)receiveHero({query:heroQuery,error:err.message})})
      return ()=>ac.abort()
    },[heroQuery,revision])
    effect(()=>{
      const saved=loadLocal('stars:'+folderKey,[])
      setStars(Array.isArray(saved)?saved:[])
      remember([])
    },[folderKey])
    effect(()=>{
      let previous
      const observer=new ResizeObserver(([{contentRect:{width}}])=>{
        if(!width)return
        if(previous===undefined || (previous<880)!==(width<880)) {
          narrow(width<880)
          hideTree(width<880)
        }
        if(previous===undefined)hideSide(width<670 && !props.startInChat)
        else if((previous<670)!==(width<670))hideSide(width<670)
        previous=width
      })
      observer.observe(root.current)
      return ()=>observer.disconnect()
    },[])
    effect(()=>{
      if (dialog==='search') searchBox.current?.focus()
      else if (!dialog && document.activeElement===document.body)root.current?.focus({preventScroll:true})
    },[dialog])
    React.useLayoutEffect(()=>{
      if (view.current) view.current.scrollTop=views[tab]?.scroll||0
    },[tab,base])
    function saveView(){
      const scroll=view.current?.scrollTop||0
      setViews(v=>({...v,[tab]:{...values,scroll}}))
    }
    function update(patch,reset=true){
      setViews(v=>({...v,[tab]:{...values,...patch}}))
      if(reset && view.current)view.current.scrollTop=0
    }
    function go(next,patch){
      close()
      if(small) hideTree(true)
      if(tab==='settings' && next!=='settings')refresh()
      if(tab!==next)saveView()
      if(patch)setViews(v=>({...v,[next]:{...(v[next]||defaultTab()),...patch}}))
      tabset(a=>a.includes(next)?a:a.concat(next))
      active(next)
      if(next==='tasks') {newTasks();setBottom('');if(!patch)focusTask(null)}
      if(!original && next===tab && patch)view.current?.scrollTo(0,0)
      if(!['tasks','settings','new','history','online'].includes(next))setChat(false)
    }
    function canLeaveForm(message) {
      return !root.current?.querySelector('.nnp-compose [data-nnk-draft]') || window.confirm(message)
    }
    function exitProject() {
      if(canLeaveForm('切回对话会关闭未提交的制作表单，确定继续？'))props.onExit()
    }
    function forget(k){
      if(k==='new') {
        if(!canLeaveForm('关闭制作表单会丢弃尚未提交的填写内容。确定关闭？'))return
        setTarget(null)
      }
      if(k==='heroCode')selectHero('')
      if(k===tab)go('home')
      tabset(a=>a.filter(x=>x!==k))
      setViews(v=>{const copy={...v};delete copy[k];return copy})
    }
    function switchPackage(name){
      if(!name||folder===name){close();return}
      if(!canLeaveForm('切换扩展包会关闭当前制作表单，确定继续？'))return
      setFolder(name);saveLocal('last:'+settings.dir,name)
      setViews({});setSource(null);selectHero('');setTarget(null);focusTask(null);active('home');tabset(['home','character'])
      setBottom('');setChat(false);fail('');close();if(small)hideTree(true)
    }
    function inspect(row,here=false) {
      if(row.kind==='mechanic'){go('rule:'+row.id);return}
      const id=keyFor(row)
      if(here)update({chosen:id},false)
      else go(row.kind,{...defaultTab(),chosen:id})
      setChat(false);hideSide(false)
      remember(v=>[id,...v.filter(k=>k!==id)].slice(0,24))
      close()
    }
    function toggleStar(row){
      const id=keyFor(row)
      const next=favorites.has(id)?starred.filter(x=>x!==id):starred.concat(id)
      setStars(next);saveLocal('stars:'+folderKey,next)
    }
    function edit(type,row,f=folder) {
      if(target && target.type===type && target.folder===f && target.id===row?.id){go('new');return}
      if(!canLeaveForm('打开另一项制作需求会替换当前表单，确定继续？'))return
      setTarget({type,id:row?.id,folder:f,folders:settings.folders})
      go('new')
    }
    function showTask(t) {
      focusTask(t?{id:t.id}:null)
      go('tasks',{})
    }
    function showHero(row) {
      selectHero(keyFor(row))
      jumpHero(null)
      go('heroCode')
      hideSide(root.current?.clientWidth<670)
    }
    function showSource(row) {
      setSource({file:row.file,line:row.line||1,kind:row.kind})
      go('source')
      if(root.current?.clientWidth<670)hideSide(true)
    }
    function showSide(c) {setChat(c);hideSide(false);if(small)hideTree(true)}
    function pane(id) {
      if(tab==='tasks'&&id==='tasks')return
      if(id==='tasks'&&bottom!==id)newTasks()
      setBottom(prev=>prev===id?'':id)
    }
    function menu(id) {setQuick('');popup(id)}
    const starBtn=r=>b(favorites.has(keyFor(r))?'取消收藏 '+r.name:'收藏 '+r.name,()=>toggleStar(r),icon('star',null,favorites.has(keyFor(r))),'nnp-fav '+(favorites.has(keyFor(r))?'on':''))
    const split=(axis,min,max)=>h(Split,{axis,start:sizes[axis],change:x=>resize(s=>({...s,[axis]:Math.max(min,Math.min(max,x))}))})
    function togglePanel(){pane(bottom||(tab==='tasks'?'issues':'tasks'))}
    function searchKey(e) {
      const node=root.current
      if(!node||e.defaultPrevented||e.isComposing||e.keyCode===229||e.getModifierState('AltGraph'))return
      if(e.key!=='Escape'&&!e.ctrlKey&&!e.metaKey&&!e.altKey)return
      // 按钮或标签被移除后，焦点可能暂时回到 body。其他面板和对话输入始终由宿主处理。
      if(e.target===document.body){
        if(!node.getClientRects().length||node.closest('[inert]')||document.querySelector('[aria-modal=true],dialog[open]'))return
      }else if(!node.contains(e.target)||e.target.closest('.nnp-chat,[contenteditable=true],.nnk-modal,.nnk-guide'))return
      if(e.key==='Escape'){
        if(dialog){e.preventDefault();e.stopPropagation();close()}
        else if(small&&!e.target.closest('.nnk-wrap')){hideTree(true);hideSide(true)}
        return
      }
      if(dialog)return
      const actions={search:()=>menu('search'),tree:()=>hideTree(v=>!v),bottom:togglePanel}
      if(!e.target.closest('.nnk-wrap'))Object.assign(actions,reader.current)
      const match=Object.keys(actions).find(id=>keys[id]?.matches(e))
      if(!match)return
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)actions[match]()
    }
    effect(()=>{
      document.addEventListener('keydown',searchKey)
      return ()=>document.removeEventListener('keydown',searchKey)
    },[keys,dialog,small,tab,bottom])
    function shortcutHelp(){
      const item=(title,key)=>h('div',{key:title},title,h('kbd',null,key||'使用按钮'))
      return h('details',{className:'nnp-shortcuts'},h('summary',null,'工作台快捷键'),
        div('shortcuts-grid',Object.entries(shortcuts).map(([id,[title]])=>item(title,keys[id]?.label)),
          item('打开首个搜索结果','Enter'),item('关闭查找或退出专注阅读','Esc')),
        quiet('源码查找框中按 Enter 查找下一处，Shift+Enter 返回上一处。AI 对话区沿用 DSH 快捷键。'))
    }
    const keyButton=(id,ic,onClick)=>b(shortcuts[id][0],onClick,icon(ic),'',
      keys[id]?{title:keys[id].title+' ('+keys[id].label+')'}:{})
    function header(){
      return div('top',h(WorkshopIcon,{size:22}),h('b',null,'无名杀工作台'),
        b('选择扩展包',()=>menu('folders'),line(txt(folder||'选择项目'),icon('down')),'nnp-pack'),
        ib('refresh','刷新项目',refresh),
        b('搜索项目',()=>menu('search'),line(icon('search'),txt('搜索武将、技能、卡牌或任务'),keys.search?quiet(keys.search.label):null),'nnp-searchtop'),
        space(),keyButton('tree','leftbar',()=>hideTree(v=>!v)),keyButton('bottom','botbar',togglePanel),
        ib('rightbar','资料与 AI 对话',()=>hideSide(v=>!v)),
        h(TutorialEntry,{className:'nnp-btn nnp-help'},line(icon('book'),txt('使用教程'))),
        b('切回对话',exitProject,line(icon('chat'),txt('切回对话')),'nnp-back'))
    }
    function rail(){
      return div('rail',ib('files','项目资源',()=>hideTree(v=>!v),hideLeft?'':'on'),ib('search','快速打开',()=>menu('search')),
        ib('star','收藏武将',()=>shortcut('stars')),ib('list','开发任务',()=>showTask(null),tab==='tasks'?'on':''),
        ib('image','素材资源',()=>go('media')),ib('chat','AI 对话',()=>showSide(true)),ib('radio','联机助手',()=>go('online')),
        space(),ib('log','历史记录',()=>go('history')),ib('gear','工坊设置',()=>go('settings')))
    }
    function shortcut(filter){go('character',{...defaultTab(),filter,list:filter!=='stars'})}
    function tree(){
      const branch=(name,ic,count,fn,on,sub=false)=>b(name,fn,line(ic,txt(name),space(),count!=null?quiet(count):null),'nnp-node '+(on?'on ':'')+(sub?'sub':''),{key:name})
      const nodes=Object.keys(pages).slice(0,9).map(k=>{
        const children=k==='character'?factions.map(f=>h(React.Fragment,{key:f.id},branch(f.name,dot(f.id,f.color),f.n,()=>go(k,{...defaultTab(),group:f.id}),tab===k&&values.group===f.id,true)))
          :k==='mechanic'?data.mechanics.map(r=>h(React.Fragment,{key:r.id},branch(r.name,icon('ability','var(--nnp-violet)'),links(r).length,()=>go('rule:'+r.id),rule?.id===r.id,true)))
          :k==='source'?data.files.map(f=>branch(f,icon('code','var(--nnp-gold)'),null,()=>showSource({file:f}),tab==='source'&&source?.file===f,true)):null
        const amount=lists[k]?.length??({tasks:tasks.length,media:data.media.length,source:data.files.length}[k])
        return h('div',{key:k},div('branch',children?.length?ib(fold[k]?'right':'down','展开或收起'+pages[k][0],()=>collapse(v=>({...v,[k]:!v[k]})),'nnp-disclosure'):null,
          branch(pages[k][0],mark(k),amount,()=>k==='tasks'?showTask(null):go(k),tab===k&&(k!=='character'||!values.group&&values.filter==='all'))),
          !fold[k]?children:null)
      })
      return div('tree',div('strip',txt('项目资源'),space(),ib('plus','新建',()=>menu('new')),ib('refresh','重新扫描',refresh)),
        b('切换扩展包',()=>menu('folders'),line(icon('down'),txt(folder||'选择已有扩展包'),space(),quiet(data.version)),'nnp-current'),
        div('treebody',nodes,div('quickhead',icon('down'),'快捷查看'),
          ['stars','image','voice'].map((f,j)=>branch(facets[f],icon(['star','image','music'][j],j?'var(--nnp-muted)':'var(--nnp-gold)'),
            heroes.filter(r=>covers(r,f)).length,()=>shortcut(f),tab==='character'&&values.filter===f))),
        div('brand',h(WorkshopIcon,{size:26}),div('grow',h('b',null,'NONAME-KIT'),div('muted',settings.dir?'本地扩展项目':'未设置游戏目录')),ib('gear','设置',()=>go('settings'))))
    }

    function tile(row) {
      const face=cardTab
        ? div('face',div('picture',graphic(row)),div('caption',txt(row.name),txt(cardType(row.type),'nnp-type')))
        : div('face',div('picture',graphic(row),h('span',{className:'nnp-faction',title:row.faction,style:{'--f':row.factionColor||color(row.group)}},row.factionShort||row.faction||'?'),
            div('name',txt(row.name),h(Life,{row}))),
            div('caption',txt(row.skills.map(id=>skills.get(id)?.name||id).join(' · ')||row.id),covers(row,'voice')?icon('music','var(--nnp-gold)'):null))
      return h('article',{key:keyFor(row),className:'nnp-card'+(selected===row?' selected':'')},
        b('查看 '+row.name,()=>inspect(row,true),face,'nnp-cardbtn',{'aria-pressed':selected===row}),heroTab?starBtn(row):null)
    }
    const badgeMedia=s=>h('span',{className:'nnp-state '+s},states[s]||'待核对')
    function table(head,rows,layout=''){
      const cls='nnp-tr'+(layout?' '+layout:'')
      return div('table',div('thead '+cls,head.map(v=>h('span',{key:v},v))),
        rows.map(([id,fn,cells,on,title])=>b(title||cells.map(x=>typeof x==='string'?x:'').join(' · ')||String(id),fn,
          cells.map((v,j)=>h('span',{className:'nnp-text',key:j},v)),cls+(on?' selected':''),{key:id,'aria-pressed':on})))
    }
    function list() {
      if(heroTab)return table(['武将','势力','体力','技能','立绘','配音'],visible.map(r=>[
        keyFor(r),()=>inspect(r,true),[line(div('thumb',graphic(r)),txt(r.name)),r.faction||'—',r.hp??'—',
          r.skills.map(id=>skills.get(id)?.name||id).join('、'),badgeMedia(r.art),badgeMedia(r.voice)],r===selected]),'many')
      if(cardTab)return table(['卡牌','类型','内部 ID','卡图'],visible.map(r=>[
        keyFor(r),()=>inspect(r,true),[line(div('thumb nnp-card-art',graphic(r)),txt(r.name)),cardType(r.type),r.id,badgeMedia(r.art)],
        r===selected,'查看 '+r.name+' · '+r.id]),'cards')
      if(ruleTab) {
        if(!rule)return none('当前包中已无法确认该机制，请刷新。')
        const rows=links(rule).flatMap(s=>{
          const users=related(s)
          return (users.length?users:[null]).map(r=>[JSON.stringify([r?.id,s.id,r?.file]),()=>inspect(r||s),
            [r?line(div('thumb',graphic(r)),txt(r.name)):'未识别持有者',s.name,r?.faction||s.id]])
        })
        return div('rule',div('intro',plain(rule.description)),rows.length?table(['关联条目','技能','势力 / 技能 ID'],rows):
          none(rule.category==='global-rule'?'全局规则由扩展启用，不按武将统计。':'未识别到直接调用，动态引用需查看源码。'))
      }
      const col={skill:['技能','所属条目','内部 ID'],mechanic:['机制','类型','关联技能'],mode:['游戏模式','文件','内部 ID']}
      return table(col[tab],visible.map(r=>[keyFor(r),()=>inspect(r,true),[line(mark(tab),txt(r.name)),tab==='skill'?related(r).map(x=>x.name).join('、')||'—':tab==='mechanic'?category[r.category]:r.type||r.file, tab==='mechanic'?links(r).length:r.id],r===selected]))
    }
    function toolbar(){
      const button=(id,t,n,tint)=>b(t,()=>update({group:id,chosen:null}),line(id&&heroTab?dot(id,tint):null,t,quiet(n)),'nnp-filter'+(id===values.group?' on':''),{key:id})
      const totals=new Map()
      if(cardTab)for(const r of lists.card)totals.set(groupOf(r),0)
      for(const r of pool)totals.set(groupOf(r),(totals.get(groupOf(r))||0)+1)
      const groups=cardTab?[...totals.keys()].map(id=>({id,name:cardType(id)})):factions
      const reset=values.group||values.filter!=='all'||values.q||origins&&values.origin&&values.origin!=='all'
      return div('toolbar',div('tools',
        h('h2',null,tab==='home'?'武将图鉴':label(tab)),
        !galleryTab?tag(visible.length):null,space(),
        h('label',{className:'nnp-input'},icon('search'),h('input',{placeholder:heroTab?'搜索武将、技能、机制':'搜索名称或 ID',value:values.q,onChange:e=>update({q:e.target.value,chosen:null})})),
        origins && (values.origin!=='all'||lists[actual].some(r=>r.runtimeOnly))?h('select',{
          className:'nnp-select','aria-label':'筛选识别来源',value:values.origin||'all',
          onChange:e=>update({origin:e.target.value,chosen:null,group:''})},
          h('option',{value:'all'},'全部来源'),h('option',{value:'static'},'静态识别'),h('option',{value:'extra'},'动态补充')):null,
        galleryTab?h('select',{className:'nnp-select','aria-label':cardTab?'筛选卡牌':'筛选武将',value:values.filter,onChange:e=>update({filter:e.target.value,chosen:null})},
          Object.entries(cardTab?cardChoices:choices).map(([k,label])=>h('option',{key:k,value:k},label))):null,
        galleryTab?div('styles',ib('grid','图鉴视图',()=>update({list:false}),values.list?'':'on'),ib('rows','列表视图',()=>update({list:true}),values.list?'on':'')):null,
        tab!=='home'&&['character','card','mechanic'].includes(tab)&&data.editable?ib('plus','新建'+label(tab),()=>edit(tab)):null),
        galleryTab?div('filters',button('','全部',pool.length),groups.map(f=>button(f.id,f.name,totals.get(f.id)||0,f.color)),space(),
          reset?b('清空筛选',()=>update({...defaultTab(),list:values.list}),null,'nnp-link'):quiet(cardTab?'共 '+lists.card.length+' 张卡牌':'共 '+heroes.length+' 名武将')):null)
    }
    function banner() {
      return div('banner',line(h('span',{className:'nnp-seal'},Array.from(folder)[0]),h('h1',null,folder),quiet(data.version),space(),b('新建',()=>menu('new'),line(icon('plus'),'新建'),'nnp-add')),
        div('metrics',types.map(k=>b(label(k),()=>go(k),line(h('strong',null,lists[k].length),label(k)),'',{key:k}))),
        h(ExportProject,{key:folderKey,folder,phone:settings.phone}))
    }
    function downloadButton(rows) {
      const available=rows.filter(r=>r.remote&&(!r.remote.cached||data.editable))
      if(!available.length)return null
      const title=available.every(r=>r.remote.cached)?'保存缓存图到扩展包':'下载网络图片'
      return b(title,()=>popup({downloads:{rows:available,folder,editable:data.editable,snapshot:data.coverage.snapshot}}),
        line(icon('image'),title),'nnp-outline')
    }
    function collection(){
      if(original||tab==='tasks')return null
      if(error||placeholder)return div('welcome',h(WorkshopIcon,{size:42}),h('h2',null,'无名杀工作台'),h('p',null,error||placeholder),
        line(settings.folders.length?b('选择已有扩展包',()=>menu('folders'),null,'nnp-primary'):b('工坊设置',()=>go('settings'),null,'nnp-primary'),
          b('创建新扩展包',()=>edit('character',null,''),null,'nnp-outline'),ib('refresh','重试',refresh)))
      if(tab==='heroCode'){
        if(!heroRow)return none('请重新选择武将查看源码。')
        if(!heroDoc)return none(heroResult?.error||'正在读取武将源码…')
        return h(Source,{commands:reader,keys,key:heroQuery,hero:heroDoc,file:heroDoc.file,location:heroLocation})
      }
      if(tab==='source'){
        const file=source?.file||data.files[0]
        return file?h(Source,{
          commands:reader,keys,key:JSON.stringify([folder,file,revision]), folder, file, files:data.files,
          location:source, onFile:name=>setSource({file:name,line:1})
        }):none('没有可读取的源文件')
      }
      if(tab==='media') {
        const files=data.media.filter(f=>lower(f).includes(textQuery))
        return div('files',div('tools',h('h2',null,'素材资源'),tag(files.length),space(),
          downloadButton(data.entries),
          h('input',{className:'nnp-select',placeholder:'按文件名查找',value:values.q,onChange:e=>update({q:e.target.value})})),
          !files.length?none('未识别到匹配的素材文件。'):files.map(file=>{
            const image=/\.(?:jpg|jpeg|webp|png|gif)$/i.test(file)
            const hero=heroes.find(h=>h.picture===file)
            return b(file,()=>hero?inspect(hero):popup({image,file}),line(image?div('thumb',graphic({picture:file})):icon('music'),txt(file),space(),quiet(hero?.name)),'nnp-file',{key:file})
          }))
      }
      return h(React.Fragment,null,tab==='home'?banner():null,
        warnings.length?b('查看扫描提示',()=>menu('warnings'),line(icon('warn'),txt('有 '+warnings.length+' 条扫描提示，点击查看。')),'nnp-warning'):null,
        ruleTab?line(h('h2',null,label(tab)),tag(rule?links(rule).length:0),space(),b('全部机制',()=>go('mechanic'),null,'nnp-link')):toolbar(),
        ruleTab?list():!visible.length?none('没有符合条件的条目。'):galleryTab&&!values.list?div(cardTab?'gallery nnp-playing':'gallery',visible.map(tile)):list())
    }
    const link=(r,sub)=>b(r.name,()=>inspect(r),line(mark(r.kind),txt(r.name),space(),quiet(sub??r.id),icon('right')),'nnp-ref',{key:keyFor(r)})
    const section=(title,content,count)=>div('block',h('h3',null,title,' ',count==null?null:tag(count)),content)
    function skill(s) {
      return h('div',{key:s.id,className:'nnp-skill'},
        line(b(s.name,()=>inspect(s),null,'nnp-skillname'),s.mechanismIds.map(id=>rules.has(id)?
          b(rules.get(id).name,()=>go('rule:'+id),line(icon('cube'),rules.get(id).name),'nnp-mechanic',{key:id}):null)),
        h('p',null,plain(s.description)||s.id),s.flags?.length?div('flags',s.flags.map(k=>h('span',{key:k,className:'nnp-tag'},k))):null)
    }
    function heroOutline(){
      const group=(kind,title)=>{
        const items=heroDoc.groups.filter(g=>g.kind===kind)
        return items.length?section(title,div('links',items.map(g=>
          b('定位 '+g.name,()=>{
            jumpHero({line:g.first})
            if(root.current?.clientWidth<670)hideSide(true)
          },line(mark(kind==='character'?'character':'skill'),txt(g.name),space(),quiet(g.via?'来自 '+g.via:g.id),icon('right')),
          'nnp-ref',{key:g.id,'aria-current':(heroLocation?.line||1)===g.first?'true':undefined}))),kind==='character'?null:items.length):null
      }
      return div('info',div('profile',div('avatar',graphic(heroRow)),div('grow',h('h2',null,heroRow.name),div('id',heroRow.id))),
        group('character','武将定义'),group('skill','自带技能'),group('linked','关联技能'),
        heroDoc.warnings.length?div('warning',heroDoc.warnings.join(' ')):null)
    }
    function cardPreview(row){
      return row.picture?b('放大查看 '+row.name+' 的卡图',()=>popup({image:true,file:row.picture,title:row.artPath||row.picture}),graphic(row),'nnp-avatar nnp-card-art')
        :div('avatar nnp-card-art',graphic(row))
    }
    function details(){
      if(tab==='heroCode')return heroDoc?heroOutline():null
      if(tab==='source' && data.files.length) {
        const file=source?.file||data.files[0]
        return h(SourceOutline,{key:file,keys,file,entries,location:source,onPick:showSource})
      }
      const r=selected
      if(!r||original||!data.folder||['source','media','tasks'].includes(tab))return div('info',line(mark('home'),h('b',null,folder||'无名杀工坊')),
        section('快捷入口',div('links',b('选择扩展包',()=>menu('folders')),b('开发任务',()=>showTask(null)),b('工坊设置',()=>go('settings')),b('切到 AI 对话',()=>showSide(true),null,'nnp-link'))),
        section('项目读取',quiet(data.simulation?'已按单机默认设置补充动态注册内容，新增 '+data.simulation.extra+' 个条目。':
          pending?'正在补充动态注册内容…':props.autoSupplement===false?'当前仅扫描源码和本地素材，可在工坊设置中开启自动补充。':'修改扩展后可刷新项目，重新读取源码和本地素材。')))
      const hero=r.kind==='character', playing=r.kind==='card'
      const tasksForRow=mine.map(t=>[t,index.forTask(r,t)]).filter(([,match])=>!!match)
      const canEdit=data.editable&&!r.ambiguous&&!r.runtimeOnly&&!(r.scopes?.length>1)&&r.kind!=='skill'
      return h('div',{className:'nnp-info',key:keyFor(r)},
        div('profile',hero?div('avatar',graphic(r)):playing?cardPreview(r):null,
          div('grow',line(h('h2',null,r.name),hero?starBtn(r):null),div('id',r.id),
            hero?line(tag(r.faction||'待核对'),quiet(Object.hasOwn(sex,r.sex)?sex[r.sex]:r.sex||'—'),h(Life,{row:r}),quiet(r.maxHp!=null?r.hp+' / '+r.maxHp:r.hp??'—'))
              :playing?tag(cardType(r.type)):quiet(category[r.category]||r.type||label(r.kind)))),
        data.simulation&&r.kind!=='mechanic'?div('sim-meta',
          r.scopes?line(tag(r.runtimeOnly?'动态补充':'已注册'),txt(r.scopes.join('、'))):quiet('仅静态识别，单机默认设置下未注册。'),
          r.special?quiet('带有首领或隐藏标记，可能不会出现在普通选将中。'):null,
          r.scopes?.length>1?quiet('多个环境中有同名定义，保留静态资料。'):null):null,
        r.runtimeOnly?quiet('未定位到唯一源码，暂不提供编辑。'):div('actions',canEdit?b('编辑'+label(r.kind),()=>edit(r.kind,r),line(icon('edit'),'编辑'+label(r.kind)),'nnp-primary'):null,
          hero?b('武将源码',()=>showHero(r),line(icon('code'),'武将源码'),'nnp-outline'):
            b('源码位置',()=>showSource(r),line(icon('code'),'源码位置'),'nnp-outline')),
        r.ambiguous?div('warning','该 ID 有多个来源，需人工核对。',
          entries.filter(item=>item.kind===r.kind&&item.id===r.id).slice(0,5).map(item=>
            h('div',{className:'nnp-id',key:keyFor(item)},item.file+' · 第 '+item.line+' 行'))):null,
        r.description?h('p',null,plain(r.description)):null,
        r.flags?.length?section('技能标记',div('flags',r.flags.map(k=>h('span',{key:k,className:'nnp-tag'},k)))):null,
        r.skills&&(hero||r.skills.length||r.dynamic)?section('技能',div('links',r.skills.map(id=>skills.has(id)?skill(skills.get(id)):h('div',{key:id,className:'nnp-id'},id+' · 未在包内唯一识别')),
          r.dynamic?quiet('技能包含动态引用，列表可能不完整。'):null),r.skills.length):null,
        r.kind==='skill'?section('所属条目',div('links',related(r).map(x=>link(x)),r.mechanismIds.map(id=>link(rules.get(id),'自定义机制')),line('配音',space(),badgeMedia(r.voice)),r.audioFiles.map(f=>h('div',{key:f,className:'nnp-id'},f)))):null,
        r.kind==='mechanic'?section('关联技能',div('links',links(r).map(skill)),links(r).length):null,
        playing?section('素材',div('links',line(icon('image'),'卡图',space(),badgeMedia(r.art)),
          r.artPath||r.picture?div('id',r.artPath||r.picture):null,r.artNote?quiet(r.artNote):r.art==='unknown'?quiet('无法从本包源码确定卡图，请核对图片引用。'):null,
          downloadButton([r]))):null,
        hero?section('素材',div('links',line(icon('image'),'武将立绘',space(),badgeMedia(r.art)),r.artPath||r.picture?div('id',r.artPath||r.picture):null,
          r.artNote?quiet(r.artNote):null,downloadButton([r]),
          line(icon('music'),'技能配音',space(),badgeMedia(r.voice)),r.voice==='none'?quiet('技能未声明配音，是否补充由你决定。'):null)):null,
        section('相关任务',tasksForRow.length?tasksForRow.map(([t,why])=>b(t.displayName||t.id,()=>showTask(t),
          line(icon('list'),txt(t.displayName||t.id),space(),quiet(why==='title'?'同名待核对':why==='image'?'同立绘':t.status==='open'?'进行中':'已完成')),'nnp-ref',{key:t.id})):
          quiet('没有可关联的工坊任务。'),tasksForRow.length),
        r.runtimeOnly?null:div('id',r.file+' · 第 '+r.line+' 行'))
    }

    function modal(){
      if(!dialog)return null
      const q=lower(quick.trim())
      const input=placeholder=>h('input',{className:'nnp-select',ref:searchBox,autoFocus:true,placeholder,value:quick,onChange:e=>setQuick(e.target.value),
        onKeyDown:e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)e.currentTarget.nextElementSibling?.querySelector('button')?.click()}})
      let title,body
      if(dialog==='folders'){
        title='选择已有扩展包'
        body=div('chooser',input('搜索扩展包'),div('results',settings.folders.filter(f=>lower(f).includes(q)).map(f=>
          b(f,()=>switchPackage(f),line(icon('folder'),txt(f),space(),f===folder?icon('check'):null),'nnp-ref',{key:f}))),
          line(b('创建新扩展包',()=>edit('character',null,''),null,'nnp-link'),space(),b('工坊设置',()=>go('settings'))))
      }else if(dialog.downloads){
        title='下载网络图片'
        body=h(DownloadImages,{selection:dialog.downloads,onSaved:()=>revise(n=>n+1)})
      }else if(dialog==='warnings'){
        title='扫描提示'
        body=div('results',warnings.map((x,j)=>h('p',{key:j},x)))
      }else if(dialog==='search'){
        title='快速打开'
        const rows=entries.filter(r=>index.search.get(r).includes(q)).slice(0,60)
        const found=tasks.filter(t=>lower([t.displayName,t.title,t.id,t.folder].join(' ')).includes(q)).slice(0,30)
        body=div('chooser',input('名称、技能、内部 ID 或任务名'),div('results',rows.map(r=>link(r,label(r.kind)+' · '+r.id)),found.map(t=>
          b(t.id,()=>showTask(t),line(mark('tasks'),txt(t.displayName||t.id),space(),quiet(t.folder)),'nnp-ref',{key:t.id})),!rows.length&&!found.length?none('无匹配项'):null))
      }else if(dialog==='new'){
        title='新建'
        body=div('links',b('创建新扩展包',()=>edit('character',null,''),line(icon('folder'),'创建新扩展包'),'nnp-ref'),
          data.editable?['character','card','mechanic'].map(k=>b('新建'+label(k),()=>edit(k),line(mark(k),'在「'+folder+'」新建'+label(k)),'nnp-ref',{key:k})):null,
          b('新建游戏模式',()=>edit('mode',null,''),line(mark('mode'),'新建游戏模式'),'nnp-ref'))
      }else{
        title=dialog.title||dialog.file
        body=dialog.image?div('media-preview',graphic({picture:dialog.file})):div('id','extension/'+folder+'/'+dialog.file)
      }
      return h('div',{className:'nnp-shade',onClick:e=>{if(e.target===e.currentTarget)close()}},
        h('div',{className:'nnp-modal',role:'dialog','aria-label':title},div('tools',h('h3',null,title),space(),ib('x','关闭',close)),body))
    }
    function panel(){
      const links=bottom==='recent'?recent.map(id=>byKey.get(id)).filter(Boolean):issues
      return div('bottom',div('strip',[
        ['tasks','开发任务',tasks.length],['issues','素材检查',issues.length],['recent','最近查看',recent.length]
      ].map(([k,v,n])=>b(v,()=>k==='tasks'&&tab==='tasks'?showTask(null):pane(k),line(v,tag(n)),bottom===k?'on':'',{key:k})),
      space(),ib(bottom?'down':'up',bottom?'收起面板':'展开面板',togglePanel)),
      bottom&&bottom!=='tasks'?div('panelbody',links.length?links.map(r=>link(r,bottom==='recent'?label(r.kind):
        [covers(r,'image')?'缺少立绘':'',r.art==='unknown'?'立绘待核对':'',
          covers(r,'voice')||r.voice==='unknown'?'配音'+states[r.voice]:''].filter(Boolean).join(' · '))):none('暂无记录')):null)
    }
    const taskMain=tab==='tasks'
    const taskOpen=taskMain||bottom==='tasks'
    const taskFilter=taskMain&&taskTarget?(t=>t.id===taskTarget.id):null
    function projectHeading(type,editing){
      const unit={character:'一名武将及其技能',card:'一张卡牌',mode:'一个游戏模式',mechanic:'一项自定义机制'}
      return div('form-heading',line(mark(type),h('b',null,(editing?'编辑':'创建')+pages[type][0])),quiet('每次提交'+unit[type]))
    }
    function legacy(child){return h(AppearanceScope,null,h('div',{className:'nnk-wrap'},child))}
    const panes={history:HistoryPanel,settings:SettingsPanel,online:OnlinePanel}
    const Native=Object.hasOwn(panes,tab)&&panes[tab]
    const nOpen=tasks.filter(t=>t.status==='open').length
    const newTask=cls=>b('新建任务',()=>menu('new'),line(icon('plus'),'新建任务'),cls)
    const projectEmpty=taskFilter?none('未找到这项任务，请返回全部任务查看。'):
      div('task-empty',mark('tasks'),div('task-intro',h('b',null,'暂无开发任务'),
        quiet('提交需求后，可在这里确认效果、反馈问题和补充素材。')),newTask('nnp-primary'))
    const taskPanel=div('taskinner',div('strip nnp-taskbar',mark('tasks'),txt(taskFilter?'任务 · '+taskTarget.id:'任务列表'),
      taskFilter?null:div('task-counts',line(dot('open','var(--nnp-blue)'),'进行中',tag(nOpen)),
        line(icon('check','var(--nnp-teal)'),'已完成',tag(tasks.length-nOpen))),space(),
      taskFilter?b('全部任务',()=>focusTask(null),null,'nnp-link'):tasks.length?newTask('nnp-link'):null,
      ib('refresh','刷新任务',newTasks)),
      legacy(h(TaskListContent,{prepareDispatch:props.prepareDispatch,refreshKey:taskRevision,onList:listTasks,
        focusTask:taskTarget,taskFilter,projectEmpty})))
    const submit=(_,newSession)=>{if(!newSession)showSide(true);newTasks()}
    return h('div',{className:'nnp-root',ref:root,tabIndex:-1,'data-dsh-adapt':'off','data-compact':small||undefined,
      style:{'--left':sizes.left+'px','--right':sizes.right+'px','--bottom':sizes.bottom+'px'}},
      h('link',{rel:'stylesheet',href:'/noname-kit-api/project.css'}),
      header(),
      div('main',rail(),!hideLeft?tree():null,!hideLeft&&!small?split('left',158,340):null,
        div('middle',
          div('tabs',tabs.map(k=>h('div',{className:'nnp-tab'+(k===tab?' on':''),key:k},
            b(label(k),()=>go(k),line(mark(k.startsWith('rule:')?'mechanic':k),txt(label(k)))),k!=='home'?ib('x','关闭'+label(k),()=>forget(k)):null)),
            space(),ib('plus','新建条目',()=>menu('new'))),
          div('crumb',b('项目概览',()=>go('home'),line(icon('folder'),txt(folder||'工坊'))),icon('right'),txt(label(tab)),space(),
            pending?h('span',{role:'status',className:'nnp-quiet'},'正在补充项目内容…'):null,
            ib('log','最近查看',()=>pane('recent'))),
          h('div',{className:'nnp-area',hidden:taskMain||original,ref:view},collection()),
          target?h('div',{hidden:tab!=='new',className:'nnp-legacy nnp-compose'},
            legacy(h(NewTaskForm,{key:JSON.stringify([target.folder,target.type,target.id]),projectTarget:target,projectHeading,taskRecords:tasks,prepareDispatch:props.prepareDispatch,onRegistered:newTasks,onSent:submit}))):null,
          Native?div('legacy nnp-'+tab,legacy(h(Native,{...props.host,renderFactorySlot:props.renderFactorySlot,inside:true,projectFolder:folder,
            shortcutHelp:tab==='settings'?shortcutHelp():null}))):null,
          bottom&&!taskMain?split('bottom',122,540):null,
          h('div',{className:'nnp-task'+(taskMain?' main':''),hidden:!taskOpen},taskPanel),
          panel()),
        !hideRight&&!small?split('right',280,650):null,
        h('div',{hidden:hideRight,className:'nnp-side'},
          div('strip',b('资料',()=>showSide(false),line(icon('book'),heroTab?'武将资料':cardTab?'卡牌资料':tab==='source'?'文件大纲':tab==='heroCode'?'武将大纲':'项目资料'),chat?'':'on'),
            b('AI 对话',()=>showSide(true),line(icon('spark'),'AI 对话'),chat?'on':''),space(),ib('x','收起侧栏',()=>hideSide(true))),
          h('div',{hidden:chat,className:'nnp-scroll'},details()),
          h('div',{hidden:!chat,className:'nnp-chat',onClickCapture:placeChatMenu},props.chat))),
      div('status',line(icon('folder'),txt(folder||'工坊')),b('进行中任务',()=>showTask(null),line(icon('list'),nOpen+' 进行中')),
        b('查看缺少立绘',()=>shortcut('image'),line(icon('image'),heroes.filter(filterFns.image).length+' 缺立绘')),
        space(),txt(selected?.name||''),warnings.length?b('查看扫描提示',()=>menu('warnings'),line(icon('warn'),warnings.length)):null,
        b('更新',refresh,icon('refresh'))),modal())
  }
  return Workbench
}
