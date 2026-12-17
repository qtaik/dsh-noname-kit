import {localProbe} from './network-probe.js';
import {probePair} from './probe-pair.js';

const OWNER = '000000000000', LIMIT = 8, LIFETIME = 180000, HEARTBEAT = 2500;
const validId = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id);
const randomHex = size => Array.from(crypto.getRandomValues(new Uint8Array(size)), n => n.toString(16).padStart(2, '0')).join('');
const clean = name => typeof name === 'string' ? name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 24) : '';

export function networkCheckRequest(input) {
  const fields = {local:[], stop:[], create:['name'], join:['name','code']};
  if (!input || typeof input.kind !== 'string' || !Object.hasOwn(fields, input.kind) ||
      Object.keys(input).some(k => k !== 'kind' && !fields[input.kind].includes(k))) throw Error('网络检测参数无效');
  const {kind} = input;
  if (kind === 'local' || kind === 'stop') return {kind};
  const name = clean(input.name);
  if (!name) throw Error('请填写测速昵称');
  if (kind === 'create') return {kind, name};
  if (typeof input.code !== 'string' || !/^NNKT1\.[a-f0-9]{32}$/.test(input.code.trim())) throw Error('请粘贴完整的组队测速码');
  return {kind, name, code:input.code.trim()};
}

function memberView(row) {
  if (!validId(row?.id) || !clean(row.name)) return null;
  const results = [];
  if (Array.isArray(row.results)) for (const link of row.results.slice(0, LIMIT - 1)) {
    if (!validId(link?.id) || link.id <= row.id || results.some(r => r.id === link.id)) continue;
    if (link.ms !== null && (!Number.isInteger(link.ms) || link.ms < 0 || link.ms > 30000)) continue;
    results.push({id:link.id, ms:link.ms, route:['ipv6','adapter','direct'].includes(link.route) ? link.route : '',
      v6:['ok','unconfirmed'].includes(link.v6) ? link.v6 : ''});
  }
  return {id:row.id, name:clean(row.name), v6:row.v6 === true, results};
}

// One measured ping/pong establishes both directions. Only the designated initiator reports a pair.
export function hostRanking(members, self) {
  const link = (a, b) => a.id < b.id ? a.results.find(r => r.id === b.id) : b.results.find(r => r.id === a.id);
  const mine = members.find(m => m.id === self);
  const players = members.map(m => {
    const pairs = members.filter(n => n !== m).map(n => link(m,n));
    const times = pairs.filter(r => r && r.ms !== null).map(r => r.ms);
    const waiting = pairs.filter(r => !r).length;
    return {id:m.id, name:m.name, me:m === mine, connected:times.length, waiting,
      failed:pairs.length - waiting - times.length, worst:times.length ? Math.max(...times) : null,
      total:times.reduce((a,b) => a+b,0), link:mine && mine !== m ? link(m,mine) : undefined};
  });
  const pending = players.some(p => p.waiting);
  const eligible = players.filter(p => !p.failed && !p.waiting);
  eligible.sort((a,b) => a.worst - b.worst || a.total - b.total || (a.id < b.id ? -1 : 1));
  const reason = players.length < 2 ? 'alone' : pending ? 'pending' : !eligible.length ? 'unreachable' :
    players.length === 2 ? 'either' : 'ready';
  return {players, reason, recommend:reason === 'ready' ? eligible[0].id : null};
}

function groupCheck(nnk, args, signal, fail) {
  const {rtc, signaling} = nnk.modules, leader = args.kind === 'create';
  const code = args.code || 'NNKT1.' + randomHex(16), id = leader ? OWNER : randomHex(6);
  const self = {id, name:args.name, v6:rtc.virtualIps(true).some(ip => ip.startsWith('[')), results:[]};
  const topic = leaf => signaling.roomTopic(code, 'check/' + leaf);
  const roster = topic('roster'), inbox = topic(id), pairs = new Map(), seen = new Map();
  let members = [self], session, timer, sequence = 0, latest = 0, lost = 0, lastRoster = 0;
  const started = Date.now();
  function publish(to, data) {
    if (!signal.aborted && session) session.publish(to, data, false, signal).catch(() => {});
  }
  function announce() {
    if (leader) publish(roster, {kind:'roster', seq:++sequence, members, lost});
    else publish(topic(OWNER), {kind:'hello', seq:++sequence, member:self});
  }
  function align() {
    for (const [other, pair] of pairs) if (!members.some(m => m.id === other)) {
      pair.stop();
      pairs.delete(other);
      self.results = self.results.filter(r => r.id !== other);
    }
    for (const m of members) {
      if (m.id === id || pairs.has(m.id)) continue;
      const pair = probePair(nnk, {
        initiator:id < m.id, bothV6:self.v6 && m.v6,
        send:packet => publish(topic(m.id), {kind:'pair', from:id, to:m.id, ...packet}),
        complete:result => {
          if (signal.aborted) return;
          self.results.push({id:m.id, ...result});
          announce();
        }
      });
      pairs.set(m.id, pair);
    }
  }
  function receive(address, msg, packet) {
    if (!session || signal.aborted || packet?.retained || !msg) return;
    if (address === inbox && msg.kind === 'pair' && msg.to === id && validId(msg.from)) {
      pairs.get(msg.from)?.receive(msg);
      return;
    }
    if (!Number.isSafeInteger(msg.seq) || msg.seq <= 0) return;
    if (leader && address === inbox && msg.kind === 'hello') {
      const item = memberView(msg.member);
      if (!item || item.id === OWNER || (seen.get(item.id)?.seq || 0) >= msg.seq) return;
      const at = members.findIndex(m => m.id === item.id);
      if (at === -1 && members.length >= LIMIT) {
        publish(topic(item.id), {kind:'full', seq:msg.seq});
        return;
      }
      seen.set(item.id, {seq:msg.seq, at:Date.now()});
      if (at === -1) {
        members.push(item);
        announce();
        align();
      } else members[at] = item;
    } else if (!leader && address === inbox && msg.kind === 'full' && !lastRoster) {
      fail('测速组已满，最多 8 人');
    } else if (!leader && address === roster && msg.kind === 'roster' && msg.seq > latest) {
      if (!Array.isArray(msg.members) || msg.members.length > LIMIT) return;
      const rows = msg.members.map(memberView);
      if (rows.some(m => !m) || rows[0]?.id !== OWNER || new Set(rows.map(m => m.id)).size !== rows.length) return;
      if (!rows.some(m => m.id === id)) {
        if (lastRoster) fail('已离开测速组，请重新加入');
        return;
      }
      latest = msg.seq;
      lastRoster = Date.now();
      lost = Number.isInteger(msg.lost) && msg.lost > 0 ? msg.lost : 0;
      // Guests display the same complete roster as the leader, including the leader's
      // acknowledgement of their own results. Private samples stay in self until then.
      members = rows;
      align();
    }
  }
  function tick() {
    if (signal.aborted) return;
    if (leader) {
      for (const [key, entry] of seen) if (Date.now() - entry.at > 16000) {
        seen.delete(key);
        members = members.filter(m => m.id !== key);
        lost++;
      }
      align();
    } else if (Date.now() - (lastRoster || started) > 20000) {
      fail(lastRoster ? '发起人已结束测速或信令中断' : '未收到测速组回应，请核对测速码和信令设置');
      return;
    }
    announce();
    for (const pair of pairs.values()) pair.tick();
  }
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    for (const pair of pairs.values()) pair.stop();
    pairs.clear();
    session?.end();
  }, {once:true});
  signaling.openRoomSession(code, 'check', leader ? [inbox] : [inbox, roster], receive, signal).then(s => {
    if (signal.aborted) { s.end(); return; }
    session = s;
    s.onReady = tick;
    timer = setInterval(tick, HEARTBEAT);
    tick();
  }).catch(() => fail('测速信令连接失败，请检查信令设置或稍后再试'));
  return () => {
    const result = hostRanking(members, id);
    const stale = leader ? Array.from(seen.values()).some(v => Date.now() - v.at > 9000) : Date.now() - lastRoster > 9000;
    const paths = session?.status?.();
    if (!session || !leader && !lastRoster) result.reason = 'connecting';
    else if (stale || paths && !Object.values(paths).includes('online')) result.reason = 'delayed';
    else if (lost) result.reason = 'lost';
    if (result.reason !== 'ready') result.recommend = null;
    return {...result, leader, code:leader ? code : '', remaining:Math.max(0, Math.ceil((started + LIFETIME - Date.now()) / 1000))};
  };
}

export function createNetworkCheck(nnk) {
  let active, local, fault = '';
  function stop() {
    if (active) {
      clearTimeout(active.timer);
      active.controller.abort();
      active = undefined;
    }
    fault = '';
  }
  function apply(request, current = () => true) {
    const args = networkCheckRequest(request);
    if (!current()) throw Error('本次绑定已失效');
    if (args.kind === 'stop') { stop(); return; }
    if (active) throw Error('请先结束正在进行的检测');
    const run = active = {controller:new AbortController(), kind:args.kind};
    const signal = run.controller.signal;
    fault = '';
    function fail(message) {
      if (run !== active) return;
      stop();
      if (current()) fault = message;
    }
    if (args.kind === 'local') {
      local = undefined;
      run.timer = setTimeout(() => fail('检测超时，未确认网络状态'), 12000);
      localProbe(nnk, signal).then(value => {
        if (run !== active) return;
        stop();
        if (current()) local = {...value, at:Date.now()};
      }).catch(() => fail('本机检测不可用，可尝试组队测速'));
    } else {
      run.timer = setTimeout(() => fail('本次组队测速已结束，可重新创建'), LIFETIME);
      try { run.group = groupCheck(nnk, args, signal, fail); }
      catch { fail('当前内核无法建立测速组'); }
    }
  }
  return {apply, stop, view:() => ({active:active?.kind || '', local, fault, group:active?.group?.()})};
}
