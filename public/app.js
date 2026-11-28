'use strict';
const $ = (selector) => document.querySelector(selector);
const names = {instagram:'Instagram',tiktok:'TikTok',facebook:'Facebook',x:'X / Twitter',threads:'Threads'};
const hostPlatforms = {'instagram.com':'instagram','tiktok.com':'tiktok','facebook.com':'facebook','m.facebook.com':'facebook','x.com':'x','twitter.com':'x','threads.com':'threads','threads.net':'threads'};
let activeRequest = null;
let media = [];
let currentFilter = 'all';
const selected = new Set();
let zipBusy = false;
let historyEntries = [];
try { const saved = JSON.parse(localStorage.getItem('sosmed-history') || '[]'); if (Array.isArray(saved)) historyEntries = saved.filter(url => typeof url === 'string' && url.length <= 2048 && safeMediaURL(url) && detect(url)).slice(0,20); } catch {}
function status(message, state = '') { setCopy($('#status'), message); $('#status').className = `status ${state}`; }
function detect(value) { try { return hostPlatforms[new URL(value).hostname.replace(/^www\./, '')]; } catch { return null; } }
$('#url').addEventListener('input', () => { const platform = detect($('#url').value); if (platform) { delete $('#detected').dataset.i18n; $('#detected').replaceChildren(platformLogo(platform)); } else setCopy($('#detected'), 'Deteksi otomatis'); });
function busy(value) {
  $('#submit').disabled = value;
  $('#url').readOnly = value;
  $('#cancel').hidden = !value;
  $('#results-section').setAttribute('aria-busy', String(value));
}
$('#cancel').addEventListener('click', () => activeRequest?.abort());
$('#resolve-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (activeRequest || zipBusy) return;
  media = []; selected.clear(); setCopy($('#batch-status'), ''); render();
  $('#warnings').hidden = true; $('#result-caption').hidden = true;
  if (!detect($('#url').value.trim())) { status('Gunakan URL postingan Instagram, TikTok, Facebook, X, atau Threads.', 'error'); return; }
  const controller = new AbortController(); activeRequest = controller;
  const timeout = setTimeout(() => controller.abort('timeout'), 28000);
  busy(true); status('Mencari media…', 'loading');
  try {
    const response = await fetch('/api/resolve', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:$('#url').value.trim()}), signal:controller.signal});
    let data;
    try { data = await response.json(); } catch { throw new Error('Server tidak memberikan hasil yang valid. Coba lagi nanti.'); }
    if (!response.ok || !data.ok) throw new Error(data.error || 'Media tidak dapat diproses.');
    media = data.items; currentFilter = 'all';
    remember(data.source || $('#url').value.trim());
    $('#warnings').replaceChildren();
    for (const warning of data.warnings) { const p = document.createElement('p'); setCopy(p, warning); $('#warnings').append(p); }
    $('#warnings').hidden = !data.warnings.length;
    $('#result-caption').replaceChildren(platformLogo(data.platform), document.createTextNode(data.title)); $('#result-caption').hidden = false;
    render(); status(`${media.length} berkas ditemukan. Pilih media yang ingin disimpan.`);
  } catch (error) { status(controller.signal.aborted ? (controller.signal.reason === 'timeout' ? 'Waktu tunggu habis. Coba lagi dengan postingan lain.' : 'Pencarian dibatalkan. Anda bisa memasukkan tautan lain.') : error.message, 'error'); }
  finally { clearTimeout(timeout); activeRequest = null; busy(false); }
});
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
    visual.addEventListener('error', () => preview.replaceChildren(element('p', 'result-caption', 'Pratinjau tidak tersedia. Coba buka berkas.')), {once:true});
    preview.append(visual); card.append(preview);
    const info = element('div', 'media-info'); const heading = element('h3'); heading.append(document.createTextNode(`${String(index).padStart(2,'0')} / `), element('span', '', item.label)); info.append(heading);
    const dimensions = element('p'); dimensions.append(document.createTextNode(item.width && item.height ? `${item.width} × ${item.height} · ` : ''), element('span', '', 'Tanpa kompresi ulang')); info.append(dimensions);
    const details = element('p', 'file-details'); item.detailsNode = details; showDetails(item); info.append(details);
    const choice = element('label', 'media-choice'); const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(item); checkbox.disabled = zipBusy; checkbox.addEventListener('change', () => { checkbox.checked ? selected.add(item) : selected.delete(item); updateSelection(); }); choice.append(checkbox, element('span', '', 'Pilih media')); info.prepend(choice);
    const expand = element('button', 'secondary', 'Pratinjau besar'); expand.type = 'button'; expand.addEventListener('click', () => openPreview(item, index)); info.append(expand);
    const download = element('button', 'primary', 'Unduh berkas'); download.type = 'button'; download.disabled = zipBusy; download.dataset.i18nAria = `Unduh ${item.label} ${index}`; download.setAttribute('aria-label', t(download.dataset.i18nAria));
    const message = element('p', 'media-message'); message.setAttribute('role','status');
    download.addEventListener('click', () => downloadMedia(item, index, download, message));
    const links = element('div', 'media-links'), open = element('a', '', 'Buka berkas'); open.href = item.url; open.target = '_blank'; open.rel = 'noopener noreferrer';
    const copy = element('button', '', 'Salin tautan'); copy.type = 'button'; copy.dataset.i18nAria = `Salin tautan media ${index}`; copy.setAttribute('aria-label', t(copy.dataset.i18nAria));
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(item.url); setCopy(message, 'Tautan media disalin.'); } catch { setCopy(message, 'Clipboard diblokir. Klik kanan atau tekan lama “Buka berkas” untuk menyalin tautan.'); } });
    links.append(open, copy); info.append(download, links, message); card.append(info); $('#media-grid').append(card);
  });
}
async function downloadMedia(item, index, button, message) {
  button.disabled = true; setCopy(message, 'Menghubungkan ke sumber…');
  try {
    const blob = await fetchMedia(item, MEDIA_LIMIT, bytes => setCopy(message, `Mengunduh ${(bytes / 1048576).toFixed(1)} MB…`));
    item.bytes = blob.size; item.mime = blob.type; showDetails(item);
    saveBlob(blob, fileName(item, index, blob.type));
    setCopy(button, 'Unduh berkas'); setCopy(message, 'Berkas dikirim ke pengelola unduhan browser.');
  } catch { setCopy(button, 'Coba ulang'); setCopy(message, 'Unduhan gagal. Coba ulang atau pilih “Buka berkas”.'); }
  finally { button.disabled = false; }
}
function showDetails(item) {
  const format = item.mime || new URL(item.url).pathname.match(/\.(jpg|jpeg|png|webp|avif|gif|mp4|webm|m4a|mp3)$/i)?.[1]?.toUpperCase();
  const node = item.detailsNode; if (!node) return;
  node.replaceChildren();
  if (format) node.append(document.createTextNode(format + ' · '));
  node.append(item.bytes ? document.createTextNode(`${(item.bytes / 1048576).toFixed(2)} MB`) : element('span', '', 'Ukuran tersedia setelah unduh'));
}
function updateSelection() {
  setCopy($('#selection-count'), `${selected.size} dipilih`);
  $('#download-zip').disabled = zipBusy || !selected.size;
  $('#select-all').disabled = zipBusy; $('#clear-selection').disabled = zipBusy;
}
$('#select-all').addEventListener('click', () => { media.filter(item => safeMediaURL(item.url)).forEach(item => selected.add(item)); render(); });
$('#clear-selection').addEventListener('click', () => { selected.clear(); render(); });
$('#download-zip').addEventListener('click', async () => {
  if (zipBusy || !selected.size) return;
  const items = [...selected]; zipBusy = true; busy(true); $('#cancel').hidden = true; render();
  const files = []; let used = 0, failed = 0;
  try {
    for (const item of items) {
      setCopy($('#batch-status'), `Menyiapkan ZIP ${files.length + failed + 1}/${items.length}…`);
      try {
        const blob = await fetchMedia(item, ZIP_LIMIT - used);
        item.bytes = blob.size; item.mime = blob.type; showDetails(item);
        files.push({name:fileName(item, media.indexOf(item) + 1, blob.type), bytes:new Uint8Array(await blob.arrayBuffer())});
        used += blob.size; selected.delete(item);
      } catch { failed++; }
    }
    if (files.length) saveBlob(makeZip(files), 'sosmed-media.zip');
    setCopy($('#batch-status'), failed ? `ZIP: ${files.length} berhasil, ${failed} gagal. Media gagal tetap dipilih untuk dicoba ulang.` : 'ZIP dikirim ke pengelola unduhan browser.');
  } catch { setCopy($('#batch-status'), 'ZIP gagal dibuat. Coba lebih sedikit media.'); items.forEach(item => selected.add(item)); }
  finally { zipBusy = false; busy(false); render(); }
});
function openPreview(item, index) {
  const visual = document.createElement(item.type === 'image' ? 'img' : item.type);
  visual.src = item.url; visual.referrerPolicy = 'no-referrer';
  if (item.type === 'image') { visual.alt = `${t('Foto')} ${index}`; }
  else { visual.controls = true; visual.preload = 'metadata'; visual.playsInline = true; }
  visual.addEventListener('error', () => $('#preview-content').replaceChildren(element('p', '', 'Pratinjau tidak tersedia. Coba buka berkas.')), {once:true});
  $('#preview-content').replaceChildren(visual); $('#preview-dialog').showModal();
}
$('#close-preview').addEventListener('click', () => $('#preview-dialog').close());
$('#preview-dialog').addEventListener('close', () => { $('#preview-content').querySelectorAll('video,audio').forEach(node => node.pause()); $('#preview-content').replaceChildren(); });
function remember(value) {
  if (!safeMediaURL(value) || !detect(value)) return;
  const url = new URL(value); url.search = ''; url.hash = '';
  // Facebook media links use v or fbid as the post identifier.
  if (detect(value) === 'facebook') for (const key of ['v', 'fbid']) { const id = new URL(value).searchParams.get(key); if (id) url.searchParams.set(key, id); }
  historyEntries = [url.href, ...historyEntries.filter(entry => entry !== url.href)].slice(0,20);
  try { localStorage.setItem('sosmed-history', JSON.stringify(historyEntries)); } catch {}
  renderHistory();
}
function renderHistory() {
  $('#history-list').replaceChildren(); $('#clear-history').disabled = !historyEntries.length;
  if (!historyEntries.length) $('#history-list').append(element('p', '', 'Belum ada riwayat.'));
  for (const url of historyEntries) {
    const button = element('button', 'history-entry'); button.type = 'button'; button.textContent = url;
    button.addEventListener('click', () => { if (activeRequest || zipBusy) return; $('#url').value = url; $('#url').dispatchEvent(new Event('input')); $('#resolve-form').requestSubmit(); $('#url').scrollIntoView({block:'center'}); });
    $('#history-list').append(button);
  }
}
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
  syncPreferences();
}));
$('#theme').addEventListener('click', () => {
  applyTheme(theme === 'light' ? 'dark' : 'light');
  syncPreferences();
});
applyLanguage(language);
applyTheme(theme);
syncPreferences();
