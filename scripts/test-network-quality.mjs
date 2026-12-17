import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runInNewContext} from 'node:vm';
import {localNetwork, networkRequest, testTurn} from '../online-kernel/keepalive/network-settings.js';
import {fixture, until, drain, runCases, source} from './fixtures/keepalive-lifecycle.mjs';

const tests = [];
function test(name, fn) {
  tests.push([name, async () => {
    const f = fixture(), saved = Date.now;
    let now = 1700000000000;
    Date.now = () => now;
    try { await fn(f, ms => { now += ms; }); }
    finally { Date.now = saved; await f.close(); }
  }]);
}

function broker(f, backup = '') {
  const clients = [], modules = {config:{get:()=>''},network:{backupUrl:()=>backup}};
  const mqtt = {connect(url, options) {
    const client = Object.assign(new EventEmitter(), {
      url, options, sent:[], retries:0, end(){ this.ended = true; },
      publish(topic, payload) { this.sent.push([topic,payload]); },
      subscribe(topics, options, done) { this.ack = done; },
      reconnect() { this.retries++; }
    });
    clients.push(client);
    return client;
  }};
  runInNewContext(source('signaling'), {...f.rtcContext, window:{__nnk__:{modules},mqtt}, crypto, AbortController});
  const api = modules.signaling, topic = api.roomTopic('ABC234','host');
  const open = () => api.openRoomSession('ABC234','host',[topic],()=>{});
  return {clients, topic, open};
}
const grant = c => c.ack(null,[{qos:0}]);
const connect = c => { c.emit('connect'); grant(c); };

test('房号只有在自己发出的心跳回到当前订阅后可用，过期和旧连接的心跳无效',async (f, advance) => {
  const {clients,topic,open} = broker(f);
  const pending = open();
  await until(()=>clients.length);
  const c = clients[0];
  assert.equal(c.options.resubscribe,false);
  assert.equal(c.options.queueQoSZero,false);
  connect(c);
  const session = await pending;
  try {
    assert.equal(session.status().primary,'checking');
    advance(15000);
    assert.equal(session.status().primary,'delayed');
    await session.publish(topic,{ts:Date.now()},true);
    c.emit('message',...c.sent[0]);
    assert.equal(session.status().primary,'online');
    advance(15000);
    c.emit('message',...c.sent[0]);
    assert.equal(session.status().primary,'delayed');
    let ready = 0;
    session.onReady = () => ready++;
    c.emit('offline');
    assert.equal(session.status().primary,'offline');
    await session.publish(topic,{ts:Date.now()},true);
    assert.equal(c.sent.length,1);
    c.emit('connect');
    const stale = c.ack;
    c.emit('close'); c.emit('connect');
    stale(null,[{qos:0}]);
    assert.equal(ready,0);
    grant(c);
    c.emit('message',...c.sent[0]);
    assert.equal(ready,1);
    assert.equal(session.status().primary,'checking');
    await session.publish(topic,{ts:Date.now()},true);
    c.emit('message',...c.sent[1]);
    assert.equal(session.status().primary,'online');
  } finally { session.end(); }
  assert(c.ended);
});

test('信令连接没有断开但丢失订阅时，重新订阅并重新核对心跳',async (f, advance) => {
  const {clients,topic,open} = broker(f);
  const pending = open();
  await until(()=>clients.length);
  const c = clients[0];
  connect(c);
  const session = await pending;
  try {
    const first = c.ack;
    await session.publish(topic,{ts:Date.now()},true);
    advance(30000);
    f.timers.fire(30000);
    assert.notEqual(c.ack,first);
    assert.equal(session.status().primary,'offline');
    grant(c);
    c.emit('message',...c.sent[0]);
    assert.equal(session.status().primary,'checking');
    await session.publish(topic,{ts:Date.now()},true);
    c.emit('message',...c.sent[1]);
    assert.equal(session.status().primary,'online');
    assert.equal(clients.length,1);
  } finally { session.end(); }
  assert.equal(f.timers.timers.size,0);
});

test('订阅被拒或重连后没有确认时延后重试，退出后不重开',async f => {
  const {clients,open} = broker(f);
  const denied = open();
  await until(()=>clients.length);
  clients[0].emit('connect'); clients[0].ack(null,[{qos:128}]);
  await assert.rejects(denied,/订阅未确认/);
  const pending = open();
  await until(()=>clients.length===2);
  const c = clients[1];
  connect(c);
  const session = await pending;
  c.emit('connect'); c.ack(null,[]);
  assert.equal(c.retries,0);
  f.timers.fire(4000); assert.equal(c.retries,1);
  c.emit('connect'); f.timers.fire(7000); f.timers.fire(4000);
  assert.equal(c.retries,2);
  assert.equal(session.status().primary,'offline');
  c.emit('connect'); c.ack(Error('refused')); session.end();
  f.timers.fire(4000); assert.equal(c.retries,2);
});

test('主信令失败后备用独立收发，终止所有重试',async f => {
  const {clients,topic,open} = broker(f,'wss://backup.example/mqtt');
  const pending = open();
  await until(()=>clients.length===2);
  const backup = clients.find(c=>c.url.includes('backup.example'));
  clients.find(c=>c!==backup).emit('error',Error('offline'));
  connect(backup);
  const session = await pending;
  await session.publish(topic,{ts:Date.now()},true);
  backup.emit('message',...backup.sent[0]);
  assert.equal(session.status().primary,'offline');
  assert.equal(session.status().backup,'online');
  session.end(); f.timers.fire(5000); await drain();
  assert(clients.every(c=>c.ended)); assert.equal(clients.length,2);
});

function stats(local,remote) {
  return new Map([
    ['t',{type:'transport',selectedCandidatePairId:'used'}],
    ['discarded',{type:'candidate-pair',state:'succeeded',selected:true,remoteCandidateId:'bogus'}],
    ['used',{type:'candidate-pair',state:'succeeded',localCandidateId:'local',remoteCandidateId:'remote',currentRoundTripTime:0.042}],
    ['local',{candidateType:local,protocol:'udp',address:'192.0.2.1'}],
    ['remote',{candidateType:remote,address:'192.0.2.2'}]
  ]);
}
test('主机端和客机端的中继都能识别，直连高延迟不串到别的玩家', async ({rtc}, advance) => {
  const pcs = ['host','relay','srflx','host'].map((type,i)=>({getStats:async()=>stats(type,i===3?'relay':'host')}));
  pcs.forEach(pc=>rtc.trackPc(pc)); await drain();
  assert.deepEqual(pcs.map(pc=>rtc.currentLink(pc).kind),['direct','relay','p2p','relay']);
  assert.equal(rtc.currentLink(),null);
  for(const ms of [900,600,750]) rtc.recordRtt(pcs[0],ms);
  assert.equal(rtc.currentLink(pcs[0]).variation,300);
  assert.equal(rtc.currentLink(pcs[0]).rtt,750);
  assert.equal(rtc.currentLink(pcs[1]).rtt,42);
  assert(!JSON.stringify(rtc.currentLink(pcs[1])).includes('192.0.2'));
  advance(15001);
  assert.equal(rtc.currentLink(pcs[0]),null);
  pcs.forEach(pc=>rtc.stopTracking(pc));
});

test('断开旧线路后，迟到的统计结果不能覆盖新线路',async ({rtc}) => {
  let release;
  const pc = {getStats:()=>new Promise(r=>release=r)};
  rtc.trackPc(pc); rtc.stopTracking(pc);
  pc.getStats = async()=>stats('host','host');
  rtc.trackPc(pc); release(stats('relay','host')); await drain();
  assert.equal(rtc.currentLink().kind,'direct');
  rtc.stopTracking(pc); assert.equal(rtc.currentLink(),null);
});

test('探测超时不等于掉线，旧客户端不回应探测也不报告丢包', async ({rtc,timers}, advance) => {
  const samples = [], sent = [];
  let dead = 0, state = 'connected';
  const channel = {readyState:'open',send:msg=>sent.push(msg)};
  const heartbeat = rtc.startPing(channel,()=>dead++,()=>0,()=>state,ms=>samples.push(ms),()=>true);
  const tick = () => { advance(2500); timers.fire(2500); };
  for(let i=0;i<12;i++)tick();
  assert.deepEqual(samples,[]);
  advance(1250);
  channel.onmessage({data:sent.at(-1).replace('p:','r:')});
  assert.equal(samples[0],1250);
  state='disconnected'; for(let i=0;i<5;i++)tick();
  state='connected'; tick();
  assert(samples.includes(null)); assert.equal(dead,0);
  state='disconnected'; for(let i=0;i<7;i++)tick();
  assert.equal(dead,1);
  heartbeat.stop();
});

test('临时连接、未入座或手动房保留普通断线等待期，收到业务数据继续等待',async ({rtc,timers},advance) => {
  let dead=0,trafficAt=0;
  const heartbeat = rtc.startPing({readyState:'open',send(){}},()=>dead++,()=>trafficAt,()=> 'disconnected',()=>{},()=>false);
  const tick=()=>{advance(2500);timers.fire(2500);};
  for(let i=0;i<8;i++)tick();
  assert.equal(dead,0);
  trafficAt=Date.now();
  for(let i=0;i<6;i++)tick();
  assert.equal(dead,0);
  for(let i=0;i<3;i++)tick();
  assert.equal(dead,1);heartbeat.stop();
});

test('默认不启用中继，拒绝错误地址、额外参数和未授权的设置',async ({rtc,rtcNNK}) => {
  const n = rtcNNK.modules.network = await localNetwork('fixture');
  assert(!n.view().enabled && !n.iceServer() && !n.backupUrl());
  assert.equal(rtc.pcConfig().iceServers.length,0);
  const req = {kind:'test',url:'turns:example.org:5349?transport=tcp',username:'player',credential:'demo'};
  assert.deepEqual(networkRequest(req),req);
  for (const url of ['stun:example.org','turn:u:p@example.org','turn:s:0','turn:s:70000','turns:x?transport=udp','turn:x/path']) {
    assert.throws(()=>networkRequest({...req,url}));
  }
  assert.throws(()=>networkRequest({...req,force:true}));
  assert.throws(()=>networkRequest({kind:'backup',url:'wss://user:secret@example.org/mqtt'}));
  await assert.rejects(n.apply(req,()=>false));
  await n.apply({...req,kind:'save',credential:''},()=>true);
  assert(n.view().failed && !n.iceServer());
  assert(!JSON.stringify(n.view()).includes('demo'));
});

test('测试中继必须取得 relay 候选，直连候选、超时和创建失败都按失败处理',async ({timers}) => {
  let pc;
  class Probe {
    constructor(config){pc=this;this.config=config;}
    createDataChannel(){}
    async createOffer(){}
    async setLocalDescription(){}
    close(){this.closed=true;}
  }
  const good=testTurn({},Probe);
  assert.equal(pc.config.iceTransportPolicy,'relay');
  pc.onicecandidate({candidate:{type:'relay'}});assert(await good);assert(pc.closed);
  const direct=testTurn({},Probe);
  pc.onicecandidate({candidate:{type:'host'}});pc.onicecandidate({candidate:null});
  assert(!await direct);assert(pc.closed);
  const slow=testTurn({},Probe);
  timers.fire(12000);assert(!await slow);assert(pc.closed);
  assert(!await testTurn({},class {constructor(){throw Error('rejected');}}));
});
await runCases(tests);
