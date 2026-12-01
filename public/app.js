'use strict';
const $ = (selector) => document.querySelector(selector);
const names = {instagram:'Instagram',tiktok:'TikTok',facebook:'Facebook',x:'X / Twitter',threads:'Threads'};
const hostPlatforms = {'instagram.com':'instagram','tiktok.com':'tiktok','facebook.com':'facebook','m.facebook.com':'facebook','x.com':'x','twitter.com':'x','threads.com':'threads','threads.net':'threads'};
let activeRequest = null;
let queueController = null;
let media = [];
let currentFilter = 'all';
const selected = new Set();
let zipBusy = false;
let zipController = null;
let activeDownloads = 0;
let resultSource = '';
let previewIndex = 0;
const failures = new Map();
let supportData = null;
const platformChecks = {};

let historyEntries = [];
try {
  const saved = JSON.parse(localStorage.getItem('sosmed-history') || '[]');
  historyEntries = cleanHistory(saved);
} catch {}

function savePending(value) {
  try {
    const pending = pendingQueue(value);
    localStorage.setItem('sosmed-queue', pending);
    setCopy($('#queue-storage'), pending ? 'Antrean tersimpan di browser ini. Hanya tautan yang belum berhasil diproses disimpan.' : 'Tidak ada antrean tersimpan.');
  } catch { setCopy($('#queue-storage'), 'Antrean belum tersimpan. Periksa tautan atau izin penyimpanan browser.'); }
}
try {
  const savedQueue = pendingQueue(localStorage.getItem('sosmed-queue') || '');
  $('#queue-input').value = savedQueue;
  if (savedQueue) { $('.queue-panel').open = true; setCopy($('#queue-storage'), 'Antrean dipulihkan. Klik Proses antrean untuk melanjutkan.'); }
  $('#filename-style').value = localStorage.getItem('sosmed-filename') === 'dated' ? 'dated' : 'source';
  $('#skip-duplicates').checked = localStorage.getItem('sosmed-skip-duplicates') !== 'false';
} catch {}
$('#queue-input').addEventListener('input', () => savePending($('#queue-input').value));
$('#clear-queue').addEventListener('click', () => { if (queueController) return; $('#queue-input').value = ''; savePending(''); });
$('#filename-style').addEventListener('change', () => { try { localStorage.setItem('sosmed-filename',$('#filename-style').value); } catch {} });
$('#skip-duplicates').addEventListener('change', () => {
  try { localStorage.setItem('sosmed-skip-duplicates',String($('#skip-duplicates').checked)); } catch {}
  if ($('#skip-duplicates').checked) for (const item of selected) if (downloadState(item) === 'sent') selected.delete(item);
  render();
});
function skipDownloaded(item) { return $('#skip-duplicates').checked && downloadState(item) === 'sent'; }
function outputName(item, mime) { return fileName(item,item.sourceIndex+1,mime,$('#filename-style').value); }
function notePlatform(source, stage, success) {
  const platform = detect(source); if (!platform) return;
  platformChecks[platform] ||= {};
  platformChecks[platform][stage] = {success,at:Date.now()};
  renderSupport();
}
function showResolveError(error) { status('', 'error'); delete $('#status').dataset.i18n; $('#status').replaceChildren(element('span','',error.message),element('span','diagnosis',resolveDiagnosis(error))); }
function status(message, state = '') { setCopy($('#status'), message); $('#status').className = `status ${state}`; }
function normalizeInput(value) { value = value.trim(); return /^@?[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?$/.test(value) ? `https://www.instagram.com/${value.replace(/^@/, '')}/` : value; }
function detect(value) { value = normalizeInput(value); try { return hostPlatforms[new URL(value).hostname.replace(/^www\./, '')]; } catch { return null; } }
$('#url').addEventListener('input', () => { const platform = detect($('#url').value); if (platform) { delete $('#detected').dataset.i18n; $('#detected').replaceChildren(platformLogo(platform)); } else setCopy($('#detected'), 'Deteksi otomatis'); });
function busy(value) {
  $('#submit').disabled = value || activeDownloads > 0 || !!queueController;
  $('#start-queue').disabled = value || activeDownloads > 0 || !!queueController;
  $('#refresh-media').disabled = value || activeDownloads > 0 || !!queueController || new Set(media.map(item=>item.source)).size > 1;
  $('#url').readOnly = value;
  $('#clear-queue').disabled = !!queueController;
  $('#skip-duplicates').disabled = value || activeDownloads > 0 || zipBusy;
  $('#filename-style').disabled = value || activeDownloads > 0 || zipBusy;
  $('#cancel').hidden = !value;
  $('#results-section').setAttribute('aria-busy', String(value));
}
$('#cancel').addEventListener('click', () => activeRequest?.abort());
$('#resolve-form').addEventListener('submit', event => { event.preventDefault(); resolveMedia(normalizeInput($('#url').value)); });
$('#refresh-media').addEventListener('click', () => resolveMedia(resultSource, true));
async function resolveMedia(source, refresh = false) {
  if (activeRequest || zipBusy || activeDownloads || queueController) return;
  if (!detect(source)) { status('Gunakan URL postingan Instagram, TikTok, Facebook, X, atau Threads.', 'error'); return; }
  if (!refresh) { media = []; selected.clear(); failures.clear(); renderFailures(); resultSource = ''; setCopy($('#batch-status'), ''); render(); $('#warnings').hidden = true; $('#result-caption').hidden = true; }
  const controller = new AbortController(); activeRequest = controller;
  const timeout = setTimeout(() => controller.abort('timeout'), 28000);
  busy(true); status('Mencari media…', 'loading');
  try {
    const data = await requestMedia(source,controller.signal);
    notePlatform(source,'resolve',true);
    media = data.items; failures.clear(); renderFailures(); selected.clear(); currentFilter = 'all'; $('#resolution-filter').value = '0'; $('#media-order').value = 'original'; resultSource = data.source || source;
    $('#url').value = resultSource;
    remember(resultSource);
    $('#warnings').replaceChildren();
    for (const warning of data.warnings) { const p = document.createElement('p'); setCopy(p, warning); $('#warnings').append(p); }
    $('#warnings').hidden = !data.warnings.length;
    $('#result-caption').replaceChildren(platformLogo(data.platform), document.createTextNode(data.title)); $('#result-caption').hidden = false;
    render(); status(`${media.length} berkas ditemukan. Pilih media yang ingin disimpan.`);
  } catch (error) { if (controller.signal.aborted) status(controller.signal.reason === 'timeout' ? 'Waktu tunggu habis. Coba lagi dengan postingan lain.' : 'Pencarian dibatalkan. Anda bisa memasukkan tautan lain.', 'error'); else { notePlatform(source,'resolve',false); showResolveError(error); } }
  finally { clearTimeout(timeout); activeRequest = null; busy(false); render(); }
}
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text) setCopy(node, text); return node; }
function platformLogo(key) { const image = document.createElement('img'); image.src = key === 'tiktok' && theme === 'dark' ? '/icons/tiktok-dark.svg' : `/icons/${key}.svg`; image.dataset.platform = key; image.alt = names[key]; image.title = names[key]; image.width = 24; image.height = 24; image.className = 'platform-icon'; return image; }
function safeMediaURL(value) { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; } }
function render() {
  const pair = mergePair(); $('#download-merged').hidden = !pair; $('#download-merged').disabled = zipBusy || !!activeRequest || !!queueController || activeDownloads > 0;
  $('#download-settings').hidden = !media.length; $('#batch-tools').hidden = !media.length; $('#view-tools').hidden = !media.length; updateSelection();
  $('#count').textContent = media.length; $('#filters').hidden = !media.length; $('#download-note').hidden = !media.length;
  $('#empty').hidden = !!media.length; $('#media-grid').replaceChildren();
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === currentFilter)));
  const visible = visibleMedia(media,currentFilter,Number($('#resolution-filter').value),$('#media-order').value);
  if (media.length && !visible.length) { $('#media-grid').append(element('p', 'result-caption', 'Tidak ada media dengan jenis ini.')); return; }
  visible.forEach(item => {
    if (!safeMediaURL(item.url)) return;
    const index = media.indexOf(item) + 1;
    const card = element('article', 'media-card'), preview = element('div', 'media-preview');
    const visual = document.createElement(item.type === 'image' ? 'img' : item.type);
    visual.src = item.url;
    if (item.type === 'image') { visual.dataset.i18nAlt = `Foto ${index} dari postingan`; visual.alt = t(visual.dataset.i18nAlt); visual.loading = 'lazy'; visual.referrerPolicy = 'no-referrer'; }
    else { visual.controls = true; visual.preload = 'none'; visual.dataset.i18nAria = `${item.label} ${index}`; visual.setAttribute('aria-label', `${t(item.label)} ${index}`); if (item.type === 'video') visual.playsInline = true; }
    visual.addEventListener('error', () => preview.replaceChildren(element('p', 'result-caption', 'Pratinjau tidak tersedia. Coba unduh berkas.')), {once:true});
    preview.append(visual); card.append(preview);
    const info = element('div', 'media-info');
    const choice = element('label', 'media-choice'); const checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.checked = selected.has(item); checkbox.disabled = zipBusy || !!activeRequest || !!queueController || skipDownloaded(item);
    checkbox.dataset.i18nAria = `Pilih media ${index}`; checkbox.setAttribute('aria-label', t(checkbox.dataset.i18nAria));
    checkbox.addEventListener('change', () => { checkbox.checked ? selected.add(item) : selected.delete(item); card.classList.toggle('is-selected', checkbox.checked); updateSelection(); });
    choice.append(checkbox); card.append(choice); card.classList.toggle('is-selected', checkbox.checked);
    const expand = element('button', 'secondary', 'Pratinjau'); expand.type = 'button'; expand.addEventListener('click', () => openPreview(item, index)); info.append(expand);
    const download = element('button', 'primary', 'Unduh berkas'); download.type = 'button'; download.disabled = zipBusy || !!activeRequest || !!queueController || activeDownloads > 0 || skipDownloaded(item); download.dataset.i18nAria = `Unduh ${item.label} ${index}`; download.setAttribute('aria-label', t(download.dataset.i18nAria));
    const message = element('p', 'media-message', downloadState(item) === 'sent' ? 'Sudah dikirim ke browser' : downloadState(item) === 'failed' ? 'Unduhan sebelumnya gagal' : item.type === 'video' && item.hasAudio === false ? 'Video tanpa audio dari sumber.' : ''); message.setAttribute('role','status');
    download.addEventListener('click', () => downloadMedia(item, index, download, message));
    info.append(download, message); card.append(info); $('#media-grid').append(card);
  });
}
async function downloadMedia(item, index, button, message) {
  if (zipBusy || activeRequest || queueController || activeDownloads || button.disabled || skipDownloaded(item)) return;
  activeDownloads++; busy(false); updateSelection();
  button.disabled = true; setCopy(message, 'Menghubungkan ke sumber…');
  try {
    const blob = await fetchRenewed(item, MEDIA_LIMIT, bytes => setCopy(message, `Mengunduh ${(bytes / 1048576).toFixed(1)} MB…`));
    saveBlob(blob, outputName(item, blob.type)); recordDownload(item,'sent'); failures.delete(item); renderFailures();
    setCopy(button, 'Unduh berkas'); setCopy(message, 'Berkas dikirim ke pengelola unduhan browser.');
  } catch (error) { recordDownload(item,'failed'); failures.set(item, downloadError(error)); renderFailures(); setCopy(button, 'Coba ulang'); delete message.dataset.i18n; const fallback = element('a', '', 'Buka sumber'); fallback.href = item.url; fallback.target = '_blank'; fallback.rel = 'noopener noreferrer'; message.replaceChildren(element('span', '', 'Unduhan gagal. Coba ulang atau buka sumber.'), document.createTextNode(' '), fallback); }
  finally { button.disabled = false; activeDownloads--; busy(false); if (failures.has(item)) updateSelection(); else render(); }
}
function updateSelection() {
  document.querySelectorAll('.media-info .primary').forEach((button,index)=>{ const item = visibleMedia(media,currentFilter,Number($('#resolution-filter').value),$('#media-order').value)[index]; button.disabled = zipBusy || !!activeRequest || !!queueController || activeDownloads > 0 || (item && skipDownloaded(item)); });
  $('#download-merged').disabled = zipBusy || !!activeRequest || !!queueController || activeDownloads > 0;
  $('#retry-failed').disabled = zipBusy || !!activeRequest || activeDownloads > 0 || !!queueController || !failures.size;
  setCopy($('#selection-count'), `${selected.size} dipilih`);
  $('#download-zip').disabled = zipBusy || !!activeRequest || !!queueController || activeDownloads > 0 || !selected.size;
  $('#select-all').disabled = zipBusy || !!activeRequest || !!queueController; $('#clear-selection').disabled = zipBusy || !!activeRequest || !!queueController;
}
$('#select-all').addEventListener('click', () => { visibleMedia(media,currentFilter,Number($('#resolution-filter').value),$('#media-order').value).filter(item => safeMediaURL(item.url) && !skipDownloaded(item)).forEach(item => selected.add(item)); render(); });
$('#clear-selection').addEventListener('click', () => { selected.clear(); render(); });
function renderFailures() {
  $('#failure-report').hidden = !failures.size; $('#failure-list').replaceChildren();
  for (const [item, reason] of failures) {
    const row = element('li'); row.append(document.createTextNode(`${media.indexOf(item) + 1}. `), element('span', '', reason)); $('#failure-list').append(row);
  }
  $('#retry-failed').disabled = zipBusy || !!activeRequest || activeDownloads > 0 || !!queueController || !failures.size;
}
$('#retry-failed').addEventListener('click', () => {
  if (zipBusy || activeRequest || queueController || activeDownloads || !failures.size) return;
  selected.clear(); for (const item of failures.keys()) if (media.includes(item)) selected.add(item);
  render(); $('#download-zip').click();
});
function warnBeforeLeaving(event) {
  if (!zipBusy && !activeDownloads && !queueController) return;
  event.preventDefault(); event.returnValue = '';
}
window.addEventListener('beforeunload', warnBeforeLeaving);
function mergePair() {
  const videos = media.filter(item=>item.type === 'video'), audios = media.filter(item=>item.type === 'audio');
  return videos.length === 1 && audios.length === 1 && videos[0].source === audios[0].source ? [videos[0],audios[0]] : null;
}
$('#download-merged').addEventListener('click',async()=>{
  const pair = mergePair(); if (!pair || zipBusy || activeRequest || queueController || activeDownloads) return;
  zipBusy = true; zipController = new AbortController(); const signal = zipController.signal;
  busy(true); $('#cancel').hidden = true; $('#cancel-zip').hidden = false; setCopy($('#cancel-zip'),'Batalkan'); render();
  try {
    const blob = await mergeMedia(...pair,signal,message=>setCopy($('#batch-status'),message));
    signal.throwIfAborted(); saveBlob(blob,outputName(pair[0],'video/mp4').replace('.mp4','-audio.mp4'));
    pair.forEach(item=>{recordDownload(item,'sent');failures.delete(item);}); renderFailures();
    setCopy($('#batch-status'),'Video dengan audio dikirim ke browser.');
  } catch { setCopy($('#batch-status'),signal.aborted ? 'Penggabungan dibatalkan.' : 'Penggabungan gagal. Maksimal 50 MB; coba unduh video dan audio terpisah.'); }
  finally {zipBusy = false; zipController = null; $('#cancel-zip').hidden = true; setCopy($('#cancel-zip'),'Batalkan ZIP'); busy(false);render();}
});
$('#cancel-zip').addEventListener('click', () => zipController?.abort());
$('#download-zip').addEventListener('click', async () => {
  if (zipBusy || activeRequest || queueController || activeDownloads || !selected.size) return;
  const items = [...selected].filter(item=>!skipDownloaded(item)); if (!items.length) return; zipController = new AbortController(); const signal = zipController.signal;
  zipBusy = true; busy(true); $('#cancel').hidden = true; $('#cancel-zip').hidden = false; $('#zip-progress').hidden = false; $('#zip-progress').max = items.length; $('#zip-progress').value = 0; render();
  const files = [], completed = [], refreshed = new Map(); let used = 0, failed = 0;
  try {
    for (const [position, item] of items.entries()) {
      signal.throwIfAborted();
      const report = (bytes = 0, total = 0) => {
        $('#zip-progress').value = position + (total ? Math.min(bytes / total, 1) : 0);
        setCopy($('#batch-status'), `Berkas ${position + 1}/${items.length} · ${files.length} berhasil · ${failed} gagal · ${(bytes / 1048576).toFixed(1)} MB`);
      };
      report();
      try {
        const blob = await fetchRenewed(item, ZIP_LIMIT - used, report, signal, refreshed);
        signal.throwIfAborted();
        files.push({name:outputName(item, blob.type), bytes:new Uint8Array(await blob.arrayBuffer())});
        used += blob.size; completed.push(item);
      } catch (error) { if (signal.aborted) throw error; failed++; recordDownload(item,'failed'); failures.set(item, downloadError(error)); renderFailures(); }
      $('#zip-progress').value = position + 1;
    }
    if (files.length) {
      setCopy($('#batch-status'), 'Membuat ZIP…');
      const blob = await makeZip(files, signal); signal.throwIfAborted(); saveBlob(blob, 'sosmed-media.zip');
      completed.forEach(item => {recordDownload(item,'sent'); selected.delete(item); failures.delete(item);}); renderFailures();
    }
    setCopy($('#batch-status'), failed ? `ZIP: ${files.length} berhasil, ${failed} gagal. Media gagal tetap dipilih untuk dicoba ulang.` : `ZIP: ${files.length} berhasil, 0 gagal.`);
  } catch { setCopy($('#batch-status'), signal.aborted ? 'ZIP dibatalkan. Pilihan media tetap tersimpan.' : 'ZIP gagal dibuat. Coba lebih sedikit media.'); }
  finally { zipBusy = false; zipController = null; $('#cancel-zip').hidden = true; $('#zip-progress').hidden = true; busy(false); render(); }
});
function openPreview(item, index) {
  previewIndex = index - 1;
  $('#preview-content').querySelectorAll('video,audio').forEach(node => node.pause());
  const visual = document.createElement(item.type === 'image' ? 'img' : item.type);
  visual.src = item.url; visual.referrerPolicy = 'no-referrer';
  if (item.type === 'image') { visual.alt = `${t('Foto')} ${index}`; }
  else { visual.controls = true; visual.preload = 'metadata'; visual.playsInline = true; }
  visual.addEventListener('error', () => $('#preview-content').replaceChildren(element('p', '', 'Pratinjau tidak tersedia. Coba unduh berkas.')), {once:true});
  $('#preview-content').replaceChildren(visual);
  $('#preview-position').textContent = `${index} / ${media.length}`;
  $('#preview-prev').disabled = index === 1; $('#preview-next').disabled = index === media.length;
  if (!$('#preview-dialog').open) $('#preview-dialog').showModal();
}
function movePreview(step) { const index = previewIndex + step; if (index >= 0 && index < media.length) openPreview(media[index], index + 1); }
$('#preview-dialog').addEventListener('keydown', event => {
  if (event.target.closest('video,audio,input,textarea') || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); movePreview(event.key === 'ArrowLeft' ? -1 : 1); }
});
let swipeStart = null;
$('#preview-content').addEventListener('touchstart', event => {
  swipeStart = event.touches.length === 1 && !event.target.closest('video,audio') ? {x:event.touches[0].clientX,y:event.touches[0].clientY} : null;
}, {passive:true});
$('#preview-content').addEventListener('touchend', event => {
  if (!swipeStart || !event.changedTouches.length) return;
  const dx = event.changedTouches[0].clientX - swipeStart.x, dy = event.changedTouches[0].clientY - swipeStart.y; swipeStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) movePreview(dx < 0 ? 1 : -1);
}, {passive:true});
$('#preview-content').addEventListener('touchcancel', () => { swipeStart = null; });
$('#preview-prev').addEventListener('click', () => movePreview(-1));
$('#preview-next').addEventListener('click', () => movePreview(1));
$('#close-preview').addEventListener('click', () => $('#preview-dialog').close());
$('#preview-dialog').addEventListener('close', () => { $('#preview-content').querySelectorAll('video,audio').forEach(node => node.pause()); $('#preview-content').replaceChildren(); });
function persistHistory() {
  try { localStorage.setItem('sosmed-history', JSON.stringify(historyEntries)); } catch {}
  renderHistory();
}
function remember(value) {
  const url = historyURL(value); if (!url) return;
  const previous = historyEntries.find(entry => entry.url === url);
  historyEntries = [{url,at:Date.now(),downloads:previous?.downloads || {}},...historyEntries.filter(entry=>entry.url !== url)].slice(0,20);
  persistHistory();
}
function downloadState(item) {
  const saved = historyEntries.find(entry=>entry.url === historyURL(item.source))?.downloads?.[`${item.type}:${item.sourceIndex}`];
  return saved?.path === new URL(item.url).pathname ? saved.state : null;
}
function recordDownload(item, state) {
  notePlatform(item.source,'download',state === 'sent');
  if (state === 'sent' && $('#skip-duplicates').checked) selected.delete(item);
  const url = historyURL(item.source); if (!url) return;
  if (!historyEntries.some(entry=>entry.url === url)) remember(url);
  const entry = historyEntries.find(entry=>entry.url === url);
  entry.downloads ||= {}; entry.downloads[`${item.type}:${item.sourceIndex}`] = {state,path:new URL(item.url).pathname};
  persistHistory();
}
function renderHistory() {
  $('#history-list').replaceChildren(); $('#clear-history').disabled = !historyEntries.length;
  if (!historyEntries.length) $('#history-list').append(element('p', '', 'Belum ada riwayat.'));
  const query = $('#history-search').value.trim().toLowerCase();
  const matches = historyEntries.filter(entry => `${entry.url} ${names[detect(entry.url)]}`.toLowerCase().includes(query));
  if (historyEntries.length && !matches.length) $('#history-list').append(element('p', '', 'Riwayat tidak ditemukan.'));
  for (const entry of matches) {
    const {url, at} = entry;
    const row = element('div', 'history-row');
    const details = element('div', 'history-details');
    const date = element('time'); if (at) { date.dateTime = new Date(at).toISOString(); date.textContent = new Date(at).toLocaleDateString(language === 'en' ? 'en-GB' : 'id-ID', {day:'numeric', month:'short', year:'numeric'}) + (language === 'en' ? ', at ' : ', pukul ') + new Date(at).toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit', hour12:false}); } else setCopy(date, 'Waktu tidak tersedia');
    details.append(platformLogo(detect(url)), document.createTextNode(names[detect(url)]), date);
    const outcomes = Object.values(entry.downloads || {}).map(value=>value.state);
    if (outcomes.length) details.append(element('span','history-outcome', `${outcomes.filter(v=>v === 'sent').length} dikirim ke browser · ${outcomes.filter(v=>v === 'failed').length} gagal`));
    const button = element('button', 'history-entry'); button.type = 'button'; button.textContent = url;
    button.addEventListener('click', () => { if (activeRequest || zipBusy || activeDownloads || queueController) return; $('#url').value = url; $('#url').dispatchEvent(new Event('input')); $('#resolve-form').requestSubmit(); $('#url').scrollIntoView({block:'center'}); });
    const remove = element('button', 'secondary', 'Hapus'); remove.type = 'button'; remove.setAttribute('aria-label', `${t('Hapus')} ${url}`);
    remove.addEventListener('click', () => { historyEntries = historyEntries.filter(item => item.url !== url); try { localStorage.setItem('sosmed-history', JSON.stringify(historyEntries)); } catch {} renderHistory(); });
    row.append(details, button, remove); $('#history-list').append(row);
  }
}
$('#export-history').addEventListener('click', () => saveBlob(new Blob([JSON.stringify({version:1,entries:historyEntries},null,2)],{type:'application/json'}),'sosmed-riwayat.json'));
$('#import-history').addEventListener('click', () => $('#history-file').click());
$('#history-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error();
    const data = JSON.parse(await file.text());
    if (data.version !== 1 || !Array.isArray(data.entries)) throw new Error();
    const imported = cleanHistory(data.entries);
    historyEntries = cleanHistory([...historyEntries,...imported].sort((a,b)=>(b.at || 0)-(a.at || 0)));
    persistHistory(); setCopy($('#history-status'),'Riwayat berhasil digabungkan.');
  } catch { setCopy($('#history-status'),'Berkas riwayat tidak valid. Gunakan ekspor JSON, maksimal 1 MB.'); }
  finally { event.target.value = ''; }
});
for (const id of ['#resolution-filter','#media-order']) $(id).addEventListener('change',render);
$('#stop-queue').addEventListener('click',()=>queueController?.abort());
$('#start-queue').addEventListener('click', async () => {
  if (activeRequest || activeDownloads || zipBusy || queueController) return;
  let inputs;
  try { inputs = pendingQueue($('#queue-input').value).split('\n').filter(Boolean); if (!inputs.length) throw new Error('Masukkan 1–10 tautan, satu per baris.'); } catch (error) { status(error.message,'error'); return; }
  let pending = [...inputs]; savePending(pending.join('\n'));
  queueController = new AbortController(); const signal = queueController.signal;
  media = []; selected.clear(); failures.clear(); renderFailures(); currentFilter = 'all';
  $('#resolution-filter').value = '0'; $('#media-order').value = 'original';
  $('#queue-results').replaceChildren(); $('#warnings').replaceChildren(); $('#warnings').hidden = true; $('#result-caption').hidden = true;
  $('#stop-queue').hidden = false; $('#queue-input').readOnly = true; busy(true); $('#cancel').hidden = true;
  const rows = inputs.map(source => { const row = element('li'); row.append(element('span','queue-url',source),element('span','','Menunggu')); $('#queue-results').append(row); return row; });
  render();
  try {
    for (const [index,source] of inputs.entries()) {
      if (signal.aborted) break;
      setCopy(rows[index].lastChild,'Memproses…');
      try {
        const data = await requestMedia(source,signal);
        if (signal.aborted) break;
        if (!media.some(item=>item.source === data.source)) media.push(...data.items);
        remember(data.source); resultSource = data.source; notePlatform(source,'resolve',true);
        pending = pending.filter(value=>value !== source); savePending(pending.join('\n'));
        for (const warning of data.warnings) { $('#warnings').append(element('p','',warning)); $('#warnings').hidden = false; }
        setCopy(rows[index].lastChild,`${data.items.length} berkas ditemukan. Pilih media yang ingin disimpan.`);
      } catch (error) { setCopy(rows[index].lastChild, signal.aborted ? 'Dibatalkan' : error.message); if (!signal.aborted) { notePlatform(source,'resolve',false); delete rows[index].lastChild.dataset.i18n; rows[index].lastChild.replaceChildren(element('span','',error.message),element('span','diagnosis',resolveDiagnosis(error))); } }
      render();
    }
  } finally {
    if (signal.aborted) rows.forEach(row=>{ if (['Menunggu','Memproses…'].includes(row.lastChild.dataset.i18n)) setCopy(row.lastChild,'Dibatalkan'); });
    $('#queue-input').value = pending.join('\n');
    queueController = null; $('#stop-queue').hidden = true; $('#queue-input').readOnly = false; busy(false); render();
    status(`${media.length} berkas ditemukan. Pilih media yang ingin disimpan.`);
  }
});
$('#history-search').addEventListener('input', renderHistory);
$('#clear-history').addEventListener('click', () => { historyEntries = []; try { localStorage.removeItem('sosmed-history'); } catch {} renderHistory(); });
renderHistory();
$('#filters').addEventListener('click', event => { const button = event.target.closest('[data-filter]'); if (button) { currentFilter = button.dataset.filter; render(); } });
function renderSupport() {
  if (!supportData) return;
  $('#support-list').replaceChildren();
  $('#support-tested').textContent = `${t('Pengujian sampel terakhir')}: ${new Date(supportData.testedAt + 'T00:00:00').toLocaleDateString(language === 'en' ? 'en-GB' : 'id-ID',{day:'numeric',month:'long',year:'numeric'})}. ${t('Hasil sampel, bukan jaminan semua postingan.')}`;
  for (const platform of supportData.platforms) {
    const key = Object.keys(names).find(key => names[key] === platform.name);
    const item = element('div','support-item'), heading = element('h3'); heading.append(platformLogo(key));
    item.append(heading,element('span',`badge ${platform.verified ? 'verified' : ''}`,platform.status),element('p','',platform.note));
    for (const stage of ['resolve','download']) {
      const check = platformChecks[key]?.[stage]; if (!check) continue;
      const label = stage === 'resolve' ? 'Pencarian sesi ini' : 'Unduhan sesi ini';
      const p = element('p','session-check');
      p.textContent = `${t(label)}: ${t(check.success ? 'Berhasil' : 'Gagal')} · ${new Date(check.at).toLocaleTimeString(language === 'en' ? 'en-GB' : 'id-ID',{hour:'2-digit',minute:'2-digit'}).replace('.',':')}`;
      item.append(p);
    }
    $('#support-list').append(item);
  }
}
fetch('/support.json').then(response => { if (!response.ok) throw new Error(); return response.json(); }).then(data => {supportData = data; renderSupport();}).catch(() => { setCopy($('#support-list'), 'Status pengujian tidak dapat dimuat. Seluruh platform dianggap eksperimental.'); });

document.querySelectorAll('[aria-label]').forEach(node => { node.dataset.i18nAria = node.getAttribute('aria-label'); });
document.querySelectorAll('img[src="/icons/tiktok.svg"]').forEach(node => { node.dataset.platform = 'tiktok'; });
function syncPreferences() {
  document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === language)));
  $('#theme').setAttribute('aria-pressed', String(theme === 'dark'));
}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
  applyLanguage(button.dataset.language);
  renderHistory(); renderSupport();
  syncPreferences();
}));
$('#theme').addEventListener('click', () => {
  applyTheme(theme === 'light' ? 'dark' : 'light');
  syncPreferences();
});
applyLanguage(language);
applyTheme(theme);
syncPreferences();
