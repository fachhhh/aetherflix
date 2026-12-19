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
