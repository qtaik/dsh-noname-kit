// Execute the real room renderer with external React/bridge fixtures; not a live UI claim.
import assert from 'node:assert/strict';import fs from 'node:fs';
const src=fs.readFileSync(new URL('../client.js',import.meta.url),'utf8');
const support=src.slice(src.indexOf('function onlinePickEvent('),src.indexOf('    function OnlinePanel('));
const batch=src.slice(src.indexOf('function renderBatchProposals('),src.indexOf('      function renderManifestCard('));
const manifest=src.slice(src.indexOf('function renderManifestCard('),src.indexOf('      function leaveRoom('));
const room=src.slice(src.indexOf('function roomBrief()'),src.indexOf('      function renderOnlinePanel()'));
const factory=new Function('bridge','evs','isRoomHost','roomMode','onlineRound','onlineNext','onlineRoom','roomCode','MODE_MAX','ONLINE_MODES','SEAT_COLORS','h','e','sendCmd','setRoomMode','setRoomPopupOpen','setNote','copyText','leaveRoom','renderInviteCard','ModalFrame','roomOpenerRef','onlineScope','note','bridgeOnline','batchUi','setBatchUi','renderTransferLimit',support+batch+manifest+room+';return renderRoomModal();');
const h=(tag,props,...children)=>({tag,props:props||{},children:children.flat(Infinity)}),e=(tag,className,...children)=>h(tag,{className},...children),nodes=x=>x&&typeof x==='object'?[x,...x.children.flatMap(nodes)]:[],text=x=>x&&typeof x==='object'?x.children.map(text).join(''):String(x||'');
function render(phase,{host=true,code='ABCDEF',retry=false,selected='single',commands=[],note='',bridge={}}={}){
 const selection=[],modes=[{id:'single',name:'对决'},{id:'identity',name:'身份'}],caps={single:2,identity:8},evs=[{type:'room_members',data:{list:[{name:'Host',role:'host',entered:false,queued:false},{peerId:'guest',name:'Guest',role:'guest',entered:false,queued:false}],mode:'single',nextMode:'single',capacity:2,caps}}];
 const tree=factory(bridge,evs,host,selected,{...bridge.state?.round,phase},{retryAvailable:retry},{complete:phase==='plugin-room'},code,caps,modes,['red'],h,e,(...args)=>commands.push(args),mode=>selection.push(mode),()=>{},()=>{},()=>{},()=>{},()=>null,()=>null,{current:null},'room-ui-test',note,true,{},()=>{},()=>null);
 return {tree,commands,selection,all:nodes(tree)};
}
let count=0;function test(name,fn){fn();count++;console.log('  ✓ '+name);}
test('Returning and settlement screens cannot use the plugin load button to bypass return',()=>{for(const phase of ['playing','settling','settled','returning','preparing','loading','seating']){const f=render(phase),button=f.all.find(n=>n.tag==='button'&&text(n).includes('载入到游戏'));assert.equal(!!button.props.disabled,true);assert.equal(f.commands.length,0);}});
test('Changing mode in plugin room does not load; explicit Load sends chosen-mode command',()=>{const f=render('plugin-room'),radio=f.all.find(n=>n.tag==='input'&&n.props.type==='radio'&&n.props.checked===false);radio.props.onChange();assert.deepEqual(f.commands,[['set_mode',{mode:'identity'}]]);assert.deepEqual(f.selection,['identity']);const rendered=render('plugin-room',{selected:f.selection[0],commands:f.commands}),load=rendered.all.find(n=>n.tag==='button'&&text(n).includes('载入到游戏'));assert.equal(!!load.props.disabled,false);load.props.onClick();assert.deepEqual(f.commands[1],['restart_room',{mode:'identity'}]);});
test('Guest sees waiting guidance without a mode selector or load button',()=>{const f=render('plugin-room',{host:false});assert.equal(f.all.some(n=>n.tag==='input'&&n.props.type==='radio'),false);assert.equal(f.all.some(n=>n.tag==='button'&&text(n).includes('载入到游戏')),false);assert.match(text(f.tree),/自动跟着进房/);assert.equal(f.commands.length,0);});
test('Both room roles can request read-only package health before loading',()=>{for(const host of [true,false]){const f=render('plugin-room',{host}),button=f.all.find(n=>n.tag==='button'&&text(n)==='重新体检');assert.ok(button);assert.equal(!!button.props.disabled,false);button.props.onClick();assert.deepEqual(f.commands,[['manifest_recheck',{}]]);assert.equal(f.all.some(n=>n.tag==='button'&&text(n).includes('重置隔离')),false);assert.equal(f.all.some(n=>n.tag==='input'&&n.props.type==='checkbox'),false);}});
test('A dissolved public lobby can still display its preserved original-connection plugin room',()=>{const f=render('plugin-room',{code:null});assert.match(text(f.tree),/原连接房间/);assert.equal(f.all.some(n=>n.tag==='button'&&text(n)==='📋 复制'),false);assert.ok(f.all.some(n=>n.tag==='button'&&text(n).includes('载入到游戏')));});
test('A failed load keeps explicit retry separate from the normal Load action',()=>{const f=render('failed',{retry:true}),load=f.all.find(n=>n.tag==='button'&&text(n).includes('载入到游戏')),retry=f.all.find(n=>n.tag==='button'&&text(n).includes('明确重试'));assert.equal(!!load.props.disabled,true);retry.props.onClick();assert.deepEqual(f.commands,[['retry_round',{}]]);});
test('Only a host can retry a paused guest, using the exact operation and seat attempt',()=>{
 const bridge={state:{round:{operationId:'op'},members:[{peerId:'guest',slot:1,phase:'paused',retryAttempt:'attempt'}]}};
 const f=render('waiting',{bridge});
 const button=f.all.find(n=>n.tag==='button'&&text(n)==='单独重试载入');
 assert.ok(button);button.props.onClick();
 assert.deepEqual(f.commands,[['retry_peer',{peerId:'guest',operationId:'op',seatAttempt:'attempt'}]]);
 assert.equal(f.all.find(n=>n.tag==='button'&&text(n).includes('载入到游戏')).props.disabled,true);
 assert.doesNotMatch(text(render('waiting',{bridge,host:false}).tree),/单独重试/);
 assert.doesNotMatch(text(render('playing',{bridge}).tree),/单独重试/);
 bridge.state.members[0].retryAttempt=null;
 assert.match(text(render('waiting',{bridge}).tree),/退出房间后重新加入/);
 bridge.state.members[0].phase='binding';bridge.state.members[0].slow=true;
 assert.match(text(render('waiting',{bridge}).tree),/载入较慢/);
});
const leaveStart=src.indexOf('      function leaveRoom('),leaveCode=src.slice(leaveStart,src.indexOf('      /* 邀请码列表',leaveStart));
const createLeave=new Function('roomBrief','window','sendCmd','setNote','setRoomPopupOpen',leaveCode+';return leaveRoom;');
test('Ending either role warns about original connections and waits for kernel confirmation',()=>{for(const host of[true,false]){const commands=[],notes=[],closed=[],confirms=[],leave=createLeave(()=>({list:[{},{}]}),{confirm:message=>{confirms.push(message);return true;}},action=>commands.push(action),message=>notes.push(message),value=>closed.push(value));leave(host);assert.deepEqual(commands,['cancel']);assert.deepEqual(closed,[]);assert.match(notes[0],/正在退出.*等待内核确认/);assert.doesNotMatch(notes[0],/已退出|已解散/);assert.match(confirms[0],/结束当前联机会话/);assert.match(confirms[0],/原连接/);}});
test('Declining session termination preserves the room and sends nothing',()=>{const commands=[],notes=[],closed=[],leave=createLeave(()=>({list:[{},{}]}),{confirm:()=>false},action=>commands.push(action),value=>notes.push(value),value=>closed.push(value));leave(false);assert.deepEqual(commands,[]);assert.deepEqual(notes,[]);assert.deepEqual(closed,[]);});
test('An active-game rejection remains visible inside the retained room',()=>{const f=render('playing',{host:false,note:'❌ 当前对局进行中，请先完成本局。'});assert.match(text(f.tree),/当前对局进行中/);assert.ok(f.all.some(n=>n.tag==='button'&&text(n).includes('退出房间')));assert.equal(f.commands.length,0);});
// Exercise the actual room-code block across updates of the same mounted panel.
const codeStart=src.indexOf('var roomClosed = Boolean('),codeEnd=src.indexOf('      var roomAvailable =',codeStart);
assert.ok(codeStart>=0&&codeEnd>codeStart);
const codeBlock=src.slice(codeStart,codeEnd);
const resolveRoomCode=new Function('bridge','phase','lastRoomCode','setLastRoomCode',codeBlock+';return roomCode;');
function panelCode(){let memory=null;return {render(state,phase='room_open'){return resolveRoomCode({state},phase,memory,value=>memory=value);},memory:()=>memory};}
test('Explicit public-lobby closure clears a previously displayed code without entering idle',()=>{const p=panelCode();assert.equal(p.render({roomCode:'ABC234',lobbyOpen:true}),'ABC234');assert.equal(p.memory(),'ABC234');assert.equal(p.render({roomCode:null,lobbyOpen:false}),null);assert.equal(p.memory(),null);assert.equal(p.render({}),null);});
test('An explicit null code invalidates legacy cached codes even without lobbyOpen',()=>{const p=panelCode();p.render({code:'ABC234'});assert.equal(p.render({roomCode:null,code:'OLD234'}),null);assert.equal(p.memory(),null);});
test('An older kernel missing both fields can retain the current session code',()=>{const p=panelCode();p.render({code:'ABC234'});assert.equal(p.render({}),'ABC234');assert.equal(p.memory(),'ABC234');});
test('Idle still clears the code and a genuinely new open lobby can publish its own code',()=>{const p=panelCode();p.render({roomCode:'ABC234',lobbyOpen:true});assert.equal(p.render({},'idle'),null);assert.equal(p.memory(),null);assert.equal(p.render({roomCode:'DEF234',lobbyOpen:true}),'DEF234');});
console.log('\n全部通过: '+count+' 项\n失败: 0 项');
