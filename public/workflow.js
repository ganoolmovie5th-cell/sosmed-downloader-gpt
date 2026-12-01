'use strict';
const historyHosts = new Set(['instagram.com','www.instagram.com','tiktok.com','www.tiktok.com','facebook.com','www.facebook.com','m.facebook.com','x.com','www.x.com','twitter.com','www.twitter.com','threads.com','www.threads.com','threads.net','www.threads.net']);
function historyURL(value) {
  try {
    if (typeof value !== 'string' || value.length > 2048) return null;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !historyHosts.has(url.hostname)) return null;
    const query = new URLSearchParams();
    if (url.hostname.endsWith('facebook.com')) for (const key of ['v','fbid']) { const id = url.searchParams.get(key); if (/^\d+$/.test(id || '')) query.set(key,id); }
    url.search = query.toString(); url.hash = ''; url.pathname = url.pathname.replace(/\/$/,'');
    return url.href;
  } catch { return null; }
}
function cleanHistory(entries) {
  if (!Array.isArray(entries) || entries.length > 100) throw new Error('Berkas riwayat tidak valid.');
  const unique = new Map();
  for (let entry of entries) {
    if (typeof entry === 'string') entry = {url:entry};
    const url = historyURL(entry?.url);
    if (!url) throw new Error('Berkas riwayat tidak valid.');
    const downloads = {};
    if (entry.downloads && typeof entry.downloads === 'object') for (const [key,value] of Object.entries(entry.downloads)) {
      const state = typeof value === 'string' ? value : value?.state;
      if (/^(image|video|audio):(?:[0-9]|1[0-9])$/.test(key) && ['sent','failed'].includes(state)) downloads[key] = {state,path:typeof value?.path === 'string' && value.path.startsWith('/') && value.path.length <= 2048 ? value.path : null};
    }
    if (!unique.has(url)) unique.set(url,{url,at:Number.isFinite(entry.at) && entry.at > 0 && entry.at <= Date.now() ? entry.at : null,downloads});
  }
  return [...unique.values()].slice(0,20);
}
function queueInputs(value) {
  const values = [...new Set(value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean))];
  if (!values.length || values.length > 10 || values.some(v=>v.length > 2048)) throw new Error('Masukkan 1–10 tautan, satu per baris.');
  return values;
}
function visibleMedia(items, type, minResolution, order) {
  const list = items.filter(item => (type === 'all' || item.type === type) && (!minResolution || Math.min(item.width || 0,item.height || 0) >= minResolution));
  if (order !== 'original') list.sort((a,b)=>((a.width || 0)*(a.height || 0)-(b.width || 0)*(b.height || 0))*(order === 'largest' ? -1 : 1));
  return list;
}
async function requestMedia(source, signal) {
  const timeout = AbortSignal.timeout(28000);
  const response = await fetch('/api/resolve', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:source}), signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
  let data;
  try { data = await response.json(); } catch { throw new Error('Server tidak memberikan hasil yang valid. Coba lagi nanti.'); }
  if (!response.ok || !data.ok) throw Object.assign(new Error(data.error || 'Media tidak dapat diproses.'), {status:response.status});
  if (!historyURL(data.source) || !Array.isArray(data.items) || !data.items.length || data.items.length > 20 || !data.items.every(item => item && ['image','video','audio'].includes(item.type) && safeMediaURL(item.url))) throw new Error('Server tidak memberikan hasil yang valid. Coba lagi nanti.');
  return {...data, warnings:Array.isArray(data.warnings) ? data.warnings : [], items:data.items.map((item,sourceIndex)=>({...item,source:data.source,sourceIndex}))};
}
// Refresh at most once per source per download operation; never guess when post structure changes.
async function fetchRenewed(item, limit, progress, signal, refreshed = new Map()) {
  try { return await fetchMedia(item,limit,progress,signal); }
  catch (error) {
    if (signal?.aborted || !item.source || !([403,404].includes(error.status) || error instanceof TypeError)) throw error;
    if (!refreshed.has(item.source)) refreshed.set(item.source,requestMedia(item.source,signal));
    let data;
    try { data = await refreshed.get(item.source); } catch (refreshError) { if (signal?.aborted) throw refreshError; throw error; }
    const original = media.filter(entry => entry.source === item.source);
    if (original.length !== data.items.length || original.some(entry=>data.items[entry.sourceIndex]?.type !== entry.type)) throw new Error('Susunan media berubah. Submit ulang postingannya.');
    const replacement = data.items[item.sourceIndex];
    if (!replacement || replacement.url === item.url) throw error;
    if (new URL(replacement.url).pathname !== new URL(item.url).pathname) throw new Error('Susunan media berubah. Submit ulang postingannya.');
    item.url = replacement.url;
    return fetchMedia(item,limit,progress,signal);
  }
}

function pendingQueue(value) {
  if (typeof value !== 'string' || value.length > 20500) return '';
  if (!value.trim()) return '';
  return [...new Set(queueInputs(value).map(normalizeInput).map(value => {
    const url = historyURL(value);
    if (!url) throw new Error('Gunakan URL postingan Instagram, TikTok, Facebook, X, atau Threads.');
    return url;
  }))].join('\n');
}
function resolveDiagnosis(error) {
  if (error?.status === 429) return 'Permintaan dibatasi. Tunggu satu menit sebelum mencoba lagi.';
  if (error?.status === 400) return 'Periksa URL atau username. Gunakan tautan postingan lengkap.';
  if (error?.status >= 500 || error?.name === 'TimeoutError') return 'Sumber atau server belum merespons. Coba lagi nanti.';
  if (error instanceof TypeError) return 'Koneksi terputus. Periksa jaringan lalu coba lagi.';
  return 'Akses publik belum tersedia. Ini tidak membuktikan postingan sudah dihapus.';
}
