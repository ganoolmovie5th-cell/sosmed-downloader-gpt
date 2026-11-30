const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('GTM bootstrap preserves dataLayer and initializes once without duplicate GA config',()=>{
  const existing=[{existing:true}],window={dataLayer:existing};
  vm.runInNewContext(fs.readFileSync('public/analytics.js','utf8'),{window,Date});
  assert.equal(window.dataLayer,existing);assert.equal(existing.length,2);assert.equal(existing[1][0],'js');
  assert.ok(existing[1][1] instanceof Date);assert.equal(typeof window.gtag,'function');
  const html=fs.readFileSync('public/index.html','utf8');
  assert.equal((html.match(/gtm\.js\?id=GTM-WBWNWVKV/g)||[]).length,1);
  assert.ok(html.indexOf('/analytics.js')<html.indexOf('gtm.js?id='));
  assert.ok(!html.includes('gtag/js?id='));
  assert.ok(!html.includes('GTM-KS3JH23D'));
  const csp=JSON.parse(fs.readFileSync('vercel.json')).headers[0].headers.find(h=>h.key==='Content-Security-Policy').value;
  assert.ok(csp.includes('https://www.googletagmanager.com'));assert.ok(!csp.includes("'unsafe-inline'"));
});
