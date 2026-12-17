import { randomUUID } from 'node:crypto'

// 人物标识与信令地址以实际配置为准，有独立的持久化和补发机制。
export const persistentCommand = (action, args) => action === 'set_identity' || action === 'set_config' && args?.key === 'mqttUrl'
export const DELIVERY_WINDOW = 10000
const RETRY_MS = 1400
const RESULT_MS = 90000
const transition = new Set(['create_room', 'join_room', 'join_invite'])

export function createCommandDelivery() {
  let client = null, scope = null, last = null
  const pending = new Map()
  const describe = (row, status) => {
    last = { id: row.command.id, action: row.command.action, status, attempts: row.attempts, at: Date.now() }
  }
  function finish(row, status) {
    pending.delete(row.command.delivery.key)
    describe(row, status)
  }
  function expire(now) {
    for (const row of pending.values()) {
      if (now >= row.deadline) finish(row, row.attempts ? 'unconfirmed' : 'expired')
    }
  }
  return {
    receive(payload, stale) {
      const wire = payload?.delivery
      const next = typeof wire?.client === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(wire.client) ? wire.client : null
      const room = payload?.state?.transferScope
      const nextScope = room ? JSON.stringify([room.carrierSessionId, room.partyEpoch]) : null
      const now = Date.now()
      expire(now)
      // 普通游戏页切换到保活窗口时，只有原生入口转交的那条命令能带着原回执继续。
      if (next && Array.isArray(wire.receipts)) {
        for (const receipt of wire.receipts.slice(0, 128)) {
          const row = pending.get(receipt?.key)
          if (!row?.attempts || !['received', 'done', 'failed', 'expired'].includes(receipt.status)) continue
          if (row.client !== next && !(transition.has(row.command.action) && receipt.handoff && !row.handoff)) continue
          if (row.client !== next) {
            row.client = next
            row.handoff = true
            row.scope = nextScope
          }
          if (receipt.status !== 'received') finish(row, receipt.status)
          else if (!row.received) {
            row.received = true
            row.deadline = now + RESULT_MS
            describe(row, 'received')
          }
        }
      }
      client = next
      scope = nextScope
      for (const row of pending.values()) {
        if (row.client !== client || row.scope !== scope || stale && !row.received) finish(row, 'retired')
      }
    },
    issue(action, args) {
      expire(Date.now())
      if (pending.size >= 32) return '待确认操作过多，请稍候。'
      const field = action === 'set_config' ? 'key' : action === 'retry_peer' || action === 'resume_seat' || action === 'manual_seat' || action === 'batch_request' ? 'peerId'
        : action.startsWith('batch_') ? 'proposal' : action === 'accept_answer' || action === 'invite_refresh' ? 'id' : null
      if ([...pending.values()].some(({ command }) => command.action === action && (!field || command.args[field] === args?.[field]))) return '相同操作正在等待内核确认，请勿重复点击。'
      return null
    },
    track(cmd) {
      if (!client || persistentCommand(cmd.action, cmd.args)) return false
      const delivery = { key: randomUUID(), client, scope, expires: cmd.createdAt + DELIVERY_WINDOW }
      const row = { command: { ...cmd, delivery }, client, scope, deadline: delivery.expires, attempts: 0, retryAt: 0 }
      pending.set(delivery.key, row)
      describe(row, 'queued')
      return true
    },
    collect(now, capacity) {
      expire(now)
      const due = []
      for (const row of pending.values()) {
        if (row.received) continue
        // 丢包后先补齐队首，不能让后入队的操作抢先改变房间状态。
        if (due.length >= capacity || now < row.retryAt || row.attempts >= 5) break
        row.attempts++
        row.retryAt = now + RETRY_MS
        describe(row, 'sent')
        due.push(row.command)
      }
      return due
    },
    snapshot() {
      expire(Date.now())
      return { supported: !!client, pending: pending.size, last: last && { ...last } }
    }
  }
}
