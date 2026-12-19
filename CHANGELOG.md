# Changelog

All notable changes to the **Streambert Web & Docker Edition** fork.

## [Unreleased]

## [1.3.0] - 2026-12-15

Synced with upstream Streambert after 2.7.0 (localization, #228).

### Added
- Vidzee, a new English source for movies and series. It plays inside the web player's popup-blocking sandbox and has shows Vidrift is missing, such as White Collar.
- TVmaze on show pages (no key needed): a TVmaze rating, the network, and when the next episode airs in your local time.
- OMDb ratings: add a free OMDb API key under Settings → OMDb Ratings to see Rotten Tomatoes and Metacritic scores on movie and show pages. OMDb also fills in the IMDb rating when the free ratings service has none.
- Continue where you left off: pressing Play on a movie or episode you stopped partway through picks up at that point (from 30 seconds in, until 95% watched). Web: Vidrift (the default source) and HiAnime, which report their position to the app; this also makes progress bars, Continue Watching and auto-watched work on the web for those sources. Desktop: every source whose video the app can read.
- Genres page: browse movies and series by genre (plus a "Classics" pick), filter by type, sort by popularity, rating or date. Upstream community PR #173.
- Advanced search filters: type, category (anime, K-drama, documentary…), genre, original language, release years, minimum rating and sort, also without search text. Upstream PR #219.
- IMDb ratings on cards and on movie and TV pages, from a free ratings service (no key needed). Upstream PR #231, without its icon change.
- Preferred audio (dub) language: German, French, Russian or English-dub anime picks the matching source automatically and falls back if nothing loads. Upstream PR #218.
- Desktop: if the graphics driver crashes or never draws the window, the app restarts with safer rendering settings. Upstream PR #170.
- Interface language setting (Settings → Interface Language). UI text now lives in `src/locales/<lang>/translation.json` (i18next). Only English is filled in so far; German, Spanish, French, Italian and Chinese files exist but are empty and fall back to English.

### Fixed
- Age-rating badges (and the new IMDb ratings) never loaded after a restart: the rating hooks read a copy of the TMDB key that was only filled when the key was entered.
- Upstream #170's hang check listened for an event that only offscreen windows send, so it restarted every healthy machine in slow software rendering after 20 seconds. It now waits for the first rendered frame.
- Upstream #218 timed out on the web (the player iframe can't be inspected) and wrongly marked every title's dub as missing. The web now trusts the language source.
- The interface language preference had no storage key upstream; it is now saved as `uiLang` and included in backups.
- Desktop: the player ran in an `<iframe>` in the main window's session, so ad/tracker blocking, popup blocking, stream capture for downloads, progress tracking, controller support and per-site player tweaks never applied (clicking the VidSrc player opened a gambling site in a new window). Movie, TV and trailer players now use a `<webview>` in their own sessions, as upstream does.
- Web/TV: the player iframe is now sandboxed, so sources can no longer open ad popups or redirect the page.

### Changed
- Web/TV: VidSrc and Vidfast are desktop-only. They refuse a sandboxed player and on the web only played with popup ads (VidSrc is also down for maintenance). Saved choices fall back to Vidrift.
- Web: the ad-block shield and its counter are shown on desktop only; the web server's made-up "blocked" counter is removed.

### Removed
- Vidlove: its domain no longer resolves. Saved choices fall back to the default source.

## [1.2.1] - 2026-11-06

### Changed
- Dependency updates: Vite 8 with @vitejs/plugin-react 6, electron-builder 26.18, Capacitor 6.2.3, and newer Docker build actions in CI.

## [1.2.0] - 2026-11-05

Synced with upstream Streambert 2.7.0 (features only; AetherFlix keeps its own design).

### Added
- New sources: Vidfast, Vidlove, Vidrift (new default), Vidnest (anime), DeVideoSrc (German), Frembed (French), KinoHub (Russian). Upstream's Aether is not included because it cannot be embedded.
- HiAnime anime playback (sub/dub) in the desktop app and the web/Docker server, replacing AllManga.
- Cast & crew modal on movie and TV pages.
- Open captured streams in mpv or VLC (desktop).
- Upstream's new ad-block domains.

### Removed
- Videasy, Vidking and AllManga, which no longer work. Saved preferences move to the new defaults.

### Fixed
- Player URLs were double-encoded, garbling source options.
- macOS video-downloader hint; Discord Rich Presence with Flatpak Vesktop.

## [1.1.0] - 2026-10-30

### Rebrand
- New AetherFlix logo (an A tipped onto its side becomes the play button) and wordmark across desktop, web, Docker, Android TV and Tizen.
- Android launcher, adaptive and splash icons are now branded instead of Capacitor's placeholder.
- Accent colour moves to Projector Red `#dd3324`.
- Remaining user-facing "Streambert" text replaced: Windows uninstaller, Linux desktop entry, one-click launchers, titlebar and download logs.

### Home screen
- New screening-window layout: blurred ambient backdrop that follows the focused title, glass panel, rounded hero card, wide 16:9 rows and a Top 10 row.
- Sidebar becomes a floating navigation capsule.

### Fixes
- Release links, the update checker and the updater's trusted download path now point at the `HBL-LL/aetherflix` repository.
- Android TV and Tizen builds report their real version to the update checker instead of a hard-coded 1.0.0.

## [3.0.0-web] - 2026-10-17

### 🚀 Major Enhancements: Converted Desktop App to Web App & Docker

This release converts Streambert from an Electron desktop app into a self-hosted, containerized web application that runs in any standard web browser or inside Docker.

### 🌐 Web Adaptation & Architecture
- **Browser WebAdapter (`src/utils/webAdapter.js`)**: Polyfilled the Electron IPC bridge for standard web browsers, supporting secure token storage via `localStorage`, browser-native notifications via the Web Notification API, external link handling, and HTML5 Fullscreen.
- **Iframe Player Migration (`src/pages/MoviePage.jsx`, `src/pages/TVPage.jsx`, `src/components/TrailerModal.jsx`)**: Replaced Electron-only `<webview>` tags with standard `<iframe>` elements.
- **Sandbox Fix**: Removed the `sandbox` attribute from player `<iframe>` elements to prevent providers (Videasy, VidSrc, VidKing) from blocking playback with "Iframe Sandbox Detected" errors.
- **Navigation & UI**: Replaced the desktop "Quit App" button with an HTML5 Fullscreen toggle and hidden Windows titlebar buttons in web mode.
- **External Links**: Made all documentation and external links open safely in new tabs via `target="_blank" rel="noopener noreferrer"`.

### 🖥️ Backend Web Server
- **Express Server (`server.js`)**: Added a high-performance backend serving the compiled Vite React frontend with Single Page Application (SPA) routing.
- **Anime Resolver & Streaming Proxy (`src/server/allmangaService.js`)**: Extracted AllManga and AniList episode resolution logic into a standalone service. Provides an HTTP Range (206 Partial Content) proxy for streaming media with CORS headers and custom HTML5 video player with HLS.js support.
- **Subtitle Service (`src/server/subtitlesService.js`)**: Added subtitle search endpoints supporting Wyzie and SubDL APIs, along with server-side ZIP extraction for subtitle files.
- **API Endpoints**:
  - `GET /api/health`: Healthcheck endpoint for Docker and monitoring.
  - `GET /api/config`: Exposes server configuration and supports auto-populating TMDB API key from environment variables.
  - `GET /api/block-stats`: Ad-blocking statistics.

### 🐳 Docker & Containerization
- **Multi-Stage `Dockerfile`**: Production-ready image using `node:22-alpine` with build caching and non-root user execution (`node`).
- **`docker-compose.yml`**: One-command setup (`docker compose up -d`) with:
  - Port mapping: `3000:3000`
  - Health checks: `http://127.0.0.1:3000/api/health`
  - Volume mounting for downloads: `./downloads:/app/downloads`
  - Optional `TMDB_API_KEY` environment variable to skip manual token entry on startup.
- **`.dockerignore`**: Excluded `node_modules`, build artifacts, and desktop binaries from Docker build context.
