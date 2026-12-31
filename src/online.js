/**
 * 管理联机内核安装及工坊与游戏之间的心跳桥。
 * WebRTC 在游戏进程运行；随包内核安装到 extension/联机助手，通过 nnk-bridge.json 连接工坊。
 * 备份放在游戏根目录的 nnk-kernel-backups/，避免被当作扩展加载。
 * 目录哈希忽略每次安装生成的 nnk-bridge.json。
 */
import { createCommandDelivery, persistentCommand, DELIVERY_WINDOW } from './bridge-delivery.js'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { installKernelFiles, bindKernelBridgeFiles, kernelContentHash, kernelInstallPending } from './kernel-install.js'

export const KERNEL_FOLDER = '联机助手'
export const KERNEL_MANIFEST = '.nnk-kernel.json'
/** 过期命令从队列移除，避免内核恢复心跳后执行陈旧命令。 */
const COMMAND_TTL_MS = 60_000
/** 已下发不等于已应用；持续未获 cfg 确认时每分钟补发，头像拒收从错误到达起冷却。 */
const SYNC_RETRY_MS = 60_000
const DELAY_MS = 3000
/* 页面重载期间，房间状态保留到宽限期结束。 */
const ROOM_STATE_GRACE_MS = 30_000

export function bundledKernelDir() {
  return fileURLToPath(new URL('../online-kernel/', import.meta.url))
}

export function kernelDirOf(nonameDir) {
  return join(nonameDir, 'extension', KERNEL_FOLDER)
}

/** 内核版本从随包 extension.js 读取并缓存，避免状态轮询反复读盘。 */
let cachedKernelVersion
export function bundledKernelVersion() {
  if (cachedKernelVersion !== undefined) return cachedKernelVersion
  try {
    const code = readFileSync(join(bundledKernelDir(), 'extension.js'), 'utf8')
    const m = /window\.__nnk__ = \{ version: "([^"]+)"/.exec(code)
    cachedKernelVersion = m ? m[1] : null
  } catch {
    cachedKernelVersion = null
  }
  return cachedKernelVersion
}

/** 运行标识与磁盘内容哈希分开，心跳必须来自已重启的新内核。 */
export function bundledKernelBuild() {
  const code = readFileSync(join(bundledKernelDir(), 'extension.js'), 'utf8')
  return /window\.__nnk__ = \{ version: "[^"]+", build: "([^"]+)"/.exec(code)?.[1] ?? null
}

/** 已安装文件不代表运行代码更新；核对当前运行标识及实际协议能力。 */
export function kernelRuntimeStatus(kernel, bridge) {
  if (bridge?.health === 'delayed') return 'delayed'
  if (!bridge?.online) return 'offline'
  if (kernel?.state !== 'ok' || bridge.kernelVersion !== bundledKernelVersion()
    || bridge.kernelBuild !== bundledKernelBuild() || (bridge.transferPaused !== true && bridge.transferProtocol !== 'nnk-transfer/2')) return 'restart_required'
  return bridge.bootStage === 'ready' ? 'b0_active' : 'booting'
}
/** 目录内容哈希:相对路径与原始字节，读取失败显式抛出，不接受部分目录。 */
export function hashKernelDir(dir) {
  return kernelContentHash(dir)
}

function readManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, KERNEL_MANIFEST), 'utf8'))
  } catch {
    return null
  }
}

/**
 * 内核自检:state ok/stale/missing/unknown(语义同 preset;unknown = 插件自带
 * 源不完整,打包异常,此时不能催用户重装)。
 * 状态查询读取实际内容，不用大小/mtime 缓存代替内容验证；安装恢复记录未结案时不报 ok。
 * bundledHash/installedHash 始终保留原始字节证据；仅换行符不同时可 state=ok 且两者不等，
 * 由 comparison=line_endings_only 解释，不可再用原始哈希不等推断需要更新。
 */
export function kernelStatus({ nonameDir, token }) {
  const bundledDir = bundledKernelDir()
  let bundledHash
  try { bundledHash = hashKernelDir(bundledDir) }
  catch (error) { return { state: 'unknown', error: '读取自带内核失败: ' + error.message } }
  if (!bundledHash || !existsSync(join(bundledDir, 'extension.js'))) {
    return { state: 'unknown', error: `插件自带的内核源不完整(缺 extension.js):${bundledDir}` }
  }
  const target = kernelDirOf(nonameDir)
  if (kernelInstallPending(nonameDir)) {
    return { state: 'stale', recoveryPending: true, error: '上次内核安装中断，请关闭游戏后再次安装以恢复。', bundledHash }
  }
  if (!existsSync(target)) {
    return { state: 'missing', bundledHash, installedHash: null, installedAt: null, boundApi: null }
  }
  let installedHash
  try { installedHash = hashKernelDir(target) }
  catch (error) { return { state: 'stale', error: '读取已安装内核失败: ' + error.message, bundledHash } }
  let comparison = installedHash === bundledHash ? 'exact' : 'different'
  if (comparison === 'different') {
    // Keep public raw hashes and installation/recovery integrity checks unchanged.
    let comparableBundled, comparableInstalled
    try { comparableBundled = kernelContentHash(bundledDir, { normalizeTextLineEndings: true }) }
    catch (error) { return { state: 'unknown', error: '读取自带内核失败: ' + error.message } }
    if (!comparableBundled) return { state: 'unknown', error: '读取自带内核失败: 内核目录不存在' }
    try { comparableInstalled = kernelContentHash(target, { normalizeTextLineEndings: true }) }
    catch (error) { return { state: 'stale', error: '读取已安装内核失败: ' + error.message, bundledHash } }
    if (comparableBundled && comparableBundled === comparableInstalled) comparison = 'line_endings_only'
  }
  /* 多个 DSH 实例管理同一游戏目录时，只有绑定地址接收心跳。 */
  let boundApi = null
  /* 比较内核持有的 token 与当前插件 token，向界面提供 tokenMatches，以区分令牌失配与普通离线。 */
  let tokenMatches = null
  /* 桥接配置不参与内核哈希，因此独立报告配置缺失或无效。 */
  let bridgeConfig = 'missing'
  try {
    const bridgeCfg = JSON.parse(readFileSync(join(target, 'nnk-bridge.json'), 'utf8'))
    bridgeConfig = 'invalid'
    if (bridgeCfg && typeof bridgeCfg === 'object' && !Array.isArray(bridgeCfg)) {
      const address = typeof bridgeCfg.baseUrl === 'string' && /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?\/noname-kit-api\/?$/i.exec(bridgeCfg.baseUrl)
      const portValid = address && (!address[1] || Number(address[1]) >= 1 && Number(address[1]) <= 65535)
      const tokenValid = typeof bridgeCfg.token === 'string' && bridgeCfg.token.length > 0 && bridgeCfg.token.length <= 4096 && !/[\x00-\x20\x7f]/.test(bridgeCfg.token)
      if (portValid && tokenValid) {
        bridgeConfig = 'ok'
        boundApi = bridgeCfg.baseUrl
        if (typeof token === 'string' && token) tokenMatches = bridgeCfg.token === token
      }
    }
  } catch { /* 没装桥配置(未安装/老版本/被删) */ }
  return {
    state: comparison === 'different' ? 'stale' : 'ok',
    comparison,
    bundledHash,
    installedHash,
    installedAt: readManifest(target)?.installedAt ?? null,
    boundApi,
    tokenMatches,
    bridgeConfig,
  }
}

/** 将文件系统错误转为可读说明，并给出安装、重装内核或处理目录占用的下一步操作。 */
function ioHint(error) {
  const code = error && error.code
  if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
    return '(文件被占用/无权限:先完全关闭游戏与杀软实时防护,再点一次「📦 安装内核」重写即可)'
  }
  if (code === 'ENOSPC') return '(磁盘空间不足:清理磁盘后再点一次)'
  return '(可再点一次「📦 安装内核」重试;重复失败请把本条原文发给开发者)'
}

/**
 * 安装/重装内核:旧目录整体备份到游戏根 nnk-kernel-backups/(滚动留 3 份),
 * 在 extension/ 外复制校验并写配置/盖章，然后切换目录；失败恢复或保留明确待恢复记录。装完需重启游戏加载。
 */
export function installKernel({ nonameDir, baseUrl, token, intervalMs }) {
  const result = installKernelFiles({ root: nonameDir, source: bundledKernelDir(), baseUrl, token, intervalMs,
    version: bundledKernelVersion(), build: bundledKernelBuild() })
  if (!result.ok) result.error += ioHint(result)
  return result
}

/** Resolve the bridge destination from a loopback Host and the actual listening port. */
export function bridgeBaseUrl({ hostHeader, localPort, serverPort }) {
  const host = String(hostHeader || '')
  const match = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i.exec(host)
  if (!match) throw new Error('Host 必须是合法的本机回环地址和端口')
  const validPort = value => /^\d{1,5}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 65535
  if (match[1] !== undefined && !validPort(match[1])) throw new Error('Host 端口必须在 1–65535 之间')
  const listening = localPort ?? serverPort
  if (listening !== undefined && listening !== null && !validPort(listening)) throw new Error('无法确认当前 DSH 的监听端口')
  if (listening != null && match[1] !== undefined && Number(match[1]) !== Number(listening)) throw new Error('Host 端口与当前 DSH 的监听端口不一致')
  const port = listening ?? match[1]
  if (!validPort(port)) throw new Error('无法确认当前 DSH 的监听端口')
  return `http://127.0.0.1:${Number(port)}/noname-kit-api`
}

/** Explicitly rebind an installed kernel without copying its code or changing its manifest. */
export function bindKernelBridge({ nonameDir, baseUrl, token }) {
  return bindKernelBridgeFiles({ root: nonameDir, baseUrl, token })
}

function batchEventBinding(event) {
  const data = event?.type === 'batch_files' ? event.data : null
  if (!data || !['host', 'guest'].includes(data.role)
    || !['session', 'peerSession', 'proposal', 'digest', 'peerId'].every(key => typeof data[key] === 'string' && data[key].length > 0 && data[key].length <= 160)
    || !/^[a-f0-9]{64}$/.test(data.digest) || typeof data.scope?.carrierSessionId !== 'string'
    || !data.scope.carrierSessionId || !Number.isSafeInteger(data.scope.partyEpoch) || data.scope.partyEpoch < 0) return null
  return JSON.stringify([data.role, data.session, data.peerSession, data.proposal, data.digest, data.peerId, data.scope.carrierSessionId, data.scope.partyEpoch])
}

// Progress replaces the last observation of the same phase; outcomes and phase changes remain in history.
function appendBridgeEvent(events, event) {
  // 房间成员是完整快照。多人入座时同一秒会刷新多次，只保留最后一份，给体检和错误留出空间。
  if (event?.type === 'room_members' || event?.type === 'cancelled' && event.data?.scope === 'session') {
    const previous = events.findLastIndex(item => item?.type === 'room_members')
    if (previous >= 0) events.splice(previous, 1)
  }
  const binding = batchEventBinding(event)
  if (binding) {
    for (let index = events.length - 1; index >= 0; index--) {
      const previous = events[index]
      if (batchEventBinding(previous) !== binding) continue
      if (Number.isSafeInteger(event.seq) && Number.isSafeInteger(previous.seq) && event.seq <= previous.seq) return
      if (previous.data.status === event.data.status && ['starting', 'waiting_receiver', 'sending', 'receiving', 'committing', 'activation_pending'].includes(event.data.status)) events.splice(index, 1)
      break
    }
  }
  events.push(event)
}

// 邀请处于待应答状态时，即使工坊尚未打开，也要能从有限的动态窗口取回原码。
function bridgeEventWindow(events, state, limit) {
  if (events.length <= limit) return events.slice()
  const rows = Array.isArray(state?.invites) ? state.invites.slice(-12) : []
  const pinned = new Set()
  for (const row of rows) {
    if (row?.status !== 'pending') continue
    const offer = events.findLastIndex(ev => ev?.type === 'invite_ready' && ev.data?.id === row.id
      && (!row.at || ev.ts >= row.at))
    if (offer >= 0) pinned.add(offer)
  }
  if (state?.answerId) {
    const answer = events.findLastIndex(ev => ev?.type === 'answer_ready' && ev.data?.answerId === state.answerId)
    if (answer >= 0) pinned.add(answer)
  }
  if (!pinned.size) return events.slice(-limit)
  for (let i = events.length - 1; i >= 0 && pinned.size < limit; i--) pinned.add(i)
  return events.filter((_, index) => pinned.has(index))
}

/**
 * 心跳桥会话(每插件实例一份,内存态,不落盘):
 * 内核轮询时上报状态与事件,取回到期命令;工坊经 pushCommand 下发命令。
 * syncSource:返回希望内核处于的配置({identity:{name,avatar}, mqttUrl}),
 * 内核上报的 cfg 与之不一致时自动补发对应命令,覆盖「保存时游戏没开(命令
 * 60s TTL 内没被取走)」「换游戏目录后新内核副本没配置」两个场景。
 * mqttUrl 只在非空时强制(空 = 不覆盖,跟随各游戏目录自己的值)。
 */
export function createBridgeSession({ token, syncSource }) {
  const session = {
    token,
    lastSeen: 0,
    kernelVersion: null,
    kernelBuild: null,
    transferPaused: false,
    bootStage: null,
    role: '',
    state: null,
    events: [],
    commands: [],
    nextCmdId: 1,
  }
  // 每项分别跟踪宿主排队、已下发待确认；只有 cfg 追平才算应用。
  const delivery = createCommandDelivery()
  const syncing = new Map()
  const identityErrors = new Set()
  const recentEvents = new Set()
  function clearSync(field) {
    const attempt = syncing.get(field)
    if (attempt) session.commands = session.commands.filter(cmd => cmd !== attempt.command)
    syncing.delete(field)
  }
  function enqueue(action, args) {
    const cmd = { id: session.nextCmdId++, action, args: args || {}, createdAt: Date.now() }
    if (!delivery.track(cmd)) session.commands.push(cmd)
    return cmd
  }
  function reconcile(field, key, matches, action, args, now) {
    let attempt = syncing.get(field)
    // 用户在大厅主动重存同一身份时，仍需送达一次，以便重试成员列表同步。
    if (attempt?.manual && attempt.key === key && session.commands.includes(attempt.command)) return
    if (matches || !key) { clearSync(field); return }
    if (attempt && attempt.key !== key) { clearSync(field); attempt = null }
    if (attempt) {
      if (attempt.deliveredAt === null && session.commands.includes(attempt.command)) return
      if (attempt.deliveredAt !== null && now < attempt.retryAt) return
      clearSync(field)
    }
    const command = enqueue(action, args)
    syncing.set(field, { key, command, deliveredAt: null, retryAt: null, rejected: false })
  }
  let identityClient = null
  let startup = null
  function startupSample(data, timer) {
    if (!data) return null
    const flag = value => typeof value === 'boolean' ? value : null
    const text = value => typeof value === 'string' ? value.slice(0, 32) : null
    return { at: Date.now(), timer, role: 'ordinary', gameVersion: text(data.gameVersion), kernelVersion: text(data.kernelVersion),
      stage: text(data.stage), documentState: text(data.documentState), onloadPending: flag(data.onloadPending),
      extensionLoading: flag(data.extensionLoading), canUseTs: flag(data.canUseTs), jitReloaded: flag(data.jitReloaded) }
  }
  const api = {
    // 等待中的窗口只能提供启动线索，不刷新在线时间，也不消费命令。
    observeStartup(data) {
      if (!session.lastSeen || Date.now() - session.lastSeen >= DELAY_MS) startup = startupSample(data, false)
    },
    /** 内核每次轮询调用:收事件、刷新在线状态、吐出到期命令。 */
    poll(payload) {
      const stale = !!session.lastSeen && Date.now() - session.lastSeen >= DELIVERY_WINDOW
      delivery.receive(payload, stale)
      const client = payload?.delivery?.client
      if (typeof client === 'string' && client !== identityClient) {
        // 原窗口的未确认写入不能让新窗口等满重试周期。
        if (syncing.get('identity')?.deliveredAt != null) clearSync('identity')
        identityClient = client
      }
      session.lastSeen = Date.now()
      startup = startupSample(payload?.kernel?.startup, payload?.kernel?.startup?.timer === true)
      session.kernelVersion = payload?.kernel?.version ?? session.kernelVersion
      // 不粘滞:换成旧内核/缺字段时立即撤销补传暂停已生效判定。
      session.kernelBuild = typeof payload?.kernel?.build === 'string' ? payload.kernel.build : null
      session.transferPaused = payload?.kernel?.transferPaused === true
      session.transferProtocol = payload?.kernel?.transferProtocol === 'nnk-transfer/2' ? 'nnk-transfer/2' : null
      session.bootStage = payload?.kernel?.stage ?? session.bootStage
      /* 按字段更新而非粘滞:新内核每拍都上报 role(空串=当前既非主机也非客人,
       * 是真实状态,取消房间后要能落回空);旧内核(≤0.3.42)不发该字段,保持
       * 原值,工坊靠阶段启发式兜底 */
      if (typeof payload?.kernel?.role === 'string') session.role = payload.kernel.role
      session.state = payload?.state ?? session.state
      session.cfg = payload?.cfg ?? session.cfg
      const now = Date.now()
      // 先淘汰过期命令，再核对同步状态，容量恢复的这一拍即可重建补发。
      session.commands = session.commands.filter(cmd => persistentCommand(cmd.action, cmd.args)
        ? now - cmd.createdAt <= COMMAND_TTL_MS : !stale && now - cmd.createdAt < DELIVERY_WINDOW)
      const identified = typeof client === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(client)
      for (const ev of payload?.events || []) {
        // 心跳应答在途中丢失时，内核会重送同一批动态。窗口重开后序号从头开始。
        if (identified && Number.isSafeInteger(ev?.seq) && Number.isSafeInteger(ev.ts)) {
          const id = client + '/' + ev.seq + '/' + ev.ts
          if (recentEvents.has(id)) continue
          recentEvents.add(id)
          if (recentEvents.size > 512) recentEvents.delete(recentEvents.values().next().value)
        }
        // 内核 emit 将错误放在 data；兼容顶层 message，但不靠第二次错误触发重试。
        const message = ev?.data?.message ?? ev?.message
        if (ev?.type === 'error' && typeof message === 'string' && (ev.data?.cmd === 'set_identity' || message.includes('头像武将'))) {
          const eventKey = JSON.stringify([ev.seq, ev.ts, message])
          const attempt = syncing.get('identity')
          if (!identityErrors.has(eventKey) && attempt?.deliveredAt != null && !attempt.rejected
            && (ev.data?.commandId == null || ev.data.commandId === attempt.command.id)
            && (!Number.isFinite(ev.ts) || ev.ts >= attempt.deliveredAt)) {
            attempt.rejected = true
            attempt.error = message.split('  @')[0].slice(0, 180)
            attempt.retryAt = now + SYNC_RETRY_MS
          }
          identityErrors.add(eventKey)
          if (identityErrors.size > 200) identityErrors.delete(identityErrors.values().next().value)
        }
        appendBridgeEvent(session.events, ev)
      }
      if (session.events.length > 200) session.events = bridgeEventWindow(session.events, session.state, 200)
      let want = null
      try { want = typeof syncSource === 'function' ? syncSource() : null } catch { want = null }
      if (want && payload?.cfg) {
        const id = want.identity
        const name = String(id?.name || ''), avatar = String(id?.avatar || '')
        reconcile('identity', id ? JSON.stringify([name, avatar]) : null,
          String(payload.cfg.onlineName || '') === name && String(payload.cfg.onlineAvatar || '') === avatar,
          'set_identity', { name, avatar }, now)
        const url = String(want.mqttUrl || '')
        reconcile('mqttUrl', url, String(payload.cfg.mqttUrl || '') === url,
          'set_config', { key: 'mqttUrl', value: url }, now)
      }
      const requestedCapacity = payload?.commandCapacity
      const capacity = requestedCapacity === undefined ? Infinity : Number.isSafeInteger(requestedCapacity) && requestedCapacity >= 0 && requestedCapacity <= 64 ? requestedCapacity : 0
      const due = delivery.collect(now, capacity)
      session.commands = session.commands.filter((cmd) => {
        if (now - cmd.createdAt > COMMAND_TTL_MS) return false
        if (due.length >= capacity) return true
        due.push(cmd)
        for (const attempt of syncing.values()) {
          if (attempt.command !== cmd) continue
          attempt.deliveredAt = now
          attempt.retryAt = now + SYNC_RETRY_MS
        }
        return false
      })
      return { commands: due }
    },
    dispatchIssue(action, args) {
      if (persistentCommand(action, args)) return null
      if (!session.lastSeen || Date.now() - session.lastSeen >= DELAY_MS) return '本机游戏心跳尚未恢复，请连接后再操作。'
      if (session.state?.bridgeLimited) return '无法完整获取本机联机状态，请等状态恢复后再试。'
      return delivery.issue(action, args)
    },
    /** 工坊下发命令;返回带 id 的命令对象。 */
    pushCommand(action, args) {
      const cmd = enqueue(action, args)
      if (action === 'set_identity') {
        // 手动保存与自动补发共用一个位置，离线多次编辑只下发最后一次。
        clearSync('identity')
        const key = JSON.stringify([cmd.args.name, cmd.args.avatar])
        syncing.set('identity', { key, command: cmd, manual: true, deliveredAt: null, retryAt: null })
      }
      return cmd
    },
    /** 工坊轮询的快照。 */
    snapshot() {
      const now = Date.now()
      const age = session.lastSeen ? Math.max(0, now - session.lastSeen) : null
      const health = age == null || age >= DELIVERY_WINDOW ? 'offline' : age >= DELAY_MS ? 'delayed' : 'healthy'
      const receipts = delivery.snapshot()
      const stateFresh = Boolean(session.lastSeen) && now - session.lastSeen < ROOM_STATE_GRACE_MS
      return {
        online: health === 'healthy',
        health, heartbeatAgeMs: age,
        startup: startup && now - startup.at < ROOM_STATE_GRACE_MS ? startup : null,
        delivery: receipts,
        lastSeen: session.lastSeen || null,
        kernelVersion: session.kernelVersion,
        kernelBuild: session.kernelBuild,
        transferPaused: session.transferPaused,
        transferProtocol: session.transferProtocol,
        bootStage: session.bootStage,
        /* 房间状态可在离线判定后短暂保留，便于游戏页面重载。 */
        role: stateFresh ? session.role : '',
        state: stateFresh ? session.state : null,
        cfg: session.cfg,
        identityPending: syncing.has('identity'),
        identityError: syncing.get('identity')?.error || '',
        events: bridgeEventWindow(session.events, stateFresh ? session.state : null, 50),
        pending: session.commands.length + receipts.pending,
      }
    },
    token,
  }
  return api
}
