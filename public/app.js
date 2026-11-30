'use strict';
const $ = (selector) => document.querySelector(selector);
const names = {instagram:'Instagram',tiktok:'TikTok',facebook:'Facebook',x:'X / Twitter',threads:'Threads'};
const hostPlatforms = {'instagram.com':'instagram','tiktok.com':'tiktok','facebook.com':'facebook','m.facebook.com':'facebook','x.com':'x','twitter.com':'x','threads.com':'threads','threads.net':'threads'};
let activeRequest = null;
let media = [];
let currentFilter = 'all';
const selected = new Set();
let zipBusy = false;
let zipController = null;
let activeDownloads = 0;
let resultSource = '';
let previewIndex = 0;
const failures = new Map();
let historyEntries = [];
try {
  const saved = JSON.parse(localStorage.getItem('sosmed-history') || '[]');
  if (Array.isArray(saved)) historyEntries = saved.map(entry => typeof entry === 'string' ? {url:entry, at:null} : entry).filter(entry => entry && typeof entry.url === 'string' && entry.url.length <= 2048 && safeMediaURL(entry.url) && detect(entry.url)).slice(0,20).map(entry => ({url:entry.url, at:Number.isFinite(entry.at) && entry.at > 0 && entry.at <= Date.now() ? entry.at : null}));
} catch {}

function status(message, state = '') { setCopy($('#status'), message); $('#status').className = `status ${state}`; }
function normalizeInput(value) { value = value.trim(); return /^@?[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?$/.test(value) ? `https://www.instagram.com/${value.replace(/^@/, '')}/` : value; }
function detect(value) { value = normalizeInput(value); try { return hostPlatforms[new URL(value).hostname.replace(/^www\./, '')]; } catch { return null; } }
$('#url').addEventListener('input', () => { const platform = detect($('#url').value); if (platform) { delete $('#detected').dataset.i18n; $('#detected').replaceChildren(platformLogo(platform)); } else setCopy($('#detected'), 'Deteksi otomatis'); });
function busy(value) {
  $('#submit').disabled = value || activeDownloads > 0;
  $('#refresh-media').disabled = value || activeDownloads > 0;
  $('#url').readOnly = value;
  $('#cancel').hidden = !value;
  $('#results-section').setAttribute('aria-busy', String(value));
}
$('#cancel').addEventListener('click', () => activeRequest?.abort());
$('#resolve-form').addEventListener('submit', event => { event.preventDefault(); resolveMedia(normalizeInput($('#url').value)); });
$('#refresh-media').addEventListener('click', () => resolveMedia(resultSource, true));
async function resolveMedia(source, refresh = false) {
  if (activeRequest || zipBusy || activeDownloads) return;
  if (!detect(source)) { status('Gunakan URL postingan Instagram, TikTok, Facebook, X, atau Threads.', 'error'); return; }
  if (!refresh) { media = []; selected.clear(); failures.clear(); renderFailures(); resultSource = ''; setCopy($('#batch-status'), ''); render(); $('#warnings').hidden = true; $('#result-caption').hidden = true; }
  const controller = new AbortController(); activeRequest = controller;
  const timeout = setTimeout(() => controller.abort('timeout'), 28000);
  busy(true); status('Mencari media…', 'loading');
  try {
    const response = await fetch('/api/resolve', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:source}), signal:controller.signal});
    let data;
    try { data = await response.json(); } catch { throw new Error('Server tidak memberikan hasil yang valid. Coba lagi nanti.'); }
    if (!response.ok || !data.ok) throw new Error(data.error || 'Media tidak dapat diproses.');
    if (!Array.isArray(data.items) || !data.items.every(item => item && ['image','video','audio'].includes(item.type) && safeMediaURL(item.url))) throw new Error('Server tidak memberikan hasil yang valid. Coba lagi nanti.');
    media = data.items.map(item => ({...item, source:data.source || source})); failures.clear(); renderFailures(); selected.clear(); currentFilter = 'all'; resultSource = data.source || source;
    $('#url').value = resultSource;
    remember(resultSource);
    $('#warnings').replaceChildren();
    for (const warning of data.warnings) { const p = document.createElement('p'); setCopy(p, warning); $('#warnings').append(p); }
    $('#warnings').hidden = !data.warnings.length;
    $('#result-caption').replaceChildren(platformLogo(data.platform), document.createTextNode(data.title)); $('#result-caption').hidden = false;
    render(); status(`${media.length} berkas ditemukan. Pilih media yang ingin disimpan.`);
  } catch (error) { status(controller.signal.aborted ? (controller.signal.reason === 'timeout' ? 'Waktu tunggu habis. Coba lagi dengan postingan lain.' : 'Pencarian dibatalkan. Anda bisa memasukkan tautan lain.') : error.message, 'error'); }
  finally { clearTimeout(timeout); activeRequest = null; busy(false); render(); }
}
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text) setCopy(node, text); return node; }
function platformLogo(key) { const image = document.createElement('img'); image.src = key === 'tiktok' && theme === 'dark' ? '/icons/tiktok-dark.svg' : `/icons/${key}.svg`; image.dataset.platform = key; image.alt = names[key]; image.title = names[key]; image.width = 24; image.height = 24; image.className = 'platform-icon'; return image; }
function safeMediaURL(value) { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; } }
function render() {
  $('#batch-tools').hidden = !media.length; updateSelection();
  $('#count').textContent = media.length; $('#filters').hidden = !media.length; $('#download-note').hidden = !media.length;
  $('#empty').hidden = !!media.length; $('#media-grid').replaceChildren();
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === currentFilter)));
  const visible = media.filter(item => currentFilter === 'all' || item.type === currentFilter);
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
    checkbox.type = 'checkbox'; checkbox.checked = selected.has(item); checkbox.disabled = zipBusy || !!activeRequest;
    checkbox.dataset.i18nAria = `Pilih media ${index}`; checkbox.setAttribute('aria-label', t(checkbox.dataset.i18nAria));
    checkbox.addEventListener('change', () => { checkbox.checked ? selected.add(item) : selected.delete(item); card.classList.toggle('is-selected', checkbox.checked); updateSelection(); });
    choice.append(checkbox); card.append(choice); card.classList.toggle('is-selected', checkbox.checked);
    const expand = element('button', 'secondary', 'Pratinjau'); expand.type = 'button'; expand.addEventListener('click', () => openPreview(item, index)); info.append(expand);
    const download = element('button', 'primary', 'Unduh berkas'); download.type = 'button'; download.disabled = zipBusy || !!activeRequest; download.dataset.i18nAria = `Unduh ${item.label} ${index}`; download.setAttribute('aria-label', t(download.dataset.i18nAria));
    const message = element('p', 'media-message'); message.setAttribute('role','status');
    download.addEventListener('click', () => downloadMedia(item, index, download, message));
    info.append(download, message); card.append(info); $('#media-grid').append(card);
  });
}
async function downloadMedia(item, index, button, message) {
  if (zipBusy || activeRequest || button.disabled) return;
  activeDownloads++; busy(false); updateSelection();
  button.disabled = true; setCopy(message, 'Menghubungkan ke sumber…');
  try {
    const blob = await fetchMedia(item, MEDIA_LIMIT, bytes => setCopy(message, `Mengunduh ${(bytes / 1048576).toFixed(1)} MB…`));
    saveBlob(blob, fileName(item, index, blob.type)); failures.delete(item); renderFailures();
    setCopy(button, 'Unduh berkas'); setCopy(message, 'Berkas dikirim ke pengelola unduhan browser.');
  } catch (error) { failures.set(item, downloadError(error)); renderFailures(); setCopy(button, 'Coba ulang'); delete message.dataset.i18n; const fallback = element('a', '', 'Buka sumber'); fallback.href = item.url; fallback.target = '_blank'; fallback.rel = 'noopener noreferrer'; message.replaceChildren(element('span', '', 'Unduhan gagal. Coba ulang atau buka sumber.'), document.createTextNode(' '), fallback); }
  finally { button.disabled = false; activeDownloads--; busy(false); updateSelection(); }
}
function updateSelection() {
  $('#retry-failed').disabled = zipBusy || !!activeRequest || activeDownloads > 0 || !failures.size;
  setCopy($('#selection-count'), `${selected.size} dipilih`);
  $('#download-zip').disabled = zipBusy || !!activeRequest || activeDownloads > 0 || !selected.size;
  $('#select-all').disabled = zipBusy || !!activeRequest; $('#clear-selection').disabled = zipBusy || !!activeRequest;
}
$('#select-all').addEventListener('click', () => { media.filter(item => safeMediaURL(item.url)).forEach(item => selected.add(item)); render(); });
$('#clear-selection').addEventListener('click', () => { selected.clear(); render(); });
function renderFailures() {
  $('#failure-report').hidden = !failures.size; $('#failure-list').replaceChildren();
  for (const [item, reason] of failures) {
    const row = element('li'); row.append(document.createTextNode(`${media.indexOf(item) + 1}. `), element('span', '', reason)); $('#failure-list').append(row);
  }
  $('#retry-failed').disabled = zipBusy || !!activeRequest || activeDownloads > 0 || !failures.size;
}
$('#retry-failed').addEventListener('click', () => {
  if (zipBusy || activeRequest || activeDownloads || !failures.size) return;
  selected.clear(); for (const item of failures.keys()) if (media.includes(item)) selected.add(item);
  render(); $('#download-zip').click();
});
function warnBeforeLeaving(event) {
  if (!zipBusy && !activeDownloads) return;
  event.preventDefault(); event.returnValue = '';
}
window.addEventListener('beforeunload', warnBeforeLeaving);
$('#cancel-zip').addEventListener('click', () => zipController?.abort());
$('#download-zip').addEventListener('click', async () => {
  if (zipBusy || activeRequest || activeDownloads || !selected.size) return;
  const items = [...selected]; zipController = new AbortController(); const signal = zipController.signal;
  zipBusy = true; busy(true); $('#cancel').hidden = true; $('#cancel-zip').hidden = false; $('#zip-progress').hidden = false; $('#zip-progress').max = items.length; $('#zip-progress').value = 0; render();
  const files = [], completed = []; let used = 0, failed = 0;
  try {
    for (const [position, item] of items.entries()) {
      signal.throwIfAborted();
      const report = (bytes = 0, total = 0) => {
        $('#zip-progress').value = position + (total ? Math.min(bytes / total, 1) : 0);
        setCopy($('#batch-status'), `Berkas ${position + 1}/${items.length} · ${files.length} berhasil · ${failed} gagal · ${(bytes / 1048576).toFixed(1)} MB`);
      };
      report();
      try {
        const blob = await fetchMedia(item, ZIP_LIMIT - used, report, signal);
        signal.throwIfAborted();
        files.push({name:fileName(item, media.indexOf(item) + 1, blob.type), bytes:new Uint8Array(await blob.arrayBuffer())});
        used += blob.size; completed.push(item);
      } catch (error) { if (signal.aborted) throw error; failed++; failures.set(item, downloadError(error)); renderFailures(); }
      $('#zip-progress').value = position + 1;
    }
    if (files.length) {
      setCopy($('#batch-status'), 'Membuat ZIP…');
      const blob = await makeZip(files, signal); signal.throwIfAborted(); saveBlob(blob, 'sosmed-media.zip');
      completed.forEach(item => {selected.delete(item); failures.delete(item);}); renderFailures();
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
function remember(value) {
  if (!safeMediaURL(value) || !detect(value)) return;
  const url = new URL(value); url.search = ''; url.hash = '';
  // Facebook media links use v or fbid as the post identifier.
  if (detect(value) === 'facebook') for (const key of ['v', 'fbid']) { const id = new URL(value).searchParams.get(key); if (id) url.searchParams.set(key, id); }
  historyEntries = [{url:url.href, at:Date.now()}, ...historyEntries.filter(entry => entry.url !== url.href)].slice(0,20);
  try { localStorage.setItem('sosmed-history', JSON.stringify(historyEntries)); } catch {}
  renderHistory();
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
    const button = element('button', 'history-entry'); button.type = 'button'; button.textContent = url;
    button.addEventListener('click', () => { if (activeRequest || zipBusy || activeDownloads) return; $('#url').value = url; $('#url').dispatchEvent(new Event('input')); $('#resolve-form').requestSubmit(); $('#url').scrollIntoView({block:'center'}); });
    const remove = element('button', 'secondary', 'Hapus'); remove.type = 'button'; remove.setAttribute('aria-label', `${t('Hapus')} ${url}`);
    remove.addEventListener('click', () => { historyEntries = historyEntries.filter(item => item.url !== url); try { localStorage.setItem('sosmed-history', JSON.stringify(historyEntries)); } catch {} renderHistory(); });
    row.append(details, button, remove); $('#history-list').append(row);
  }
}
$('#history-search').addEventListener('input', renderHistory);
$('#clear-history').addEventListener('click', () => { historyEntries = []; try { localStorage.removeItem('sosmed-history'); } catch {} renderHistory(); });
renderHistory();
$('#filters').addEventListener('click', event => { const button = event.target.closest('[data-filter]'); if (button) { currentFilter = button.dataset.filter; render(); } });
fetch('/support.json').then(response => { if (!response.ok) throw new Error(); return response.json(); }).then(data => {
  $('#support-list').replaceChildren();
  for (const platform of data.platforms) {
    const item = element('div','support-item'); const heading = element('h3'); heading.append(platformLogo(Object.keys(names).find(key => names[key] === platform.name))); item.append(heading, element('span',`badge ${platform.verified ? 'verified' : ''}`,platform.status), element('p','',platform.note)); $('#support-list').append(item);
  }
}).catch(() => { setCopy($('#support-list'), 'Status pengujian tidak dapat dimuat. Seluruh platform dianggap eksperimental.'); });

document.querySelectorAll('[aria-label]').forEach(node => { node.dataset.i18nAria = node.getAttribute('aria-label'); });
document.querySelectorAll('img[src="/icons/tiktok.svg"]').forEach(node => { node.dataset.platform = 'tiktok'; });
function syncPreferences() {
  document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === language)));
  $('#theme').setAttribute('aria-pressed', String(theme === 'dark'));
}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
  applyLanguage(button.dataset.language);
  renderHistory();
  syncPreferences();
}));
$('#theme').addEventListener('click', () => {
  applyTheme(theme === 'light' ? 'dark' : 'light');
  syncPreferences();
});
applyLanguage(language);
applyTheme(theme);
syncPreferences();
