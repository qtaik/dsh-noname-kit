// Render the production online panel with controlled responses; no running DSH or game is changed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const online = source.slice(source.indexOf('    var ONLINE_MODES ='), source.indexOf('    function WorkshopView('));
const makePanel = new Function('React', 'h', 'e', 'fetch', 'location', 'navigator', 'ModalFrame', online + ';return OnlinePanel;');
const h = (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity) });
const e = (tag, className, ...children) => h(tag, { className }, ...children);
const nodes = tree => tree && typeof tree === 'object' ? [tree, ...tree.children.flatMap(nodes)] : [];
const text = tree => tree && typeof tree === 'object' ? tree.children.map(text).join('') : String(tree ?? '');
const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function snapshot({ kernel = {}, bridge = {}, recovery = 'none', runtimeStatus } = {}) {
  return {
    active: true,
    runtimeStatus,
    kernel: { state: 'ok', boundApi: 'http://127.0.0.1:45678', tokenMatches: true, bridgeConfig: 'ok', ...kernel },
    bridge: { online: false, cfg: { transferLimitMB: 300 }, events: [], state: { phase: 'idle' }, ...bridge },
    batchRecovery: { status: recovery }
  };
}

function mount(initial = snapshot(), responses = [], page = { port: '45678', protocol: 'http:' }) {
  const values = [initial], refs = [], calls = [], effects = [], notes = [], states = [];
  let stateIndex = 0, refIndex = 0, dirty = false;
  const React = {
    useId: () => 'online-test',
    useState(value) {
      const index = stateIndex++;
      if (!(index in values)) values[index] = value;
      return [values[index], next => {
        const resolved = typeof next === 'function' ? next(values[index]) : next;
        if (index === 0) states.push(resolved);
        if (typeof resolved === 'string' && /绑定|状态刷新/.test(resolved)) notes.push(resolved);
        if (!Object.is(values[index], resolved)) dirty = true;
        values[index] = resolved;
      }];
    },
    useEffect(effect, dependencies) { if (!dependencies) effects.push(effect); }
  };
  // Ref indices advance even when an existing ref is reused.
  React.useRef = value => {
    const index = refIndex++;
    if (!refs[index]) refs[index] = { current: value };
    return refs[index];
  };
  const fetch = (url, options) => {
    calls.push({ url, options });
    const result = responses.shift();
    if (result instanceof Error) return Promise.reject(result);
    if (typeof result === 'function') return result(url, options);
    return Promise.resolve(result ?? reply({ ok: false, error: 'No controlled response' }, 503));
  };
  const Panel = makePanel(React, h, e, fetch, page, {}, function ModalFrame() {});
  let tree;
  function render() {
    for (let count = 0; count < 8; count++) {
      dirty = false; stateIndex = 0; refIndex = 0; effects.length = 0;
      tree = Panel();
      for (const effect of effects) effect();
      if (!dirty) break;
    }
    assert.doesNotMatch(text(tree), /联机页渲染出错/);
    return tree;
  }
  render();
  return {
    render, calls, notes, states, values,
    tree: () => tree,
    all: () => nodes(tree),
    button: label => nodes(tree).find(node => node.tag === 'button' && text(node) === label),
    update: next => { values[0] = next; render(); }
  };
}

let count = 0;
async function test(name, body) { await body(); count++; console.log('  ✓ ' + name); }

await test('a foreign binding is diagnosed before the generic enable-extension advice', () => {
  const panel = mount(snapshot({ kernel: { boundApi: 'http://127.0.0.1:54258', tokenMatches: false } }));
  assert.match(text(panel.tree()), /游戏配置的端口为 54258，当前 DSH 的心跳端口为 45678/);
  assert.match(text(panel.tree()), /点「绑定到此 DSH」更新连接/);
  assert.doesNotMatch(text(panel.tree()), /一直离线:|自动在线|点「升级内核」并重启游戏即切回/);
  assert.equal(panel.button('绑定到此 DSH').props.disabled, false);
});
await test('Desktop uses the server heartbeat port, even when the page has no HTTP port', () => {
  const desktop = { protocol: 'dsh-app:', hostname: 'app', port: '' };
  const initial = snapshot({ kernel: { boundApi: 'http://127.0.0.1:61515/noname-kit-api' } });
  const panel = mount(initial, [], desktop);
  assert.doesNotMatch(text(panel.tree()), /端口为 80|另一个 DSH|无需重复绑定/);
  panel.update({ ...initial, bridgePort: 61515 });
  assert.match(text(panel.tree()), /已绑定到此 DSH（端口 61515），无需重复绑定。未收到游戏心跳/);
  assert.doesNotMatch(text(panel.tree()), /端口为 80|内核在线|先启动游戏/);
  panel.update({ ...initial, bridgePort: 61234 });
  assert.match(text(panel.tree()), /61515.*61234.*绑定到此 DSH/);
  panel.update({ ...initial, bridgePort: null, bridgeError: '本机心跳服务启动失败：EACCES' });
  assert.match(text(panel.tree()), /本机心跳服务启动失败：EACCES/);
  assert.doesNotMatch(text(panel.tree()), /无需重复绑定/);
});
await test('the web page can have a different port and rebinding the same address does not claim a new connection', async () => {
  const current = { ...snapshot(), bridgePort: 45678 };
  const panel = mount(current, [reply({ ok: true, bridgeBinding: { changed: false } }), reply(current)], { port: '54321', protocol: 'http:' });
  assert.doesNotMatch(text(panel.tree()), /54321/);
  await panel.button('绑定到此 DSH').props.onClick();
  assert.match(panel.notes.at(-1), /已绑定到此 DSH，无需重复绑定/);
  assert.equal(panel.values[0].bridge.online, false);
  assert.equal(panel.calls[1].options.cache, 'no-store');
  panel.update({ ...snapshot({ bridge: { online: true } }), bridgePort: 45678 });
  assert.match(text(panel.tree()), /内核在线/);
  assert.doesNotMatch(text(panel.tree()), /未收到游戏心跳/);
});
await test('localhost and 127.0.0.1 with the same port do not appear as another DSH', () => {
  const panel = mount();
  assert.doesNotMatch(text(panel.tree()), /另一个 DSH|连接凭据与当前 DSH 不一致/);
  assert.match(text(panel.tree()), /若无名杀已打开，请确认/);
});
await test('same-port token mismatch has its own actionable diagnosis', () => {
  const panel = mount(snapshot({ kernel: { tokenMatches: false } }));
  assert.match(text(panel.tree()), /连接凭据与当前 DSH 不一致/);
  assert.doesNotMatch(text(panel.tree()), /若无名杀已打开，请确认/);
});
await test('missing and unreadable bridge configurations prompt the separate binding action', () => {
  for (const kernel of [{ bridgeConfig: 'missing', boundApi: null }, { boundApi: 'invalid' }, { bridgeConfig: 'invalid', tokenMatches: null }]) {
    const panel = mount(snapshot({ kernel }));
    assert.match(text(panel.tree()), /桥配置缺失或无法读取/);
    assert.equal(panel.button('绑定到此 DSH').props.disabled, false);
  }
});
await test('binding is a same-origin JSON request followed by an actual status refresh', async () => {
  const refreshed = snapshot({ kernel: { tokenMatches: true }, bridge: { online: false } });
  const panel = mount(snapshot({ kernel: { tokenMatches: false } }), [reply({ ok: true, bridgeBinding: { baseUrl: 'http://127.0.0.1:45678', changed: true } }), reply(refreshed)]);
  await panel.button('绑定到此 DSH').props.onClick();
  assert.deepEqual(panel.calls.map(call => call.url), ['/noname-kit-api/online/bridge/bind', '/noname-kit-api/online/status']);
  assert.equal(panel.calls[0].options.method, 'POST');
  assert.equal(panel.calls[0].options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(panel.calls[0].options.body), {});
  assert.deepEqual(panel.states, [refreshed]);
  assert.equal(panel.values[0].bridge.online, false);
  assert.match(panel.notes.join('\n'), /绑定已保存。/);
  assert.doesNotMatch(panel.calls.map(call => call.url).join(''), /kernel\/install/);
});
await test('rapid repeated binding clicks make only one write while the first is pending', async () => {
  let complete;
  const panel = mount(snapshot(), [() => new Promise(resolve => { complete = resolve; }), reply(snapshot())]);
  const button = panel.button('绑定到此 DSH'), first = button.props.onClick();
  button.props.onClick();
  assert.equal(panel.calls.length, 1);
  panel.render();
  assert.equal(panel.button('绑定到此 DSH').props.disabled, true);
  complete(reply({ ok: true }));
  await first;
  panel.render();
  assert.equal(panel.button('绑定到此 DSH').props.disabled, false);
});
for (const response of [reply({ ok: false, error: '绑定被拒绝' }, 409), reply({ ok: true }, 500), new Error('network down')]) {
  await test('a failed binding cannot show a saved binding or fabricate online status', async () => {
    const panel = mount(snapshot(), [response]);
    await panel.button('绑定到此 DSH').props.onClick();
    assert.equal(panel.calls.length, 1);
    assert.equal(panel.states.length, 0);
    assert.equal(panel.values[0].bridge.online, false);
    assert.match(panel.notes.join('\n'), /绑定失败/);
    assert.doesNotMatch(panel.notes.join('\n'), /绑定已保存/);
    panel.render();
    assert.equal(panel.button('绑定到此 DSH').props.disabled, false);
  });
}
await test('a status-refresh failure retains the saved-binding acknowledgement without going online', async () => {
  const panel = mount(snapshot(), [reply({ ok: true }), new Error('status unavailable')]);
  await panel.button('绑定到此 DSH').props.onClick();
  assert.match(panel.notes.at(-1), /绑定已保存.*状态刷新失败/);
  assert.equal(panel.states.length, 0);
  assert.equal(panel.values[0].bridge.online, false);
});
await test('missing, unknown and batch-recovery states cannot bind', () => {
  for (const options of [{ kernel: { state: 'missing' } }, { kernel: { state: 'unknown' } }, { recovery: 'required' }]) {
    const panel = mount(snapshot(options));
    const button = panel.button('绑定到此 DSH');
    assert.ok(button);
    assert.equal(button.props.disabled, true);
    if (button.props.onClick) button.props.onClick();
    assert.equal(panel.calls.length, 0);
  }
});
await test('an uninstalled kernel prompts installation before its disabled binding control', () => {
  const panel = mount(snapshot({ kernel: { state: 'missing', boundApi: null, bridgeConfig: 'missing' } }));
  assert.match(text(panel.tree()), /先点「安装内核」/);
  assert.doesNotMatch(text(panel.tree()), /点「绑定到此 DSH」重新保存/);
});
await test('an online kernel remains online based on the real bridge state', () => {
  const panel = mount(snapshot({ bridge: { online: true } }));
  assert.match(text(panel.tree()), /内核在线\(游戏运行中\)/);
  assert.doesNotMatch(text(panel.tree()), /桥配置缺失或无法读取|当前绑定到另一个 DSH/);
});
await test('the transfer-limit editor is under package health and unique without a room', () => {
  const panel = mount();
  const limits = panel.all().filter(node => node.props['data-nnk-transfer-limit']);
  assert.equal(limits.length, 1);
  const manifest = panel.all().find(node => node.props['data-nnk-manifest']);
  assert.ok(nodes(manifest).includes(limits[0]));
  const status = panel.all().find(node => node.props.className?.includes('nnk-online-status'));
  assert.equal(nodes(status).some(node => node.props['data-nnk-transfer-limit']), false);
});
await test('host and guest room modals share one editor and preserve unfinished input across close/reopen', () => {
  for (const role of ['host', 'guest']) {
    const panel = mount(snapshot({ bridge: { online: true, role, cfg: { transferLimitMB: 48 }, state: { phase: role === 'host' ? 'room_open' : 'connected', roomCode: 'ABC234', manifestAvailable: true } } }));
    let input = panel.all().find(node => node.tag === 'input' && node.props.id === 'online-test-transfer-limit');
    assert.equal(input.props.value, '48');
    input.props.onChange({ target: { value: '10' } });
    panel.render();
    const open = panel.all().find(node => node.tag === 'button' && text(node).includes('插件房间('));
    assert.ok(open);
    open.props.onClick(); panel.render();
    assert.equal(panel.all().filter(node => node.props['data-nnk-transfer-limit']).length, 1);
    input = panel.all().find(node => node.tag === 'input' && node.props.id === 'online-test-transfer-limit');
    assert.equal(input.props.value, '10');
    panel.button('收起(连接继续保持,可随时再打开)').props.onClick(); panel.render();
    assert.equal(panel.all().filter(node => node.props['data-nnk-transfer-limit']).length, 1);
    assert.equal(panel.all().find(node => node.tag === 'input' && node.props.id === 'online-test-transfer-limit').props.value, '10');
    assert.equal(panel.calls.length, 0);
  }
});
await test('both a new empty health card and a populated health record include exactly one limit editor', () => {
  const binding = { peerId: 'guest', request: 1, role: 'host' };
  const events = [
    { type: 'manifest_check', data: { ...binding, status: 'pending' } },
    { type: 'manifest_diff', data: { ...binding, verification: 'verified', exts: { missing: [], extra: [], disabled: [], changed: [], unverified: [], matching: ['same'] }, packs: { missing: [] }, cards: { missing: [] } } },
    { type: 'manifest_check', data: { ...binding, status: 'verified' } }
  ];
  for (const history of [[], events]) {
    const panel = mount(snapshot({ bridge: { online: true, events: history } }));
    const manifest = panel.all().find(node => node.props['data-nnk-manifest']);
    assert.equal(nodes(manifest).filter(node => node.props['data-nnk-transfer-limit']).length, 1);
  }
});
await test('exact and line-ending-only kernels stay installed without update-required wording or writes', () => {
  for (const comparison of ['exact', 'line_endings_only']) {
    const panel = mount(snapshot({ kernel: { comparison } }));
    const installed = panel.all().find(node => node.props.className === 'nnk-ok' && text(node).includes('内核已安装'));
    assert.ok(installed);
    if (comparison === 'line_endings_only') assert.match(text(installed), /仅换行格式不同，无需更新/);
    else assert.doesNotMatch(text(installed), /仅换行/);
    assert.doesNotMatch(text(panel.tree()), /插件更新过|升级内核|必须更新|同步内核|修复内核/);
    assert.ok(panel.button('🔁 重装内核'));
    assert.equal(panel.calls.length, 0);
  }
});
await test('matching live kernels keep both room actions available without synchronization', () => {
  for (const comparison of ['exact', 'line_endings_only']) {
    const panel = mount(snapshot({ kernel: { comparison }, bridge: { online: true }, runtimeStatus: 'b0_active' }));
    for (const label of ['🏛 创建 P2P 房间', '🚪 加入房间']) {
      const button = panel.button(label);
      assert.ok(button);
      assert.equal(button.props.disabled, false);
    }
    assert.equal(panel.button('🔄 同步内核'), undefined);
    assert.equal(panel.calls.length, 0);
  }
});
await test('different content offers a neutral synchronization action with backup and complete-restart guidance', () => {
  const panel = mount(snapshot({ kernel: { state: 'stale', comparison: 'different' } }));
  assert.match(text(panel.tree()), /内核内容有差异，同步时会自动备份，重启游戏后即可生效。/);
  const hints = panel.all().filter(node => node.props.className === 'nnk-hint' && /内核内容有差异|自动备份/.test(text(node)));
  assert.equal(hints.length, 1, 'normal synchronization guidance stays in one continuous sentence');
  assert.ok(panel.button('🔄 同步内核'));
  assert.equal(panel.button('⬆️ 升级内核'), undefined);
  assert.doesNotMatch(text(panel.tree()), /插件更新过|该升级|请升级|必须更新|不代表版本一定更旧|可同步当前随包内核/);
  assert.equal(panel.calls.length, 0);
});
await test('synchronization uses the existing install callback once and retains the pending-write barrier', async () => {
  let complete;
  const panel = mount(snapshot({ kernel: { state: 'stale', comparison: 'different' } }), [() => new Promise(resolve => { complete = resolve; })]);
  panel.button('🔄 同步内核').props.onClick();
  panel.render();
  assert.deepEqual(panel.calls.map(call => [call.url, call.options.method]), [['/noname-kit-api/online/kernel/install', 'POST']]);
  assert.equal(panel.button('🔄 同步内核').props.disabled, true);
  assert.equal(panel.button('绑定到此 DSH').props.disabled, true);
  panel.button('绑定到此 DSH').props.onClick();
  assert.equal(panel.calls.length, 1);
  complete(reply({ ok: true }));
  await new Promise(resolve => setImmediate(resolve));
  panel.render();
  assert.equal(panel.button('🔄 同步内核').props.disabled, false);
});
await test('read failures and interrupted installs keep their error ahead of repair guidance', () => {
  for (const kernel of [
    { error: '读取已安装内核失败: EACCES' },
    { recoveryPending: true, error: '上次内核安装中断，请关闭游戏后再次安装以恢复。' },
    { recoveryPending: true }
  ]) {
    const panel = mount(snapshot({ kernel: { state: 'stale', ...kernel } }));
    const error = panel.all().find(node => node.props.className === 'nnk-err');
    assert.ok(error);
    assert.match(text(error), kernel.error ? new RegExp(kernel.error.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : /上次内核安装尚未恢复完成/);
    assert.ok(panel.button('🛠 修复内核'));
    assert.equal(panel.button('🔄 同步内核'), undefined);
    assert.match(text(panel.tree()), /会备份原内核，完成后请完全退出并重启无名杀/);
    assert.doesNotMatch(text(panel.tree()), /内核内容有差异|插件更新过|升级内核/);
    assert.equal(panel.calls.length, 0);
  }
});
await test('restart-required with an installed kernel prioritizes restart, never reinstall, even over transfer flags', () => {
  for (const comparison of ['exact', 'line_endings_only']) {
    for (const bridge of [{}, { cfg: { autoTransfer: false } }, { state: { transferAvailable: true } }]) {
      const panel = mount(snapshot({ kernel: { comparison }, runtimeStatus: 'restart_required', bridge }));
      assert.match(text(panel.tree()), /磁盘内核已就绪.*完全退出并重启无名杀.*无需重复安装/);
      const runtime = panel.all().find(node => node.props.className?.includes('nnk-online-status'));
      assert.doesNotMatch(text(runtime), /自动补传已就绪|本机已关闭自动补传|升级内核|同步内核|修复内核|重装内核/);
      if (comparison === 'line_endings_only') assert.match(text(panel.tree()), /仅换行格式不同，无需更新/);
      assert.equal(panel.all().filter(node => node.tag === 'button' && /安装内核|重装内核|同步内核|修复内核/.test(text(node))).length, 0);
      assert.equal(panel.calls.length, 0);
    }
  }
});
await test('restart-required with different or unreadable disk content first asks to check then synchronize or repair', () => {
  for (const error of [undefined, '读取已安装内核失败: EPERM']) {
    const panel = mount(snapshot({ kernel: { state: 'stale', comparison: error ? undefined : 'different', error }, runtimeStatus: 'restart_required' }));
    assert.match(text(panel.tree()), /请先核对磁盘内核状态；如需同步或修复，会备份原内核，完成后请完全退出并重启无名杀/);
    assert.doesNotMatch(text(panel.tree()), /磁盘内核已就绪|无需重复安装|升级内核/);
    assert.ok(panel.button(error ? '🛠 修复内核' : '🔄 同步内核'));
    if (error) assert.ok(text(panel.tree()).indexOf(error) < text(panel.tree()).indexOf('运行内核状态尚未确认'));
  }
});
await test('missing kernel still offers installation rather than synchronization or repair', () => {
  const panel = mount(snapshot({ kernel: { state: 'missing' }, runtimeStatus: 'offline' }));
  assert.ok(panel.button('📦 安装内核'));
  assert.equal(panel.button('📦 安装内核').props.disabled, false);
  assert.match(text(panel.tree()), /内核未安装/);
  assert.doesNotMatch(text(panel.tree()), /同步内核|修复内核|无需重复安装/);
});
await test('unknown source errors suppress comparison and restart advice while binding remains disabled', () => {
  const panel = mount(snapshot({ kernel: { state: 'unknown', comparison: 'line_endings_only', error: '读取自带内核失败: source unavailable' }, runtimeStatus: 'restart_required' }));
  assert.match(text(panel.tree()), /读取自带内核失败: source unavailable/);
  assert.doesNotMatch(text(panel.tree()), /内核已安装|仅换行|无需更新|磁盘内核已就绪|请先核对磁盘|同步内核|修复内核/);
  assert.equal(panel.button('绑定到此 DSH').props.disabled, true);
  assert.equal(panel.all().filter(node => node.tag === 'button' && /安装内核|同步内核|修复内核/.test(text(node))).length, 0);
});
await test('batch recovery remains first and disables all kernel write controls across comparison states', () => {
  for (const kernel of [
    { state: 'ok', comparison: 'exact' },
    { state: 'ok', comparison: 'line_endings_only' },
    { state: 'stale', comparison: 'different' },
    { state: 'stale', recoveryPending: true, error: '中断修复待处理' },
    { state: 'missing' },
    { state: 'unknown', error: '源读取失败' }
  ]) {
    const state = snapshot({ kernel, recovery: 'required' });
    state.batchRecovery.error = '整批恢复记录待处理';
    const panel = mount(state);
    assert.ok(panel.button('恢复完整批次'));
    assert.ok(text(panel.tree()).indexOf('整批恢复记录待处理') < text(panel.tree()).indexOf('绑定到此 DSH'));
    const controls = panel.all().filter(node => node.tag === 'button' && /安装内核|重装内核|同步内核|修复内核|绑定到此 DSH/.test(text(node)));
    assert.ok(controls.length >= 1);
    for (const button of controls) assert.equal(button.props.disabled, true);
    const bind = panel.button('绑定到此 DSH');
    if (bind.props.onClick) bind.props.onClick();
    assert.equal(panel.calls.length, 0);
  }
});
await test('new comparison wording does not hide foreign-port or token binding diagnostics', () => {
  for (const comparison of ['exact', 'line_endings_only', 'different']) {
    for (const foreign of [true, false]) {
      const panel = mount(snapshot({ kernel: { state: comparison === 'different' ? 'stale' : 'ok', comparison, boundApi: 'http://127.0.0.1:' + (foreign ? '54258' : '45678'), tokenMatches: false } }));
      assert.match(text(panel.tree()), foreign ? /游戏配置的端口为 54258，当前 DSH 的心跳端口为 45678/ : /连接凭据与当前 DSH 不一致/);
      assert.equal(panel.button('绑定到此 DSH').props.disabled, false);
      assert.equal(panel.calls.length, 0);
    }
  }
});
await test('A delayed heartbeat pauses actions without asking for a new binding', () => {
  const panel = mount(snapshot({ bridge: { health: 'delayed', online: false }, runtimeStatus: 'delayed' }));
  assert.match(text(panel.tree()), /心跳延迟/);
  assert.doesNotMatch(text(panel.tree()), /内核离线|重新保存本机绑定/);
  assert.ok(panel.all().find(n => n.tag === 'button' && text(n).includes('创建 P2P 房间')).props.disabled);
  panel.update(snapshot({ bridge: { online: true, health: 'healthy' } }));
  assert.doesNotMatch(text(panel.tree()), /心跳延迟/);
});

await test('Diagnostics retain actionable steps while excluding supplied text, credentials and player identifiers', () => {
  const secret = 'PRIVATE-INPUT';
  const panel = mount(snapshot({ bridge: {
    online: true, health: 'healthy', role: 'host', heartbeatAgeMs: 31,
    delivery: { supported: true, pending: 1, last: { action: secret, status: 'received', attempts: 2, key: secret } },
    cfg: { onlineName: secret, mqttUrl: secret, link: { remote: 'srflx', ip: secret },
      network: { url: secret, username: secret, credential: secret } },
    state: { phase: 'waiting', roomCode: secret, round: { phase: 'waiting', error: secret },
      lastLinkFault: { kind: 'signal', at: Date.now(), stack: secret },
      signalPaths: {primary:'offline', backup:'online'},
      peerLinks: [{peerId:secret,peerLabel:secret,kind:'relay',state:'slow',rtt:550,variation:10,timeouts:0}],
      members: [{ slot: 1, phase: 'paused', peerId: secret, retryAttempt: secret }, { slot: 2, phase: secret }] },
    events: [{ type: 'error', data: { message: secret } }]
  } }));
  assert.match(text(panel.tree()), /房号信令/);
  panel.button('导出诊断报告').props.onClick();
  panel.render();
  const raw = panel.all().find(n => n.tag === 'textarea' && n.props.readOnly && n.props.value.includes('online-diagnostics')).props.value;
  assert.doesNotMatch(raw, /PRIVATE-INPUT|127\.0\.0\.1|45678|peerId|retryAttempt/);
  const report = JSON.parse(raw);
  assert.equal(report.delivery.action, undefined);
  assert.equal(report.delivery.operation, null);
  assert.equal(report.delivery.attempts, 2);
  assert.equal(report.kernel.ageMs, 31);
  assert.equal(report.room.lastFault, 'signal');
  assert.equal(report.room.linkType, 'srflx');
  assert.deepEqual(report.room.signal, ['offline','online']);
  assert.deepEqual(report.room.links, [{type:'relay',rttMs:550,variationMs:10,timeouts:0,state:'slow'}]);
  assert.deepEqual(report.room.seats.map(m => m.phase), ['paused', null]);
  assert.equal(panel.calls.length, 0);
});
console.log('全部通过: ' + count + ' 项（生产界面与受控响应；不替代真实 DSH 验证）');
