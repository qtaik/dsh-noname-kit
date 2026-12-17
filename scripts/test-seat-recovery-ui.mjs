import assert from 'node:assert/strict';
import {mount, status, members} from './fixtures/online-panel.mjs';

const code = 'NNKR1.' + 'a'.repeat(128);
function sample(role, mode, value = '', online = true) {
  const row = {role, mode, peerLabel:'原玩家', peerId:'peer-one', recoveryId:'attempt-one', until:Date.now()+90000, code:value};
  return status({phase:role === 'host' ? 'room_open' : 'connected', roomCode:'ABC234', lobbyOpen:true,
    round:{phase:'playing'}, seatRecoveries:[row]},role,online,[members('identity')]);
}
function submit(panel) {
  const forms = panel.all().filter(x => x.tag === 'form' && x.props.onSubmit);
  assert.equal(forms.length,1);
  forms[0].props.onSubmit({preventDefault(){},currentTarget:{elements:{namedItem(key){
    assert.equal(key, 'seatCode');
    return {value:'  ' + code + ' '};
  }}}});
  assert.deepEqual(panel.commands.at(-1),{action:'resume_seat',args:{peerId:'peer-one', recoveryId:'attempt-one', code}});
}

const auto = await mount(sample('host','room'));
assert.match(auto.text(),/原玩家.*自动重连/);
assert(!auto.button('复制座位恢复码'));
await auto.openRoom();
assert.equal(auto.text().split('正在恢复原座位').length,2);
assert.equal(auto.commands.length,0);
const host = await mount(sample('host','invite',code));
await host.click('复制座位恢复码');
assert.equal(host.copied.at(-1),code);
assert(!host.text().includes(code));
submit(host);
const guest = await mount(sample('guest','invite'));
assert(guest.button('生成恢复回执'));
submit(guest);
await guest.update(sample('guest','invite',code));
await guest.click('复制恢复回执');
assert.equal(guest.copied.at(-1),code);
assert(!guest.button('生成恢复回执'));
await guest.update(sample('guest','invite',code,false));
assert(!guest.button('复制恢复回执'));
await host.advance(180000);
assert(!host.button('接收恢复回执') && !host.button('复制座位恢复码'));
await auto.update(status({phase:'connected',seatRecoveries:[]},'guest'));
assert.doesNotMatch(auto.text(),/正在恢复原座位/);
console.log('全部通过: 5 项');
