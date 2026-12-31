// A seat belongs to a pair of live engine documents. Only their RTC transport can be replaced.
const VERSION = 'nnk-seat/1';
export const PEER_LEFT = '对方已离开联机房间';
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_FRAMES = 1024;
const UUID = /^[a-f0-9-]{36}$/;
const other = role => role === 'host' ? 'guest' : 'host';

function discard(candidate) {
  if (!candidate) return;
  candidate.abort.abort();
  const { pc, link, ping } = candidate;
  pc.onconnectionstatechange = pc.ondatachannel = null;
  for (const channel of [link, ping]) {
    if (!channel) continue;
    channel.onopen = channel.onmessage = channel.onerror = channel.onclose = null;
    try { channel.close(); } catch {}
  }
  try { pc.close(); } catch {}
}

export class SeatRecovery {
  #secret;
  constructor(owner, { mode, signaling, isCurrent, onChange }) {
    this.owner = owner;
    this.mode = mode;
    this.signaling = signaling;
    this.isCurrent = isCurrent;
    this.onChange = onChange;
    this.active = null;
    this.enabled = false;
    this.number = this.tx = this.rx = this.sent = this.floor = this.bytes = 0;
    this.queue = [];
    if (owner.role === 'host') this.#secret = crypto.randomUUID() + crypto.randomUUID();
  }

  // Only the original ordered data channel carries the key, never the room number or the invite.
  hello() {
    return { seatVersion: VERSION, seatMode: this.mode, seatKey: this.#secret };
  }
  acceptHello(data) {
    if (data.seatVersion !== VERSION || data.seatMode !== this.mode) return;
    if (this.owner.role === 'guest') this.#secret = data.seatKey;
    this.enabled = typeof this.#secret === 'string' && /^[a-f0-9-]{72}$/.test(this.#secret);
  }

  arm(proof, lease) {
    if (!this.enabled) return;
    this.lease = lease;
    this.binding = JSON.stringify([this.owner.sessionId, lease.partySessionId, lease.roundId, lease.operationId,
      proof.hostClientId, proof.hostDocumentGeneration, proof.guestDocumentGeneration]);
  }
  eligible() {
    return !!this.lease && !this.owner.stopped && this.owner.ready &&
      this.owner._scope?.roundId === this.lease.roundId && this.isCurrent(this.lease);
  }

  // The ordered link multiplexes game and control messages. A single receipt preserves their order.
  trim(through) {
    while (this.queue.length && this.queue[0].seq <= through) {
      const item = this.queue.shift();
      this.bytes -= item.size;
      this.floor = item.seq;
    }
  }
  record(raw, size) {
    this.queue.push({ raw, size, seq: ++this.tx });
    this.bytes += size;
    while (this.bytes > MAX_BYTES || this.queue.length > MAX_FRAMES) {
      if (this.active) {
        this.owner.stopTransport('断线期间积压的对局消息过多，无法安全恢复原座位');
        throw Error('断线期间对局消息超过恢复上限');
      }
      // If this frame was actually delivered, the peer can still prove that at the next handshake.
      this.trim(this.queue[0].seq);
    }
    if (!this.active) this.sent = this.tx;
  }
  receive(frame) {
    if (!this.enabled) return false;
    if (frame.kind === 'seat-leave') {
      this.owner.stopTransport(PEER_LEFT);
      return true;
    }
    if (frame.kind === 'seat-ack') {
      if (frame.seq <= this.sent) this.trim(frame.seq);
      return true;
    }
    if (frame.resumeSeq === undefined) return false;
    if (!Number.isSafeInteger(frame.resumeSeq) || frame.resumeSeq < 1 ||
        !['game','control'].includes(frame.kind) || frame.resumeSeq > this.rx + 1) {
      this.owner.stopTransport('对局消息不连续，无法安全恢复原座位');
      return true;
    }
    const duplicate = frame.resumeSeq <= this.rx;
    this.rx = frame.resumeSeq > this.rx ? frame.resumeSeq : this.rx;
    try { this.owner.link.send(JSON.stringify({ ...this.owner._base('seat-ack'), seq: this.rx })); } catch {}
    return duplicate;
  }

  view() {
    const a = this.active;
    return this.current(a) ? { mode: a.mode, role: this.owner.role, until: a.until, recoveryId: a.id, code: a.code } : null;
  }
  current(a, c) {
    return !!a && this.active === a && (!c || c === a.candidate) && Date.now() < a.until && this.eligible();
  }
  useCodes(recoveryId) {
    const previous = this.active;
    if (!this.current(previous) || previous.id !== recoveryId || previous.mode !== 'room') throw Error('原座位恢复请求已失效');
    // Retire the old signalling generation before issuing a fresh offer. Keep the original deadline.
    this.cancel();
    this.begin(previous.until);
  }
  begin(manualUntil) {
    if (this.active) return true;
    if (!this.eligible()) return false;
    const auto = !manualUntil && this.mode === 'room', until = manualUntil || Date.now() + (auto ? 90000 : 180000);
    const a = this.active = { id: crypto.randomUUID(), mode: auto ? 'room' : 'invite', until, code: '',
      abort: new AbortController(), candidate: null, nextAttempt: 0 };
    if (!manualUntil) this.owner._closeChannels();
    a.timer = setTimeout(() => {
      if (this.active === a) this.owner.stopTransport('原座位恢复超时，连接已结束');
    }, manualUntil ? Math.max(0, until - Date.now()) : auto ? 90000 : 180000);
    this.onChange(auto ? '连接中断，正在为原座位重连' : '连接中断，请在联机助手交换座位恢复码');
    a.tick = setInterval(() => this.tick(a), 2500);
    if (auto) this.tick(a);
    else if (this.owner.role === 'host') {
      this.offer(a);
    }
    return true;
  }

  tick(a) {
    if (this.active !== a) return;
    if (!this.current(a)) { this.owner.stopTransport('原对局已结束或座位恢复超时'); return; }
    if (a.mode !== 'room') return;
    const role = this.owner.role, api = this.signaling;
    if (!a.session && !a.connecting) {
      a.connecting = true;
      const topic = api.roomTopic(this.#secret, 'seat/' + other(role));
      api.openRoomSession(this.#secret, role, [topic], (name, data) => {
        if (name === topic) this.accept(a, data).catch(() => {});
      }, a.abort.signal).then(session => {
        if (!this.current(a)) { session.end(); return; }
        a.session = session;
        session.onReady = () => { if (this.current(a) && session === a.session) this.publish(a); };
        this.publish(a);
      }).catch(() => {}).finally(() => { a.connecting = false; });
    }
    if (role === 'host' && Date.now() >= a.nextAttempt && a.until - Date.now() > 12000) this.offer(a);
    else this.publish(a);
  }

  publish(a) {
    const c = a.candidate;
    if (!this.current(a, c) || !c?.packet || !a.session) return;
    const topic = this.signaling.roomTopic(this.#secret, 'seat/' + this.owner.role);
    a.session.publish(topic, c.packet, false, c.abort.signal).catch(() => {
      if (this.current(a, c)) { a.session?.end(); a.session = null; }
    });
  }
  async submit(recoveryId, code) {
    const a = this.active;
    if (a?.mode !== 'invite' || a.id !== recoveryId || !this.current(a)) throw Error('原座位恢复请求已失效');
    let data;
    try { data = await this.signaling.decodeResume(this.#secret, code); } catch {}
    if (!await this.accept(a, data)) throw Error('恢复码无效、已使用或不属于该玩家的本次对局');
  }
  async accept(a, data) {
    if (!this.current(a) || data?.binding !== this.binding || data.role !== other(this.owner.role) ||
        typeof data.id !== 'string' || !UUID.test(data.id) || !Number.isSafeInteger(data.n) ||
        data.sdp?.type !== (data.role === 'host' ? 'offer' : 'answer') ||
        typeof data.sdp.sdp !== 'string' || !data.sdp.sdp || data.sdp.sdp.length > 65536 ||
        !Array.isArray(data.hosts) || data.hosts.length > 128) return false;
    if (this.owner.role === 'guest') {
      if (data.n <= this.number) return false;
      this.number = data.n;
      const c = this.create(a, data.id);
      await this.remote(a, c, data);
      if (this.current(a, c)) await this.local(a, c, await c.pc.createAnswer());
    } else {
      const c = a.candidate;
      if (!c || data.n !== this.number || data.id !== c.id || c.answering) return false;
      // A delayed answer near the retry boundary still needs time for ICE and both receipts.
      a.nextAttempt = Math.max(a.nextAttempt, Date.now() + 10000);
      c.answering = true;
      try { await this.remote(a, c, data); }
      catch (error) { c.answering = false; throw error; }
    }
    return true;
  }

  async offer(a) {
    a.nextAttempt = Date.now() + 30000;
    try {
      this.number++;
      const c = this.create(a, crypto.randomUUID());
      await this.local(a, c, await c.pc.createOffer());
    } catch {
      if (this.current(a) && a.mode === 'invite') this.owner.stopTransport('未能生成原座位恢复码');
    }
  }
  async remote(a, c, data) {
    await c.pc.setRemoteDescription(data.sdp);
    if (!this.current(a, c)) return;
    this.owner._counts.remoteDescriptions++;
    this.owner._rtc.addInjected?.(c.pc, data.hosts);
  }
  async local(a, c, description) {
    if (!this.current(a, c)) return;
    await c.pc.setLocalDescription(description);
    if (!this.current(a, c)) return;
    this.owner._counts.localDescriptions++;
    await this.owner._rtc.waitGather(c.pc, c.abort.signal);
    if (!this.current(a, c)) return;
    const { type, sdp } = c.pc.localDescription;
    c.packet = { role: this.owner.role, binding: this.binding, id: c.id, n: this.number,
      sdp: { type, sdp }, hosts: this.owner._rtc.directHosts?.(c.pc) || [] };
    if (a.mode === 'room') this.publish(a);
    else {
      const code = await this.signaling.encodeResume(this.#secret, c.packet);
      if (!this.current(a, c)) return;
      a.code = code;
      this.onChange();
    }
  }
  create(a, id) {
    discard(a.candidate);
    a.code = '';
    const pc = this.owner._newPc(), host = this.owner.role === 'host';
    const c = a.candidate = { id, pc, abort: new AbortController(), sent: false, confirmed: false };
    this.owner._counts.negotiations++;
    this.owner._counts.reconnectAttempts++;
    const reject = () => {
      if (!this.current(a, c)) return;
      a.candidate = null;
      discard(c);
      if (a.mode === 'invite') this.owner.stopTransport('未能建立原座位连接，请检查网络');
      else if (host) a.nextAttempt = Math.min(a.nextAttempt, Date.now() + 3000);
    };
    const adopt = channel => {
      const name = channel.label === 'nnk-link' ? 'link' : channel.label === 'nnk-ping' ? 'ping' : '';
      if (!this.current(a, c) || !name || c[name] || channel.ordered === false) { channel.close(); return; }
      c[name] = channel;
      channel.onclose = channel.onerror = reject;
      channel.onopen = () => this.sync(a, c);
      if (name === 'link') channel.onmessage = event => this.sync(a, c, event.data);
      if (channel.readyState === 'open') channel.onopen();
    };
    pc.onconnectionstatechange = () => { if (['failed','closed'].includes(pc.connectionState)) reject(); };
    pc.ondatachannel = event => host ? event.channel.close() : adopt(event.channel);
    if (host) for (const label of ['nnk-link','nnk-ping']) {
      adopt(pc.createDataChannel(label, { ordered: true }));
      this.owner._counts.dcConstructions++;
    }
    return c;
  }

  // Exchange receipts on the replacement link itself before delivering any game traffic.
  sync(a, c, raw) {
    if (!this.current(a, c)) return;
    const owner = this.owner;
    const send = kind => c.link.send(JSON.stringify({ kind, id: c.id, binding: this.binding, role: owner.role, rx: this.rx }));
    try {
      if (raw !== undefined) {
        if (typeof raw !== 'string' || raw.length > 8192) throw Error();
        const frame = JSON.parse(raw);
        if (frame.id !== c.id || frame.binding !== this.binding || frame.role !== other(owner.role) ||
            !Number.isSafeInteger(frame.rx) || frame.rx < this.floor || frame.rx > this.sent) throw Error();
        if (frame.kind === 'sync' && c.receipt === undefined) c.receipt = frame.rx;
        else if (frame.kind === 'commit' && c.receipt === frame.rx && c.sent) c.confirmed = true;
        else throw Error();
      }
      if (c.link?.readyState !== 'open' || c.ping?.readyState !== 'open') return;
      if (!c.sent) {
        a.nextAttempt = Math.max(a.nextAttempt, Date.now() + 10000);
        c.sent = true;
        send('sync');
      }
      if (c.receipt === undefined) return;
      if (!c.committing) { c.committing = true; send('commit'); }
      if (!c.confirmed || !this.current(a, c)) return;
      this.trim(c.receipt);
      this.cancel(true);
      owner._replaceChannels(c);
      for (const item of this.queue) {
        this.sent = item.seq;
        c.link.send(item.raw);
      }
      this.onChange('原座位连接已恢复，可以继续对局');
    } catch {
      owner.stopTransport('无法核对原座位或补齐对局消息，已停止恢复');
    }
  }
  cancel(keep = false) {
    const a = this.active;
    this.active = null;
    if (!a) return;
    clearTimeout(a.timer);
    clearInterval(a.tick);
    a.abort.abort();
    a.session?.end();
    if (!keep) discard(a.candidate);
  }
  retire() {
    this.lease = this.binding = null;
    this.trim(this.tx);
    if (this.active) this.owner.stopTransport('原对局已结束，停止恢复座位');
  }
  dispose() {
    if (this.enabled && !this.active && this.owner.link?.readyState === 'open') {
      try { this.owner.link.send(JSON.stringify({ ...this.owner._base('seat-leave'), seq: 1 })); } catch {}
    }
    this.cancel();
    this.#secret = null;
    this.retire();
  }
}
