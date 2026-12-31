import testPaths from './fixtures/test-paths.cjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workshopHandler} from './fixtures/workshop-handler.mjs';
import {createBridgeSession} from '../src/online.js';
import {batchStatus,revokeBatch} from '../src/batch.js';
const bridge=createBridgeSession({token:'peer-test'}),binding={session:'a'.repeat(32),peerSession:'b'.repeat(32),proposal:'c'.repeat(32),digest:'d'.repeat(64)};
bridge.poll({state:{batchProposals:[binding]}});
const handler=workshopHandler({bridge,bridgeToken:bridge.token,active:true,nonameDir:testPaths.testPath("temp/no-peer-transaction"),revokeBatch,batchStatus,kernelStatus:()=>({}),bundledKernelVersion:()=>'',kernelRuntimeStatus:()=>({}),readSettingsFile:()=>({})});
async function request(url,peer,origin,command){let status,value;await handler({url,method:command?'POST':'GET',headers:{host:'127.0.0.1:34567','content-type':'application/json',...(origin===undefined?{}:{origin})},socket:{remoteAddress:peer},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(command))}},{writeHead:s=>status=s,end:s=>value=JSON.parse(s)});return {status,value}}
let passed=0;async function test(label,fn){await fn();passed++;console.log('  ✓ '+label)}
await test('offline diagnostics include plugin and game directory versions without re-reading on each poll', async () => {
  let reads = 0;
  const offline = workshopHandler({bridge,active:true,nonameDir:'game',kernelStatus:()=>({state:'missing'}),
    bundledKernelVersion:()=>'0.3.101',kernelRuntimeStatus:()=>'',readSettingsFile:()=>({}),batchStatus:()=>({}),
    readNonameVersion:async dir=>{assert.equal(dir,'game'); reads++; return '1.11.7'}});
  for (let i=0;i<2;i++) {
    let data;
    await offline({url:'/noname-kit-api/online/status',method:'GET',headers:{host:'127.0.0.1:34567'},socket:{remoteAddress:'127.0.0.1'}},
      {writeHead:code=>assert.equal(code,200),end:body=>data=JSON.parse(body)});
    assert.equal(data.gameVersion,'1.11.7');
    assert.match(data.pluginVersion,/^\d+\.\d+\.\d+/);
  }
  assert.equal(reads,1);
});
await test('icon route resolves the entry module asset and respects the cached ETag', async () => {
  async function icon(headers = {}) {
    let status, response, bytes;
    await handler({
      url: '/noname-kit-api/icon.png', method: 'GET',
      headers: {host: '127.0.0.1:34567', ...headers}, socket: {remoteAddress: '127.0.0.1'},
    }, {
      writeHead(code, values) { status = code; response = values; },
      end(data) { bytes = data; },
    });
    return {status, response, bytes};
  }
  const first = await icon();
  assert.equal(first.status, 200);
  assert.equal(first.response['content-type'], 'image/png');
  assert.deepEqual(first.bytes, readFileSync(new URL('../docs/icon-small.png', import.meta.url)));
  assert.ok(first.response.etag);
  const cached = await icon({'if-none-match': first.response.etag});
  assert.equal(cached.status, 304);
  assert.equal(cached.bytes, undefined);
});
for(const origin of [undefined,'https://outside.invalid','http://127.0.0.1:34567'])await test('remote peer rejected for commands and sensitive reads, Origin='+origin,async()=>{
  assert.equal((await request('/noname-kit-api/online/command','192.0.2.20',origin,{action:'batch_decision',args:{...binding,yes:true}})).status,403);
  assert.equal((await request('/noname-kit-api/online/status','192.0.2.20',origin)).status,403);
  assert.equal(bridge.poll({}).commands.length,0);
});
await test('missing trusted peer is rejected even with matching Origin',async()=>assert.equal((await request('/noname-kit-api/online/status',undefined,'http://127.0.0.1:34567')).status,403));
for(const peer of ['127.0.0.1','::1','::ffff:127.0.0.1'])await test('actual local peer can read binding and submit explicit bound decision '+peer,async()=>{
  bridge.poll({state:{batchProposals:[binding]}});assert.equal((await request('/noname-kit-api/online/status',peer,'http://127.0.0.1:34567')).status,200);
  assert.equal((await request('/noname-kit-api/online/command',peer,'http://127.0.0.1:34567',{action:'batch_decision',args:{...binding,yes:true}})).status,200);
  const commands=bridge.poll({}).commands;assert.equal(commands.length,1);assert.equal(JSON.stringify(commands[0].args),JSON.stringify({...binding,yes:true}));
});
await test('local peer does not bypass cross-origin read or command protection',async()=>{assert.equal((await request('/noname-kit-api/online/status','127.0.0.1','https://outside.invalid')).status,403);assert.equal((await request('/noname-kit-api/online/command','127.0.0.1','https://outside.invalid',{action:'batch_decision',args:{...binding,yes:true}})).status,403)});
await test('game bridge remains independently token authenticated',async()=>assert.equal((await request('/noname-kit-api/online/bridge','127.0.0.1','http://127.0.0.1:8089',{token:'incorrect'})).status,403));
await test('bridge token cannot expose commands to a remote peer with claimed local Origin',async()=>assert.equal((await request('/noname-kit-api/online/bridge','192.0.2.20','http://127.0.0.1:8089',{token:bridge.token})).status,403));
console.log(`全部通过: ${passed} 项`);
