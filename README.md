# Sosmed Downloader

Website dengan pilihan bahasa Indonesia/English dan tema light/dark untuk mengambil **media dari URL postingan publik**, tanpa akun pengguna atau API berbayar. Frontend HTML/CSS/JavaScript statis, API Python di Vercel. Logo SVG dibuat khusus untuk proyek ini.

Domain canonical: **https://www.sosmed-downloader.web.id/**

## Status nyata — 27 November 2026

| Platform | Hasil uji lokal |
| --- | --- |
| Instagram | Dua carousel berhasil: 17 foto + 1 video. Semua 18 berkas diunduh penuh dari CDN; satu foto juga diuji melalui tombol unduh browser. |
| X / Twitter | Satu foto dan satu video berhasil diunduh penuh; unduhan video melalui browser berhasil. |
| Facebook | Satu video dan audio terpisah berhasil diunduh penuh. Foto belum diuji. |
| TikTok | Ekstraksi menghasilkan URL video, tetapi CDN mengembalikan HTTP 403. Belum dinyatakan didukung. |
| Threads | Dua contoh tidak menghasilkan media dari halaman publik. Eksperimental. |

Keberhasilan sampel **bukan jaminan semua postingan atau IP Vercel akan berhasil**. UI menampilkan status yang sama di `public/support.json`. Tidak ada hasil demo yang menyamar sebagai hasil unduhan.

“Kualitas tertinggi” adalah varian terbaik yang ditemukan dari sumber, tanpa re-encode. Bukan janji berkas asli sebelum kompresi platform. Instagram mempertahankan kandidat original-first saat sumber tidak menyertakan ukuran varian. Video/audio yang terpisah diberi label dan tidak digabungkan.

## Jalankan lokal

Python 3.12 atau lebih baru:

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python dev.py
```

Buka http://127.0.0.1:8765. Tidak membutuhkan Node.js untuk menjalankan aplikasi; Node dipakai untuk pemeriksaan sintaks JavaScript di CI.

```sh
python -m unittest discover -s tests -v
node --check public/app.js
node --test tests/test_preferences.cjs
```

## Deploy ke Vercel

1. Import repository ini, branch `main`.
2. Framework preset **Other**, root directory repository, output directory **public**. Tidak perlu build command frontend atau API key.
3. Vercel memasang dependensi Python dari konfigurasi proyek. API ada di `api/resolve.py`; kode worker disertakan melalui `vercel.json`.
4. Deploy, lalu uji URL postingan dari deployment tersebut. IP pusat data dapat dibatasi platform meskipun uji lokal berhasil.
5. Tambahkan `www.sosmed-downloader.web.id` di **Settings → Domains**. Ikuti **nilai DNS yang ditampilkan Vercel untuk proyek Anda** di penyedia domain.
6. Tambahkan `sosmed-downloader.web.id` dan atur redirect permanen ke `https://www.sosmed-downloader.web.id/` di pengaturan Domains.
7. Pastikan HTTPS dan domain www valid sebelum mengirim sitemap ke mesin pencari.

Canonical, Open Graph URL, `robots.txt`, dan `sitemap.xml` memakai domain **www**. Sitemap hanya berisi halaman utama. `/api/` tidak diizinkan untuk crawler; hasil bersifat sementara di browser, tidak membuat halaman hasil terindeks.

Belum ada deployment atau perubahan DNS yang dilakukan oleh proyek ini. Hosting mengikuti kuota/paket Vercel Anda; kode tidak menjamin hosting tanpa biaya pada semua volume penggunaan.

## Cara kerja & batasan

- Satu URL postingan lengkap per permintaan, maksimal 20 media. URL profil, akun privat, story, shortlink dan unduhan seluruh akun tidak termasuk.
- Instagram memakai data **logged-out** publik, termasuk token sesi publik dari HTML, tanpa password/cookie login pengguna. Query ID situs dapat berubah.
- X memakai endpoint syndication/embed publik. Media kutipan dan tautan video eksternal tidak diambil.
- TikTok/Facebook memakai `gallery-dl`. Threads membaca data terstruktur pada halaman publik; tidak menembus login atau pembatasan akses.
- URL CDN dikirim ke browser. Browser mengunduh langsung dari sumber; server Vercel tidak mem-proxy berkas besar.
- CORS, URL kedaluwarsa, pembatasan wilayah/IP, dan syarat cookie sumber dapat menggagalkan pratinjau/unduhan. Tombol **Buka berkas** disediakan untuk penyimpanan manual bila browser mengizinkan.
- Unduhan melalui blob dibatasi 150 MB dan 90 detik agar memori browser tidak tak terbatas. Batas itu bukan ukuran maksimal file pada platform.
- Tombol batal menghentikan penantian browser; worker server tetap memiliki batas keras 23 detik.

## Keamanan & privasi

Validasi host/path postingan; HTTPS saja; tolak userinfo, port khusus, profil, URL lokal dan skema non-HTTP. Permintaan extractor, termasuk redirect, dibatasi ke domain layanan/CDN yang diketahui dan alamat IP publik. Respons sumber dibatasi 6 MiB, timeout jaringan 6 detik; proses anak dihentikan setelah 23 detik.

API menerima JSON maksimum 4 KiB; maksimal dua proses aktif dan 12 permintaan/menit **per instance hangat**. Ini bukan rate limit global. Untuk website publik dengan trafik besar, konfigurasi aturan rate limit di Vercel Firewall sesuai paket yang tersedia. Tidak ada Redis atau layanan berbayar yang diwajibkan oleh kode.

Tidak ada database, cookie autentikasi pengguna, telemetry aplikasi, atau penyimpanan berkas/riwayat di server. Hosting dan sumber media dapat mencatat metadata permintaan. Pesan kesalahan tidak mengekspos token atau stack trace. CSP dan header keamanan diatur di `vercel.json`; `dev.py` hanya server pengembangan lokal.

## Struktur

- `public/`: UI, logo SVG, robots, sitemap, status dukungan.
- `api/resolve.py`: batas permintaan dan worker terisolasi.
- `server/core.py`: validasi dan normalisasi hasil.
- `server/worker.py`: extractor publik.
- `tests/`: pengujian validasi, pemilihan media, batas API dan kegagalan sumber.
- `docs/testing.md`: hasil dan batas pengujian.
- `.github/workflows/test.yml`: pemeriksaan otomatis setiap push/PR.

Referensi implementasi: [yt-dlp Instagram extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/instagram.py), [gallery-dl](https://github.com/mikf/gallery-dl), [Vercel Python runtime](https://vercel.com/docs/functions/runtimes/python). `gallery-dl` berlisensi GPL-2.0; Requests berlisensi Apache-2.0. Dependensi diinstal oleh pip, tidak disalin ke repository.

## Preferensi tampilan

Pengunjung baru mulai dalam bahasa ID dan tema Light. Pilihan EN/Dark tersimpan di localStorage browser; tidak mengikuti pengaturan OS secara otomatis. Tema diterapkan sebelum stylesheet dimuat. Tidak ada penyimpanan preferensi di server.

### Media tools
Select individual media or all results and download a ZIP (100 MB total media limit). Failed ZIP entries remain selected for retry. Individual downloads have a retry button and retain the 150 MB limit. Format and size are shown when known; actual MIME and size update after downloading. Large previews open in a keyboard-accessible dialog. The last 20 successful post URLs are stored only in this browser and can be cleared; media URLs and files are not saved in history.

Run frontend checks with `node --test tests/*.cjs`. ZIP tests also require Python 3.

### Compact media cards and Instagram usernames
Cards show selection, preview and download actions; source links appear only after a failed download. Instagram usernames and profile URLs are accepted experimentally, limited to the first public profile page and 20 media files. Live profile probes returned HTTP 429; use post URLs when profile access is restricted.

### Download control and stability (29 November)
ZIP downloads can be cancelled during network transfer and ZIP packing; no archive is saved on cancellation and selection is retained. Progress shows current file, completed/failed counts, and bytes. Refresh links resolves the current result source again (even if the input was edited), retaining old results on failure and clearing selection on success. History entries include platform and local access time with per-entry deletion; legacy URL-only history migrates with an unknown time. Gallery Previous/Next controls preserve media order and stop playback when changing media.

Live recheck: both Instagram samples, Facebook, and two X samples resolved; a third X sample failed. TikTok resolved but media download returned 403. Threads had no media. Instagram username requests returned 429; no claim of working username extraction. Explicit timeout, network, rate-limit, private-account, and missing-username responses now distinguish failure cases; 429 responses include Retry-After.

### Failure recovery and navigation (30 November)
Failed downloads list a safe reason and can be retried together as ZIP. History can be searched by username, URL or platform. Filenames include source platform, post identifier and media index without tracking query parameters. Active transfers/ZIP creation register a browser leave-page warning (browser support applies). Gallery supports Left/Right keys and horizontal photo swipes, preserving native video controls.

Facebook/Threads share URLs are expanded only to validated posts on the same platform; Facebook group post URLs are accepted. Recognizing a URL does not guarantee source media access. See `docs/testing.md` for the user samples and unresolved upstream restrictions.

## Queue, history, refresh and browser merging — 30 November 2026

Run `npm ci && npm run build` before `python dev.py`. Vercel runs the same build to copy the pinned ffmpeg.wasm runtime into static assets; Python extraction remains unchanged. Assets are served by this site, not a third-party runtime CDN. The approximately 32 MB single-thread WASM core loads only when merging video/audio. Upstream licenses and source references are published at `/vendor/NOTICE.txt` and adjacent license files.

- Expand **Beberapa tautan sekaligus** for 1–10 URLs/usernames, one per line. Processing is sequential; a failed entry does not discard earlier results. Stop cancels the current browser request and keeps collected results. The server worker retains its existing 23-second limit.
- Downloads retry a refreshed source once on 403/404 or browser network/CORS errors. Refresh must preserve media count, type and file path; otherwise submit again. ZIP shares the refresh result across files from the same source. Unchanged links and source restrictions still fail clearly.
- History records sent-to-browser/failed results and preserves them after reload. The browser cannot confirm saving to disk. Export/import uses versioned JSON, maximum 1 MB, validates known HTTPS hosts, removes tracking tokens and merges up to 20 entries without replacing history on invalid input. Media binaries are never exported. Prior slot markers are displayed only if the current media path matches.
- Filter by type/minimum short-edge resolution and sort by source order or pixel area. Unknown dimensions are excluded from minimum-resolution filters. Select-all selects visible filtered results; selection survives sorting.
- A single video/audio pair from the same source can be merged into MP4 inside a worker using stream copy (`-c copy`), without re-encoding. Combined input limit is 50 MB; operation deadline is two minutes, with cancel and cleanup. Unsupported codecs, insufficient memory, or inaccessible source files still fail safely. Multiple-source batches do not guess audio pairings.

Checks: `npm test`, `python -m unittest discover -s tests`; browser smoke: `npx playwright install webkit` then `npm run test:browser` with dev.py running. `TEST_URL` can target a deployment; browser fixtures do not establish upstream availability.

Still blocked by public source access: TikTok CDN 403, Instagram username data access, Threads media and the supplied Facebook group-photo sample. Full-profile pagination cannot be validated while the first profile page is blocked; it is not advertised as implemented. No login cookies, paid APIs or proxy service were added.

### Google Tag Manager
The site uses container `GTM-WBWNWVKV`. Its published version was empty when installed; a confirmed GA4 Google tag still needs to be configured and published. See `docs/analytics.md` for configuration, verification and account-UI limitations. The initialization is externalized to preserve CSP; do not add a duplicate direct GA4 snippet.

### Recovery and diagnostics
- Pending queue survives reload; resume or clear explicitly. Successful lookups are removed.
- Platform cards separate dated sample evidence from this session's lookup/download outcomes.
- HTTP-aware failure guidance distinguishes invalid input, rate limits, timeouts and unknown public-access restrictions.
- Skip previously delivered media by default, with a user override. History cannot verify a file was saved to disk.
- Choose source-based or download-date filenames; include usernames when the source URL exposes them.
- Instagram explicitly silent source videos are labelled. No synthetic audio is added.
