// Source stays as text. The syntax layer only supplies offsets into the original lines.
const blockSize = 64
const identifiers = new Set(['this','true','false','null','undefined','NaN','Infinity','arguments'])
const controls = new Set(['if','else','return','switch','case','default','break','continue','while','do','for','of','in','try','throw','catch','finally','yield','await','import','export','from'])
const declarations = new Set(['function','class','extends','const','let','var','new','typeof','async','instanceof','delete','void','static'])

export function sourceRows(code) {
  const rows = code.split(/\r\n?|\n/)
  if (rows.length>1 && !rows.at(-1)) rows.pop()
  return rows
}

// Display snippets together, but retain each line's original location for navigation.
export function heroDocument(payload) {
  const rows=[], origins=[], headings=new Map(), snippets=[]
  let maxLine=1
  const groups=payload.groups.map(({parts,...group})=>{
    const first=rows.length+1
    let file=''
    for(const part of parts){
      if(part.file!==file){
        headings.set(rows.length,{...group,file:part.file,line:part.line,continued:!!file})
        file=part.file
      }
      snippets.push(part.code)
      const lines=sourceRows(part.code)
      // Indexed properties may start at column zero while their body keeps the outer indentation.
      const margin=part.indent||lines.at(-1).match(/^[\t ]+(?=[}\]])/)?.[0]
      for(let j=0;j<lines.length;j++){
        const text=lines[j], number=part.line+j
        rows.push(j&&margin&&text.startsWith(margin)?text.slice(margin.length):text)
        origins.push({file,line:number})
        maxLine=Math.max(maxLine,number)
      }
    }
    return {...group,first}
  })
  return {file:payload.name+' · 武将源码',code:snippets.join('\n'),rows,origins,maxLine,headings,groups,warnings:payload.warnings}
}

// Acorn reads JS and JSON without evaluating either. Incomplete syntax stays readable.
export async function sourceColors(acorn, rows, signal) {
  const source = rows.join('\n')
  const colors = new Map()
  let row = 0, start = 0, depth = 0
  let end = rows[0].length
  function paint(from, to, kind) {
    while (from>end && row+1<rows.length) {
      start=end+1
      end=start+rows[++row].length
    }
    while (true) {
      if (from<end && to>start) {
        let list=colors.get(row)
        if (!list) colors.set(row, list=[])
        list.push(Math.max(0,from-start),Math.min(end,to)-start,kind)
      }
      if (to<=end || row+1>=rows.length) break
      start=end+1
      end=start+rows[++row].length
    }
  }
  const tokens=acorn.tokenizer(source, {
    ecmaVersion:'latest',sourceType:'module',allowHashBang:true,
    onComment:(_block,_text,start,end)=>paint(start,end,'comment')
  })
  let prev=''
  for(let n=0; ; n++) {
    if (signal?.aborted) return
    if (n && n%24000===0) await new Promise(resolve=>setTimeout(resolve,0))
    let t
    try { t=tokens.getToken() } catch { break }
    const label=t.type.label
    if(label==='eof') break
    const word=t.value
    let kind
    if (['(', '[', '{', '${'].includes(label)) kind='b'+depth++%3
    else if ([')',']','}'].includes(label)) {
      depth=Math.max(0,depth-1)
      kind='b'+depth%3
    } else if (['num','bigint'].includes(label)) kind='num'
    else if (['template','`','regexp'].includes(label)) kind='string'
    else if (label==='name'||t.type.keyword||label==='string') {
      let i=t.end
      while(i<source.length && /[ \t]/.test(source[i])) i++
      const next=source[i]
      if (label==='string') kind=next===':'?'prop':'string'
      else if (prev==='.' || prev==='?.' || next===':') kind=next==='('?'call':'prop'
      else if (identifiers.has(word)) kind='literal'
      else if (controls.has(word)) kind='control'
      else if (declarations.has(word)) kind='keyword'
      else if (next==='(') kind='call'
      else if (t.type.keyword) kind='keyword'
      else kind=/^[A-Z]/.test(word)?'type':'id'
    }
    if(kind)paint(t.start,t.end,kind)
    prev=label
  }
  return colors
}

export function findSource(rows, query) {
  const hits=[]
  if (!query) return hits
  const literal=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi')
  for(let line=0;line<rows.length;line++){
    let match
    while((match=literal.exec(rows[line]))) {
      hits.push({line,start:match.index,end:literal.lastIndex})
      if(hits.length>=10000)return hits
    }
  }
  return hits
}

const shapes = {
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  jump:'M10 3 6 21m12-18-4 18M4 9h16M3 15h16',
  wrap:'M3 5h18M3 11h14a4 4 0 0 1 0 8h-6m3-3-3 3 3 3M3 17h3',
  copy:'M8 9h12v12H8zM16 6V3H4v13h1',
  expand:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  contract:'M10 4v6H4m10-6v6h6m-6 10v-6h6m-10 6v-6H4',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  x:'M6 6l12 12M6 18 18 6',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',
  check:'m4 12 5 5L20 6',minus:'M5 12h14',plus:'M5 12h14M12 5v14'
}
const clamp = (n,min,max)=>Math.min(max,Math.max(min,n))
function indent(row) {
  let col=0
  for(const ch of row) {
    if (ch===' ') col++
    else if (ch==='\t') col+=2-col%2
    else break
    if(col>=80)break
  }
  return col
}

export function createSourceViewer(React,{request,loadLocal,saveLocal}) {
  const {createElement:h,useState:state,useEffect:effect,useLayoutEffect:layout,useMemo:memo,useRef:ref}=React
  const icon=shape=>h('svg',{viewBox:'0 0 24 24','aria-hidden':true,fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:shapes[shape]}))
  const btn=(shape,label,click,opts={})=>h('button',{type:'button',title:label,'aria-label':label,onClick:click,...opts},icon(shape))
  const divider=()=>h('span',{className:'nps-divider'})

  function codeSpans(line,tokens,hits,selected) {
    if(!hits?.length && !tokens?.length) return line
    const parts=[]
    let from=0, token=0, hit=0
    while (from<line.length) {
      while(tokens && tokens[token+1]<=from)token+=3
      while(hits && hits[hit]?.end<=from)hit++
      const inside=tokens && tokens[token]<=from
      const type=inside?tokens[token+2]:null
      const match=hits?.[hit]
      const found=match && match.start<=from
      const to=Math.min(line.length,tokens?.[token+(inside?1:0)]??Infinity,(found?match.end:match?.start)??Infinity)
      const cls=(type?'nps-'+type:'')+(found?(match===selected?' nps-match current':' nps-match'):'')
      parts.push(cls?h('span',{className:cls,key:from},line.slice(from,to)):line.slice(from,to))
      from=to
    }
    return parts
  }

  const Page=React.memo(function Page({snapshot,rows,colors,marks,selected,active,index}) {
    const children=[]
    for(let i=index*blockSize;i<Math.min((index+1)*blockSize,rows.length);i++){
      const text=rows[i], depth=indent(text)
      const heading=snapshot.headings?.get(i)
      if(heading){
        const kind={character:'武将定义',skill:'自带技能',linked:'关联技能'}[heading.kind]
        children.push(h('div',{className:'nps-heading '+heading.kind,key:'h'+i},
          h('span',null,heading.continued?'续':kind),h('strong',null,heading.name),
          heading.via?h('span',null,'来自 '+heading.via):null,
          h('small',{title:heading.file},heading.file+' · '+heading.line)))
      }
      children.push(h('div',{key:i,'data-row':i,'data-number':snapshot.origins?.[i].line??i+1,className:'nps-row'+(i===active?' active':'')},
        h('span',{className:'nps-text',style:{'--guides':depth+'ch','--hang':Math.min(18,depth+2)+'ch'}},
          codeSpans(text,colors?.get(i),marks.get(i),selected))))
    }
    return children
  })

  function Reader({snapshot,location,full,setFull,wrap,setWrap,size,setSize,controls,commands,keys}) {
    const rows=memo(()=>snapshot.rows||sourceRows(snapshot.code),[snapshot])
    const {origins}=snapshot
    const numberAt=i=>origins?.[i].line??i+1
    const [colors,setColors]=state(null)
    const viewport=ref(null), input=ref(null), timer=ref(null)
    const last=rows.length-1
    const validIndex=n=>clamp(n,0,last)
    const [active,setActive]=state(()=>validIndex((location?.line||1)-1))
    const [visible,setVisible]=state(()=>new Set([0,1]))
    const heights=memo(()=>new Map(),[size,wrap,full])
    const restore=ref(null), atEnd=ref(false)
    const [position,move]=state(null)
    const [tool,show]=state('')
    const [query,search]=state(''), [line,setLine]=state('')
    const [current,choose]=state(0)
    const [feedback,notice]=state('')
    const matches=memo(()=>findSource(rows,tool==='find'?query:''),[rows,tool,query])
    const selected=matches[current]
    const marks=memo(()=>{
      const map=new Map()
      for(const hit of matches){
        let list=map.get(hit.line)
        if(!list) map.set(hit.line,list=[])
        list.push(hit)
      }
      return map
    },[matches])
    const rowHeight=Math.round(size*1.66)
    const jump=(index,match=null)=>{
      atEnd.current=false
      setActive(index)
      move({index,match})
    }
    layout(()=>{
      show('')
      viewport.current.focus({preventScroll:true})
      jump(validIndex((location?.line||1)-1))
    },[location])
    effect(()=>{
      const controller=new AbortController()
      import('./project-acorn.mjs').then(acorn=>sourceColors(acorn,rows,controller.signal))
        .then(next=>{if(!controller.signal.aborted)setColors(next)})
        .catch(()=>{if(!controller.signal.aborted)setColors(false)})
      return ()=>{controller.abort();clearTimeout(timer.current)}
    },[rows])

    // Keep just the nearby syntax spans in the DOM. Retain the measured height
    // of wrapped blocks so the scroll position does not shift as they leave view.
    layout(()=>{
      const root=viewport.current
      const observer=new IntersectionObserver(entries=>{
        setVisible(before=>{
          const next=new Set(before)
          for(const entry of entries){
            const id=Number(entry.target.dataset.block)
            if(entry.isIntersecting) next.add(id)
            else next.delete(id)
          }
          return next
        })
      },{root,rootMargin:'900px 0px'})
      const resize=new ResizeObserver(entries=>{
        for(const entry of entries){
          const el=entry.target
          if(el.firstElementChild) heights.set(Number(el.dataset.block),entry.contentRect.height)
        }
      })
      for(const el of root.querySelectorAll('[data-block]')){observer.observe(el);resize.observe(el)}
      return ()=>{observer.disconnect();resize.disconnect()}
    },[rows,size,wrap,full])
    layout(()=>{
      if(atEnd.current)viewport.current.scrollTop=viewport.current.scrollHeight
    },[visible])
    layout(()=>{
      if(!position)return
      const root=viewport.current
      const row=root.querySelector('[data-row="'+position.index+'"]')
      if(!row)return
      const target=position.match && row.querySelector('.nps-match.current') || row
      const box=root.getBoundingClientRect(), rect=target.getBoundingClientRect()
      root.scrollTop+=rect.top-box.top-Math.min(root.clientHeight*0.34,rowHeight*6)
      if(target===row || wrap) root.scrollLeft=0
      else if(rect.left<box.left+80 || rect.right>box.right-20)root.scrollLeft+=rect.left-box.left-root.clientWidth*0.35
    },[position])
    layout(()=>{
      if(tool){input.current.focus();input.current.select()}
    },[tool])

    // Preserve the line being read, even when thousands of preceding rows change height.
    function adjust(change) {
      const root=viewport.current
      const box=root.getBoundingClientRect()
      let row=root.querySelector('.nps-row.active')
      const y=row?.getBoundingClientRect().top
      if(!row||y<box.top||y>=box.bottom)
        row=document.elementFromPoint(box.left+24,box.top+rowHeight)?.closest('[data-row]')
      if(row && root.contains(row)){
        restore.current={number:row.dataset.row,y:row.getBoundingClientRect().top-box.top,atEnd:root.scrollHeight-root.scrollTop-root.clientHeight<1}
      }
      change()
      requestAnimationFrame(()=>{restore.current=null})
    }
    layout(()=>{
      if(!restore.current)return
      const {number,y,atEnd}=restore.current
      restore.current=null
      const root=viewport.current
      const row=root.querySelector('[data-row="'+number+'"]')
      if(atEnd)root.scrollTop=root.scrollHeight
      else if(row)root.scrollTop+=row.getBoundingClientRect().top-root.getBoundingClientRect().top-Math.min(y,root.clientHeight-rowHeight)
    },[size,wrap,full])
    function focusTool(name){
      if(name==='goto')setLine(String(numberAt(active)))
      if(name===tool){input.current.focus();input.current.select()}
      else show(name)
    }
    function close(){
      show('')
      viewport.current?.focus({preventScroll:true})
    }
    function findNext(step){
      if(!matches.length)return
      const idx=(current+step+matches.length)%matches.length
      choose(idx)
      jump(matches[idx].line,matches[idx])
    }
    effect(()=>{
      if(!matches.length)return
      let idx=matches.findIndex(m=>m.line>=active)
      if(idx<0)idx=0
      choose(idx)
      jump(matches[idx].line,matches[idx])
    },[matches])
    const destination=memo(()=>{
      if(!/^\d+$/.test(line))return -1
      const n=Number(line)
      if(!origins)return n-1
      const local=origins.findIndex(r=>r.line===n&&r.file===origins[active].file)
      return local>=0?local:origins.findIndex(r=>r.line===n)
    },[line,origins,active])
    const validLine=destination>=0&&destination<=last
    function go(){
      if(!validLine)return
      jump(destination)
      close()
    }
    React.useImperativeHandle(commands,()=>({
      find:()=>focusTool('find'),goto:()=>focusTool('goto'),wrap:()=>adjust(()=>setWrap(!wrap)),
    }))
    const label=(name,id)=>keys[id]?name+' ('+keys[id].label+')':name
    function key(e){
      if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||e.metaKey||e.ctrlKey||e.altKey)return
      const k=e.key.toLowerCase()
      if(k==='escape' && tool)close()
      else if(k==='escape' && full)adjust(()=>setFull(false))
      else if(k==='enter' && e.target===input.current)tool==='find'?findNext(e.shiftKey?-1:1):go()
      else if(k==='f3' && tool==='find')findNext(e.shiftKey?-1:1)
      else return
      e.stopPropagation()
      e.preventDefault()
    }
    async function copy(){
      try {
        await navigator.clipboard.writeText(snapshot.code)
        notice(origins?'已复制武将源码':'已复制全文')
      } catch {notice('复制失败，请检查剪贴板权限')}
      clearTimeout(timer.current)
      timer.current=setTimeout(()=>notice(''),2500)
    }
    function tools(){
      if(!tool)return null
      const find=tool==='find'
      return h('div',{className:'nps-lookup'},
        icon(find?'search':'jump'),
        h('input',{ref:input,'aria-label':find?'查找源码':'跳转行号',placeholder:find?(origins?'在武将源码中查找':'在文件中查找'):'输入行号',
          value:find?query:line,inputMode:find?'text':'numeric',
          onChange:e=>find?search(e.target.value):setLine(e.target.value)}),
        h('span',{className:find?query&&!matches.length?'bad':'':line&&!validLine?'bad':'','aria-live':'polite'},
          find?(query?(matches.length?(current+1)+' / '+matches.length+(matches.length===10000?'+':''):'无匹配'):''):origins?(line&&!validLine?'不在当前片段中':'原文件行号'):'1 – '+rows.length),
        find?btn('up','上一处 (Shift+Enter)',()=>findNext(-1),{disabled:!matches.length}):null,
        find?btn('down','下一处 (Enter)',()=>findNext(1),{disabled:!matches.length}):
          h('button',{disabled:!validLine,onClick:go},'跳转'),
        btn('x','关闭 (Esc)',close))
    }

    const sections=[]
    const anchor=Math.floor(active/blockSize)
    for(let i=0;i<Math.ceil(rows.length/blockSize);i++){
      const drawn=visible.has(i)||i===anchor
      const height=heights.get(i)??Math.min(rows.length-i*blockSize,blockSize)*rowHeight
      sections.push(h('div',{key:i,'data-block':i,style:drawn?undefined:{height}},
        drawn?h(Page,{snapshot,rows,colors,marks,index:i,active:i===anchor?active:-1,
          selected:selected && Math.floor(selected.line/blockSize)===i?selected:null}):null))
    }
    return h('div',{className:'nps-reader',onKeyDownCapture:key,'data-full':full||undefined},
      h('div',{className:'nps-bar'},
        controls,
        h('span',{className:'nps-lock'},icon('lock'),'只读'),
        h('span',{className:'nps-space'}),
        btn('search',label('查找','find'),()=>focusTool('find'),{'aria-pressed':tool==='find'}),
        btn('jump',label('跳转到行','goto'),()=>focusTool('goto'),{'aria-pressed':tool==='goto'}),
        btn('wrap',label('自动换行','wrap'),()=>adjust(()=>setWrap(!wrap)),{'aria-pressed':wrap}),
        divider(),
        btn(feedback.startsWith('已复制')?'check':'copy',origins?'复制武将源码':'复制全文',copy),
        btn(full?'contract':'expand',full?'退出专注阅读 (Esc)':'专注阅读',()=>adjust(()=>setFull(!full)))),
      tools(),
      h('div',{ref:viewport,className:'nps-viewport'+(wrap?' wrap':''),tabIndex:0,role:'region',
        'aria-label':snapshot.file+' 只读源码',
        onScroll:e=>{
          const root=e.currentTarget
          atEnd.current=root.scrollHeight-root.scrollTop-root.clientHeight<1
        },
        style:{'--digits':Math.max(String(snapshot.maxLine||rows.length).length,3)+'ch','--lh':rowHeight+'px','--fs':size+'px'},
        onClick:e=>{
          const row=e.target.closest('[data-row]')
          if(row&&window.getSelection()?.isCollapsed)setActive(Number(row.dataset.row))
        }},h('div',{className:'nps-paper'},sections)),
      h('div',{className:'nps-foot'},
        h('button',{onClick:()=>focusTool('goto'),title:label('跳转到行','goto')},'第 '+numberAt(active)+' 行'),
        origins?h('span',{className:'nps-origin',title:origins[active].file},origins[active].file):null,
        h('span',null,'共 '+rows.length.toLocaleString('en-US')+' 行'),
        h('span',{className:'nps-space'}),
        feedback?h('span',{role:'status'},feedback):h('span',{className:'nps-meta'},colors===false?'纯文本':snapshot.file.endsWith('.json')?'JSON':'JavaScript'),
        divider(),btn('minus','缩小字号',()=>adjust(()=>setSize(size-1)),{disabled:size<=11}),
        h('button',{onClick:()=>adjust(()=>setSize(14)),title:'重置字号','aria-label':'重置字号'},size+' px'),
        btn('plus','放大字号',()=>adjust(()=>setSize(size+1)),{disabled:size>=22})))
  }

  return function Source({folder,file,files,location,onFile,hero,commands,keys}) {
    const [loaded,set]=state(null)
    const snapshot=hero||loaded
    const [full,setFull]=state(false)
    const [wrap,setWrap]=state(()=>loadLocal('source.wrap',true)!==false)
    const [size,setSize]=state(()=>clamp(Number(loadLocal('source.size',14))||14,11,22))
    effect(()=>{
      if(hero)return
      const controller=new AbortController()
      request('project/source?'+new URLSearchParams({folder,file}),controller.signal)
        .then(v=>{if(!controller.signal.aborted)set(v)})
        .catch(e=>{if(!controller.signal.aborted)set({error:e.message})})
      return ()=>controller.abort()
    },[folder,file,hero])
    const json=file.endsWith('.json')
    const controls=hero?h('strong',{className:'nps-hero',title:hero.file},hero.file):h('label',{className:'nps-file',title:file},
      h('span',{className:json?'json':''},json?'{}':'JS'),
      h('select',{'aria-label':'源码文件',value:file,onChange:e=>onFile(e.target.value)},
        files.map(name=>h('option',{key:name,value:name},name))),
      icon('down'))
    if(!snapshot||snapshot.error)return h('div',{className:'nps-reader'},
      h('div',{className:'nps-bar'},controls),
      h('div',{className:'nnp-empty'},snapshot?.error||'正在读取源码…'))
    return h(Reader,{snapshot,location,full,setFull,controls,size,wrap,commands,keys,
      setSize:n=>{setSize(n);saveLocal('source.size',n)},
      setWrap:v=>{setWrap(v);saveLocal('source.wrap',v)}
    })
  }
}
