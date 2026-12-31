import { createServer } from 'node:http'

const PATH = '/noname-kit-api/online/bridge'
const MAX_BODY = 1_048_576
const host = '127.0.0.1'

// 游戏窗口没有 DSH 的桌面会话。只在本机接收带内核凭据的心跳和启动状态，不转发工坊请求。
async function receive(req, res, bridge) {
  const reply = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body && JSON.stringify(body))
  }
  if (req.socket.remoteAddress !== host || req.headers.host !== host + ':' + req.socket.localPort) return reply(403)
  const startup = req.url === PATH + '/startup'
  if (req.url !== PATH && !startup) return reply(404)
  const origin = req.headers.origin
  if (origin !== undefined) {
    let url
    try { url = new URL(origin) } catch { return reply(403) }
    if (!['http:', 'https:'].includes(url.protocol) || ![host, 'localhost', '[::1]'].includes(url.hostname) || url.origin !== origin) return reply(403)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Origin', origin)
  }
  if (req.method === 'OPTIONS') {
    if (!origin || req.headers['access-control-request-method'] !== 'POST') return reply(403)
    res.setHeader('Access-Control-Allow-Methods', 'POST')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    return reply(204)
  }
  if (req.method !== 'POST') return reply(405)
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return reply(415)
  if (Number(req.headers['content-length']) > MAX_BODY) return reply(413)
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > MAX_BODY) return reply(413)
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return reply(400) }
  if (typeof body?.token !== 'string' || !body.token || body.token !== bridge.token) return reply(403)
  if (startup) {
    bridge.observeStartup(body.startup)
    return reply(204)
  }
  if (body.events != null && !Array.isArray(body.events)) return reply(400)
  return reply(200, bridge.poll(body))
}

export function createHeartbeatListener(bridge, savedPort) {
  const preferred = Number.isInteger(savedPort) && savedPort >= 1024 && savedPort <= 65535 ? savedPort : 0
  let pending, closed = false
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    receive(req, res, bridge).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  server.maxConnections = 32

  function listen(port) {
    return new Promise((resolve, reject) => {
      const fail = error => {
        server.off('listening', ready)
        reject(error)
      }
      const ready = () => {
        server.off('error', fail)
        if (closed) {
          server.close()
          return reject(new Error('联机服务已关闭'))
        }
        server.unref()
        resolve(server.address().port)
      }
      server.once('error', fail)
      server.once('listening', ready)
      server.listen({ host, port, exclusive: true })
    })
  }
  function ensure() {
    if (closed) return Promise.reject(new Error('联机服务已关闭'))
    if (server.listening) return Promise.resolve(server.address().port)
    if (!pending) {
      pending = listen(preferred).catch(error => {
        // 同一台电脑可能有多个 DSH。另选空闲端口，只有明确安装或绑定时才更新游戏配置。
        if (!closed && preferred && ['EADDRINUSE', 'EACCES'].includes(error.code)) return listen(0)
        throw error
      }).finally(() => { pending = null })
    }
    return pending
  }
  return {
    ensure,
    restore() {
      if (preferred) ensure().catch(error => console.warn('[noname-kit] 恢复本机心跳端口失败:', error.message))
    },
    close() {
      closed = true
      if (server.listening) server.close()
      server.closeAllConnections?.()
    },
  }
}
