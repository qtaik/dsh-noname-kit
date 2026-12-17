import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {fixture, enter, enrollment, drain, until, runCases, source} from './fixtures/keepalive-lifecycle.mjs';

const tests = [];
function test(description, fn) {
  tests.push([description, async () => {
    const f = fixture();
    try {
      const nnk = {modules:{}};
      runInNewContext(source('signaling'), {window:{__nnk__:nnk}, crypto, TextEncoder, TextDecoder, btoa, atob});
      const signaling = {...nnk.modules.signaling, ...f.signaling};
      async function setup(method = 'room', {legacy, unseated, current = () => true} = {}) {
        const received = {host:[], guest:[]};
        const options = role => ({
          seatRecovery: legacy && role === 'guest' ? null : {mode:method, signaling, isCurrent:current, onChange(){}},
          onGame: raw => received[role].push(raw),
          onControl: frame => received[role].push(frame.type)
        });
        const pair = await f.pair({method, hostOptions:options('host'), guestOptions:options('guest')});
        if (!unseated) {
          enter(pair.hs, pair.hostRecord, pair.host);
          enter(pair.gs, pair.guestRecord, pair.guest, {local:5,remote:3});
        }
        pair.pub?.endAndClearRetained('discovery no longer required');
        return {...pair, received};
      }
      await fn(f, setup);
    } finally { await f.close(); }
  }]);
}
const waitCode = async owner => {
  await until(() => owner.seatRecovery.view()?.code, 'encrypted seat code');
  return owner.seatRecovery.view().code;
};
const submit = (owner, code) => owner.seatRecovery.submit(owner.seatRecovery.view().recoveryId, code);
const restored = (host, guest) => until(() => !host.stopped && !guest.stopped &&
  !host.seatRecovery.active && !guest.seatRecovery.active && host.link.readyState === 'open' && guest.link.readyState === 'open', 'replacement channels');

test('关闭原连接后保留双方原座位，按序补齐在途及断线期间的游戏帧和控制帧', async (f, setup) => {
  const {host, guest, hs, gs, hostRecord, guestRecord, received} = await setup();
  const before = [hs.snapshot(), gs.snapshot()];
  const original = host.actualIdentity(), staleClose = original.link.onclose, staleFailure = original.pc.onconnectionstatechange;
  host.sendGame(host.currentScope, 'before');
  await drain();
  host.sendGame(host.currentScope, 'flight');
  guest.sendGame(guest.currentScope, 'reply');
  guest.pc.fail();
  assert(host.snapshot().recovering && guest.snapshot().recovering);
  assert(hs.isEntered(hostRecord.peerId) && gs.isEntered(guestRecord.peerId));
  host.sendControl('action', {});
  host.sendGame(host.currentScope, 'during');
  await restored(host, guest);
  staleClose(); staleFailure();
  host.sendGame(host.currentScope, 'after');
  await drain();
  assert.deepEqual(received.guest, ['before','flight','action','during','after']);
  assert.deepEqual(received.host, ['reply']);
  assert.deepEqual([hs.snapshot(), gs.snapshot()], before);
  for (const field of ['pc','link','ping']) assert.notEqual(original[field], host[field]);
  assert.equal(host.snapshot().reconnectAttempts, 1);
  assert.equal(host.seatRecovery.queue.length, 0);
  assert.equal(f.brokerSessions.size, 0);
  assert(f.messages.filter(x => x.topic.includes('/seat/')).every(x => !x.retain));
  assert.equal(host.snapshot().stopEvents, 0);
});

test('对方已收到但回执丢失时不重复出牌，连续断线后不会倒退', async (f, setup) => {
  const {host, guest, received} = await setup();
  for (let i = 1; i <= 3; i++) {
    guest.link.send = () => {};
    host.sendGame(host.currentScope, 'once' + i);
    await drain();
    assert.equal(host.seatRecovery.queue.length, 1);
    host.ping.close();
    await restored(host, guest);
    assert.equal(host.seatRecovery.queue.length, 0);
  }
  assert.deepEqual(received.guest, ['once1','once2','once3']);
  assert.equal(host.snapshot().reconnectAttempts, 3);
});

test('邀请码只用本地交换，拒绝串座、过期请求、重复及上次断线的密文', async (f, setup) => {
  const a = await setup('invite'), b = await setup('invite');
  a.guest.link.close(); b.host.pc.fail();
  const offer = await waitCode(a.host);
  assert.match(offer, /^NNKR1\.[A-Za-z0-9_-]+$/);
  assert(!offer.includes('fixture:'));
  await assert.rejects(submit(b.guest, offer), /恢复码/);
  await assert.rejects(a.guest.seatRecovery.submit('retired', offer), /失效/);
  await assert.rejects(submit(a.guest, offer.slice(0, -9)), /恢复码/);
  await submit(a.guest, offer);
  await assert.rejects(submit(a.guest, offer), /恢复码/);
  const answer = await waitCode(a.guest);
  await assert.rejects(submit(b.host, answer), /恢复码/);
  await submit(a.host, answer);
  await restored(a.host, a.guest);
  a.guest.link.close();
  await assert.rejects(submit(a.host, answer), /恢复码/);
  await assert.rejects(submit(a.guest, offer), /恢复码/);
  await submit(a.guest, await waitCode(a.host));
  await submit(a.host, await waitCode(a.guest));
  await restored(a.host, a.guest);
  assert.equal(f.messages.length, 0);
  assert.equal(f.brokerSessions.size, 0);
});

test('未完成原生入座或旧版对端不启用原座恢复', async (f, setup) => {
  for (const options of [{legacy:true}, {unseated:true}]) {
    const {host, guest} = await setup('invite',options);
    host.pc.fail();
    assert(host.stopped && guest.stopped);
    assert.equal(host.snapshot().reconnectAttempts, 0);
  }
});
test('等待期间退出、撤销座位或原窗口已换局时销毁候选连接', async (f, setup) => {
  for (const stop of ['leave','retire','new']) {
    let current = true;
    const {host, guest, hs, hostRecord} = await setup('invite', {current:() => current});
    host.pc.fail();
    const code = await waitCode(host);
    const pc = host.seatRecovery.active.candidate.pc;
    if (stop === 'leave') hs.stopAll();
    if (stop === 'retire') hs.retireEnrollment(hostRecord.peerId, enrollment);
    if (stop === 'new') {
      const original = guest.seatRecovery.view().recoveryId;
      current = false;
      assert.equal(guest.seatRecovery.view(), null);
      await assert.rejects(guest.seatRecovery.submit(original, code), /失效/);
      f.timers.fire(2500);
      assert(guest.stopped);
    }
    assert(host.stopped && pc.closed);
    assert.equal(host.seatRecovery.view(), null);
  }
});
test('自动和手动恢复期限到达后释放座位与信令，迟到回调不能重新入座', async (f, setup) => {
  for (const mode of ['room','invite']) {
    const {host, guest, hs, gs} = await setup(mode);
    host.pc.fail();
    f.timers.fire(mode === 'room' ? 90000 : 180000);
    await drain();
    assert(host.stopped && guest.stopped);
    assert.equal(hs.snapshot().length + gs.snapshot().length, 0);
    assert.match(host.stopReason,/超时/);
    assert.equal(f.brokerSessions.size, 0);
  }
});
test('恢复时不能跳过无法补齐的消息，积压有明确上限', async (f, setup) => {
  const {host,guest} = await setup('invite');
  host.link.send = () => {};
  for (let i=0; i<1025; i++) host.sendGame(host.currentScope, 'missing');
  host.pc.fail();
  await submit(guest, await waitCode(host));
  await submit(host, await waitCode(guest));
  await drain();
  assert(host.stopped);
  assert.match(host.stopReason,/补齐/);
  const {host:h} = await setup('invite');
  h.link.close();
  const raw = 'x'.repeat(900000);
  for (let i=0; i<4; i++) h.sendGame(h.currentScope,raw);
  assert.throws(() => h.sendGame(h.currentScope,raw), /上限/);
  assert(h.stopped);
  assert.equal(h.seatRecovery.bytes, 0);
});

test('房号信令暂时丢失时重试原协商，不重复申请游戏座位', async (f, setup) => {
  const {host, guest, hs, gs} = await setup();
  const api = host.seatRecovery.signaling, open = api.openRoomSession;
  let blocked = true;
  api.openRoomSession = async (...args) => {
    const session = await open(...args), publish = session.publish.bind(session);
    session.publish = (...values) => blocked ? Promise.resolve() : publish(...values);
    return session;
  };
  host.link.close();
  await drain();
  assert(host.snapshot().recovering && guest.snapshot().recovering);
  assert.equal(f.brokerSessions.size, 2);
  const first = host.seatRecovery.active.candidate;
  f.timers.fire(2500);
  await drain();
  assert.equal(host.seatRecovery.active.candidate, first);
  blocked = false;
  f.timers.fire(2500);
  await restored(host, guest);
  assert.equal(host.pc, first.pc);
  assert.equal(hs.resourceSnapshot().entered, 1);
  assert.equal(gs.resourceSnapshot().entered, 1);
  assert.equal(f.brokerSessions.size, 0);
});

test('房号恢复切换到手动码时保留截止时间，废弃旧请求并只补发一次', async (f, setup) => {
  const {host,guest,received} = await setup();
  guest.pc.fail();
  const first = host.seatRecovery.view();
  host.sendGame(host.currentScope, 'queued');
  host.seatRecovery.useCodes(first.recoveryId);
  guest.seatRecovery.useCodes(guest.seatRecovery.view().recoveryId);
  assert.equal(host.seatRecovery.view().until,first.until);
  assert.throws(() => host.seatRecovery.useCodes(first.recoveryId));
  assert.notEqual(host.seatRecovery.view().recoveryId,first.recoveryId);
  await submit(guest, await waitCode(host));
  await submit(host, await waitCode(guest));
  await restored(host, guest);
  await drain();
  assert.deepEqual(received.guest,['queued']);
  assert.equal(host.seatRecovery.mode,'room');
  assert.equal(f.brokerSessions.size,0);
});

await runCases(tests);
