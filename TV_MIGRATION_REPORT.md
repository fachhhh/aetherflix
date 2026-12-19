# AetherFlix — Samsung Tizen 10-Foot TV Mode Migration Report

Laporan hasil implementasi **Dual-Mode Frontend (Mode Smart TV 10-Foot UI)** pada **AetherFlix v1.3.0**, ditargetkan khusus untuk **Samsung UA43AU7000 (Tizen 6.0 / Chromium 76)** tanpa mengubah arsitektur backend ($0/bulan), Hosted Launcher `.wgt`, keamanan TOTP/Admin, maupun pengalaman Web/Mobile/Philips TV.

---

## 1. Ringkasan Perubahan per File

### File Baru (Khusus Mode TV)
| File | Peran & Fitur Utama |
| :--- | :--- |
| `src/utils/tvMode.js` | Deteksi mode TV murni: aktif hanya pada Samsung Tizen (`window.tizen` / Tizen Smart TV UA) atau `?tv=1` (tersimpan di `sessionStorage`, `?tv=0` menonaktifkan). Browser biasa, HP, & Philips TV tetap `isTvMode === false`. |
| `src/utils/useTvGridController.js` | Imperative 2D Grid Focus Engine (`row`, `col`, `rowMemory[]` dalam `useRef`, nol React re-render saat geser horizontal, konstanta piksel `TV_CARD_STEP_X = 234`, `TV_ROW_STEP_Y = 380`, `TV_VISIBLE_CARDS = 6`) + **Focus Stack** global untuk konsistensi tombol `Return` (`10009`). |
| `src/styles/tv.css` | Design token 10-Foot UI 100% di-scope di bawah `body.tv-mode`: safe area ~5%, stage 16:9 `overflow: hidden`, tipografi 20–52px (`font-weight >= 400`), palet ruang gelap (`#0D0F14` / `#E8ECF1`), pemisahan visual `.tv-selected` vs `.tv-focused` (`border: 4px solid #FFFFFF` + `scale(1.05)`). |
| `TV_MIGRATION_REPORT.md` | Dokumen laporan hasil migrasi & verifikasi ini. |

### File Dimodifikasi (Hanya dalam Daftar Izin Scope)
| File | Ringkasan Perubahan |
| :--- | :--- |
| `src/App.jsx` | Memasang kelas `tv-mode` di `document.body`, mengimpor `src/styles/tv.css`, mengunci `.main.tv-stage-locked` di Home TV, menghubungkan koordinasi Sidebar ↔ Grid, Focus Stack untuk Search/Shortcuts modal, fallback Return ke Home dari halaman sekunder, dan **Dialog Konfirmasi Keluar Tizen** (`tizen.application.getCurrentApplication().exit()`). |
| `src/pages/HomePage.jsx` | Menghubungkan `useTvGridController` di mode TV, meletakkan **Continue Watching** di baris teratas jika ada, menerapkan **Row Windowing** (`|rowIndex - activeRow| <= 2`), serta **Hero Backdrop Debounce 300 ms** + *request ID guard* (`w1280`). Mode Web tidak berubah. |
| `src/components/MediaRow.jsx` | Dibungkus `React.memo`; di mode TV merender track horizontal yang digeser via `translate3d` (tanpa native `overflow-x` / `scrollIntoView`) dan meneruskan prop `shouldLoadImages`. |
| `src/components/MediaCard.jsx` | Dibungkus `React.memo(forwardRef(...))`; di mode TV memaksa ukuran poster TMDB `w342` + `decoding="async"`, dimensi tetap `210x300px` dengan `margin-right: 24px`, dan merender placeholder solid saat `shouldLoadImage === false`. |
| `src/components/Sidebar.jsx` | Navigasi vertikal imperatif via `useRef` saat `tvSidebarActive === true` (Panah Kanan kembali ke kartu terakhir di `HomePage`, `Return` membuka dialog keluar), serta pemisahan `.tv-selected` vs `.tv-focused`. |
| `src/pages/MoviePage.jsx` | Auto-focus tombol utama **Play** saat terbuka di mode TV, player berjalan fullscreen (`.tv-player-fullscreen`), integrasi kontrol HUD TV + Focus Stack kembali ke tombol Play saat keluar player. |
| `src/pages/TVPage.jsx` | Perbaikan alur episode TV: tombol Season memakai `.tv-selected`, panel preview episode (`.tv-ep-preview`) diperbarui otomatis (*debounce* 160 ms) saat fokus berpindah, menekan `OK/Enter` pada `EpisodeCard` **langsung memutar episode fullscreen**, dan keluar player mengembalikan fokus tepat ke `EpisodeCard` terakhir. |
| `src/components/PlayerFrame.jsx` | **Player Focus Guard** di mode TV (mempertahankan `sandbox` & `DOMPurify` 100%): mencegah `<iframe>` mencuri fokus permanen, menampilkan HUD kontrol ringan (Kembali, Ganti Server, Subtitle ID/EN, Kontrol Player) yang auto-hide setelah 2,8 detik dan selalu bisa dipanggil kembali lewat `Return` (`10009`). |
| `src/pages/GenresPage.jsx` | Menambahkan `.tv-selected` pada tombol filter tipe, sort, dan chip genre aktif di mode TV. |
| `src/pages/LibraryPage.jsx` | Menonaktifkan prefetch massal `useRatings`/`useImdbRatings` di mode TV agar navigasi tetap instan. |
| `src/pages/SettingsPage.jsx` | Menyembunyikan seksi khusus desktop (Downloads folder, Notifications OS, Discord RPC) di mode TV agar fokus D-Pad ringkas. |
| `src/utils/useTvRemoteNav.js` | Otomatis menonaktifkan listener saat 2D Grid aktif (mencegah *double listener* / bentrok fokus), serta memprioritaskan `invokeTopTvFocusBack()` pada tombol `Return` (`10009`) / `Escape` / `Backspace`. |
| `src/utils/gamepadSpatialNav.js` | Menambahkan `.episode-card`, `.season-btn`, dan `.tv-exit-overlay` ke cakupan navigasi spasial halaman non-grid. |

---

## 2. Cara Menguji

### A. Pengujian di Browser PC / Laptop (`?tv=1`)
1. Buka: `https://aetherflix-eight.vercel.app/?tv=1` *(atau `http://localhost:3000/?tv=1` secara lokal)*.
2. Gunakan tombol **Panah (`↑ ↓ ← →`)**, **`Enter`**, dan **`Escape` / `Backspace`** untuk menguji:
   - Navigasi 2D Grid di Home (geser kiri dari kolom `0` masuk ke Sidebar, geser kanan kembali ke kartu terakhir).
   - Hero backdrop berubah halus setelah berhenti ~300 ms pada kartu.
   - Masuk ke **MoviePage** → tombol **Play** langsung terfokus → `Enter` membuka fullscreen player dengan HUD TV → `Escape` mengembalikan ke detail.
   - Masuk ke **TVPage** → pindah antar kartu episode memperbarui panel preview episode → `Enter` langsung memutar episode fullscreen → `Escape` mengembalikan fokus tepat ke kartu episode tersebut.
   - Tekan `Escape` saat fokus di Sidebar → muncul dialog konfirmasi **"Keluar dari AetherFlix?"**.
3. Untuk kembali ke mode Web normal di browser PC: buka `https://aetherflix-eight.vercel.app/?tv=0`.

### B. Pengujian di Samsung Tizen TV (`UA43AU7000KXXD`)
- Karena Samsung TV sudah memakai Hosted Launcher `.wgt` (`16.7 KB`) yang mengarah langsung ke `https://aetherflix-eight.vercel.app/`, **tidak perlu install ulang `.wgt`**.
- Cukup tutup dan buka ulang aplikasi **AetherFlix** di Samsung Smart Hub setelah deploy Vercel selesai — `isTvMode` aktif otomatis.

### C. Verifikasi Isolasi Web / Mobile / Philips TV
- Buka `https://aetherflix-eight.vercel.app/` (tanpa `?tv=1`) di browser laptop, HP, atau browser Philips TV → `document.body` tidak memiliki kelas `tv-mode`, seluruh tampilan & perilaku scroll Web tetap identik.

---

## 3. Hasil Verifikasi Mandiri

### A. Build Produksi (`npm run build`)
- **Status:** ✅ **LULUS (0 error)** — `vite v8.3.6`, target `es2015` / `cssTarget: chrome61`, selesai dalam `3.57s`.
- Output utama: `dist/assets/index-Cee-X4Jw.css` (15.13 kB gzip), `dist/assets/HomePage-CBMJ4X-M.js` (4.00 kB gzip), `dist/assets/tv-CcDBvQbM.js` (16.50 kB gzip).

### B. Audit Statis Kompatibilitas Chromium 76 / Tizen 6.0
| Pemeriksaan | Target | Hasil |
| :--- | :--- | :---: |
| `backdrop-filter` | `src/styles/tv.css` | **0 kemunculan** ✅ |
| `inset:` | `src/styles/tv.css` | **0 kemunculan** ✅ |
| `:has(` | `src/styles/tv.css` | **0 kemunculan** ✅ |
| Flexbox `gap:` | `src/styles/tv.css` | **0 kemunculan** ✅ |
| `getBoundingClientRect` | `src/utils/useTvGridController.js` | **0 kemunculan** ✅ |
| `getComputedStyle` | `src/utils/useTvGridController.js` | **0 kemunculan** ✅ |
| `scrollIntoView` | `src/utils/useTvGridController.js` | **0 kemunculan** ✅ |

### C. Pemeriksaan Zona Terkunci (`git status`)
Seluruh file di Zona Terkunci diverifikasi **0 perubahan**:
- `api/index.js`, `server.js`, `src/server/*`, `src/components/AdminDashboard.jsx`, `src/components/AuthGateModal.jsx`, `src/utils/webAdapter.js`, `vercel.json`, `vite.config.mjs`, `public/config.xml`, `scripts/*`, `package.json`, `package-lock.json`.

---

## 4. Batasan & Catatan Lanjutan
- **Interaksi di Dalam `<iframe>` Pihak Ketiga:** Ketika tombol **Kontrol Player** dipilih di HUD TV untuk berinteraksi langsung dengan elemen internal player Vidrift/Vidzee, beberapa tombol internal player pihak ketiga mungkin tetap bergantung pada dukungan keyboard masing-masing embed provider. Menekan tombol **`Return` (`10009`)** kapan saja akan mengembalikan fokus ke HUD TV agar pengguna tidak pernah terjebak di dalam iframe.
- **Layar Non-1080p:** Konstanta `TV_CARD_STEP_X = 234`, `TV_ROW_STEP_Y = 380`, dan `TV_VISIBLE_CARDS = 6` dikalibrasi untuk viewport TV standar 16:9 (`1920×1080`, yang juga digunakan Samsung 4K TV untuk WebView UI).

---

## 5. Polish Pass & QA Verification

### A. Ringkasan Perubahan Polish Pass per File
| File | Ringkasan Perubahan |
| :--- | :--- |
| `src/components/Sidebar.jsx` | Menambahkan state kelas `.tv-sidebar-expanded` saat fokus masuk ke sidebar, label menu (`Search`, `Home`, `Genres`, `Library`, `Settings`) + brand wordmark, serta menyembunyikan tombol Back (`<`) dan utilitas bawah (Help / Fullscreen `[ ]`) khusus saat `isTvMode === true`. |
| `src/pages/TVPage.jsx` | Meredesain `EpisodeCard` di mode TV menjadi kartu lanskap 16:9 full-bleed (`.tv-ep-card` dalam `.tv-episodes-grid`, tanpa tombol `MORE` dan tanpa sinopsis di dalam kartu; sinopsis penuh hanya di `.tv-ep-preview`), menambahkan tombol Hero **Play / Continue** di Zone 0, mengimplementasikan **3-Zone Vertical Focus Controller** (`Zone 0: Hero` ↔ `Zone 1: Season Tabs` ↔ `Zone 2: Episode Grid 3 kolom`) yang mengembalikan `.main.scrollTop = 0` saat naik ke Zone 0, serta menghubungkan picker `Server` & `Sub` pada `PlayerFrame`. |
| `src/pages/MoviePage.jsx` | Memperbarui `tvControls` yang dikirim ke `PlayerFrame` agar mendukung D-Pad picker daftar `Server` (`onSelectSource`) dan `Sub` (`onSelectSubtitle`) dengan status `supportsSubParam`. |
| `src/components/PlayerFrame.jsx` | Menghapus pill pojok kiri bawah `.tv-player-hint` agar tidak menumpuk kontrol Play/Pause/Seek bawaan embed, memindahkan petunjuk `Return: Keluar` ke top bar (ikut *auto-hide*), mengubah tombol `Server` & `Sub` menjadi **D-Pad Picker Panel** (`↑/↓` pilih, `OK` konfirmasi, `Return/Escape` tutup picker tanpa keluar player), mengganti label menjadi **`Menu Video (Resolusi/Audio)`** dengan toast 2,5 detik di atas-tengah dan mencegah *cross-origin iframe Escape trap*, serta menambahkan sinkronisasi `postMessage` Vidrift (`vidrift:get-state` / `vidrift:set`) dengan catatan jujur untuk provider tanpa dukungan parameter URL. |
| `src/utils/subtitles.js` | Menambahkan `TV_SUBTITLE_OPTIONS` (`Indonesian (ID)`, `English (EN)`, `Matikan (Off)`), normalisasi kode bahasa ISO `normalizeSubtitleLang()` (`in`/`ind`/`in_id`/`id-ID` → `id`, `en-US` → `en`, `off` → `off`), dan pencocokan ketat `matchVidriftSubtitleTrack()` tanpa *substring collision*. |
| `src/utils/api.js` | Menormalkan `subtitleLang` di `getSourceUrl()`, menghilangkan parameter `?sub=` saat bernilai `off`, serta mengekspor helper `sourceSupportsSubParam(sourceId)`. |
| `src/styles/tv.css` | Mengubah sidebar menjadi **Docked Left Rail** penuh (`left: 0; top: 0; height: 100vh; width: 88px` → expand `244px`, latar solid `#0B0D12`), menambahkan gaya kartu episode 16:9 full-bleed (`calc((100% - 48px) / 3)`, tinggi seragam `316px`, *scrim* gradient bawah, 2-line clamp), gaya `.tv-player-hud-hint`, `.tv-player-picker`, `.tv-player-toast`, `.tv-player-exit-interactive`, serta menyembunyikan `.player-overlay-group` desktop di dalam `.tv-player-fullscreen`. 100% bebas `gap:`, `inset:`, `:has()`, `backdrop-filter`, dan `aspect-ratio`. |

---

### B. Hasil Inspeksi Bug Subtitle (`ID` jadi Portugis / `EN` melenceng)

#### Akar Penyebab (Terverifikasi dari `src/utils/api.js` & skrip player live `https://embed.vidrift.net/p-2368432c6a.js`)
1. **`localStorage['vidrift:sub-lang']` menimpa parameter `?sub=` di URL:** Di dalam skrip Vidrift (`if (savedSub && savedSub !== 'off') restoreSavedSub(); else if (!savedSub && subDefault) ...`), setelah satu kali track subtitle tersimpan di `localStorage` embed, Vidrift mengabaikan perubahan `?sub=id` atau `?sub=en` pada `iframe.src` di pemuatan berikutnya.
2. **Mismatch kode ISO & fallback `list[0]` di Vidrift (`setSourceSubtitles`):** Beberapa sumber upstream (seperti MovieBox) mengembalikan bahasa Indonesia dengan kode `in` / `in_id`, sedangkan `setSourceSubtitles` melakukan pencocokan ketat `t.lang === want` dan jatuh ke `list[0]` bila `want` dan `en` tidak cocok — track indeks ke-0 ini sering kali **Portugis (`pt`)** atau bahasa default server lain.
3. **Provider non-Vidrift tidak mendukung parameter subtitle di URL:** Di `src/utils/api.js`, `vidzee` (`langParam: null`) dan `vidnest` (`langParam: null`) memang tidak menerima parameter bahasa subtitle melalui query URL, namun sebelumnya tombol `Sub` langsung melakukan *toggle* tanpa keterangan ke pengguna.
4. **Normalisasi & mode `off` di `api.js`:** Sebelumnya `getSourceUrl()` langsung menyisipkan nilai mentah `subtitleLang` ke `?sub=` tanpa normalisasi alias ISO dan tetap mengirim `?sub=off` alih-alih mengosongkan parameter.

#### Contoh `iframe.src` Sebelum vs Sesudah Perbaikan (Kaguya-sama S1E2, TMDB `83121`)
| Skenario | `iframe.src` Sebelum | `iframe.src` Sesudah (Tercatat pada E2E QA) |
| :--- | :--- | :--- |
| Vidrift + Sub **ID** | `https://embed.vidrift.net/embed/tv/83121/1/2?hide=next%2Cepisodes%2Ccast&brandColor=dd3324&sub=id` *(bisa diabaikan oleh `vidrift:sub-lang` lama)* | `https://embed.vidrift.net/embed/tv/83121/1/2?hide=next%2Cepisodes%2Ccast&brandColor=dd3324&sub=id` **+ `postMessage` `vidrift:get-state` / `vidrift:set` pencocokan ketat `id`/`in_id`/`Indonesian`** (terbukti langsung merender subtitle Indonesia `"PENGAKUAN"` saat pengujian live) |
| Vidrift + Sub **EN** | `https://embed.vidrift.net/embed/tv/83121/1/2?hide=next%2Cepisodes%2Ccast&brandColor=dd3324&sub=en` *(tanpa override `vidrift:sub-lang`)* | `https://embed.vidrift.net/embed/tv/83121/1/2?hide=next%2Cepisodes%2Ccast&brandColor=dd3324&sub=en` **+ sinkronisasi `vidrift:set` ke track `en`/`English`** |
| Vidrift + Sub **Off** | *(tidak tersedia; jika dikirim `off` menjadi `?sub=off`)* | `https://embed.vidrift.net/embed/tv/83121/1/2?hide=next%2Cepisodes%2Ccast&brandColor=dd3324` *(parameter `sub` dihapus + `vidrift:set { subtitle: "off" }`)* |
| **Vidzee** | `https://player.vidzee.wtf/embed/tv/83121/1/2` *(silent no-op saat toggle Sub)* | `https://player.vidzee.wtf/embed/tv/83121/1/2` + **catatan jujur di Sub Picker:** *"Server Vidzee tidak mendukung parameter subtitle di URL — pilih sub langsung di Menu Video (Resolusi/Audio)."* |
| **Vidnest** | `https://vidnest.fun/tv/83121/1/2` *(silent no-op saat toggle Sub)* | `https://vidnest.fun/tv/83121/1/2` + **catatan jujur di Sub Picker** (`Sub via Menu Video`) |

---

### C. Hasil Pengujian E2E D-Pad Otomatis (`1920×1080`, `http://localhost:5173/?tv=1`, Keyboard-Only)
Pengujian dijalankan dengan Headless Chrome (`1920×1080`) menggunakan hanya input keyboard (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Enter`, `Escape`) dan fixture TMDB lokal terisolasi (tanpa mengubah kode auth produksi):

| # | Skenario Verifikasi | Hasil | Bukti Pengukuran |
| :-: | :--- | :-: | :--- |
| 1a | Sidebar Docked Left Rail saat collapsed | ✅ PASS | `left: 0`, `top: 0`, `width: 88px`, `height: 1080px`, tombol Back (`<`) & `.sidebar-bottom` Fullscreen tidak ada |
| 1b | `ArrowLeft` dari Home memperlebar Sidebar & menampilkan label | ✅ PASS | `left: 0`, `width: 244px`, kelas `tv-sidebar-expanded`, semua 5 label (`Search`, `Home`, `Genres`, `Library`, `Settings`) memiliki `opacity: 1` |
| 2 | Buka Serial TV → fokus awal di Hero Zone 0 | ✅ PASS | Fokus `[data-tv-zone="0"]` (`Play S1 E1`), `.main.scrollTop = 0` |
| 3a | `ArrowDown` dari Hero masuk ke Zone 1 (Tab Season) | ✅ PASS | Fokus `[data-tv-zone="1"]` (`Season 1`) |
| 3b | Kartu Episode 16:9 seragam (3/baris), 0 tombol `MORE`, 0 sinopsis di kartu | ✅ PASS | 6 kartu semua `559×316px` (`offsetHeight = 316`), Baris 1 `offsetTop = 835`, Baris 2 `offsetTop = 1175`, `moreButtons = 0`, sinopsis hanya di `.tv-ep-preview` |
| 3c | `ArrowDown` ke baris 2 episode (`E4`) menggulir halaman ke bawah | ✅ PASS | Fokus `E4`, `.main.scrollTop = 467` |
| 4 | `ArrowUp` berturut-turut: Baris 2 (`E4`) → Baris 1 (`E1`) → Tab Season → Hero Zone 0 | ✅ PASS | Fokus kembali ke `[data-tv-zone="0"]` (`Play S1 E1`) dan `.main.scrollTop` kembali tepat ke **`0`** (dari `467`) |
| 5 | `Enter` pada kartu Episode 2 langsung membuka Fullscreen Player, 0 tumpukan kiri bawah | ✅ PASS | `.tv-player-fullscreen` + `<iframe>` terbuka langsung (tanpa modal detail), `.tv-player-hint` = `null`, `bottomLeftAetherEls = []`, petunjuk `Return: Keluar` di top bar |
| 6a | D-Pad Picker `Sub` (`EN`/`ID`/`Off`) & `Server` (`Vidzee`/`Vidnest`/`Vidrift`) + `Escape` tutup picker | ✅ PASS | Exact `iframe.src` berubah akurat di tiap konfirmasi, catatan jujur tampil di Vidzee, `Escape` menutup picker tanpa keluar player |
| 6b | Tombol `Menu Video (Resolusi/Audio)` + toast 2,5 detik + `Escape` kembali ke top HUD | ✅ PASS | Label tepat `Menu Video (Resolusi/Audio)`, toast `"Gunakan panah untuk kontrol player • Tekan Return untuk kembali ke bar atas"` tampil di atas-tengah, `Escape` mengembalikan top HUD (tidak terjebak iframe) |
| 7 | `Escape` menutup player & memulihkan fokus ke kartu episode terakhir | ✅ PASS | Player tertutup dan fokus kembali tepat ke `[data-tv-zone="2"][data-ep-num="2"]` (`tv-ep-card tv-focused`) |

**Total E2E Otomatis:** **11/11 PASS (0 gagal)**.

---

### D. Audit Statis & Build Produksi Akhir
- **`npm run build`:** ✅ **LULUS (0 error)** — `vite v8.3.6` (`target: es2015`, `cssTarget: chrome61`), selesai dalam `4.32s`.
- **Audit CSS Chromium 76 pada `src/styles/tv.css`:**
  - `backdrop-filter`: **0 kemunculan** (di luar komentar header) ✅
  - `inset:`: **0 kemunculan** ✅
  - `:has(`: **0 kemunculan** (di luar komentar header) ✅
  - Flexbox `gap:`: **0 kemunculan** ✅
  - `aspect-ratio:`: **0 kemunculan** ✅
- **Pemeriksaan Zona Terkunci (`git diff --name-only`):** **0 perubahan** pada `api/index.js`, `server.js`, `src/server/*`, `AdminDashboard.jsx`, `AuthGateModal.jsx`, `webAdapter.js`, `vercel.json`, `vite.config.mjs`, `public/config.xml`, `scripts/*`, `package.json`, `package-lock.json`. ✅
