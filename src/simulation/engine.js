// 此文件作为源码送入 QuickJS。所有配置、文件和界面对象都只存在于本次模拟中。
function simulateEngine(input) {
  'use strict'
  const { folder, list, texts, settings } = input
  const root = 'extension/' + folder + '/'
  const catalog = new Map(texts)
  const obj = () => Object.create(null),
    arr = names => Object.fromEntries(names.split(' ').map(k => [k, []]))
  const keys = Object.keys,
    entries = Object.entries,
    encode = JSON.stringify
  const issues = [],
    extensions = [],
    ignored = [],
    modes = new Map(),
    pending = new Set(),
    controls = []
  let ready = 0,
    prepared = false,
    finished = false,
    running = 0
  const text = (value, max = 112) => (typeof value === 'string' ? value.slice(0, max) : '')
  function record(where, e) {
    const line = text(e?.stack, 180).trim().split('\n')[0]
    if (!issues.length) issues.push(text(where, 60) + ' · ' + text(String(e), 90) + (line ? ' ' + line : ''))
  }
  function note(...args) {
    if (args.some(e => e instanceof Error) && ignored.length < 10) skip(text(args[0], 72) || '扩展报告了已捕获的异常')
  }
  function track(promise, where) {
    pending.add(promise)
    promise.then(
      () => pending.delete(promise),
      e => {
        pending.delete(promise)
        record(where, e)
      }
    )
    return promise
  }
  const noop = () => {}
  const skip = kind => {
    if (!ignored.includes(kind)) ignored.push(kind)
  }
  const files = path => {
    const p = String(path).replace(/\/+$/, '') + '/'
    if (!p.startsWith(root)) return [[], []]
    const dirs = new Set(),
      names = []
    for (const file of list) {
      if (!(root + file).startsWith(p)) continue
      const tail = (root + file).slice(p.length)
      if (tail.includes('/')) dirs.add(tail.split('/')[0])
      else names.push(tail)
    }
    return [[...dirs], names]
  }
  const read = path => {
    if (!path.startsWith(root) || !catalog.has(path.slice(root.length))) throw Error('No virtual text ' + path)
    return catalog.get(path.slice(root.length))
  }
  for (const [k, fn] of entries({
    add(...items) {
      for (const i of items) if (!this.includes(i)) this.push(i)
      return this
    },
    addArray(items) {
      for (const i of items) this.add(i)
      return this
    },
    remove(...items) {
      for (const item of items) {
        const i = this.indexOf(item)
        if (i >= 0) this.splice(i, 1)
      }
      return this
    },
    removeArray(items) {
      for (const i of items) this.remove(i)
      return this
    },
    contains(i) {
      return this.includes(i)
    },
    unique() {
      return [...new Set(this)]
    },
  }))
    Object.defineProperty(Array.prototype, k, { value: fn, writable: true, configurable: true })
  class Element {
    constructor() {
      this.style = { setProperty: noop }
      this.dataset = {}
      this.children = []
      this.classList = { add: noop, remove: noop, contains: () => false }
      this.sheet = { insertRule: noop, cssRules: [] }
    }
    appendChild(el) {
      this.children.push(el)
      return el
    }
    append(...els) {
      this.children.push(...els)
    }
    addEventListener() {}
    removeEventListener() {}
    remove() {}
    setAttribute() {}
    querySelector() {
      return null
    }
    querySelectorAll() {
      return []
    }
  }
  class MutationObserver {
    observe() {
      skip('未监听界面变化')
    }
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  const doc = {
    body: new Element(),
    head: new Element(),
    documentElement: new Element(),
    createElement: () => new Element(),
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: id => (id === 'window' ? ui.window : id === 'arena' ? ui.arena : null),
    getElementsByTagName: k => [doc[k]],
    createTextNode: text => ({ textContent: text }),
  }
  const mode = settings.mode
  const config = {
    mode,
    extensions: [folder],
    characters: [],
    cards: [],
    all: arr('characters cards mode stockmode'),
    ...arr(
      'connect_cards connect_characters hiddenCharacterPack hiddenCardPack hiddenModePack forbidai forbidai_user banned bannedcards plays'
    ),
    extension_sources: {},
    mode_config: {},
    dev: false,
  }
  config['extension_' + folder + '_enable'] = true
  const lib = {
    config,
    assetURL: '',
    version: input.version,
    imported: { character: obj(), card: obj(), mode: obj(), extension: obj() },
    ...Object.fromEntries(
      'character characterSort characterIntro characterTitle characterFilter characterSubstitute characterReplace skill card cardPack translate dynamicTranslate characterDialogGroup mode extensionMenu groupnature filter natureColor perfectPair configMenu characterDialogTranslate pinyins'
        .split(' ')
        .map(k => [k, {}])
    ),
    ...arr(
      'arenaReady onprepare onresize onload onfree onover onwash extensions inpile linked connectCardPack connectCharacterPack characterGuozhanFilter'
    ),
    group: 'wei shu wu qun jin shen'.split(' '),
    namePrefix: new Map(),
    nature: new Map(),
    poptip: new Map(),
    hooks: arr('addGroup addNature checkUpdate'),
    rank: { ...arr('s ap a am bp b bm c d'), rarity: arr('legend epic rare junk common') },
    skilllist: [],
    message: { client: {}, server: {} },
    announce: { subscribe: noop, publish: noop },
    init: { css: () => new Element(), promises: { json: async p => JSON.parse(read(p)) } },
    device: null,
    node: { observing: [], clients: [] },
    characterPack: {},
    extensionPack: {},
    configOL: {},
    element: {
      player: {},
      card: {},
      content: {},
      event: {},
      Player: class Player {},
      Card: class Card {},
      Button: class Button extends Element {},
      Control: class Control extends Element {},
      Dialog: class Dialog extends Element {},
    },
  }
  lib.poptip.add = ({ id, name, info }) => {
    if (!id) return
    lib.poptip.set(id, { name, info })
    if (name) lib.translate[id] = name
    if (info) lib.translate[id + '_info'] = info
    return id
  }
  const ui = {
    create: { buttonPresets: {}, system: () => new Element(), div: () => new Element() },
    click: {},
    css: {},
    window: new Element(),
    arena: new Element(),
    selected: { cards: [], buttons: [], targets: [] },
  }
  lib.ui = ui
  for (const id of [
    'identity',
    'versus',
    'guozhan',
    'doudizhu',
    'boss',
    'chess',
    'connect',
    'single',
    'brawl',
    'tafang',
    'stone',
  ])
    lib.mode[id] = { connect: {}, config: {} }
  const ai = { basic: {} },
    _status = { connectMode: mode === 'connect', extension: folder, importing: {} }
  const get = {
    mode: () => mode,
    translation: x => lib.translate[x] || x,
    poptip: x => lib.translate[x] || x,
    config: key => config[key],
    itemtype: v => typeof v,
    copy: v => JSON.parse(encode(v)),
    is: {},
    character: id => lib.character[id],
  }
  const game = {
    players: [],
    dead: [],
    promises: {
      checkFile: async p => (list.includes(p.slice(root.length)) && p.startsWith(root) ? 1 : 0),
      checkDir: async p => (files(p).some(v => v.length) ? 1 : 0),
      getFileList: async p => files(p),
      readFileAsText: async p => read(p),
    },
    getFileList(p, fn) {
      const op = fn(...files(p))
      return op?.then ? track(Promise.resolve(op), 'getFileList') : op
    },
    saveConfig(k, v) {
      config[k] = v
    },
    saveExtensionConfig(f, k, v) {
      config['extension_' + f + '_' + k] = v
    },
    getExtensionConfig(f, k) {
      return config['extension_' + f + '_' + k]
    },
    hasExtension: f => f === folder,
    hasExtensionInstalled: f => f === folder,
    hasExtensionEnabled: f => f === folder,
    log: noop,
    alert: note,
    addGlobalSkill: noop,
    removeGlobalSkill: noop,
    send: noop,
    addGroup(id, short, name) {
      lib.group.add(id)
      lib.translate[id] = short
      lib.translate[id + '2'] = name
      lib.groupnature[id] = id
    },
    addNature(id, name) {
      lib.nature.set(id, name)
      lib.translate[id] = name
      lib.linked.add(id)
    },
    addMode(id, pack, opt = {}) {
      lib.mode[id] = { ...opt }
      modes.set(id, pack)
    },
    addCharacterPack(pack, name) {
      combine('character', { ...pack, name: name || folder })
    },
    addCardPack(pack, name) {
      combine('card', { ...pack, name: name || folder })
    },
    addCharacter(id, info) {
      const tags = ['ext:' + (_status.extension || info.extension) + '/' + id + '.jpg', ...(info.tags || [])]
      lib.character[id] = [info.sex, info.group, info.hp, info.skills || [], tags]
      lib.translate[id] = info.translate
    },
    addSkill(id, def, name, desc) {
      if (lib.skill[id]) return false
      lib.skill[id] = def
      if (name) lib.translate[id] = name
      if (desc) lib.translate[id + '_info'] = desc
      return true
    },
    addCard(id, def, info = {}) {
      lib.card[id] = def
      if (info.translate) lib.translate[id] = info.translate
      if (info.description) lib.translate[id + '_info'] = info.description
    },
    import(kind, factory) {
      return track(load(kind, factory), 'import ' + kind)
    },
  }
  const storage = new Map()
  Object.assign(globalThis, {
    lib,
    game,
    ui,
    get,
    ai,
    _status,
    window: globalThis,
    self: globalThis,
    document: doc,
    MutationObserver,
    Intl: {
      Collator: class Collator {
        compare(a, b) {
          const left = String(a).split('.'),
            right = String(b).split('.')
          for (let i = 0; i < Math.max(left.length, right.length); i++) {
            const diff = Number(left[i] || 0) - Number(right[i] || 0)
            if (diff) return diff
          }
          return 0
        }
      },
    },
    TextDecoder: class TextDecoder {
      decode() {
        throw Error('native decoding unavailable')
      }
    },
    TextEncoder: class TextEncoder {
      encode() {
        throw Error('native encoding unavailable')
      }
    },
    console: { log: note, info: note, warn: note, error: note, debug: noop, time: noop, timeEnd: noop },
    HTMLElement: Element,
    HTMLDivElement: Element,
    HTMLButtonElement: Element,
    Node: Element,
    Element,
    navigator: { userAgent: 'simulation', language: 'zh-CN' },
    location: { protocol: 'file:', href: 'file:///virtual/' },
    localStorage: {
      setItem: (k, v) => storage.set(k, String(v)),
      getItem: k => storage.get(k) ?? null,
      removeItem: k => storage.delete(k),
    },
    addEventListener: noop,
    removeEventListener: noop,
    alert: note,
    confirm: () => false,
    setTimeout: () => {
      skip('未执行定时器')
      return 0
    },
    setInterval: () => {
      skip('未执行定时器')
      return 0
    },
    clearTimeout: noop,
    clearInterval: noop,
    requestAnimationFrame: () => {
      skip('未执行帧动画')
      return 0
    },
    cancelAnimationFrame: noop,
  })
  // 先导入入口和它引用的包，再合并注册表，最后运行场景回调。
  const args = [lib, game, ui, get, ai, _status]
  function accept(kind, p) {
    if (!p?.name || !['character', 'card', 'mode', 'play'].includes(kind)) throw Error('invalid registration ' + kind)
    lib.imported[kind] ??= obj()
    if (Object.hasOwn(lib.imported[kind], p.name)) skip('有重复注册')
    lib.imported[kind][p.name] = p
    if (prepared && ['character', 'card'].includes(kind)) combine(kind, p)
    if (kind === 'mode') modes.set(p.name, p)
  }
  async function load(kind, factory) {
    const p = typeof factory === 'function' ? await factory(...args) : factory
    if (kind !== 'extension') return accept(kind, p)
    if (typeof factory?.filter === 'function' && !(await factory.filter())) {
      skip('入口条件不满足')
      return
    }
    if (!p || typeof p.name !== 'string') throw Error('extension descriptor missing')
    const opts = Object.assign(obj(), { enable: true }),
      prefix = 'extension_' + p.name + '_'
    lib.extensionMenu['extension_' + p.name] = p.config || {}
    // 仅回放描述对象里声明的布尔开关和枚举，不调用设置页的 onclick。
    for (const [key, item] of entries(p.config || {})) {
      if (!item || !Object.hasOwn(item, 'init')) continue
      const value = (opts[key] = item.init)
      const boolean = typeof value === 'boolean'
      const choices = boolean
        ? []
        : entries(item.item || {})
            .slice(0, 80)
            .map(([v, label]) => [v, text(label) || v])
      if (!boolean && (typeof value !== 'string' || !choices.some(([v]) => v === value))) continue
      if (key === 'enable' || controls.length >= 128) continue
      if (Object.hasOwn(settings.options, key)) {
        const next = settings.options[key]
        if (boolean ? typeof next === 'boolean' : choices.some(([v]) => v === next)) opts[key] = next
      }
      controls.push({ key, name: text(item.name) || key, value: opts[key], init: value, choices })
    }
    for (const [k, v] of entries(opts)) config[prefix + k] = v
    if (!opts.enable) return
    extensions.push({ p, opts })
    _status.extension = p.name
    if (typeof p.precontent === 'function') await phase('precontent', () => p.precontent(opts))
  }
  async function phase(name, task) {
    running++
    try {
      await task()
    } catch (e) {
      record(name, e)
    } finally {
      running--
    }
  }
  async function begin() {
    const mod = await import('./extension.js')
    if (mod.default) await game.import('extension', mod.default)
    if (pending.size) await Promise.allSettled([...pending])
  }
  function combine(kind, p) {
    if (!p) return
    for (const k of ['character', 'skill', 'card', 'translate'])
      if (p[k] && typeof p[k] === 'object') Object.assign(lib[k], p[k])
    if (kind === 'character') lib.characterPack[p.name] = p.character || {}
    if (kind === 'card') lib.cardPack[p.name] = keys(p.card || {})
  }
  async function prepare() {
    prepared = true
    for (const kind of ['character', 'card']) for (const pack of Object.values(lib.imported[kind])) combine(kind, pack)
  }
  async function content() {
    for (const { p, opts } of extensions) {
      if (mode === 'connect' && !p.connect) {
        skip('该扩展的 content 仅用于单机')
        continue
      }
      const pack = p.package || {}
      if (typeof p.content === 'function')
        await phase('content', () => p.content.call([p.name, p.content, opts, false, pack, p.connect], opts, pack))
      if (typeof p.arenaReady === 'function') lib.arenaReady.push(p.arenaReady)
      if (!pack.nopack)
        for (const kind of ['character', 'card', 'skill']) {
          const block = pack[kind]
          if (block?.[kind] && keys(block[kind]).length) combine(kind, { ...block, name: p.name })
        }
    }
  }
  async function enterArena() {
    while (lib.arenaReady?.length) {
      if (++ready > 256) throw Error('arenaReady limit')
      const fn = lib.arenaReady.shift()
      if (typeof fn === 'function') await fn()
    }
    finished = true
  }
  function summarize() {
    if (issues.length || running || !finished || pending.size || !extensions.length)
      return encode({ error: issues[0] || (!extensions.length ? '没有加载到扩展入口' : '仍有加载任务未完成') })
    const rows = []
    const str = v => (typeof v === 'number' && Number.isFinite(v) ? v : text(v, 48))
    const flags = def =>
      keys(def || {})
        .filter(key => def[key] === true)
        .slice(0, 64)
    function table(source, scope) {
      for (const kind of ['character', 'card', 'skill']) {
        for (const [id, def] of entries(source[kind] || {})) {
          if (!def || typeof def !== 'object') continue
          if (rows.length >= 16000) throw Error('entry limit')
          const row = {
            kind,
            id,
            scope,
            name: text(source.translate?.[id]) || text(lib.translate[id]),
            description: text(source.translate?.[id + '_info'] ?? lib.translate[id + '_info'], 3500),
          }
          if (kind === 'skill') {
            row.flags = flags(def)
            row.ai = flags(def.ai)
            if (['boolean', 'string', 'number'].includes(typeof def.audio)) row.audio = def.audio
          } else {
            const ids = def.skills ?? def[3]
            if (Array.isArray(ids)) {
              row.skills = ids.slice(0, 128).filter(s => typeof s === 'string')
              row.partial = row.skills.length !== ids.length
            }
            if (kind === 'character') {
              row.group = text(def.group ?? def[1])
              row.faction = text(source.translate?.[row.group] || lib.translate[row.group])
              row.sex = text(def.sex ?? def[0])
              row.hp = str(def.hp ?? def[2])
              row.maxHp = str(def.maxHp)
              const tags = def.trashBin ?? def[4]
              const tag =
                Array.isArray(tags) &&
                tags.find(t => typeof t === 'string' && /^(img:|ext:|extension\/|character:|mode:|db:)/.test(t))
              row.img = text(def.img || tag, 1024).replace(/^img:/, '')
              row.special = !!(
                def.isBoss ||
                def.isUnseen ||
                def.isHiddenBoss ||
                tags?.includes?.('boss') ||
                tags?.includes?.('unseen')
              )
            } else {
              row.type = text(def.type)
              row.img = text(def.image ?? def.img, 1024)
              row.assetImage = def.image === true
              row.cardimage = text(def.cardimage)
              row.modeimage = text(def.modeimage)
              row.fullskin = def.fullskin === true
              row.fullimage = def.fullimage === true
            }
          }
          rows.push(row)
        }
      }
    }
    table(lib, '')
    for (const [id, pack] of modes) {
      rows.push({ kind: 'mode', id, name: text(lib.mode[id]?.translate || lib.translate[id]), scope: '' })
      table(pack, id)
    }
    return encode({ rows, controls, ignored, ready })
  }
  return op => {
    if (op === 'report') return summarize()
    // 微任务队列排空后仍在等待的加载钩子，不能被后续阶段掩盖。
    if (issues.length || running || pending.size) return
    if (op === 'entry') return phase('extension.js', begin)
    if (op === 'prepare') return phase('注册', prepare)
    if (op === 'content') return phase('content', content)
    if (op === 'arena') return phase('arenaReady', enterArena)
  }
}
