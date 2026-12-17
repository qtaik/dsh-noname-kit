import assert from 'node:assert/strict';
import {mount, status, members} from './fixtures/online-panel.mjs';

const initial = status();
initial.bridge.cfg.network = {enabled:false, backup:''};
const setup = await mount(initial);
const fold = setup.all().find(node => node.props.role === 'button' && JSON.stringify(node.children).includes('高级网络设置'));
assert(fold);
fold.props.onClick();
await setup.advance(1);
const field = name => node => node.tag === 'input' && node.props['aria-label'] === name;
const toggle = async checked => {
  const el = setup.all().find(node => node.props.type === 'checkbox');
  assert.equal(el.props.checked, !checked);
  el.props.onChange({target:{checked}});
  await setup.advance(1);
};
assert.match(setup.text(), /TURN 中继 · 已关闭/);
assert(!setup.all().some(field('中继密码')));
await setup.change(field('备用信令地址'), 'wss://backup.example/mqtt');
await setup.click('保存备用信令');
assert.deepEqual(setup.commands.at(-1), {action:'network_settings',args:{kind:'backup',url:'wss://backup.example/mqtt'}});
await toggle(true);
await setup.change(field('中继地址'), 'turn:example.org:3478');
await setup.change(field('中继用户名'), 'player');
await setup.change(field('中继密码'), 'fixture-pass');
assert.equal(setup.all().find(field('中继密码')).props.type,'password');
await setup.click('测试中继');
assert.deepEqual(setup.commands.at(-1), {action:'network_settings',args:{kind:'test',url:'turn:example.org:3478',username:'player',credential:'fixture-pass'}});
assert(!setup.text().includes('fixture-pass'));
await setup.click('保存并启用中继');
assert.equal(setup.commands.at(-1).args.kind, 'save');
assert.equal(setup.all().find(field('中继密码')).props.value, '');
initial.bridge.cfg.network = {enabled:true, url:'turn:example.org:3478', username:'player'};
await setup.update({...initial});
await toggle(false);
await setup.click('关闭并清除中继凭据');
assert.deepEqual(setup.commands.at(-1), {action:'network_settings',args:{kind:'disable'}});

const peerLinks = [
  {peerLabel:'甲',peerId:'one',kind:'direct',rtt:720,state:'slow',variation:100},
  {peerLabel:'乙',peerId:'two',kind:'relay',rtt:50,state:'connected'},
  {peerLabel:'丙',peerId:'three',kind:'p2p',rtt:200,timeouts:2,state:'unstable'},
];
const state = {phase:'room_open',lobbyOpen:true,roomCode:'ABC234',roomCodeAvailable:true,
  signalPaths:{primary:'offline',backup:'online'},peerLinks};
const sample = (s, online = true) => status(s,'host',online,[members('identity')]);
const room = await mount(sample(state));
assert.match(room.text(), /主信令 · 连接中断.*备用信令 · 正常/);
assert.match(room.text(), /甲延迟偏高 · 直连 · 往返 720 ms · 近期波动 100 ms/);
assert.match(room.text(), /乙正常 · TURN 中继 · 往返 50 ms/);
assert.match(room.text(), /丙波动较大 · 打洞直连 · 往返 200 ms · 近期探测超时 2 次/);
assert(!room.text().includes('房号暂不可用'));
const outage = {...state,roomCodeAvailable:false,signalPaths:{primary:'offline',backup:'delayed'}};
await room.update(sample(outage));
assert.match(room.text(), /房号暂不可用/);
assert(!room.text().includes('ABC234'));
assert(!room.button('启用房号'));
await room.openRoom();
assert.equal(room.all().filter(node => node.props['data-nnk-peer-link']).length,3);
assert(!room.text().includes('ABC234'));
await room.update(sample(state));
assert(room.text().includes('ABC234'));
await room.update(sample(state,false));
assert(!room.text().includes('往返 720 ms'));

const recovery = await mount(sample({...outage,seatRecoveries:[
  {peerId:'two',recoveryId:'attempt',role:'host',mode:'room',until:Date.now()+90000}]}));
await recovery.click('改用恢复码');
assert.equal(recovery.confirms.length,1);
assert.deepEqual(recovery.commands.at(-1),{action:'manual_seat',args:{peerId:'two',recoveryId:'attempt'}});
console.log('全部通过: 8 项');
