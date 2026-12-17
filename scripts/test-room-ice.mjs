#!/usr/bin/env node
import {strict as assert} from 'node:assert';
import {fixture, drain, until, runCases} from './fixtures/keepalive-lifecycle.mjs';
import {roomIce, retryDelay, newIceKey} from '../online-kernel/keepalive/room-ice.js';

const cases = [];
function test(name, run) {
  cases.push([name, async () => {
    const f = fixture();
    Object.assign(f.PC.prototype, {
      addEventListener() {}, removeEventListener() {},
      async addIceCandidate(c) { (this.added ||= []).push(c); }
    });
    try { await run(f); } finally { await f.close(); }
  }]);
}

const hostLine = 'candidate:1 1 udp 100 10.0.0.1 4000 typ host';
const mapped = port => 'candidate:2 1 udp 99 192.0.2.1 '+port+' typ srflx raddr 10.0.0.1 rport 4000';
const sdp = lines => ({sdp:'a=mid:data\r\na=ice-ufrag:test\r\n'+lines.map(l=>'a='+l+'\r\n').join('')});

test('候选先于应答到达时缓冲，过滤旧轮次、错误凭据、重复项和异常批次', async f => {
  const pc = new f.PC(), key = newIceKey(), controller = new AbortController(), extras = [];
  const stream = roomIce({addInjected:(_,hosts)=>extras.push(...hosts)}, pc, key, controller.signal, ()=>{});
  const packet = {kind:'ice', iceKey:key, lines:[hostLine, mapped(4001)], hosts:['26.0.0.1:5555']};
  stream.receive(packet);
  stream.receive({...packet,lines:[hostLine]});
  await drain();
  assert.equal(pc.added, undefined);
  pc.remoteDescription = sdp([hostLine]);
  stream.remoteReady();
  stream.receive(packet);
  stream.receive({...packet, iceKey:newIceKey(), lines:[mapped(4002)]});
  stream.receive({...packet, lines:[mapped(4002)+' ufrag stale']});
  stream.receive({...packet, lines:[mapped(4002)+'\r\na=bad']});
  stream.receive({...packet, lines:Array(49).fill(mapped(4002))});
  await drain();
  assert.deepEqual(extras,packet.hosts);
  assert.deepEqual(pc.added,[{candidate:mapped(4001),sdpMid:'data',sdpMLineIndex:0}]);
  stream.receive({...packet,lines:[mapped(4003)]});
  controller.abort();
  await drain();
  assert.equal(pc.added.length,1);
});

test('增量重发包含早期候选，取消后停止监听和重发', async f => {
  const events = new EventTarget(), controller = new AbortController(), sent = [];
  events.localDescription = sdp([hostLine]);
  const stream = roomIce(f.rtc,events,newIceKey(),controller.signal,m=>sent.push(m));
  stream.start();
  await drain();
  events.localDescription = sdp([hostLine,mapped(4100)]);
  for (let i=0;i<10;i++) events.dispatchEvent(new Event('icecandidate'));
  f.timers.fire(45);
  await drain();
  f.timers.fire(450);
  await drain();
  assert.deepEqual(sent.map(m=>m.lines.length),[1,2,2]);
  assert.deepEqual(sent[1],sent[2]);
  controller.abort();
  events.dispatchEvent(new Event('icecandidate'));
  stream.resend();
  await drain();
  assert.equal(f.timers.timers.size,0);
  assert.equal(sent.length,3);
});

test('相同内网端口出现多个映射才缩短等待，自配中继保留更长时间', async f => {
  const pc = new f.PC();
  pc.localDescription = sdp([mapped(4500), mapped(4501).replace('rport 4000','rport 4001')]);
  assert.equal(retryDelay(f.rtc,pc),18000);
  pc.localDescription = sdp([mapped(4500),mapped(4501)]);
  assert.equal(retryDelay(f.rtc,pc),12000);
  pc.getConfiguration = ()=>({iceServers:[{urls:['turns:example.org:443']}]});
  assert.equal(retryDelay(f.rtc,pc),26000);
});

async function join(f,{oldHost=false,oldGuest=false,stall=false}={}) {
  const host = f.lobby({connector:f.connector({rtc:{...f.rtc,roomIce:!oldHost}})});
  const guest = f.lobby({connector:f.connector({rtc:{...f.rtc,roomIce:!oldGuest}})});
  if(stall) f.plans.push({async setRemoteDescription(desc){this.remoteDescription=desc;}});
  await host.createInternetRoom('identity');
  const task = guest.joinByRoomCode(host.snapshot().roomCode);
  await until(()=>[...f.timers.timers.values()].some(t=>t.ms===40));
  await drain();
  f.timers.fire(40);
  await task;
  await until(()=>f.messages.some(m=>m.message.k==='answer'));
  await drain(32);
  return {host,guest};
}

test('双方支持时增量交换，首次失败使用同一玩家标识，忽略迟到的初始报价', async f => {
  const {host,guest}=await join(f,{stall:true});
  const first=f.messages.find(m=>m.message.guestId);
  assert.ok(first.message.iceKey);
  assert.equal(host.sessions.list().length,0);
  f.timers.fire(18000);
  await until(()=>host.sessions.list().length===1 && guest.sessions.list().length===1);
  const offers=f.messages.filter(m=>m.topic===first.topic&&m.message.sdp);
  assert.equal(offers.length,2);
  assert.equal(offers[1].message.guestId,first.message.guestId);
  assert.equal(offers[1].message.replaces,first.message.iceKey);
  assert.notEqual(offers[1].message.iceKey,first.message.iceKey);
  const publication=[...f.brokerSessions].find(s=>s.role==='host');
  publication.callback(first.topic,first.message);
  f.timers.fire(18000);
  await drain();
  assert.equal(f.pcs.length,4);
  assert.deepEqual(f.pcs.map(pc=>pc.closed),[1,1,0,0]);
  assert.equal(host.pendingOffers.size,0);
  assert.equal(host.sessions.list().length,1);
  assert.equal(guest.sessions.list().length,1);
});

test('取消加入后不再新建连接', async f => {
  const {guest}=await join(f,{stall:true});
  guest.cancelJoin();
  f.timers.fire(18000);
  await drain();
  assert.equal(f.pcs.length,2);
  assert.equal(guest.sessions.list().length,0);
  assert.equal(f.brokerSessions.size,1);
});

for(const legacy of ['oldHost','oldGuest']) test('新旧混连等待完整候选 '+legacy, async f => {
  let gathers=0;
  const gather=f.rtc.waitGather;
  f.rtc.waitGather=async (...args)=>{gathers++;return gather(...args);};
  const {host,guest}=await join(f,{[legacy]:true});
  await until(()=>host.sessions.list().length && guest.sessions.list().length);
  assert.equal(gathers,2);
  assert.ok(!f.messages.some(m=>m.message.iceKey));
});

test('第一轮连接立即失败时可恢复，第二轮失败不再创建第三条通道', async f => {
  const {guest}=await join(f,{stall:true});
  f.plans.push({async setRemoteDescription(desc){this.remoteDescription=desc;}});
  f.pcs[0].fail();
  await until(()=>f.pcs.length===4 && f.pcs[2].remoteDescription);
  await drain();
  assert.equal(f.pcs[0].closed,1);
  assert.equal(f.pcs[1].closed,1);
  f.pcs[2].fail();
  f.timers.fire(18000);
  await drain();
  assert.equal(f.pcs.length,4);
  assert.equal(guest.joinAttempt,null);
  assert.equal(f.events.filter(e=>e.type==='room-ice-retry').length,1);
});

test('连接应答之后才到达的映射变化会提前触发一次重试', async f => {
  const {host,guest}=await join(f,{stall:true});
  f.pcs[0].localDescription=sdp([mapped(4600),mapped(4601)]);
  f.timers.fire(12000);
  await until(()=>host.sessions.list().length && guest.sessions.list().length);
  assert.equal(f.pcs.length,4);
});

test('已打开数据通道或 ICE 已成功时不因握手缓慢替换连接', async f => {
  const {guest}=await join(f,{stall:true});
  f.owners[0].openedChannel=true;
  f.timers.fire(18000);
  await drain();
  assert.equal(f.pcs.length,2);
  assert.ok(guest.joinAttempt);
});

test('多网卡时 IPv6 和虚拟局域网均能拿到端口，候选总数有上限',async f=>{
  const rtc=f.rtcNNK.modules.rtc;
  f.rtcNNK.modules.config.get=()=>['2402::a','2402::b','26.3.2.1','26.3.2.2'];
  const lines=Array.from({length:7},(_,i)=>'candidate:1 1 udp 123 a.local '+(5000+i)+' typ host');
  const hosts=rtc.directHosts({localDescription:sdp(lines)});
  assert.equal(hosts.length,12);
  assert.equal(new Set(hosts).size,12);
  for(const ip of ['[2402::a]','[2402::b]','26.3.2.1','26.3.2.2'])assert.ok(hosts.some(h=>h.startsWith(ip+':')));
});

await runCases(cases);
