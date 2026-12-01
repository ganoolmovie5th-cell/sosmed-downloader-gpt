// Run against dev.py: PLAYWRIGHT_BROWSERS_PATH=... npm run test:browser
const assert = require('node:assert/strict');
const {webkit,chromium} = require('playwright');
(async()=>{
  const browser = process.env.CHROMIUM_EXECUTABLE ? await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE}) : await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE});
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await context.route('**://www.googletagmanager.com/**',route=>route.abort());
  await context.route('**://cdn.vercel-insights.com/**',route=>route.abort());
  const page = await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8765/');
    await page.evaluate(()=>{
      window.saved=[];window.realFetch=fetch;saveBlob=(blob,name)=>saved.push({blob,name});
      window.fetch=async(url,options)=>{
        if (url !== '/api/resolve') return realFetch(url,options);
        const source=JSON.parse(options.body).url;
        if (source.includes('FAIL')) return new Response(JSON.stringify({ok:false,error:'Media tidak dapat diproses.'}),{status:422});
        return new Response(JSON.stringify({ok:true,source,platform:'instagram',title:'Test',warnings:[],items:[{type:'image',url:'https://s.cdninstagram.com/a.jpg',width:1080,height:1920},{type:'image',url:'https://s.cdninstagram.com/b.jpg',width:720,height:1280}]}));
      };
    });
    await page.locator('.queue-panel summary').click();
    await page.locator('#queue-input').fill('https://www.instagram.com/p/ONE\nhttps://www.instagram.com/p/FAIL\nhttps://www.instagram.com/p/TWO');
    await page.locator('#start-queue').click();
    await page.waitForFunction(()=>!queueController && media.length===4);
    assert.match(await page.locator('#queue-results').innerText(),/Media tidak dapat diproses/);
    await page.locator('#resolution-filter').selectOption('1080');
    assert.equal(await page.locator('.media-card').count(),2);
    await page.locator('#select-all').click();assert.equal(await page.evaluate(()=>selected.size),2);
    await page.locator('#export-history').click();
    const exported=await page.evaluate(async()=>JSON.parse(await saved[0].blob.text()));assert.equal(exported.entries.length,2);
    await page.locator('#history-file').setInputFiles({name:'history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,entries:[{url:'https://x.com/test/status/123',at:1,downloads:{'video:0':'sent'}}]}))});
    await page.waitForFunction(()=>historyEntries.length===3);
    const before=await page.evaluate(()=>JSON.stringify(historyEntries));
    await page.locator('#history-file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"version":1,"entries":[{"url":"https://evil.test"}]}')});
    await page.waitForFunction(()=>document.querySelector('#history-status').textContent.includes('tidak valid'));
    assert.equal(await page.evaluate(()=>JSON.stringify(historyEntries)),before);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.evaluate(()=>localStorage.getItem('sosmed-queue')), 'https://www.instagram.com/p/FAIL');
    assert.match(await page.locator('#queue-results').innerText(),/tidak membuktikan/);
    await page.evaluate(()=>{recordDownload(media[0],'sent');render();});
    assert.equal(await page.locator('.media-info .primary').first().isDisabled(),false);
    assert.equal(await page.locator('.media-info .primary').first().innerText(),'Unduh lagi');
    const manual = await page.evaluate(async()=>{
      const original=fetchRenewed;fetchRenewed=async()=>new Blob(['image bytes'],{type:'image/jpeg'});
      try {const before=saved.length;await downloadMedia(media[0],1,document.querySelector('.media-info .primary'),document.querySelector('.media-message'));return saved.length-before;} finally {fetchRenewed=original;}
    });
    assert.equal(manual,1);
    await page.locator('#select-all').click();assert.equal(await page.evaluate(()=>selected.has(media[0])),false);
    await page.locator('#skip-duplicates').uncheck();
    assert.equal(await page.locator('.media-info .primary').first().isDisabled(),false);
    await page.locator('#filename-style').selectOption('dated');
    assert.match(await page.evaluate(()=>outputName(media[0],'image/jpeg')),/sosmed-\d{4}-\d{2}-\d{2}-instagram/);
    assert.match(await page.locator('#support-list').innerText(),/Unduhan sesi ini: Berhasil/);
    await page.locator('[data-language="en"]').click();
    assert.match(await page.locator('#support-list').innerText(),/Download this session: Succeeded/);
    await page.locator('[data-language="id"]').click();
    const cancelled=await page.evaluate(async()=>{
      window.fetch=async(url,opts)=>url==='/api/resolve'?new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('cancel','AbortError')))):realFetch(url,opts);
      document.querySelector('#queue-input').value='https://www.instagram.com/p/ONE\nhttps://www.instagram.com/p/TWO';
      document.querySelector('#start-queue').click(); await new Promise(r=>setTimeout(r,20));
      document.querySelector('#stop-queue').click(); await new Promise(r=>setTimeout(r,20));
      window.fetch=realFetch;
      return {stopped:!queueController,rows:[...document.querySelectorAll('#queue-results li')].map(el=>el.lastChild.textContent)};
    });
    assert.equal(cancelled.stopped,true);assert.deepEqual(cancelled.rows,['Dibatalkan','Dibatalkan']);
    // Actual WASM execution, not a mock of the merger.
    const merged=await page.evaluate(async()=>{
      const {FFmpeg}=await import('/vendor/ffmpeg/index.js');const engine=new FFmpeg();
      try {
        await engine.load({coreURL:location.origin+'/vendor/core/ffmpeg-core.js',wasmURL:location.origin+'/vendor/core/ffmpeg-core.wasm'});
        if (await engine.exec(['-f','lavfi','-i','color=c=blue:s=160x120:r=10','-t','1','-c:v','libx264','-an','video.mp4'])!==0)throw new Error('fixture video');
        if (await engine.exec(['-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','1','-c:a','aac','audio.m4a'])!==0)throw new Error('fixture audio');
        const video=await engine.readFile('video.mp4'),audio=await engine.readFile('audio.m4a');
        window.fetch=async(url,options)=>String(url).includes('v.fbcdn.net')?new Response(String(url).endsWith('video.mp4')?video:audio,{headers:{'content-type':String(url).endsWith('video.mp4')?'video/mp4':'audio/mp4'}}):realFetch(url,options);
        media=[{type:'video',source:'https://www.facebook.com/watch/?v=123',sourceIndex:0,url:'https://v.fbcdn.net/video.mp4'},{type:'audio',source:'https://www.facebook.com/watch/?v=123',sourceIndex:1,url:'https://v.fbcdn.net/audio.m4a'}];
        const output=await mergeMedia(...media,new AbortController().signal,()=>{});
        await engine.writeFile('output.mp4',new Uint8Array(await output.arrayBuffer()));
        await engine.ffprobe(['-v','error','-show_entries','stream=codec_type,codec_name','-of','json','output.mp4','-o','streams.json']);
        return JSON.parse(await engine.readFile('streams.json','utf8'));
      } finally {engine.terminate();}
    });
    assert.deepEqual(merged.streams.map(s=>s.codec_type),['video','audio']);
    await page.reload();
    assert.equal(await page.locator('#queue-input').inputValue(),'https://www.instagram.com/p/ONE\nhttps://www.instagram.com/p/TWO');
    assert.match(await page.locator('#queue-storage').innerText(),/dipulihkan/);
    assert.equal(await page.locator('#filename-style').inputValue(),'dated');
    assert.equal(await page.locator('#skip-duplicates').isChecked(),false);
    await page.locator('#clear-queue').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('sosmed-queue')),'');
    assert.deepEqual(errors,[]);
    console.log('Mobile browser: queue recovery, diagnosis, duplicate prevention, filenames, session status, history, layout and actual WASM mux passed.');
  } finally {await context.close();await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
