import {normalizeSignalingUrl} from './signaling-config.js';

const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value,key));

export function networkRequest(input) {
  if (input?.kind === 'backup' && exact(input, ['kind','url']) && typeof input.url === 'string') {
    const url = input.url.trim() ? normalizeSignalingUrl(input.url) : '';
    if (url && (new URL(url).username || new URL(url).password)) throw Error('备用信令地址不能包含账号或密码');
    return {kind:'backup',url};
  }
  if (input?.kind === 'disable' && exact(input, ['kind'])) return {kind:'disable'};
  if (!['save','test'].includes(input?.kind) || !exact(input, ['kind','url','username','credential']) ||
      !['url','username','credential'].every(key => typeof input[key] === 'string' && !/[\x00-\x1f\x7f]/.test(input[key]))) {
    throw Error('请检查中继设置');
  }
  const url = input.url.trim(), username = input.username.trim();
  const match = /^(turns?):(\[[a-f\d:]+\]|[a-z\d.-]+)(?::(\d{1,5}))?(?:\?transport=(udp|tcp))?$/i.exec(url);
  if (!match || url.length > 300 || (match[3] && (+match[3] < 1 || +match[3] > 65535)) ||
      (/^turns:/i.test(url) && /transport=udp$/i.test(url))) throw Error('请填写有效的 turn: 或 turns: 地址和端口');
  try {
    const host = new URL('https://' + match[2]).hostname;
    if (!host.startsWith('[') && (host.length > 253 ||
        host.split('.').some(label => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label)))) throw Error();
  } catch { throw Error('请检查中继主机地址'); }
  if (!username || username.length > 256 || input.credential.length > 1024) throw Error('请检查中继用户名和密码');
  return {kind:input.kind,url,username,credential:input.credential};
}

// Keep credentials out of the game profile, room messages, status and diagnostic exports.
async function access(dbName, mode, key, value) {
  return new Promise((resolve,reject) => {
    let db, tx, done = false;
    const finish = (ok, result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      db?.close();
      if (ok) resolve(result);
      else reject(Error('无法访问本机联机设置，请检查游戏存储'));
    };
    const timer = setTimeout(() => { try { tx?.abort(); } catch {} finish(false); }, 3500);
    try {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('options');
      request.onerror = request.onblocked = () => finish(false);
      request.onsuccess = () => {
        db = request.result;
        if (done) { db.close(); return; }
        try {
          tx = db.transaction('options', mode);
          const store = tx.objectStore('options');
          const op = mode === 'readonly' ? store.get(key) : value ? store.put(value,key) : store.delete(key);
          tx.oncomplete = () => finish(true, op.result);
          tx.onabort = tx.onerror = () => finish(false);
        } catch { finish(false); }
      };
    } catch { finish(false); }
  });
}

async function sealTurn(server) {
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256}, false, ['encrypt','decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(server));
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes);
  return {key,iv,ciphertext};
}
async function readTurn(record) {
  const raw = await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},record.key,record.ciphertext);
  const {url,username,credential} = networkRequest(JSON.parse(new TextDecoder().decode(raw)));
  if (!credential) throw Error('无效的本机配置');
  return {urls:url,username,credential};
}

// Gathering an actual relay candidate verifies allocation, not reachability of another player.
export function testTurn(server, Pc = globalThis.RTCPeerConnection) {
  return new Promise(resolve => {
    let pc, finished = false;
    const finish = ok => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (pc) { pc.onicecandidate = pc.onicegatheringstatechange = null; try { pc.close(); } catch {} }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 12000);
    try {
      pc = new Pc({iceServers:[server],iceTransportPolicy:'relay'});
      pc.onicecandidate = event => {
        if (event.candidate?.type === 'relay' || / typ relay(?: |$)/.test(event.candidate?.candidate || '')) finish(true);
        else if (!event.candidate) finish(false);
      };
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') finish(false); };
      pc.createDataChannel('turn-probe');
      pc.createOffer().then(offer => { if (!finished) return pc.setLocalDescription(offer); }).catch(() => finish(false));
    } catch { finish(false); }
  });
}

export async function localNetwork(prefix) {
  const dbName = 'nnk.network.' + String(prefix || 'default');
  let backup = '', server = null, testing = false, note = '', failed = false;
  async function hasSettings() {
    if (typeof indexedDB === 'undefined') return false;
    if (!indexedDB.databases) return true;
    // Optional network settings must not block startup when the browser storage service hangs.
    let timer;
    try {
      const databases = await Promise.race([indexedDB.databases(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error('读取超时')), 3500); })]);
      return databases.some(db => db.name === dbName);
    } finally { clearTimeout(timer); }
  }
  try {
    if (await hasSettings()) {
      const [url, record] = await Promise.all(['backup','turn'].map(k => access(dbName,'readonly',k)));
      if (url) backup = networkRequest({kind:'backup',url}).url;
      if (record) server = await readTurn(record);
    }
  } catch {
    note = '本机网络设置未能完整读取，未加载的设置已停用。';
    failed = true;
  }
  return {
    backupUrl: () => backup,
    iceServer: () => server && {...server},
    view: () => ({enabled:!!server, url:server?.urls || '', username:server?.username || '', backup, testing, note, failed}),
    async apply(request, current) {
      const input = networkRequest(request);
      if (!current()) throw Error('本次设置已失效');
      if (testing) throw Error('中继正在测试，请稍候');
      const report = (message, error = false) => { note = message; failed = error; };
      if (input.kind === 'test' || input.kind === 'save') {
        if (!input.credential && server?.urls === input.url && server.username === input.username) input.credential = server.credential;
        if (!input.credential) { report('首次设置或更改地址、账号时请填写密码。',true); return; }
      }
      if (input.kind === 'test') {
        testing = true;
        report('正在向中继服务器申请测试地址…');
        testTurn({urls:input.url,username:input.username,credential:input.credential}).then(ok => {
          testing = false;
          if (current()) report(ok ? '已获得中继地址。测试不会更改已保存的设置。' : '未获得中继地址，请检查地址、凭据和网络。', !ok);
          else report('');
        });
        return;
      }
      try {
        const item = input.kind === 'backup' ? input.url : input.kind === 'save' ? await sealTurn(input) : null;
        if (!current()) return;
        await access(dbName, 'readwrite', input.kind === 'backup' ? 'backup' : 'turn', item);
        if (input.kind === 'backup') {
          backup = input.url;
          report(backup ? '备用信令已保存，下次建房或加入时启用。' : '已移除备用信令。');
        } else {
          server = item ? {urls:input.url,username:input.username,credential:input.credential} : null;
          report(server ? '已保存到本机，后续新连接可使用中继。' : '已关闭中继并清除本机凭据，现有连接不变。');
        }
      } catch {
        report('未能保存设置，请检查游戏本地存储。',true);
        throw Error('本机网络设置保存失败');
      }
    }
  };
}
