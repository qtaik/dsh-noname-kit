import assert from 'node:assert/strict';
import {SettledPartyRecovery} from '../online-kernel/keepalive/party-recovery.js';
import {InitialPartyCoordinator} from '../online-kernel/keepalive/initial-party.js';
import {createRequire} from 'node:module';
import {fixture as lifecycleFixture,until,drain,enter,enrollment,CarrierRuntime} from './fixtures/keepalive-lifecycle.mjs';
globalThis.require=createRequire(import.meta.url);

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const lease=()=>({partySessionId:'old-party',roundId:'old-round',operationId:'old-operation'});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function fixture({peers=['old-a','old-b'],live=peers.slice(),role='host'}={}){
 const round={...lease(),phase:'settled',settlementReady:true,failed:false},owners=new Map(live.map(peer=>[peer,{name:'同名',pc:{},link:{},ping:{}}])),events=[];
 const sessions={isLive:peer=>owners.has(peer)};
 const c={role,round,guestPeer:role==='guest'?peers[0]:null,closed:false,engines:{current:null},room:{pending:null,receipt:null},next:{pending:null,committed:null},settlement:{ready:()=>c.round===round&&round.phase==='settled'&&round.settlementReady===true,host:{round,peers:peers.slice()},guest:{round,acked:true}}};
 let coordinator=c,retireCalls=0;
 let retire=async(target,old,current)=>{retireCalls++;assert.equal(target,c);assert.equal(old,round);assert.equal(current(),true);target.round=null;target.engines.current=null;return {retired:true};};
 const recovery=new SettledPartyRecovery({getCoordinator:()=>coordinator,getSessions:()=>sessions,retire:(...args)=>retire(...args),emit:(name,data)=>events.push({name,data})});
 return {c,round,owners,sessions,recovery,events,retireCalls:()=>retireCalls,setRetire:fn=>{retire=fn;},setCoordinator:value=>{coordinator=value;}};
}
async function carrierWorld(mode='single'){
 const f=lifecycleFixture(),runtimes=[];
 function make(name){const bridge=f.bridge(),runtime=new CarrierRuntime({nnk:{state:{},modules:{rtc:f.rtc,signaling:f.signaling,bridge}},native:{onInvalidated:()=>()=>{},snapshot:async()=>({})},ipc:{on(){},removeListener(){}},profile:{config:{onlineName:name,onlineAvatar:'caocao'},identity:{}}});const node={runtime,bridge};runtimes.push(node);return node;}
 const host=make('Host');await host.runtime.createInternetRoom(mode);
 async function join(name){const guest=make(name),task=guest.runtime.joinByRoomCode(host.runtime.lobby.snapshot().roomCode);await until(()=>[...f.timers.timers.values()].some(t=>t.ms===40),'actual initial connector poll');f.timers.fire(40);await task;await until(()=>!!guest.runtime.coordinator.remoteLobby?.selfPeerId,'actual validated host lobby projection');await drain();return guest;}
 const guest=await join('Guest');
 function completed(){const h=host.runtime,hr={...enrollment,phase:'settled',settlementReady:true,mode,failed:false};h.coordinator.round=hr;const peers=h.sessions.snapshot().map(r=>r.peerId);h.coordinator.settlement.host={round:hr,peers,acks:new Map(peers.map(peer=>[peer,{}])),fences:new Map(),barrierId:'fixture-barrier',revision:1,rosterDigest:'1'.repeat(64)};for(const record of h.sessions.snapshot()){enter(h.sessions,record,h.sessions.getOwner(record.peerId),{local:1,remote:1});h.coordinator.members.set(record.peerId,{peerId:record.peerId,phase:'entered',timer:null});}
  for(const node of runtimes.filter(node=>node!==host)){const g=node.runtime,record=g.sessions.snapshot()[0];if(!record)continue;enter(g.sessions,record,g.sessions.getOwner(record.peerId),{local:1,remote:1});const gr={...hr};g.coordinator.round=gr;g.coordinator.settlement.guest={round:gr,acked:true,data:{barrierId:'fixture-barrier',revision:1,rosterDigest:'1'.repeat(64)}};}
 }
 async function close(){for(const node of runtimes)node.runtime.dispose();for(const node of runtimes){for(const record of node.runtime.sessions.snapshot())node.runtime.sessions.getOwner(record.peerId)?.stopTransport('fixture cleanup');node.runtime.lobby.publication?.endAndClearRetained('fixture cleanup');for(const attempt of [...node.runtime.connector.attempts])attempt.closeUnentered('fixture cleanup');}await f.close();}
 return {f,host,guest,join,completed,close};
}
let passed=0;async function test(name,fn){await fn();passed++;console.log('  ✓ '+name);}

for(const phase of ['playing','waiting','loading','seating','settling'])await test(phase+' cannot acquire ended-party recovery from flags or native over alone',async()=>{
 const f=fixture({live:[]});try{f.round.phase=phase;f.c.engines.current={status:{over:true}};assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);assert.equal((await f.recovery.maybeRecover()).recovered,false);assert.equal(f.retireCalls(),0);}finally{f.recovery.dispose();}
});
await test('settlement completion must belong to this exact current round and actual participant',async()=>{
 const f=fixture();try{f.c.settlement.host.round={...f.round};assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);f.c.settlement.host.round=f.round;assert.equal(f.recovery.captureBeforeDisconnect('same-named-new-peer'),false);f.round.failed=true;assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);}finally{f.recovery.dispose();}
});
await test('invalid or duplicate original peer lists cannot authorize retirement',async()=>{
 for(const peers of [[],['old-a','old-a'],['old-a',''],['old-a',null]]){const f=fixture({peers,live:[]});try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);assert.equal((await f.recovery.maybeRecover()).recovered,false);}finally{f.recovery.dispose();}}
});
await test('a completed plugin-room receipt requires its own round, local closure and absence of an engine',async()=>{
 const f=fixture();try{f.round.phase='plugin-room';f.round.settlementReady=false;const receipt={round:f.round,peers:['old-a','old-b'],complete:true,localClosed:true};f.c.room.receipt=receipt;f.c.engines.current={};assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);f.c.engines.current=null;receipt.localClosed=false;assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);receipt.localClosed=true;receipt.round={...f.round};assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);receipt.round=f.round;assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);}finally{f.recovery.dispose();}
});
await test('guest recovery binds the actual host peer rather than the displayed identity',async()=>{
 const f=fixture({peers:['actual-host'],role:'guest'});try{assert.equal(f.recovery.captureBeforeDisconnect('same-named-host'),false);assert.equal(f.recovery.captureBeforeDisconnect('actual-host'),true);f.owners.delete('actual-host');f.owners.set('new-host',{name:'同名'});assert.deepEqual(await f.recovery.maybeRecover(),{recovered:true});assert.equal(f.owners.has('new-host'),true);}finally{f.recovery.dispose();}
});
await test('pending return and prepared or committed next rounds cannot be captured',async()=>{
 for(const slot of ['room.pending','next.pending','next.committed']){const f=fixture();try{const [owner,key]=slot.split('.');f.c[owner][key]={};assert.equal(f.recovery.captureBeforeDisconnect('old-a'),false);}finally{f.recovery.dispose();}}
});
await test('one surviving original connection blocks recovery and keeps all remaining P2P objects',async()=>{
 const f=fixture();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.delete('old-a');const survivor=f.owners.get('old-b'),newOwner={name:'同名',pc:{},link:{},ping:{}};f.owners.set('new-a',newOwner);const result=await f.recovery.maybeRecover();assert.equal(result.reason,'old-participants-still-connected');assert.equal(f.retireCalls(),0);assert.equal(f.c.round,f.round);assert.equal(f.owners.get('old-b'),survivor);assert.equal(f.owners.get('new-a'),newOwner);assert.deepEqual(f.recovery.status().liveOldPeers,['old-b']);}finally{f.recovery.dispose();}
});
await test('the captured original roster cannot shrink when later mutable source state changes',async()=>{
 const f=fixture();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.delete('old-a');f.c.settlement.host.peers=['old-a'];assert.equal(f.recovery.captureBeforeDisconnect('old-b'),true);assert.equal((await f.recovery.maybeRecover()).recovered,false);assert.deepEqual(f.recovery.status().liveOldPeers,['old-b']);assert.equal(f.retireCalls(),0);}finally{f.recovery.dispose();}
});
await test('all original peers gone permits one retirement while newly joined owners stay untouched',async()=>{
 const f=fixture(),gate=deferred();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();const newOwner={name:'同名',pc:{},link:{},ping:{}};f.owners.set('new-a',newOwner);let calls=0;f.setRetire(async(c,r,current)=>{calls++;await gate.promise;assert.equal(current(),true);assert.equal(r,f.round);c.round=null;return true;});const a=f.recovery.maybeRecover(),b=f.recovery.maybeRecover();assert.equal(a,b);assert.equal(f.recovery.status().pending,true);assert.equal(f.owners.get('new-a'),newOwner);gate.resolve();assert.deepEqual(await a,{recovered:true});assert.equal(calls,1);assert.equal(f.owners.get('new-a'),newOwner);assert.equal(f.recovery.status().blocked,false);assert.equal(f.events.filter(e=>e.name==='settled-party-recovered').length,1);}finally{f.recovery.dispose();}
});
await test('existing cleanup completes before recovery or a new registration can proceed',async()=>{
 const f=fixture(),gate=deferred();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();f.c.cleanupPromise=gate.promise;const task=f.recovery.maybeRecover();let registered=false;const registration=task.then(()=>{registered=true;});await tick();assert.equal(registered,false);assert.equal(f.retireCalls(),0);f.owners.set('new-a',{name:'同名'});gate.resolve();await registration;assert.equal(registered,true);assert.equal(f.retireCalls(),1);assert.equal(f.owners.has('new-a'),true);}finally{f.recovery.dispose();}
});
await test('native retirement failure remains blocked and cannot fabricate successful recovery',async()=>{
 const f=fixture();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();f.owners.set('new-a',{name:'同名'});f.setRetire(async()=>{throw Error('native close not confirmed');});await assert.rejects(f.recovery.maybeRecover(),/not confirmed/);assert.equal(f.recovery.status().blocked,true);assert.match(f.recovery.status().error,/not confirmed/);assert.equal(f.c.round,f.round);assert.equal(f.owners.has('new-a'),true);assert.equal(f.events.some(e=>e.name==='settled-party-recovered'),false);}finally{f.recovery.dispose();}
});
await test('a success callback cannot bypass the old-round and native-engine postconditions',async()=>{
 for(const leaveEngine of [false,true]){const f=fixture();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();f.setRetire(async c=>{if(leaveEngine){c.round=null;c.engines.current={};}return true;});await assert.rejects(f.recovery.maybeRecover(),/尚未完整退休/);assert.equal(f.events.some(e=>e.name==='settled-party-recovered'),false);}finally{f.recovery.dispose();}}
});
await test('a late retirement callback cannot clear a replacement coordinator or new round',async()=>{
 const f=fixture(),gate=deferred();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();f.setRetire(async(c,_r,current)=>{await gate.promise;if(!current())return false;c.round=null;return true;});const task=f.recovery.maybeRecover(),fresh={round:{partySessionId:'new-party',roundId:'new-round',operationId:'new-operation'},engines:{current:{}}};f.setCoordinator(fresh);gate.resolve();assert.equal((await task).recovered,false);assert.equal(fresh.round.roundId,'new-round');assert.ok(fresh.engines.current);assert.equal(f.c.round,f.round);assert.equal(f.events.some(e=>e.name==='settled-party-recovered'),false);}finally{f.recovery.dispose();}
});
for(const action of ['reset','dispose'])await test(action+' invalidates a held recovery even if the old round reference is still present',async()=>{
 const f=fixture(),gate=deferred();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();let wasCurrent;f.setRetire(async(c,_r,current)=>{await gate.promise;wasCurrent=current();if(!wasCurrent)return false;c.round=null;return true;});const task=f.recovery.maybeRecover();f.recovery[action]();gate.resolve();assert.equal((await task).recovered,false);assert.equal(wasCurrent,false);assert.equal(f.c.round,f.round);assert.equal(f.events.some(e=>e.name==='settled-party-recovered'),false);}finally{f.recovery.dispose();}
});
await test('a transition appearing while cleanup waits blocks retirement rather than replacing a plan',async()=>{
 const f=fixture(),gate=deferred();try{assert.equal(f.recovery.captureBeforeDisconnect('old-a'),true);f.owners.clear();f.c.cleanupPromise=gate.promise;const task=f.recovery.maybeRecover();f.c.next.committed={plan:'current'};gate.resolve();assert.equal((await task).reason,'round-transition-in-progress');assert.equal(f.retireCalls(),0);assert.equal(f.c.round,f.round);}finally{f.recovery.dispose();}
});
await test('fresh initial start uses new lease IDs and current peer without inheriting old enrollment',async()=>{
 const records=new Map([['new-peer',{peerId:'new-peer',joinOrdinal:2,identity:{name:'同名',avatar:''},entered:false,wasEverEntered:false,lease:null,live:true}]]),sent=[],owner={currentScope:null},sessions={snapshot:()=>[...records.values()],isLive:peer=>records.has(peer),getOwner:()=>owner,retireEnrollment:()=>false,bindEnrollment:(peer,value)=>{records.get(peer).lease=Object.fromEntries(['partySessionId','roundId','operationId'].map(key=>[key,value[key]]));},sendControl:(peer,type,data)=>sent.push({peer,type,data})};
 const engines={current:null,retire:async()=>null,create:async()=>{const b={status:{waiting:true,capacity:2},scope:{documentGeneration:1}};engines.current=b;return b;},command:async type=>type==='reserve-start-peer'?{reserved:true}:{},wait:async(_b,condition)=>assert.ok(condition())};
 const c=new InitialPartyCoordinator({sessions,engines}),old={...lease(),phase:'settled',settlementReady:true,mode:'single',failed:false};c.setRole('host');c.round=old;c.settlement.host={round:old,peers:['old-peer'],acks:new Map([['old-peer',{}]])};c.supportedPeers.add('new-peer');
 const recovery=new SettledPartyRecovery({getCoordinator:()=>c,getSessions:()=>sessions,retire:async(target,r,current)=>{assert.equal(current(),true);await target.retire('ended group recovery');assert.equal(current(),true);assert.equal(target.round,r);target.room.reset();target.round=null;return true;}});
 try{assert.equal(recovery.captureBeforeDisconnect('old-peer'),true);assert.deepEqual(await recovery.maybeRecover(),{recovered:true});assert.equal(records.get('new-peer').lease,null);const fresh=await c.start('single');for(const key of ['partySessionId','roundId','operationId'])assert.notEqual(fresh[key],old[key]);assert.equal(records.has('old-peer'),false);assert.equal(records.get('new-peer').wasEverEntered,false);assert.deepEqual(records.get('new-peer').lease,Object.fromEntries(['partySessionId','roundId','operationId'].map(key=>[key,fresh[key]])));assert.ok(sent.some(row=>row.peer==='new-peer'&&row.type==='party-accepted'&&row.data.roundId===fresh.roundId));assert.equal(sent.some(row=>row.type.startsWith('next-')),false);}finally{recovery.dispose();c.dispose();}
});

await test('actual carrier disconnect retires only the completed old group and rejoin gets new peers without old credentials',async()=>{
 const f=await carrierWorld();try{f.completed();const h=f.host.runtime,g=f.guest.runtime,oldHostPeer=h.sessions.snapshot()[0].peerId,oldGuestPeer=g.coordinator.guestPeer,oldHostOwner=h.sessions.getOwner(oldHostPeer),oldGuestOwner=g.sessions.getOwner(oldGuestPeer),code=h.lobby.snapshot().roomCode,publication=h.lobby.publication;
  oldGuestOwner.stopTransport('completed actual fixture disconnect');await until(()=>h.coordinator.round===null&&g.coordinator.round===null&&!h.recovery.status().pending&&!g.recovery.status().pending,'both actual carriers retired completed group');assert.equal(h.sessions.snapshot().length,0);assert.equal(g.sessions.snapshot().length,0);assert.equal(h.sessions.peerForActualOwner(oldHostOwner),null);assert.equal(g.sessions.peerForActualOwner(oldGuestOwner),null);assert.equal(h.lobby.publication,publication);assert.equal(h.lobby.snapshot().roomCode,code);assert.equal(h.coordinator.next.lastPlan,null);assert.deepEqual(h.coordinator.next.receipts,[]);assert.equal(h.coordinator.room.receipt,null);
  const task=g.joinByRoomCode(code);await until(()=>[...f.f.timers.timers.values()].some(t=>t.ms===40),'same carrier new initial join');f.f.timers.fire(40);await task;await until(()=>!!g.coordinator.remoteLobby?.selfPeerId,'same carrier receives fresh host projection');await drain();const newHostPeer=h.sessions.snapshot()[0].peerId,newGuestPeer=g.coordinator.guestPeer;assert.notEqual(newHostPeer,oldHostPeer);assert.notEqual(newGuestPeer,oldGuestPeer);assert.equal(h.sessions.get(newHostPeer).lease,null);assert.equal(g.sessions.get(newGuestPeer).lease,null);assert.equal(h.sessions.get(newHostPeer).wasEverEntered,false);assert.equal(g.sessions.get(newGuestPeer).wasEverEntered,false);assert.equal(g.coordinator.round,null);assert.equal(h.sessions.isLive(newHostPeer),true);assert.equal(g.sessions.isLive(newGuestPeer),true);
  const stale={type:'party-accepted',data:{protocol:'nnk-round/1',requestId:'stale-request',...enrollment,targetPeerId:oldGuestPeer,slot:1,mode:'single'}};assert.notEqual(g.coordinator.validate(oldGuestOwner,stale),true);assert.notEqual(h.coordinator.next.validate(oldHostOwner,{type:'next-ready',data:{protocol:'nnk-next/1',requestId:'stale-next',...enrollment}}),true);assert.equal(h.partyEpoch,1);assert.equal(g.partyEpoch,1);
 }finally{await f.close();}
});
await test('the last guest leaving a completed plugin room does not interrupt a game or flag a link fault',async()=>{
 const f=await carrierWorld();
 try{
  f.completed();
  const {runtime:h,bridge}=f.host,round=h.coordinator.round,peer=h.sessions.snapshot()[0].peerId;
  round.phase='plugin-room';
  h.coordinator.room.receipt={round,peers:[peer],plans:{single:{capacity:2}},complete:true,localClosed:true};
  h.coordinator.lobbyTransfer=h.transfer;
  h.transfer.setPeerCapability(peer);
  h.sessions.getOwner(peer).stopTransport('guest left after return');
  await until(()=>!h.coordinator.round&&!h.recovery.status().pending,'completed lobby released');
  assert.ok(bridge.events.some(e=>e.type==='settled-party-recovered'));
  assert.ok(!bridge.events.some(e=>e.type==='error'));
  assert.ok(!h.lastLinkFault);
 }finally{await f.close();}
});
await test('actual partial original-group loss keeps surviving P2P identities and blocks new-peer substitution',async()=>{
 const f=await carrierWorld('identity');try{const stayer=await f.join('Stayer');f.completed();const h=f.host.runtime,stay=stayer.runtime,stayerPeer=stay.coordinator.guestPeer,stayerOwner=stay.sessions.getOwner(stayerPeer),stayerIdentity=stayerOwner.actualIdentity(),hostStayer=h.sessions.snapshot().find(record=>record.identity.name==='Stayer').peerId,hostStayerOwner=h.sessions.getOwner(hostStayer),hostStayerIdentity=hostStayerOwner.actualIdentity();f.guest.runtime.sessions.getOwner(f.guest.runtime.coordinator.guestPeer).stopTransport('one original participant disconnected');await until(()=>h.recovery.status().blocked&&!h.recovery.status().pending,'actual partial completed-group block');await drain();const newGuest=await f.join('Guest');assert.equal(h.recovery.status().blocked,true);assert.deepEqual(h.recovery.status().liveOldPeers,[hostStayer]);assert.equal(h.coordinator.round.failed,true);assert.equal(h.sessions.get(hostStayer).wasEverEntered,true);assert.equal(newGuest.runtime.sessions.snapshot()[0].wasEverEntered,false);await assert.rejects(h.restartRoom('identity'),/旧局名单|新连接不会替换/);assert.equal(stayerOwner.stopped,false);assert.equal(hostStayerOwner.stopped,false);assert.deepEqual(stayerOwner.actualIdentity(),stayerIdentity);assert.deepEqual(hostStayerOwner.actualIdentity(),hostStayerIdentity);assert.equal(stayerOwner.snapshot().negotiations,1);assert.equal(hostStayerOwner.snapshot().negotiations,1);assert.equal(h.partyEpoch,0);
 }finally{await f.close();}
});
await test('actual new registration waits for completed-group cleanup and retains its newly verified owner',async()=>{
 const f=await carrierWorld(),gate=deferred();try{f.completed();const h=f.host.runtime;h.engines.retire=async()=>{await gate.promise;h.engines.current=null;return {confirmation:{confirmed:true},errors:[]};};f.guest.runtime.sessions.getOwner(f.guest.runtime.coordinator.guestPeer).stopTransport('completed group with held cleanup');await until(()=>h.recovery.status().pending,'actual cleanup holds recovery');const joining=f.join('NewGuest');await until(()=>h.sessions.snapshot().some(record=>record.identity.name==='NewGuest'),'new actual owner registered while cleanup waits');const record=h.sessions.snapshot().find(row=>row.identity.name==='NewGuest'),owner=h.sessions.getOwner(record.peerId),identity=owner.actualIdentity();assert.equal(h.recovery.status().pending,true);assert.equal(h.coordinator.round.failed,true);assert.equal(owner.stopped,false);assert.equal(h.sessions.get(record.peerId).lease,null);assert.equal(h.coordinator.members.has(record.peerId),false);gate.resolve();const newGuest=await joining;await until(()=>h.coordinator.round===null&&!h.recovery.status().pending,'registered owner survives completed-group reset');assert.equal(h.sessions.getOwner(record.peerId),owner);assert.deepEqual(owner.actualIdentity(),identity);assert.equal(h.coordinator.supportedPeers.has(record.peerId),true);assert.equal(newGuest.runtime.coordinator.round,null);assert.equal(h.sessions.get(record.peerId).lease,null);
 }finally{gate.resolve();await f.close();}
});

console.log('\n全部通过: '+passed+' 项\n失败: 0 项');
