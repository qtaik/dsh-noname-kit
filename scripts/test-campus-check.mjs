import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import dgram from 'node:dgram';
import {once} from 'node:events';
import {networkCheckRequest, createNetworkCheck, hostRanking} from '../online-kernel/keepalive/network-check.js';
import {bindingResult, probeMapping, directConfig} from '../online-kernel/keepalive/network-probe.js';
import {v6Description} from '../online-kernel/keepalive/probe-pair.js';
import {workshopHandler} from './fixtures/workshop-handler.mjs';

let passed = 0;
async function test(name, run) {
  await run();
  passed++;
  console.log('通过 ' + name);
}
const load = file => readFileSync(new URL('../online-kernel/src/' + file, import.meta.url),'utf8');
const nic = (address, family = 4) => ({address, family, internal:false});
const interfaces = {
  'EasyTier': [nic('10.22.0.7')],
  'WiFi': [nic('192.168.11.3'), nic('2::1',6), nic('fe80::45',6), nic('2401::100',6)],
  'Loopback': [nic('::1',6)],
};
const config = {get:key => key === 'stunServers' ? ['stun:local.invalid:1234', 'turn:ignored.invalid:9999'] : []};
const nnk = {modules:{config, network:{iceServer:()=>{throw Error('不得读取 TURN 凭据');}}}, state:{}};
const sandbox = {window:{__nnk__:nnk}, require:name=>name==='os'?{networkInterfaces:()=>interfaces}:null};
runInNewContext(load('rtc.js'), sandbox);
const {rtc} = nnk.modules;
const sdp = 'a=mid:data\r\na=candidate:1 1 UDP 22 a.local 4100 typ host\r\na=candidate:2 1 udp 33 b.local 4200 typ host\r\n';
await test('仅使用既有 STUN，不读中继配置或接收自定义目标', () => {
  assert.deepEqual(directConfig(nnk), {iceServers:[{urls:'stun:local.invalid:1234'}]});
  for (const bad of [{kind:'local',url:'stun:elsewhere'}, {kind:'join',name:'甲',code:'ABC123'},
    {kind:'stop',secret:'xx'}, {kind:'create',name:' '}, {kind:'create',name:'甲',host:'1.2.3.4'}]) {
    assert.throws(()=>networkCheckRequest(bad));
  }
});
await test('虚拟网卡与全球单播 IPv6 都能进入候选，不泄露普通内网地址', () => {
  assert.equal(rtc.virtualIps().join(','),'10.22.0.7,[2401::100]');
  assert.equal(rtc.directHosts({localDescription:{sdp}}).join(','),'[2401::100]:4100,10.22.0.7:4100,[2401::100]:4200,10.22.0.7:4200');
  assert.equal(rtc.directHosts({localDescription:{sdp:sdp.replace(/[ab]\.local/g,'10.22.0.7')}}).length,0);
  assert.equal(rtc.virtualIpsFrom({},['0.0.0.0','127.0.0.2','169.254.8.9','1.2.3.999','[2400:::1]','ff00::1']).length,0);
});
await test('候选只注入数据通道对应的 mid，丢弃无效地址和端口', () => {
  const added = [], pc = {remoteDescription:{sdp},addIceCandidate:c=>added.push(c)};
  assert.equal(rtc.addInjected(pc,['[2401::100]:2222','[2::1]:2222','[fe80::1]:123','bad:900','192.168.2.999:4444','127.1.2.3:900','10.22.0.7:65536']),1);
  assert.equal(added[0].sdpMid, 'data');
  assert.match(added[0].candidate,/ 2401::100 2222 typ host/);
  assert.equal(rtc.addInjected(pc,{}),0);
});
await test('只按实际选中线路识别 IPv6、虚拟网卡或 TURN，候选地址不进入结果', () => {
  const stats = new Map([
    ['t',{type:'transport',selectedCandidatePairId:'p'}],
    ['p',{type:'candidate-pair',state:'succeeded',localCandidateId:'a',remoteCandidateId:'b'}],
    ['a',{address:'2401::1',candidateType:'host'}],['b',{address:'2401::2',candidateType:'host'}],
  ]);
  assert.equal(rtc.selectedPath(stats).route,'ipv6');
  assert(!JSON.stringify(rtc.selectedPath(stats)).includes('2401'));
  stats.get('b').candidateType = 'relay';
  assert.equal(rtc.selectedPath(stats).route,'');
  stats.get('b').candidateType = 'host';
  stats.get('a').address = 'x.local';
  assert.equal(rtc.selectedPath(stats).route,'');
  stats.get('a').address = '10.22.0.7';
  stats.get('b').address = '10.22.0.8';
  assert.equal(rtc.selectedPath(stats).route,'adapter');
  stats.get('p').state = 'in-progress';
  assert.equal(rtc.selectedPath(stats),null);
});
await test('IPv6 单独复测排除 IPv4、mDNS、链路本地及中继', () => {
  const filtered = v6Description(sdp + ['2401::1 99 typ host','10.0.1.1 50 typ host','fe80::8 100 typ host','2402::2 77 typ relay']
    .map(v=>'a=candidate:3 1 udp 155 '+v+'\r\n').join(''));
  assert.equal(filtered,'a=mid:data\r\na=candidate:3 1 udp 155 2401::1 99 typ host\r\n');
});

function binding(req, port, xor = true) {
  const msg = Buffer.alloc(32);
  req.copy(msg);
  msg.writeUInt16BE(0x101);
  msg.writeUInt16BE(12,2);
  msg.writeUInt16BE(xor ? 0x20 : 1,20);
  msg.writeUInt16BE(8,22);
  msg[25] = 1;
  msg.writeUInt16BE(port ^ (xor ? 0x2112 : 0),26);
  msg.writeUInt32BE((0xcb007109 ^ (xor ? 0x2112a442 : 0)) >>> 0,28);
  return msg;
}
await test('STUN 响应必须匹配事务、包长度、地址族和魔数', () => {
  const req = Buffer.alloc(20);
  req.writeUInt32BE(0x2112a442,4);
  assert.equal(bindingResult(binding(req,9999),req),bindingResult(binding(req,9999,false),req));
  for (const i of [0,3,7,12,23,25]) {
    const bytes = binding(req,9999);
    bytes[i] ^= 1;
    assert.equal(bindingResult(bytes,req),null);
  }
});
async function loopback({changed=false, silent=false, sameHost=false, cancel=false} = {}) {
  const sockets = [], servers = [], ports = new Set();
  try {
    for (const i of [0,1]) {
      const host = !i || sameHost ? '127.0.0.1' : '127.0.0.2';
      const server = dgram.createSocket('udp4');
      sockets.push(server);
      server.bind(0, host);
      await once(server,'listening');
      servers.push('stun:'+host+':'+server.address().port);
      server.on('message',(bytes, from) => {
        ports.add(from.port);
        if (i && silent) return;
        const reply = binding(bytes, changed && i ? 5555 : 4444, !i);
        const wrong = Buffer.from(reply);
        wrong[8] ^= 1;
        server.send(wrong, from.port, from.address);
        server.send(reply, from.port, from.address);
      });
    }
    const controller = new AbortController();
    const result = probeMapping(servers,controller.signal,{dgram,dns:{lookup:address=>({address})}},900);
    if (cancel) controller.abort();
    const report = await result;
    if (!cancel) assert.equal(ports.size,1);
    return report;
  } finally { for (const socket of sockets) socket.close(); }
}
await test('同一 UDP 端口向两个本地 STUN 服务实发并比较外部映射', async () => {
  assert.deepEqual(await loopback(),{udp:true,responses:2,mapping:'stable'});
  assert.deepEqual(await loopback({changed:true}),{udp:true,responses:2,mapping:'changed'});
});
await test('单端回应、重复目的地址、取消都不会虚构 NAT 判断', async () => {
  for (const options of [{silent:true},{sameHost:true}]) assert.deepEqual(await loopback(options),{udp:true,responses:1,mapping:'unknown'});
  assert.deepEqual(await loopback({cancel:true}),{udp:false,responses:0,mapping:'unknown'});
});
const group = [
  {id:'a',name:'A',results:[{id:'b',ms:60},{id:'c',ms:50},{id:'d',ms:35}]},
  {id:'b',name:'B',results:[{id:'c',ms:40},{id:'d',ms:20}]},
  {id:'c',name:'C',results:[{id:'d',ms:300}]},
  {id:'d',name:'D',results:[]},
];
await test('先看能否连齐，其次看最慢一路，再看整体延迟，各端得出相同结果', () => {
  for (const self of group) assert.equal(hostRanking(group,self.id).recommend,'b');
  const failed = structuredClone(group);
  failed[0].results[1].ms = null;
  failed[1].results[0].ms = null;
  assert.equal(hostRanking(failed,'a').recommend,'d');
  failed[2].results[0].ms = null;
  assert.equal(hostRanking(failed,'a').reason,'unreachable');
  assert.equal(hostRanking(failed,'c').recommend,null);
  failed[2].results.length = 0;
  assert.equal(hostRanking(failed,'a').reason,'pending');
  assert.equal(hostRanking(group.slice(0,2),'a').reason,'either');
  assert.equal(hostRanking(group.slice(0,1),'a').reason,'alone');
});
await test('组队不写游戏状态，入房和页面退出会停止检测，旧异步结果不能重启它', async () => {
  const {modules} = nnk;
  const sessions = [];
  modules.signaling = {
    roomTopic:(_,leaf)=>leaf,
    openRoomSession:async (code,role,topics,receive,signal) => {
      const log = {role,topics,signal,receive,published:[],end(){this.closed=true;},
        async publish(topic,msg,retain){this.published.push({topic,msg,retain});}};
      sessions.push(log);
      return log;
    },
  };
  const checks = modules.networkCheck = createNetworkCheck(nnk);
  assert.equal(sessions.length,0);
  assert.throws(()=>checks.apply({kind:'local'},()=>false));
  checks.apply({kind:'create',name:'甲'});
  assert.match(checks.view().group.code,/^NNKT1\.[a-f0-9]{32}$/);
  checks.stop();
  await Promise.resolve();
  assert(sessions[0].signal.aborted && sessions[0].closed && !sessions[0].published.length);
  const window = {__nnk__:nnk, addEventListener(){}};
  runInNewContext(load('bridge.js'),{window,Date,AbortController,console,setTimeout,clearTimeout,clearInterval,crypto});
  const api = modules.bridge;
  await api.dispatchSafe({action:'network_check',args:{kind:'create',name:'甲'}});
  assert(checks.view().group.leader);
  assert.equal(sessions[1].published[0].retain,false);
  api.setPhase('joining');
  assert(!checks.view().active && sessions[1].closed);
  api.setPhase('idle');
  await api.dispatchSafe({action:'network_check',args:{kind:'create',name:'乙'}});
  api.stop();
  assert(!checks.view().active && sessions[2].closed);
});
await test('工坊拒绝不支持的内核、房间内请求和外部地址，支持停止', async () => {
  const calls = [], snapshot = {online:true, delivery:{supported:true},state:{phase:'idle'},cfg:{}};
  const bridge = {snapshot:()=>snapshot,pushCommand:(action,args)=>{calls.push({action,args});return {id:1};}};
  const handler = workshopHandler({networkCheckRequest, active:true, nonameDir:'test', webCtx:{webServer:{port:7320}}, bridge});
  async function request(args) {
    let status;
    const body = {action:'network_check',args};
    await handler({url:'/noname-kit-api/online/command',method:'POST',headers:{host:'127.0.0.1:7320',origin:'http://127.0.0.1:7320','content-type':'application/json'},
      socket:{remoteAddress:'127.0.0.1',localPort:7320},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}},
      {writeHead:n=>{status=n;},end(){}});
    return status;
  }
  assert.equal(await request({kind:'local'}),409);
  snapshot.cfg.networkCheck = {};
  assert.equal(await request({kind:'local',url:'stun:arbitrary'}),400);
  snapshot.state.phase='playing';
  assert.equal(await request({kind:'local'}),409);
  assert.equal(await request({kind:'stop'}),200);
  snapshot.state.phase='idle';
  assert.equal(await request({kind:'create',name:' 甲 '}),200);
  assert.deepEqual(calls.map(c=>c.args),[{kind:'stop'},{kind:'create',name:'甲'}]);
});
console.log('全部通过: ' + passed + ' 项');
