const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const source = readFileSync('public/preferences.js','utf8');
function browser(saved = {}, unavailable = false) {
  const copy = {dataset:{i18n:'Belum ada media'},textContent:'Belum ada media'};
  const icon = {src:'/icons/tiktok.svg'};
  const meta = {content:''};
  const document = {documentElement:{dataset:{}},title:'',querySelector:()=>meta,
    querySelectorAll:selector=>selector==='[data-i18n]'?[copy]:selector==='img[data-platform="tiktok"]'?[icon]:[]};
  const storage = new Map(Object.entries(saved));
  const localStorage = {getItem:key=>{if(unavailable)throw new Error('denied');return storage.get(key)},setItem:(key,value)=>{if(unavailable)throw new Error('denied');storage.set(key,value)}};
  const context=vm.createContext({document,localStorage});vm.runInContext(source,context);
  return {context,document,copy,icon,storage};
}
test('new visitors start with Indonesian and light theme',()=>{
  const b=browser();assert.equal(b.document.documentElement.lang,'id');assert.equal(b.document.documentElement.dataset.theme,'light');
});
test('saved valid preferences restore; unknown values fall back safely',()=>{
  let b=browser({'sosmed-language':'en','sosmed-theme':'dark'});assert.equal(b.document.documentElement.lang,'en');assert.equal(b.document.documentElement.dataset.theme,'dark');
  b=browser({'sosmed-language':'xx','sosmed-theme':'system'});assert.equal(b.document.documentElement.lang,'id');assert.equal(b.document.documentElement.dataset.theme,'light');
});
test('language updates visible copy, dynamic statuses and persisted choice',()=>{
  const b=browser();vm.runInContext("applyLanguage('en')",b.context);assert.equal(b.copy.textContent,'No media yet');
  assert.equal(vm.runInContext("t('10 berkas ditemukan. Pilih media yang ingin disimpan.')",b.context),'10 files found. Choose a file to save.');
  assert.equal(vm.runInContext("t('Mengunduh 2.5 MB…')",b.context),'Downloading 2.5 MB…');
  assert.equal(b.storage.get('sosmed-language'),'en');vm.runInContext("applyLanguage('id')",b.context);assert.equal(b.copy.textContent,'Belum ada media');
});
test('dark mode uses appropriate TikTok mark and persists',()=>{
  const b=browser();vm.runInContext("applyTheme('dark')",b.context);assert.equal(b.icon.src,'/icons/tiktok-dark.svg');assert.equal(b.storage.get('sosmed-theme'),'dark');
  vm.runInContext("applyTheme('light')",b.context);assert.equal(b.icon.src,'/icons/tiktok.svg');
});
test('blocked browser storage does not break controls',()=>{
  const b=browser({},true);assert.doesNotThrow(()=>vm.runInContext("applyLanguage('en');applyTheme('dark')",b.context));assert.equal(b.copy.textContent,'No media yet');
});
test('every public API error has an English translation',()=>{
  const b=browser({'sosmed-language':'en'});
  for(const file of ['server/core.py','server/worker.py','api/resolve.py']) {
    const code=readFileSync(file,'utf8');
    const messages=[...code.matchAll(/(?:ResolveError\(|'error':\s*)'([^']+)'/g)].map(m=>m[1]);
    for(const message of messages){b.context.message=message;assert.notEqual(vm.runInContext('t(message)',b.context),message, message);}
  }
});
