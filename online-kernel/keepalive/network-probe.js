// The diagnostic socket is independent of ICE. Its public mapping must never be offered to a peer.
const COOKIE = 0x2112a442;
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export function bindingResult(bytes, request) {
  if (bytes.length < 20 || bytes.length > 4096) return null;
  const data = view(bytes);
  if (data.getUint16(0) !== 0x101 || data.getUint16(2) + 20 !== bytes.length ||
      data.getUint32(4) !== COOKIE || request.subarray(8).some((b, i) => bytes[8 + i] !== b)) return null;
  let mapped = null;
  for (let offset = 20; offset < bytes.length;) {
    if (offset + 4 > bytes.length) return null;
    const type = data.getUint16(offset), length = data.getUint16(offset + 2);
    const at = offset + 4;
    offset = at + ((length + 3) & ~3);
    if (offset > bytes.length) return null;
    if ((type !== 0x20 && type !== 1) || length !== 8 || bytes[at + 1] !== 1) continue;
    const mask = type === 0x20 ? COOKIE : 0;
    const port = data.getUint16(at + 2) ^ (mask >>> 16), ip = (data.getUint32(at + 4) ^ mask) >>> 0;
    if (port && ip && (!mapped || mask)) mapped = ip + ':' + port;
  }
  return mapped;
}

// Only the user's own STUN configuration is consulted. Two different destinations on one socket
// can show a change of mapping but do not establish a NAT type or inbound filtering policy.
export function probeMapping(servers, signal, {dgram, dns}, timeout = 5000) {
  return new Promise(resolve => {
    let pending = 0;
    const socket = dgram.createSocket('udp4'), targets = new Map(), replies = new Set();
    let closed = false;
    const timer = setTimeout(finish, timeout), retry = setTimeout(send, Math.floor(timeout / 2));
    function finish() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      clearTimeout(retry);
      signal.removeEventListener('abort', finish);
      try { socket.close(); } catch {}
      const count = Array.from(targets.values()).filter(t => t.replied).length;
      resolve({udp: count > 0, responses: count, mapping: count < 2 ? 'unknown' : replies.size === 1 ? 'stable' : 'changed'});
    }
    function send() {
      for (const [address, target] of targets) {
        if (target.replied || closed) continue;
        try { socket.send(target.bytes, target.port, address, () => {}); } catch {}
      }
    }
    if (signal.aborted) return finish();
    signal.addEventListener('abort', finish, {once:true});
    socket.on('error', finish);
    socket.on('message', (bytes, source) => {
      const target = targets.get(source.address);
      if (!target || target.replied || target.port !== source.port) return;
      const mapping = bindingResult(bytes, target.bytes);
      if (!mapping) return;
      target.replied = true;
      replies.add(mapping);
      if (!pending && Array.from(targets.values()).every(t => t.replied)) finish();
    });
    const hosts = servers.slice(0, 4).map(url => /^stun:([a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(url))
      .filter(match => match && (!match[2] || (+match[2] > 0 && +match[2] <= 65535))).slice(0, 2);
    if (!hosts.length) return finish();
    socket.bind(0, '0.0.0.0', () => {
      // A slow resolver for one host must not suppress the other observation.
      pending = hosts.length;
      for (const [, hostname, port = '3478'] of hosts) {
        Promise.resolve().then(() => dns.lookup(hostname, {family:4})).then(({address}) => {
          if (closed || targets.has(address)) return;
          const bytes = new Uint8Array(20);
          view(bytes).setUint16(0, 1);
          view(bytes).setUint32(4, COOKIE);
          crypto.getRandomValues(bytes.subarray(8));
          targets.set(address, {port:+port, bytes, replied:false});
          socket.send(bytes, +port, address, () => {});
        }).catch(() => {}).finally(() => {
          pending--;
          if (!pending && Array.from(targets.values()).every(t => t.replied)) finish();
        });
      }
    });
  });
}

export function directConfig(nnk) {
  const list = nnk.modules.config.get('stunServers');
  const urls = Array.isArray(list) ? list.filter(s => typeof s === 'string' && /^stun:/i.test(s)).slice(0, 4) : [];
  return {iceServers:urls.map(urls => ({urls}))};
}

export async function localProbe(nnk, signal) {
  const {rtc} = nnk.modules, addresses = rtc.virtualIps(true);
  const result = {udp:false, mapping:'unknown', v6:addresses.some(ip => ip.startsWith('[')),
    adapters:addresses.filter(ip => !ip.startsWith('[')).length};
  const config = directConfig(nnk);
  if (!config.iceServers.length || signal.aborted) return result;
  if (typeof require === 'function') {
    try {
      const node = {dgram:require('node:dgram'), dns:require('node:dns').promises};
      return {...result, ...await probeMapping(config.iceServers.map(s => s.urls), signal, node)};
    } catch { /* Some game windows expose WebRTC only. */ }
  }
  if (signal.aborted) return result;
  const pc = new RTCPeerConnection(config);
  const close = () => pc.close();
  signal.addEventListener('abort', close, {once:true});
  try {
    pc.createDataChannel('check');
    await pc.setLocalDescription(await pc.createOffer());
    await rtc.waitGather(pc, signal);
    const sdp = pc.localDescription.sdp;
    result.udp = /candidate:\S+ \d+ udp \d+ \S+ \d+ typ srflx\b/i.test(sdp);
    result.v6 ||= /candidate:\S+ \d+ udp \d+ [23][0-9a-f]{3}:[0-9a-f:]+ \d+ typ (host|srflx)\b/i.test(sdp);
    return result;
  } finally {
    signal.removeEventListener('abort', close);
    close();
  }
}
