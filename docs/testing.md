# Pengujian — 27 November 2026

## Otomatis

`python -m unittest discover -s tests -v`: 14 kasus, mencakup URL sah, penghapusan tracking, host palsu, URL privat, port/userinfo, DNS privat, pemilihan varian terbesar, kandidat original-first, deduplikasi, batas 20 media, payload gated Instagram, batas body/origin/content type, budget permintaan, timeout, serta redaksi error.

`node --check public/app.js`: sintaks valid.

## Pengujian sumber nyata (lokal, bukan Vercel)

| Sampel | Hasil |
| --- | --- |
| Instagram `DgM8G2gH3gz` | 8 foto; seluruh berkas HTTP 200, diunduh penuh. |
| Instagram `DfPUSJdnxaP` | 9 foto + 1 video; seluruh berkas HTTP 200, diunduh penuh. Foto pertama 3075×4096 terlihat di browser; tombol unduh berhasil. |
| X `BarackObama/status/896523232098078720` | Foto HTTP 200, 94.820 byte. |
| X `captainamerica/status/719944021058060289` | Video HTTP 200, 537.709 byte. Tombol unduh browser berhasil. |
| Facebook `watch/?v=647537299265662` | Video 15.561.291 byte + audio 775.999 byte, HTTP 200. Audio dipisahkan dan diberi peringatan. |
| TikTok `@tiktok/video/7012606652008402182` | Metadata/URL tersedia; GET media HTTP 403. Status terbatas. |
| Threads `@zuck/post/CuVafQTvquB` dan `@zuck/post/DMF6uUgx9f9` | Tidak menghasilkan media publik yang dapat diproses. Status eksperimental. |

File media dan respons sumber lengkap tidak dimasukkan ke repository. Data uji lokal hanya dipakai untuk pemeriksaan; endpoint CDN bertoken tidak dipublikasikan.

## Browser

Chrome: layout desktop 1440×1000 dan mobile emulation 390×844. Form, hasil nyata Instagram/X, filter video, keadaan kosong, error URL profil, loading, cancel, clipboard failure, dan hasil parsial diperiksa. Tidak ada overflow horizontal. Label form, fokus keyboard, area tombol, dan fallback unduhan diperiksa. Screenshot/evidence disimpan lokal di workspace pengerjaan, bukan berkas media pengguna di repository.

## Belum diuji / risiko

- Deployment dan domain produksi telah diperiksa pada pembaruan sebelumnya; hasil tiap rilis dicatat terpisah.
- Belum menguji Safari/iOS, semua format postingan, file >150 MB, semua wilayah, atau beban paralel antar-instance.
- Pembatasan Instagram/TikTok/X/Meta bisa berubah kapan saja. Tidak ada jaminan seluruh postingan tersedia.
- Foto Facebook dan unduhan Threads belum lolos uji nyata. TikTok belum lolos unduhan.
- Worker tidak menggabungkan stream audio/video. Rate limit hanya per instance, bukan global.

## Pembaruan 28 November 2026

15 tes Python dan 6 tes Node untuk preferensi bahasa/tema. Default ID/Light, pemulihan pilihan valid, fallback nilai tidak dikenal, storage diblokir, lokalisasi status dinamis, dan cakupan semua pesan error API diuji. UI ID/light dan EN/dark diperiksa pada desktop dan mobile. Worker produksi diperbaiki agar mewarisi direktori dependensi runtime; URL Instagram pengguna telah lolos domain produksi setelah perbaikan.

## Download features — 29 November 2026
- Added binary-preservation ZIP checks using Python's standard ZIP reader, MIME/size rejection, and failed-request retry tests.
- ZIP stores original media bytes; total selected payload limited to 100 MB. Single downloads retain the 150 MB limit.
- Browser checks cover selection, preview dialog, download messages, and local history. Source restrictions still apply.

## Control and stability update — 29 November 2026
Unit tests cover cancellation of network fetch and ZIP creation plus byte/total progress. Browser checks with controlled responses cover successful ZIP, cancellation with selection retained and no new save, failed refresh preserving media, controls re-enabled after resolution, gallery navigation, history timestamps and per-item deletion. Live upstream checks: Instagram 8/10 media, Facebook 2 media, two X samples 1 media each; one X and Threads sample fail. TikTok media download 403; username @nasa returns 429.

## 30 November 2026

19 Python tests and 12 Node tests pass. Added same-platform share-link canonical validation (including malicious, recursive and cross-platform targets), source-based filenames and safe download errors. Browser controlled-response checks cover failure report, retry-all ZIP, history filtering, keyboard gallery and unload warning; these do not establish upstream download availability.

User samples: TikTok @nanakoot/video/7713440071856180501 resolves but CDN download returns 403. Threads share/EI8vvCt05 expands to @dicky_dwipersani/post/DgUjpmoCRwb; public page and embed provide no structured original media. Facebook share/p/1AEYVqefUT expands to groups/868877778059163/posts/1542724167341184; extractor cannot obtain its photos. Instagram davinaakaramoy profile exists publicly, but profile data endpoint returned 404; message no longer asserts the account does not exist. Preview/OpenGraph images are not substituted for original post media.

Unresolved: anonymous username access, these Threads/Facebook photos, TikTok download access, whole-profile pagination, Facebook audio/video merging. Physical Safari/iPhone and large-file memory behavior remain untested. Beforeunload warnings depend on browser support and user interaction.

## Additional queue and recovery release — 30 November 2026

19 Python + 17 Node tests pass. New checks cover history migration/import host validation, tracking removal and outcome validation, queue bounds/deduplication, stable resolution filtering/sorting, shared one-time refresh, refusal of changed media, and no retry for rate-limit/size/server failures.

Chrome controlled-response checks: sequential queue with partial failure (4 retained media from 2 successes), cancellation marks current/pending entries and restores controls, minimum-resolution filter and visible selection, JSON export. Actual ffmpeg.wasm merged synthetic H.264 video + AAC audio into MP4; ffprobe inspected both output tracks. This demonstrates muxing, not live Facebook download availability.

Live probes: davinaakaramoy profile-data endpoint returns 404 locally; Threads and Facebook supplied public pages expose no structured original media. Four TikTok candidate URLs were probed; all returned 403. These remain unresolved. Physical Safari/iPhone, large-file memory pressure and all-profile pagination remain unchecked.

Local WebKit package extraction stalled and manually extracted WebKit crashed on launch (exit 134); no local WebKit pass is claimed. The reproducible browser suite runs on Linux WebKit in CI, covering queue partial failure/cancel, history import/export, resolution filtering, mobile overflow, and actual WASM mux. Physical iPhone remains untested.

GTM addition: 19 Python + 18 Node tests pass. Local server now applies production CSP. Chrome confirms one GTM script request, one GA4 page_view to G-1R972X7S4F accepted with HTTP 204, no console warnings/errors, and successful WASM load under that CSP. Analytics fixtures use blocked requests in automated browser tests.

## GTM replacement — 30 November 2026
User supplied GTM-WBWNWVKV, replacing GTM-KS3JH23D. Public container HTTP 200; published resource contains empty tags/predicates/rules. Earlier GA4 collection evidence above belongs to the former container and does not verify the replacement. GA4 setup awaits a confirmed Measurement ID.
