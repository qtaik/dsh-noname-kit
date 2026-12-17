const base = '/noname-kit-api/tutorial/'
const imageLine = /^!\[([^\]]+)\]\(([a-z][a-z0-9-]*\.webp)\)$/
const normalize = text => text.toLowerCase().replace(/\s+/g, '')

// 只识别随包教程用到的标题、图片、引用和单行示例。正文始终作为文本渲染。
export function readTopics(markdown) {
  const topics = []
  let group, topic
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('# ')) continue
    if (line.startsWith('## ')) { group = line.slice(3); continue }
    if (line.startsWith('### ')) {
      const title = line.slice(4)
      topic = { group, title, anchor: title.toLowerCase().replace(/\s+/g, '-'), index: topics.length, blocks: [] }
      topics.push(topic)
    } else if (topic) {
      const image = imageLine.exec(line)
      if (image) topic.blocks.push({ type: 'image', text: image[1], file: image[2] })
      else if (line.startsWith('#### ')) topic.blocks.push({ type: 'h3', text: line.slice(5) })
      else if (line.startsWith('> ')) topic.blocks.push({ type: 'aside', text: line.slice(2) })
      else if (line.startsWith('`') && line.endsWith('`')) topic.blocks.push({ type: 'copy', text: line.slice(1, -1) })
      else topic.blocks.push({ type: 'p', text: line })
    }
  }
  if (!topics.length || topics.some(t => !t.group || !t.title || !t.blocks.length)) throw Error('教程目录不完整')
  return topics
}

export function findTopics(topics, query) {
  const key = normalize(query)
  if (!key) return topics
  return topics.filter(t => normalize(t.title).includes(key) || normalize(t.group).includes(key) || t.blocks.some(b => normalize(b.text).includes(key)))
    .sort((a, b) => Number(normalize(b.title).includes(key)) - Number(normalize(a.title).includes(key)))
}

export function createReader(React, markdown) {
  const topics = readTopics(markdown)
  const { createElement: h, useState, useRef, useLayoutEffect } = React
  const button = (label, onClick, props) => h('button', { type:'button', onClick, ...props }, label)
  const magnifier = h('svg', {viewBox:'0 0 24 24', width:17, height:17, fill:'none', stroke:'currentColor', strokeWidth:1.8, 'aria-hidden':true},
    h('circle',{cx:10,cy:10,r:7}),h('path',{d:'m15 15 6 6'}))

  function Example({text}) {
    const [status, set] = useState('复制')
    async function copy() {
      try { await navigator.clipboard.writeText(text); set('已复制') }
      catch { set('请手动复制') }
    }
    return h('div', {className:'ng-example'}, h('code', null, text), button(status,copy,{'aria-live':'polite'}))
  }

  function Figure({block, enlarge}) {
    const [missing, set] = useState(false)
    if (missing) return h('aside', null, '配图加载失败，', block.text, '。', button('重新加载', () => set(false)))
    return button(h('img', {src:base+block.file, alt:block.text, onError:()=>set(true)}),
      () => enlarge(block), {className:'ng-picture', title:'点击放大', 'aria-label':'放大图片，'+block.text})
  }

  function Preview({image, close}) {
    const el = useRef(null)
    const [full, set] = useState(false)
    useLayoutEffect(() => {
      const dialog = el.current
      dialog.showModal()
      return () => dialog.close()
    }, [])
    return h('dialog', {ref:el, className:'ng-zoom', 'aria-label':'查看大图',
      onCancel:e=>{e.preventDefault(); e.stopPropagation(); close()},
      onClick:e=>{if (e.target === el.current) close()}},
      h('header',null, h('span',null,image.text), button(full?'适应窗口':'查看原图',()=>set(!full)),
        button('×',close,{'aria-label':'关闭大图',className:'ng-close'})),
      h('div',{className:'ng-canvas', 'data-full':full||undefined},
        button(h('img', {src:base+image.file,alt:image.text}),()=>set(!full))))
  }

  return function Reader({last, close}) {
    const [topic, select] = useState(() => topics.find(t => t.title===last.current) || topics[0])
    const [query, search] = useState('')
    const [indexOpen, toggle] = useState(false)
    const [image, enlarge] = useState(null)
    const article = useRef(null), list = useRef(null), input = useRef(null)
    const results = findTopics(topics, query)
    function visit(next) {
      if (!next) return
      last.current = next.title
      select(next)
      search('')
      toggle(false)
      article.current.scrollTop = 0
    }
    useLayoutEffect(() => {
      if (indexOpen) input.current.focus()
      if (!query) list.current.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})
    }, [topic, indexOpen, query])
    function inline(text) {
      const content = []
      let from = 0
      for (const m of text.matchAll(/\[([^\]]+)\]\((#[^)]+|https:\/\/[^)\s]+)\)/g)) {
        const [whole,label,target] = m
        content.push(text.slice(from,m.index))
        if (target.startsWith('#')) {
          const next = topics.find(t=>t.anchor===target.slice(1))
          content.push(next ? button(label,()=>visit(next),{key:m.index,className:'ng-jump'}) : label)
        } else {
          content.push(h('a',{key:m.index,href:target,target:'_blank',rel:'noopener noreferrer',title:'需要联网，在浏览器中打开'},label,'\u00a0↗'))
        }
        from = m.index + whole.length
      }
      return content.concat(text.slice(from))
    }
    function blockView(block,key) {
      if (block.type==='copy') return h(Example,{key,text:block.text})
      if (block.type==='image') return h(Figure,{key,block,enlarge})
      return h(block.type,{key},inline(block.text))
    }
    const prev = topics[topic.index-1], next = topics[topic.index+1]
    return h('div',{className:'ng-reader','data-index':indexOpen||undefined},
      h('header',null,
        button(indexOpen?'返回正文':'目录',()=>toggle(!indexOpen),{className:'ng-menu','aria-expanded':indexOpen}),
        h('h1',null,'使用教程'),h('span',{className:'ng-label'},'NONAME-KIT'),
        button('×',close,{className:'ng-close','aria-label':'关闭教程',title:'关闭教程 (Esc)'})),
      h('nav',{'aria-label':'教程目录'},
        h('label',null,magnifier,h('input',{ref:input,type:'search',placeholder:'搜索教程','aria-label':'搜索教程',value:query,
          onChange:e=>{search(e.target.value);list.current.scrollTop=0},
          onKeyDown:e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)visit(results[0])}})),
        h('div',{ref:list,className:'ng-topics'},
          query.trim()?h('h2',null,'找到 '+results.length+' 个步骤'):null,
          !results.length?h('p',null,'换个词试试，比如“补图”或“联机”。'):null,
          results.map((t,i)=>h(React.Fragment,{key:t.title},
            !query.trim() && t.group!==results[i-1]?.group ? h('h2',null,t.group) : null,
            button(t.title,()=>visit(t),{'aria-current':t===topic?'step':undefined}))))),
      h('article',{ref:article,tabIndex:0,'aria-label':topic.title},
        h('div',{className:'ng-page',key:topic.title},
          h('div',{className:'ng-group'},topic.group),h('h2',null,topic.title),topic.blocks.map(blockView))),
      h('footer',null,
        button('‹ 上一步',()=>visit(prev),{disabled:!prev,title:prev?.title}),
        h('span',null,topic.index+1+' / '+topics.length),
        button('下一步 ›',()=>visit(next),{disabled:!next,title:next?.title})),
      image?h(Preview,{image,close:()=>enlarge(null)}):null)
  }
}
