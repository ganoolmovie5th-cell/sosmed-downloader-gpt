const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
function setup(fetch) {
  const context = vm.createContext({Blob, TextEncoder, Uint8Array, DataView, AbortController, URL, setTimeout, clearTimeout, fetch});
  vm.runInContext(fs.readFileSync('public/downloads.js','utf8') + '\nglobalThis.api = {makeZip,fetchMedia,fileName,downloadError};', context);
  return context.api;
}
test('ZIP opens in a standard reader and preserves binary bytes and filenames', async () => {
  const api = setup(); const bytes = new Uint8Array([0,1,255,128,10]);
  const blob = await api.makeZip([{name:'sosmed-1.jpg',bytes},{name:'sosmed-2.mp4',bytes}]);
  const result = spawnSync('python3',['-c',"import sys,zipfile,io; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; assert z.namelist()==['sosmed-1.jpg','sosmed-2.mp4']; assert z.read('sosmed-2.mp4')==bytes([0,1,255,128,10])"],{input:Buffer.from(await blob.arrayBuffer())});
  assert.equal(result.status,0,result.stderr.toString());
});
test('download checks MIME and both declared and streamed size', async () => {
  for (const response of [new Response('bad',{headers:{'content-type':'text/html'}}),new Response('abc',{headers:{'content-type':'image/jpeg','content-length':'99'}}),new Response('abcdef',{headers:{'content-type':'image/jpeg'}})]) {
    await assert.rejects(setup(async()=>response).fetchMedia({url:'https://example.com/a'},5));
  }
});
test('failed request can retry and successful bytes are unchanged', async () => {
  let attempt=0; const api=setup(async()=>++attempt===1 ? new Response('',{status:403}) : new Response('abc',{headers:{'content-type':'image/jpeg'}}));
  await assert.rejects(api.fetchMedia({url:'https://example.com/a'},10));
  const blob=await api.fetchMedia({url:'https://example.com/a'},10);
  assert.equal(await blob.text(),'abc'); assert.equal(api.fileName({type:'image'},1,blob.type),'sosmed-media-01.jpg');
  assert.equal(api.fileName({type:'audio'},2,'video/mp4'),'sosmed-media-02.m4a');
});
test('external cancellation stops network download and ZIP packing', async () => {
  const controller = new AbortController();
  const api = setup((_url, options) => new Promise((_resolve,reject) => {
    options.signal.addEventListener('abort',()=>reject(new Error('aborted')), {once:true});
  }));
  const pending = api.fetchMedia({url:'https://example.com/a'},10,()=>{},controller.signal);
  controller.abort(); await assert.rejects(pending);
  await assert.rejects(api.makeZip([{name:'a.jpg',bytes:new Uint8Array(100)}],controller.signal));
});
test('download reports bytes with source total when supplied', async () => {
  const updates=[]; const api=setup(async()=>new Response('abc',{headers:{'content-type':'image/jpeg','content-length':'3'}}));
  await api.fetchMedia({url:'https://example.com/a'},10,(bytes,total)=>updates.push([bytes,total]));
  assert.deepEqual(updates,[[3,3]]);
});

test('filenames identify source without tracking tokens and errors stay safe', () => {
  const api = setup();
  assert.equal(api.fileName({source:'https://www.instagram.com/p/ABC/?token=secret',type:'image'},2,'image/jpeg'),'sosmed-instagram-p-ABC-02.jpg');
  assert.equal(api.fileName({source:'https://www.facebook.com/photo.php?fbid=456&secret=token',type:'image'},1,'image/png'),'sosmed-facebook-456-01.png');
  assert.ok(!api.downloadError(new Error('secret token')).includes('secret'));
  assert.match(api.downloadError({name:'TimeoutError'}),/waktu/);
});

test('dated filenames use local date and retain source identity and safe extension',()=>{
  const api=setup(), item={source:'https://www.tiktok.com/@demo/video/123',type:'video'};
  assert.equal(api.fileName(item,2,'video/mp4','dated',new Date(2026,11,1)), 'sosmed-2026-12-01-tiktok-demo-video-123-02.mp4');
  assert.match(api.fileName(item,2,'video/mp4','unknown'),/^sosmed-tiktok-/);
});
