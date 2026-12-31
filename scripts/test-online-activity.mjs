// Exercise the labels actually shown by OnlinePanel, including collapsed error details.
import assert from 'node:assert/strict';
import { createBridgeSession } from '../src/online.js';
import { mount, status } from './fixtures/online-panel.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log('  ✓ ' + name);
  passed++;
}
let seq = 0;
const event = (type, data = {}) => ({ type, ts: Date.now(), seq: ++seq, data });
const error = (message, cmd) => event('error', { message, cmd });
function text(value, expand = false) {
  if (Array.isArray(value)) return value.map(item => text(item, expand)).join(' ');
  if (value && typeof value === 'object') return value.tag === 'details' && !expand ? '' : text(value.children, expand);
  return String(value ?? '');
}
async function feed(events, state = {}, health = 'healthy') {
  const fixture = status(state, 'host', health === 'healthy', events);
  fixture.bridge.health = health;
  const ui = await mount(fixture);
  const log = ui.all().find(n => n.props.className === 'nnk-log');
  assert.ok(log);
  return { visible: text(log), expanded: text(log, true), panel: ui.text(), rows: log.children.map(item => text(item)) };
}

await test('连接、入座、身份保存和房主确认分开报告', async () => {
  const connected = event('session_established');
  const saved = event('identity_applied', { name: '玩家甲', avatar: 'guanyu', avatarLabel: '关羽' });
  const first = await feed([connected, saved]);
  assert.match(first.visible, /与房主建立游戏连接/);
  assert.match(first.visible, /本机游戏已保存.*玩家甲.*关羽/);
  assert.doesNotMatch(first.visible, /房主已确认|入座|已生效/);
  const next = await feed([event('native-seated', {peerLabel:'玩家甲（客机 2）'}), event('identity-synchronized')]);
  assert.match(next.visible, /房主已确认/);
  assert.match(next.visible, /玩家甲（客机 2）.*在游戏中入座/);
});

await test('游戏中的当前状态优先于大厅，心跳延迟时不冒充实时进度', async () => {
  const state = { phase: 'room_open', round: { phase: 'playing' } };
  const events = [event('guest_connected')];
  const live = await feed(events, state);
  assert.match(live.panel, /当前状态.对局进行中/);
  for (const health of ['delayed', 'offline']) {
    const old = await feed(events, state, health);
    assert.match(old.panel, /以下为(上次收到的|历史)动态/);
    assert.doesNotMatch(old.panel, /当前状态.对局进行中/);
  }
});

await test('结算、回房和续局按实际步骤显示，不展示内部通知', async () => {
  const steps = ['native-round-ended', 'native-terminal-applied', 'settlement-fence', 'settlement-applied-ack',
    'settlement-complete', 'plugin-room-return-preparing', 'plugin-room-engine-closed', 'plugin-room-ready',
    'next-preparing', 'next-committed', 'next-native-seated'];
  const noise = ['native-terminal-duplicate', 'transfer-capability-ready', 'retired-control-failure', 'future-internal-event'];
  const { rows, visible } = await feed([...steps, ...noise].map(type => event(type)));
  assert.equal(rows.length, steps.length);
  assert.match(visible, /入座确认已完成.*已开始载入下一局.*已返回插件房间.*结算已全部确认.*等待各客机确认/);
  for (const name of [...steps, ...noise]) assert.ok(!visible.includes(name));
  assert.doesNotMatch((await feed([event('settlement-applied-ack')])).visible, /已全部确认/);
});

await test('多人断线只标出该连接，关闭入口与退出会话有不同文案', async () => {
  const drop = await feed([event('room_closed', {peerLabel:'阿明（客机 3）', reason:'heartbeat-dead'})]);
  assert.match(drop.visible, /阿明（客机 3）.*心跳/);
  assert.doesNotMatch(drop.visible, /大厅连接已结束|已退出本次联机|heartbeat-dead/);
  const legacy = await feed([event('info', {message:'大厅连接已结束：heartbeat-dead'})]);
  assert.match(legacy.visible, /心跳/);
  assert.doesNotMatch(legacy.visible, /大厅连接已结束|heartbeat-dead/);
  const cancelled = await feed([event('cancelled', {scope:'public lobby'}), event('cancelled', {scope:'session'})]);
  assert.match(cancelled.visible, /已退出本次联机.*已关闭大厅加入入口/);
});

await test('设置回执不展示信令网址、凭据或内部字段', async () => {
  const { expanded } = await feed([event('config_applied', {key:'autoTransfer', value:false}),
    event('config_applied', {key:'mqttUrl', value:'wss://user:secret@test.invalid/private'}),
    event('config_applied', {key:'transferLimitMB', value:125})]);
  assert.match(expanded, /125 MiB.*保存信令服务器设置.*关闭自动补传/);
  assert.doesNotMatch(expanded, /secret|wss|mqttUrl|autoTransfer|config_applied/);
});

await test('多次转义的中文扩展名、空格、加号和坏转义可共存，原始载荷不变', async () => {
  const folder = '无名杀·测试 包+甲';
  const encoded = encodeURIComponent(folder);
  const entries = [
    event('ext_error', {ext:encodeURIComponent(encoded), message:'无法读取 ' + encoded + '/技能.js'}),
    event('ext_dump', {loaded:[encoded, '50%off', 'A+B', '%FF' + encodeURIComponent('绘世')]}),
    event('transfer_failed', {name:encoded, message:'读取失败 ' + encodeURIComponent('中文文件')}),
    event('batch_files', {status:'failed', reason: '写入失败 ' + encoded}),
    event('info', {message:'当前进度 50%，孤立 % 和 %E4%ZZ 保持原样'}),
  ];
  const before = JSON.stringify(entries);
  const { expanded } = await feed(entries);
  assert.ok(expanded.split(folder).length >= 6);
  assert.ok(expanded.includes('A+B'));
  assert.match(expanded, /50%off.*%FF绘世/);
  assert.match(expanded, /50%，孤立 % 和 %E4%ZZ/);
  assert.match(expanded, /读取失败 中文文件/);
  assert.equal(JSON.stringify(entries), before);
});

await test('模块加载错误保留可读的扩展路径，省略调用栈、参数和联机码', async () => {
  const path = 'http://user:secret@127.0.0.1:8808/extension/' + encodeURIComponent('测试包') + '/extension.js?token=SECRET';
  const { expanded } = await feed([
    error('Failed to fetch dynamically imported module: ' + path + '  @at ignoredStack (foo.js:4:9)'),
    error('无法打开 ' + path + ' NNK1.abcdEFgh'),
  ]);
  assert.match(expanded, /无法加载扩展文件「测试包\/extension.js」/);
  assert.doesNotMatch(expanded, /ignoredStack|127\.0\.0\.1|secret|NNK1\.|%E[0-9A-F]/i);
});

await test('连接和载入错误提供下一步，未知错误可展开定位', async () => {
  const { visible, expanded } = await feed([
    error('Host presence did not refresh within 8 seconds'),
    error('Guest room initial handshake deadline exceeded'),
    error('甲（客机 4）载入暂停：Transport stopped: nnk-link-closed。可单独重试。'),
    error('对端本次引擎操作失败：对端本次引擎操作失败：补传或文件恢复尚未结束，不能载入游戏'),
    error('乙（客机 2）载入暂停：Unexpected window startup failure。请该玩家退出后重新加入。'),
    error('An unfamiliar engine response  @at /private/source.js:14', 'restart_room'),
  ]);
  assert.match(visible, /核对房号/);
  assert.match(visible, /连接建立超时/);
  assert.match(visible, /甲（客机 4）.*数据通道已断开.*可单独重试/);
  assert.match(visible, /补传或文件恢复尚未结束/);
  assert.match(visible, /载入游戏未完成/);
  assert.match(visible, /乙（客机 2）载入暂停.*请该玩家退出后重新加入/);
  assert.doesNotMatch(visible, /Unexpected window/);
  assert.match(expanded, /Unexpected window/);
  assert.doesNotMatch(visible, /Host presence|nnk-link|对端本次引擎操作失败|unfamiliar|deadline exceeded/);
  assert.match(expanded, /查看错误详情.*An unfamiliar engine response/);
  assert.doesNotMatch(expanded, /private\/source/);
});

await test('重置隔离名单和引擎钩子异常不会误报扩展出错', async () => {
  const { visible } = await feed([event('ext_error', {message:'隔离名单已清空,重启游戏后全部扩展恢复联机加载'}),
    event('ext_error', {hook:'checkCard', message:'[引擎钩子] 处理失败'})]);
  assert.match(visible, /引擎钩子.*处理失败.*清空隔离名单/);
  assert.doesNotMatch(visible, /扩展报错|已自动隔离|全部扩展恢复/);
});

await test('未知事件、重传、异常时间戳不会遮住有效信息', async () => {
  const item = event('info', {message:'关键操作已完成'});
  const { visible, rows } = await feed([null, {type:'new_event', data:{message:'新内核提示'}}, item, {...item},
    ...Array.from({length:40}, () => event('internal-unknown'))]);
  assert.equal(rows.length, 2);
  assert.match(visible, /关键操作已完成.*新内核提示/);
  assert.doesNotMatch(visible, /Invalid Date|internal-unknown|new_event/);
});

await test('重复的成员快照不会挤掉入房记录，退出后不沿用名单', async () => {
  const bridge = createBridgeSession({token:'activity-test'});
  bridge.poll({events:[event('session_established')]});
  for (let i = 0; i < 220; i++) bridge.poll({events:[event('room_members', {list:[{name:'昵称' + i}]})]});
  const events = bridge.snapshot().events;
  assert.equal(events.length, 2);
  assert.equal(events.at(-1).data.list[0].name, '昵称219');
  assert.match((await feed(events)).visible, /与房主建立游戏连接/);
  bridge.poll({events:[event('cancelled', {scope:'session'})]});
  assert.ok(!bridge.snapshot().events.some(e => e.type === 'room_members'));
});

await test('同一批连续完成回执只显示最新一条，保留其他玩家、批次、阶段和原因', async () => {
  const data = { role:'host', scope:{carrierSessionId:'room',partyEpoch:1}, session:'a', peerSession:'b',
    proposal:'p', peerId:'guest-a', peerLabel:'客机 2', digest:'d'.repeat(64), status:'committed',
    reason:'客机已自动启用本批扩展，请完全退出并重启无名杀后重新体检。', acknowledged:101, total:101 };
  const receipt = extra => event('batch_files', {...data, ...extra});
  const events = [receipt({status:'sending',reason:'',acknowledged:50}), receipt({status:'sending',reason:''}),
    receipt({status:'activation_pending',reason:'整批文件已提交，正在保存客机扩展启用设置。'}), ...Array.from({length:5}, () => receipt()),
    receipt({peerId:'guest-b',peerLabel:'客机 3'}), receipt({proposal:'other'}), receipt({reason:'另一个原因'})];
  const before = JSON.stringify(events);
  const { rows, visible } = await feed(events);
  assert.equal(rows.length, 6);
  assert.equal((visible.match(/已提交/g) || []).length, 1);
  assert.match(visible, /另一个原因.*客机 3.*客机 2.*等待整批校验/);
  assert.equal((visible.match(/100%/g) || []).length, 1);
  assert.equal(JSON.stringify(events), before);
});

await test('只看异常可找回较早的结算超时，区分退房前记录和本次失败', async () => {
  const ui = await mount(status({lastLinkFault:{kind:'engine',at:Date.now()}}, 'host', true, [
    error('乙（客机 2）本局已中断：settlement-state超时'), event('cancelled',{scope:'session'}),
    ...Array.from({length:22}, () => event('info',{message:'常规消息'})),
    event('ext_error',{message:'隔离名单已清空'}), event('room_closed',{reason:'对方已离开联机房间'}),
    event('batch_files',{status:'failed',reason:'写入失败'}), event('cancelled',{scope:'public lobby'}),
  ]));
  const log = () => ui.all().find(n => n.props.className === 'nnk-log');
  assert.equal(log().children.length, 20);
  assert.doesNotMatch(ui.text(), /游戏载入或入座/);
  await ui.click('只看异常');
  assert.equal(log().children.length, 2);
  assert.match(text(log()), /写入失败.*历史.*客机 2.*结算.*超时/);
  assert.doesNotMatch(text(log()), /常规消息|入座|settlement-state/);
  assert.match(text(log(), true), /settlement-state超时/);
  await ui.click('查看全部');
  assert.match(text(log()), /常规消息/);
});

await test('离线报告区分目录和最近心跳版本，导出时间顺序和异常类型，不含原文、身份及路径', async () => {
  const secret = 'PRIVATE-INPUT';
  const fixture = status({}, 'guest', false, [
    event('batch_files',{peerOrdinal:2,peerLabel:secret,proposal:secret,peerId:secret,status:'failed',reason:'客机当前账户无权设置扩展目录或文件的权限 ' + secret}),
    event('cancelled',{scope:'session'}), event('error',{message:'settlement-proof超时 ' + secret}),
    event(secret,{message:'未知消息 ' + secret,status:secret}),
  ]);
  Object.assign(fixture,{pluginVersion:'2.5.3',gameVersion:'1.11.7',kernelVersion:'0.3.101'});
  Object.assign(fixture.bridge,{kernelVersion:secret,bootStage:secret});
  const ui = await mount(fixture);
  await ui.click('只看异常');
  await ui.click('导出诊断报告');
  const raw = ui.all().find(n => n.tag === 'textarea' && n.props.readOnly && n.props.value.includes('online-diagnostics')).props.value;
  assert.ok(!raw.includes(secret));
  const report = JSON.parse(raw);
  assert.equal(report.versions.gameDirectory, '1.11.7');
  assert.equal(report.versions.plugin, '2.5.3');
  assert.equal(report.versions.bundledKernel, '0.3.101');
  assert.equal(report.versions.lastHeartbeatKernel, null);
  assert.deepEqual(report.activity.map(e => e.type), ['batch_files','cancelled','error']);
  assert.equal(report.activity[0].peerOrdinal, 2);
  assert.equal(report.activity[0].reason, 'file-permission');
  assert.equal(report.activity[0].previousSession, true);
  assert.equal(report.activity[2].reason, 'settlement-timeout');
  assert.equal(ui.commands.length, 0);
});

await test('导出直接说明游戏启动进度，区分尚未收到诊断、等待 TS 检查和历史异常', async () => {
  const s = status({}, '', false, [error('settlement-state超时'), event('cancelled', {scope:'session'})]);
  Object.assign(s, {bridgePort:40001, gameVersion:'1.11.7', kernelVersion:'0.3.101'});
  Object.assign(s.kernel, {boundApi:'http://127.0.0.1:40001',tokenMatches:true,bridgeConfig:'ok'});
  const ui = await mount(s);
  async function exported() {
    await ui.click('导出诊断报告');
    const json = ui.all().find(n => n.tag === 'textarea' && n.props.readOnly && n.props.value.includes('online-diagnostics')).props.value;
    assert.doesNotMatch(json, /PRIVATE-INPUT|127\.0\.0\.1|40001/);
    return JSON.parse(json);
  }
  const absent = await exported();
  assert.match(absent.summary.join(' '), /已绑定.*未收到.*心跳/);
  assert.doesNotMatch(absent.summary.join(' '), /定时器未启动|重新绑定/);
  const startup = {gameVersion:'1.11.7', kernelVersion:'0.3.101', role:'ordinary', stage:'ready', documentState:'complete',
    onloadPending:false, extensionLoading:false, canUseTs:null, jitReloaded:null, timer:false, extra:'PRIVATE-INPUT'};
  await ui.update({...s,bridge:{...s.bridge,startup,cfg:{virtualIps:['192.0.2.1']}}});
  assert.doesNotMatch(ui.text(), /请启动工坊设置中对应的无名杀|直连地址已就绪|192\.0\.2\.1/);
  assert.match(ui.text(), /等待.*TypeScript/);
  const blocked = await exported();
  assert.match(blocked.summary.join(' '), /等待.*TypeScript/);
  assert.match(blocked.summary.join(' '), /历史.*结算确认超时/);
  assert.equal(blocked.startup.timer, false);
  assert.equal(blocked.startup.jitReloaded, null);
  await ui.click('复制摘要');
  assert.equal(ui.copied.at(-1), blocked.summary.join('\n'));
  await ui.update({...s,bridge:{...s.bridge,health:'delayed',startup}});
  assert.match((await exported()).summary[0], /等待.*TypeScript/);
  await ui.update({...s,bridge:{...s.bridge,online:true,health:'healthy',startup:{...startup,timer:true,canUseTs:true},state:{round:{phase:'settled'}}}});
  const ready = await exported();
  assert.match(ready.summary.join(' '), /结算.*历史.*结算确认超时/);
  assert.doesNotMatch(ready.summary.join(' '), /等待.*TypeScript|重新绑定|未启动|JIT/);
  assert.equal(ready.startup.canUseTs, true);
  assert.equal(ui.commands.length,0);
  await ui.update({...s,bridge:{...s.bridge,startup:{...startup,extensionLoading:true,canUseTs:false}}});
  const extensions = await exported();
  assert.match(extensions.summary[0], /等待.*扩展加载/);
  assert.doesNotMatch(extensions.summary[0], /TypeScript/);
  await ui.update({...s,bridge:{...s.bridge,online:true,health:'healthy',state:{lastLinkFault:{kind:'signal',at:Date.now()}}}});
  assert.match((await exported()).summary.join(' '), /房号信令/);
});

await test('动态与体检卡使用相同房间和请求，空清单不声称一致', async () => {
  const scope = {carrierSessionId:'carrier', partyEpoch:7};
  const base = {scope, peerId:'guest-b', role:'host', request:1};
  const events = [event('manifest_check',{...base, status:'pending'}),
    event('manifest_diff',{...base, verification:'verified', inventoryVerified:true, exts:{matching:['扩展']}}),
    event('manifest_check',{...base, status:'verified'})];
  const state = {manifestScope:scope};
  assert.match((await feed(events, state)).visible, /内容一致/);
  const old = await feed(events, {manifestScope:{...scope,partyEpoch:8}});
  assert.doesNotMatch(old.panel, /内容一致/);
  assert.match(old.visible, /历史或参考记录/);
  events[1].data.exts = {matching:[]};
  const empty = await feed(events, state);
  assert.doesNotMatch(empty.panel, /内容一致/);
  assert.match(empty.visible, /没有可对比/);
  events[1].data.exts = {missing:['甲'],changed:['乙'],disabled:['丙'],extra:['丁'],matching:[]};
  const mixed = await feed(events, state);
  assert.match(mixed.visible, /内容不同.*尚未启用.*客机缺.*另有/);
});
console.log('全部通过: ' + passed + ' 项（联机动态和消息展示）');
