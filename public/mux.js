'use strict';
// Single-thread WASM avoids cross-origin isolation; stream copy keeps original encoded bytes.
async function mergeMedia(video, audio, signal, report) {
  signal = AbortSignal.any([signal,AbortSignal.timeout(120000)]);
  const {FFmpeg} = await import('/vendor/ffmpeg/index.js');
  signal.throwIfAborted();
  const ffmpeg = new FFmpeg();
  const stop = () => ffmpeg.terminate();
  signal.addEventListener('abort',stop,{once:true});
  try {
    report('Memuat penggabung (sekitar 32 MB)…');
    await ffmpeg.load({coreURL:new URL('/vendor/core/ffmpeg-core.js',location.href).href,wasmURL:new URL('/vendor/core/ffmpeg-core.wasm',location.href).href});
    const refreshed = new Map(), limit = 50 * 1024 * 1024;
    report('Mengunduh video dan audio…');
    const videoBlob = await fetchRenewed(video,limit,()=>{},signal,refreshed);
    const audioBlob = await fetchRenewed(audio,limit-videoBlob.size,()=>{},signal,refreshed);
    signal.throwIfAborted();
    await ffmpeg.writeFile('video.mp4',new Uint8Array(await videoBlob.arrayBuffer()));
    await ffmpeg.writeFile('audio.m4a',new Uint8Array(await audioBlob.arrayBuffer()));
    report('Menggabungkan tanpa kompresi ulang…');
    const code = await ffmpeg.exec(['-i','video.mp4','-i','audio.m4a','-map','0:v:0','-map','1:a:0','-c','copy','-movflags','+faststart','output.mp4'],60000);
    if (code !== 0) throw new Error('mux');
    const output = await ffmpeg.readFile('output.mp4'); signal.throwIfAborted();
    return new Blob([output],{type:'video/mp4'});
  } finally {signal.removeEventListener('abort',stop);ffmpeg.terminate();}
}
