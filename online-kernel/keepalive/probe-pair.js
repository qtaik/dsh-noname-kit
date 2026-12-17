import {directConfig} from './network-probe.js';

// A second, IPv6-only exchange cannot silently succeed over an IPv4 candidate.
export function v6Description(sdp) {
  return sdp.split(/\r?\n/).filter(line => !/^a=candidate:/i.test(line) ||
    /^a=candidate:\S+ \d+ udp \d+ [23][0-9a-f]{3}:[0-9a-f:]+ \d+ typ host\b/i.test(line)).join('\r\n');
}

// A pair owns its own short-lived PCs. The lower id measures three round trips and
// publishes only the median and observed route. No room transport or file channel is created.
export function probePair(nnk, {initiator, bothV6, send, complete}) {
  const {rtc} = nnk.modules;
  let current, finished = false, last = 0, primary;
  function retire() {
    const a = current;
    if (!a) return;
    current = null;
    clearTimeout(a.timer);
    clearTimeout(a.next);
    a.abort.abort();
    a.pc?.close();
  }
  function finish(a, result) {
    if (a !== current) return;
    retire();
    if (!initiator) return;
    if (a.round === 1 && (!result || (bothV6 && result.route !== 'ipv6'))) {
      primary = result;
      start(2);
      return;
    }
    finished = true;
    const best = primary || result;
    complete({ms:best?.ms ?? null, route:best?.route || '',
      v6:result?.route === 'ipv6' ? 'ok' : bothV6 ? 'unconfirmed' : ''});
  }
  function channel(a, dc) {
    if (a !== current || dc.label !== 'nnk-check' || a.channel) { dc.close(); return; }
    a.channel = dc;
    const samples = [];
    let sent, expected;
    function ping() {
      if (current !== a || dc.readyState !== 'open') return;
      expected = String(samples.length);
      sent = performance.now();
      try { dc.send('p' + expected); } catch { finish(a); }
    }
    dc.onopen = () => {
      if (current !== a) return;
      a.message = null;
      if (initiator) ping();
    };
    dc.onclose = () => finish(a);
    dc.onmessage = async ({data}) => {
      if (current !== a || typeof data !== 'string' || data.length !== 2) return;
      if (!initiator) {
        if (/^p[012]$/.test(data) && dc.readyState === 'open' && dc.bufferedAmount < 4096) {
          try { dc.send('r' + data[1]); } catch { finish(a); }
        }
        return;
      }
      if (data !== 'r' + expected) return;
      expected = null;
      samples.push(Math.round(performance.now() - sent));
      if (samples.length < 3) { a.next = setTimeout(ping, 120); return; }
      let path;
      try { path = rtc.selectedPath(await a.pc.getStats()); } catch {}
      if (path?.kind === 'relay' || a.v6 && path?.route !== 'ipv6') { finish(a); return; }
      finish(a, {ms:samples.sort((x,y) => x-y)[1], route:path?.route || 'direct'});
    };
  }
  async function remote(a, msg) {
    a.received = true;
    await a.pc.setRemoteDescription({type:initiator ? 'answer' : 'offer', sdp:a.v6 ? v6Description(msg.sdp) : msg.sdp});
    if (a !== current) return;
    rtc.addInjected(a.pc, msg.hosts.filter(ip => !a.v6 || typeof ip === 'string' && ip.startsWith('[')));
  }
  async function start(round, offer) {
    retire();
    last = round;
    // A failed first handshake gets a full ICE retry. Only narrow the second attempt
    // to IPv6 when another path already works and both peers advertised a global address.
    const v6 = round === 2 && bothV6 && (initiator ? !!primary : offer.v6Only === true);
    const a = current = {round, abort:new AbortController(), v6};
    try {
      const pc = a.pc = new RTCPeerConnection(a.v6 ? {iceServers:[]} : directConfig(nnk));
      a.timer = setTimeout(() => finish(a), a.v6 ? 14000 : 28000);
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') finish(a); };
      if (initiator) channel(a, pc.createDataChannel('nnk-check'));
      else {
        pc.ondatachannel = ({channel:dc}) => channel(a, dc);
        await remote(a, offer);
      }
      if (a !== current) return;
      const local = await (initiator ? pc.createOffer() : pc.createAnswer());
      if (a !== current) return;
      await pc.setLocalDescription(local);
      await rtc.waitGather(pc, a.abort.signal);
      if (a !== current) return;
      const sdp = pc.localDescription.sdp;
      a.message = {round, v6Only:a.v6, sdp:a.v6 ? v6Description(sdp) : sdp,
        hosts:rtc.directHosts(pc).filter(ip => !a.v6 || ip.startsWith('['))};
      send(a.message);
    } catch { finish(a); }
  }
  if (initiator) start(1);
  return {
    receive(msg) {
      if (finished || ![1,2].includes(msg.round) || typeof msg.sdp !== 'string' ||
          msg.sdp.length > 32768 || !Array.isArray(msg.hosts) || msg.hosts.length > 12) return;
      if (!initiator) {
        if (msg.round > last) start(msg.round, msg);
        return;
      }
      const a = current;
      if (a?.round === msg.round && a.message && !a.received) remote(a, msg).catch(() => finish(a));
    },
    tick() {
      const a = current;
      if (a?.message && (!initiator || !a.received)) send(a.message);
    },
    stop() { finished = true; retire(); }
  };
}
