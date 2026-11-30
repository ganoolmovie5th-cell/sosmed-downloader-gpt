import {mkdir,copyFile,readdir,writeFile} from 'node:fs/promises';
for (const [pkg,target] of [['ffmpeg','public/vendor/ffmpeg'],['core','public/vendor/core']]) {
  await mkdir(target,{recursive:true});
  const source = `node_modules/@ffmpeg/${pkg}/dist/esm`;
  for (const file of await readdir(source)) if (/\.(js|wasm)$/.test(file)) await copyFile(`${source}/${file}`,`${target}/${file}`);
}
await writeFile('public/vendor/NOTICE.txt',`ffmpeg.wasm wrapper @ffmpeg/ffmpeg 0.12.15 (MIT) and single-thread @ffmpeg/core 0.12.10 (GPL-2.0-or-later).
Upstream source, license texts and reproducible build scripts:
https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v12.15
https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10
FFmpeg source: https://github.com/FFmpeg/FFmpeg/tree/n5.1.4
Pinned npm package integrity is recorded in package-lock.json.
`);
for (const file of await readdir('third-party')) await copyFile(`third-party/${file}`,`public/vendor/${file}`);
