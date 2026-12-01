'use strict';
const MEDIA_LIMIT = 150 * 1024 * 1024;
const ZIP_LIMIT = 100 * 1024 * 1024;
const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','audio/mp4':'m4a','audio/mpeg':'mp3'};
function fileName(item, index, mime, style = 'source', date = new Date()) {
  let identity = 'media';
  try {
    const url = new URL(item.source);
    const platform = url.hostname.replace(/^www\./, '').split('.')[0];
    const id = url.searchParams.get('fbid') || url.searchParams.get('v') || url.pathname.split('/').filter(Boolean).map(part=>part.replace(/^@/, '')).join('-');
    identity = `${platform}-${id}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0,100);
  } catch {}
  if (style === 'dated') identity = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}-${identity}`;
  return `sosmed-${identity}-${String(index).padStart(2,'0')}.${item.type === 'audio' && mime === 'video/mp4' ? 'm4a' : extensions[mime] || 'bin'}`;
}
function downloadError(error) {
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return 'Unduhan melewati batas waktu. Coba ulang.';
  const known = ['Susunan media berubah. Submit ulang postingannya.','Sumber menolak unduhan (403/404). Refresh tautan atau buka sumber.', 'Sumber membatasi unduhan (429). Tunggu sebelum mencoba lagi.', 'Sumber menolak unduhan.', 'Sumber tidak mengembalikan berkas media.', 'Batas ukuran unduhan terlampaui.', 'Berkas kosong.'];
  return known.includes(error?.message) ? error.message : 'Koneksi atau izin unduhan browser dibatasi. Coba ulang atau buka sumber.';
}
async function fetchMedia(item, limit, progress = () => {}, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, {once:true});
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch(item.url, {signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'});
    if (!response.ok) throw Object.assign(new Error([403,404].includes(response.status) ? 'Sumber menolak unduhan (403/404). Refresh tautan atau buka sumber.' : response.status === 429 ? 'Sumber membatasi unduhan (429). Tunggu sebelum mencoba lagi.' : 'Sumber menolak unduhan.'), {status:response.status});
    const mime = response.headers.get('content-type')?.split(';')[0] || '';
    if (!/^(image|video|audio)\//.test(mime)) throw new Error('Sumber tidak mengembalikan berkas media.');
    if (Number(response.headers.get('content-length')) > limit) throw new Error('Batas ukuran unduhan terlampaui.');
    const reader = response.body.getReader(), chunks = []; let bytes = 0;
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      bytes += value.length;
      if (bytes > limit) { await reader.cancel(); throw new Error('Batas ukuran unduhan terlampaui.'); }
      chunks.push(value); progress(bytes, Number(response.headers.get('content-length')) || 0);
    }
    if (!bytes) throw new Error('Berkas kosong.');
    return new Blob(chunks, {type:mime});
  } finally { controller.abort(); clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// Store media unchanged: JPEG and MP4 already use compression; ZIP64 is unnecessary below 100 MB.
async function makeZip(files, signal) {
  const parts = [], directory = []; let offset = 0, centralSize = 0;
  for (const {name, bytes} of files) {
    const filename = new TextEncoder().encode(name); let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      if (i % 1048576 === 0) { await new Promise(resolve => setTimeout(resolve, 0)); signal?.throwIfAborted(); }
      crc ^= bytes[i]; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = new Uint8Array(30), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint16(12, 33, true);
    l.setUint32(14, crc, true); l.setUint32(18, bytes.length, true); l.setUint32(22, bytes.length, true); l.setUint16(26, filename.length, true);
    parts.push(local, filename, bytes);
    const central = new Uint8Array(46), c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true);
    c.setUint32(16, crc, true); c.setUint32(20, bytes.length, true); c.setUint32(24, bytes.length, true); c.setUint16(28, filename.length, true); c.setUint32(42, offset, true);
    directory.push(central, filename); centralSize += central.length + filename.length; offset += local.length + filename.length + bytes.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
  signal?.throwIfAborted();
  return new Blob([...parts, ...directory, end], {type:'application/zip'});
}
