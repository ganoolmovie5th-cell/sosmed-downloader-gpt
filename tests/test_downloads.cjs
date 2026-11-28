const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
function setup(fetch) {
  const context = vm.createContext({Blob, TextEncoder, Uint8Array, DataView, AbortController, setTimeout, clearTimeout, fetch});
  vm.runInContext(fs.readFileSync('public/downloads.js','utf8') + '\nglobalThis.api = {makeZip,fetchMedia,fileName};', context);
  return context.api;
}
test('ZIP opens in a standard reader and preserves binary bytes and filenames', async () => {
  const api = setup(); const bytes = new Uint8Array([0,1,255,128,10]);
  const blob = api.makeZip([{name:'sosmed-1.jpg',bytes},{name:'sosmed-2.mp4',bytes}]);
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
  assert.equal(await blob.text(),'abc'); assert.equal(api.fileName({type:'image'},1,blob.type),'sosmed-1.jpg');
  assert.equal(api.fileName({type:'audio'},2,'video/mp4'),'sosmed-2.m4a');
});
