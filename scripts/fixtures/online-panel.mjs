// Render the actual OnlinePanel with deterministic React hooks and API replies.
// This checks UI state/clicks, not native DSH, signaling or P2P connectivity.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { nodes as walk } from './source-functions.mjs';

const source = fs.readFileSync(new URL('../../client.js', import.meta.url), 'utf8');
const { parse } = createRequire(import.meta.url)('acorn');
const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
const declarations = [...walk(ast)];
const modes = declarations.find(n => n.type === 'VariableDeclaration' && n.declarations.some(d => d.id.name === 'ONLINE_MODES'));
const panels = declarations.filter(n => n.type === 'FunctionDeclaration' && n.id.name === 'OnlinePanel');
assert.ok(modes && panels.length === 1 && modes.end < panels[0].start, 'Expected room modes and one OnlinePanel');
const body = source.slice(modes.start, panels[0].end);
const text = value => Array.isArray(value) ? value.map(text).join('') : value && typeof value === 'object' ? text(value.children) : value == null || value === false ? '' : String(value);
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' ? [value, ...nodes(value.children)] : [];
const h = (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity) });
const e = (tag, className, ...children) => h(tag, { className }, ...children);
const status = (state = {}, role = '', online = true, events = []) => ({
  active: true, kernel: { state: 'ok' }, batchRecovery: { status: 'none' },
  bridge: { online, role, state: { phase: 'idle', ...state }, events, cfg: {} },
});
const members = mode => ({ type: 'room_members', ts: Date.now(), data: {
  mode, nextMode: mode, capacity: mode === 'single' ? 2 : 8,
  list: [{ name: 'Host', role: 'host' }, { name: 'Guest', role: 'guest' }],
} });
async function mount(initial, avatars = []) {
  let current = initial, cursor = 0, dirty = false, tree;
  let now = Date.now();
  class FixtureDate extends Date { static now() { return now; } }
  const hooks = [], effects = [], intervals = [], commands = [], copied = [], confirms = [], errors = [];
  let commandReply = { ok: true };
  const React = {
    useState(initialValue) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = { value: typeof initialValue === 'function' ? initialValue() : initialValue };
      const slot = hooks[index];
      return [slot.value, value => { const next = typeof value === 'function' ? value(slot.value) : value; if (!Object.is(next, slot.value)) { slot.value = next; dirty = true; } }];
    },
    useRef(value) { return this.useState(() => ({ current: value }))[0]; },
    useId() { return this.useState('invite-ui-fixture')[0]; },
    useEffect(fn, deps) {
      const index = cursor++, previous = hooks[index];
      if (!previous || !deps || !previous.deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        hooks[index] = { deps: deps && deps.slice() }; effects.push(fn);
      }
    },
  };
  const fetch = async (url, options) => {
    if (url.endsWith('/online/status')) return { ok: true, json: async () => current };
    if (url.endsWith('/online/avatars')) return { ok: true, status: 200, json: async () => ({ ok: true, avatars }) };
    if (url.endsWith('/online/command')) { commands.push(JSON.parse(options.body)); return { ok: commandReply.ok, json: async () => commandReply }; }
    throw Error('Unexpected UI fixture request: ' + url);
  };
  const OnlinePanel = new Function('React', 'fetch', 'h', 'e', 'ModalFrame', 'window', 'navigator', 'location', 'setInterval', 'clearInterval', 'console', 'Date', body + '\nreturn OnlinePanel;')(
    React, fetch, h, e, function ModalFrame() {},
    { confirm(message) { confirms.push(message); return true; } },
    { clipboard: { writeText(value) { copied.push(value); return Promise.resolve(); } } },
    { protocol: 'http:', port: '12345' }, fn => { intervals.push(fn); return intervals.length; }, () => {},
    { error: (...values) => errors.push(values), log() {} }, FixtureDate,
  );
  async function flush() {
    for (let i = 0; i < 30; i++) {
      await Promise.resolve(); await Promise.resolve();
      if (!dirty && !effects.length && i > 5) break;
      if (dirty || i === 0) { dirty = false; cursor = 0; tree = OnlinePanel(); }
      effects.splice(0).forEach(fn => fn());
    }
    assert.equal(errors.length, 0, 'Actual renderer should not fall back to a caught render error');
    return tree;
  }
  dirty = true; await flush();
  const all = () => nodes(tree);
  const find = label => all().find(node => node.tag === 'button' && text(node) === label);
  return {
    commands, copied, confirms, all, text: () => text(tree), button: find,
    async click(label) { const button = find(label); assert.ok(button, 'Button exists: ' + label); if (button.props.disabled) return false; button.props.onClick(); await flush(); return true; },
    async change(predicate, value) { const node = all().find(predicate); assert.ok(node, 'Editable field exists'); node.props.onChange({ target: { value } }); await flush(); },
    async update(next) { current = next; intervals.forEach(fn => fn()); await flush(); },
    async advance(ms) { now += ms; dirty = true; await flush(); },
    async openIdentity() { const fold = all().find(node => node.props.role === 'button' && text(node).includes('人物标识')); assert.ok(fold); fold.props.onClick(); await flush(); },
    async openSignaling() { const fold = all().find(node => node.props.role === 'button' && text(node).includes('信令服务器')); assert.ok(fold); fold.props.onClick(); await flush(); },
    reply(next) { commandReply = next; },
    async openRoom() { const opener = all().find(node => node.tag === 'button' && text(node).startsWith('🏛 插件房间(')); assert.ok(opener, 'Room opener exists without requiring a public code'); opener.props.onClick(); await flush(); },
  };
}

export { mount, status, members };
