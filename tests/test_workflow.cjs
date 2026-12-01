const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function setup(extra={}) {
  const context = vm.createContext({URL,URLSearchParams,AbortSignal,TypeError,Date,...extra});
  vm.runInContext(fs.readFileSync('public/workflow.js','utf8')+'\nglobalThis.api={historyURL,cleanHistory,queueInputs,visibleMedia,fetchRenewed,pendingQueue,resolveDiagnosis,requestMedia};',context);
  return context.api;
}
test('history migration strips tracking and validates imported links and outcomes',()=>{
  const api=setup();
  const rows=api.cleanHistory(['https://www.instagram.com/p/A/?token=secret',{url:'https://www.facebook.com/photo.php?fbid=123&token=secret',at:Date.now()+9999,downloads:{'image:0':'sent','audio:1':'failed','image:21':'sent','__proto__':'sent'}}]);
  assert.equal(rows[0].url,'https://www.instagram.com/p/A');assert.equal(rows[1].url,'https://www.facebook.com/photo.php?fbid=123');assert.equal(rows[1].at,null);
  assert.equal(Object.keys(rows[1].downloads).length,2);
  for (const url of ['https://evil.test/p/1','javascript:alert(1)','https://user@instagram.com/p/1','https://instagram.com:444/p/1']) assert.throws(()=>api.cleanHistory([{url}]));
  assert.equal(api.cleanHistory([rows[0],rows[0]]).length,1);
  assert.equal(api.cleanHistory(Array.from({length:30},(_,n)=>({url:`https://x.com/user/status/${n}`}))).length,20);
});
test('queue deduplicates lines and rejects empty, oversized and excessive inputs',()=>{
  const api=setup();assert.deepEqual(Array.from(api.queueInputs(' a\r\na\n b\n')),['a','b']);
  for(const value of ['', 'x'.repeat(2049),Array.from({length:11},(_,i)=>''+i).join('\n')]) assert.throws(()=>api.queueInputs(value));
});
test('resolution filtering excludes unknown dimensions and sorting preserves source array',()=>{
  const api=setup(),items=[{type:'video',width:1920,height:1080},{type:'image',width:800,height:1200},{type:'audio'}];
  assert.equal(api.visibleMedia(items,'all',1080,'largest').length,1);
  assert.equal(api.visibleMedia(items,'image',720,'original')[0],items[1]);
  assert.equal(api.visibleMedia(items,'all',0,'smallest')[0],items[2]);assert.equal(items[0].type,'video');
});
test('expired media refreshes once per source and reuses refreshed result',async()=>{
  const items=[0,1].map(n=>({type:'image',source:'https://www.instagram.com/p/A',sourceIndex:n,url:`https://s.cdninstagram.com/${n}.jpg?old=1`}));let resolves=0,downloads=0;
  const api=setup({media:items,safeMediaURL:()=>true,fetch:async()=>{resolves++;return {ok:true,json:async()=>({ok:true,source:items[0].source,items:items.map(i=>({...i,url:i.url.replace('old=1','new=1')}))})}},fetchMedia:async item=>{downloads++;if(item.url.includes('old'))throw Object.assign(new Error(),{status:403});return 'bytes'}});
  const cache=new Map();for(const item of items)assert.equal(await api.fetchRenewed(item,100,()=>{},undefined,cache),'bytes');
  assert.equal(resolves,1);assert.equal(downloads,4);
});
test('refresh refuses changed media and never retries size, abort or ordinary HTTP failures',async()=>{
  const item={type:'image',source:'https://www.instagram.com/p/A',sourceIndex:0,url:'https://s.cdninstagram.com/a.jpg'};let resolves=0;
  const api=setup({media:[item],safeMediaURL:()=>true,fetch:async()=>{resolves++;return {ok:true,json:async()=>({ok:true,source:item.source,items:[{type:'image',url:'https://s.cdninstagram.com/other.jpg'}]})}},fetchMedia:async()=>{throw Object.assign(new Error(),{status:403})}});
  await assert.rejects(api.fetchRenewed(item,100),/Susunan media/);assert.equal(item.url,'https://s.cdninstagram.com/a.jpg');
  for(const status of [429,500,undefined]) {const other=setup({fetchMedia:async()=>{throw Object.assign(new Error('original'),{status})}});await assert.rejects(other.fetchRenewed(item,100),/original/);}
  await assert.rejects(api.fetchRenewed(item,100,()=>{},{aborted:true}));assert.equal(resolves,1);
});

test('saved queue rejects unsafe links, strips tracking and deduplicates canonical sources',()=>{
  const api=setup({normalizeInput:value=>value.startsWith('@') ? `https://www.instagram.com/${value.slice(1)}` : value});
  assert.equal(api.pendingQueue('@demo\nhttps://www.instagram.com/demo/?tracking=1'),'https://www.instagram.com/demo');
  assert.equal(api.pendingQueue(''),'');
  for (const value of ['https://evil.test/post','javascript:alert(1)','https://user:pass@instagram.com/demo']) assert.throws(()=>api.pendingQueue(value));
});
test('HTTP status survives resolution and diagnoses rate limits without claiming deleted content',async()=>{
  const api=setup({fetch:async()=>({ok:false,status:429,json:async()=>({ok:false,error:'Limited'})})});
  await assert.rejects(api.requestMedia('https://www.instagram.com/demo'),error=>error.status===429);
  assert.match(api.resolveDiagnosis({status:429}),/satu menit/);
  assert.match(api.resolveDiagnosis({status:400}),/Periksa URL/);
  assert.match(api.resolveDiagnosis({status:422}),/tidak membuktikan/);
  assert.match(api.resolveDiagnosis({status:504}),/belum merespons/);
});

test('failed renewal preserves the original media access error',async()=>{
  const original=Object.assign(new Error('denied'),{status:403});
  const api=setup({fetchMedia:async()=>{throw original;},fetch:async()=>({ok:false,status:429,json:async()=>({error:'limited'})})});
  await assert.rejects(api.fetchRenewed({source:'https://www.instagram.com/p/A'},100),error=>error===original);
});
