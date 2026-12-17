// Incremental candidates use the existing encrypted room topics. The original
// offer text stays immutable because it identifies the data-channel session.
export const ICE_VERSION = 'nnk-ice/1';
export const validIceKey = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
export const newIceKey = () => crypto.randomUUID().replaceAll('-', '');
export const supportsTrickle = pc => typeof pc?.addIceCandidate === 'function' &&
  typeof pc?.addEventListener === 'function' && typeof pc?.removeEventListener === 'function';

const MAX_LINES = 48;
function candidates(sdp) {
  return String(sdp || '').split(/\r?\n/).filter(line => line.startsWith('a=candidate:')).map(line => line.slice(2));
}
function candidate(line) {
  return typeof line === 'string' && line.length <= 512 && !/[\r\n\0]/.test(line) &&
    /^candidate:\S+ 1 (?:udp|tcp) \d+ \S+ \d{1,5} typ (?:host|srflx|relay|prflx)(?: |$)/i.test(line);
}

// A cumulative snapshot repairs lost or reordered MQTT messages. Limit both
// the candidate count and pending native insertions per connection.
export function roomIce(rtc, pc, key, signal, send) {
  let live = true, active = false, remote = false, waiting, flushTimer, last = '', sends = 0;
  let serial = Promise.resolve();
  const inserted = new Set(), injected = new Set(), timers = [];
  const pending = () => live && !signal.aborted && pc.connectionState !== 'closed';
  function publish(force = false) {
    if (!active || !pending() || sends >= 24) return;
    const lines = candidates(pc.localDescription?.sdp).filter(candidate).slice(0, MAX_LINES);
    const hosts = rtc.directHosts?.(pc, false) || [];
    if (!lines.length && !hosts.length) return;
    const fingerprint = JSON.stringify([lines,hosts]);
    if (!force && last === fingerprint) return;
    last = fingerprint;
    sends++;
    Promise.resolve().then(() => pending() && send({kind:'ice', iceKey:key, lines, hosts})).catch(() => {});
  }
  function changed() {
    if (pending() && active && !flushTimer) flushTimer = setTimeout(() => {
      flushTimer = null;
      publish();
    }, 45);
  }
  function stop() {
    if (!live) return;
    live = false;
    waiting = null;
    clearTimeout(flushTimer);
    timers.forEach(clearTimeout);
    pc.removeEventListener('icecandidate', changed);
    pc.removeEventListener('icegatheringstatechange', changed);
    signal.removeEventListener('abort', stop);
  }
  signal.addEventListener('abort', stop, {once:true});
  pc.addEventListener('icecandidate', changed);
  pc.addEventListener('icegatheringstatechange', changed);
  function receive(msg) {
    if (!pending() || msg?.kind !== 'ice' || msg.iceKey !== key ||
        !Array.isArray(msg.lines) || msg.lines.length > MAX_LINES || !msg.lines.every(candidate) ||
        !Array.isArray(msg.hosts) || msg.hosts.length > 12 ||
        !msg.hosts.every(ip => typeof ip === 'string' && ip.length <= 64)) return;
    if (!remote) {
      if (!waiting || waiting.lines.length <= msg.lines.length) waiting = msg;
      return;
    }
    const sdp = pc.remoteDescription?.sdp || '';
    const mid = /^a=mid:(\S+)/m.exec(sdp)?.[1] || '0';
    const ufrag = /^a=ice-ufrag:(\S+)/m.exec(sdp)?.[1];
    for (const line of msg.lines) {
      if (inserted.has(line) || inserted.size >= MAX_LINES) continue;
      const port = Number(line.split(' ')[5]);
      if (!port || port > 65535) continue;
      const remoteUfrag = /(?:^| )ufrag (\S+)/.exec(line)?.[1];
      if (ufrag && remoteUfrag && remoteUfrag !== ufrag) continue;
      inserted.add(line);
      serial = serial.then(() => pending() && pc.addIceCandidate({
        candidate:line, sdpMid:mid, sdpMLineIndex:0
      })).catch(() => {});
    }
    const extras = [];
    for (const ip of msg.hosts) {
      if (injected.size >= 12 || injected.has(ip)) continue;
      injected.add(ip);
      extras.push(ip);
    }
    if (extras.length) rtc.addInjected?.(pc, extras);
  }
  return {
    receive, stop,
    remoteReady(hosts = []) {
      if (!pending() || remote) return;
      remote = true;
      for (const line of candidates(pc.remoteDescription?.sdp)) inserted.add(line);
      if (Array.isArray(hosts)) for (const ip of hosts.slice(0,12)) injected.add(ip);
      if (waiting) { const batch = waiting; waiting = null; receive(batch); }
    },
    start() {
      if (!pending() || active) return;
      active = true;
      publish();
      for (const ms of [450, 1800, 4600]) timers.push(setTimeout(() => publish(true), ms));
    },
    resend() { publish(true); }
  };
}

// The joiner owns the retry. A changed mapping is only a hint about timing,
// never a reason to reject a player or suppress IPv4 candidates.
export function retryDelay(rtc, pc) {
  const servers = pc.getConfiguration?.().iceServers || [];
  if (servers.some(s => [].concat(s.urls).some(u => /^turns?:/i.test(u)))) return 26000;
  const bySocket = new Map();
  for (const line of candidates(pc.localDescription?.sdp)) {
    const m = /^candidate:\S+ 1 udp \d+ (\S+) (\d+) typ srflx raddr (\S+) rport (\d+)/i.exec(line);
    if (!m || m[3] === '0.0.0.0' || m[3] === '::' || +m[4] === 0) continue;
    const origin = m[3] + '/' + m[4], mapping = m[1] + '/' + m[2];
    if (bySocket.has(origin) && bySocket.get(origin) !== mapping) return 12000;
    bySocket.set(origin,mapping);
  }
  return rtc.mappingHint?.() === 'changed' ? 12000 : 18000;
}
