const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const hianime = require("./src/ipc/hianime");
const subtitlesService = require("./src/server/subtitlesService");
const authService = require("./src/server/authService");
const redisStore = require("./src/server/redisStore");

// Load environment variables from .env and .env.local files if present
[".env", ".env.local"].forEach((file) => {
  const envPath = path.join(__dirname, file);
  if (fs.existsSync(envPath)) {
    try {
      const envContent = fs.readFileSync(envPath, "utf-8");
      envContent.split("\n").forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) return;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (process.env[key] === undefined) {
            process.env[key] = val;
          }
        }
      });
    } catch {}
  }
});

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = "0.0.0.0";

// Trust reverse proxy (Render, Cloudflare, etc.) so express-rate-limit reads client IP correctly
app.set("trust proxy", 1);

// Security & Rate Limiting
// HiAnime playback fetches hundreds of HLS segments per episode; those
// token-protected routes must not count against the limits.
const HIANIME_STREAM_PATH = "/hianime-stream";
const isStreamRequest = (req) => req.originalUrl.startsWith(HIANIME_STREAM_PATH + "/");

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  skip: isStreamRequest,
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Terlalu banyak percobaan login. Coba lagi dalam 15 menit." },
});

app.use(globalLimiter);
app.use("/api/", apiLimiter);

// Security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// Security & CORS (explicitly allow Tizen file:// Origin: null & browser clients)
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json({ limit: "10mb" }));

let appVersion = "1.0.0";
try {
  const pkg = require("./package.json");
  if (pkg?.version) appVersion = pkg.version;
} catch {}

// ── Auth Middlewares ─────────────────────────────────────────────────────────
function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

async function requireDeviceAuth(req, res, next) {
  if (!authService.isAuthEnabled()) return next();
  const token = authService.extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ ok: false, error: "Authentication required" });
  }
  const payload = authService.verifyToken(token, process.env.AUTH_JWT_SECRET);
  if (!payload || (payload.role !== "device" && payload.role !== "admin")) {
    return res.status(401).json({ ok: false, error: "Invalid or expired session" });
  }
  if (payload.role === "device" && payload.nodeId) {
    try {
      const node = await redisStore.getNode(payload.nodeId);
      if (node && (node.status === "revoked" || node.status === "logged_out")) {
        return res.status(401).json({ ok: false, error: "Session revoked by admin" });
      }
    } catch {
      // Allow token if Redis is temporarily unreachable to avoid locking out family
    }
  }
  req.auth = payload;
  next();
}

function requireAdminAuth(req, res, next) {
  if (!authService.isAdminConfigured()) {
    return res.status(503).json({
      ok: false,
      error: "Admin credentials not configured in environment variables",
    });
  }
  const token = authService.extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ ok: false, error: "Admin authentication required" });
  }
  const payload = authService.verifyToken(token, process.env.AUTH_JWT_SECRET);
  if (!payload || payload.role !== "admin") {
    return res.status(403).json({ ok: false, error: "Admin privileges required" });
  }
  req.admin = payload;
  next();
}

// ── Healthcheck & Server Status ──────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    app: "AetherFlix",
    version: appVersion,
    authRequired: authService.isAuthEnabled(),
    adminConfigured: authService.isAdminConfigured(),
    redisConfigured: redisStore.isRedisConfigured(),
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// ── Family Device Auth (Google Authenticator TOTP, 180-Day Session) ──────────
app.get("/api/auth/status", async (req, res) => {
  const authRequired = authService.isAuthEnabled();
  const adminConfigured = authService.isAdminConfigured();
  if (!authRequired) {
    return res.json({ authRequired: false, authenticated: true, adminConfigured, node: null });
  }
  const token = authService.extractBearerToken(req);
  if (!token) {
    return res.json({ authRequired: true, authenticated: false, adminConfigured, node: null });
  }
  const payload = authService.verifyToken(token, process.env.AUTH_JWT_SECRET);
  if (!payload || (payload.role !== "device" && payload.role !== "admin")) {
    return res.json({ authRequired: true, authenticated: false, adminConfigured, node: null });
  }
  let node = null;
  if (payload.nodeId) {
    try {
      node = await redisStore.getNode(payload.nodeId);
      if (node && (node.status === "revoked" || node.status === "logged_out")) {
        return res.json({
          authRequired: true,
          authenticated: false,
          revoked: true,
          adminConfigured,
          node: null,
        });
      }
    } catch {}
  }
  return res.json({ authRequired: true, authenticated: true, adminConfigured, node });
});

app.post("/api/auth/verify", authLimiter, async (req, res) => {
  if (!authService.isAuthEnabled()) {
    return res.status(400).json({ ok: false, error: "Auth is not enabled on this server" });
  }
  const { code, deviceName, platform, category } = req.body || {};
  const valid = authService.verifyTotp(process.env.TOTP_SECRET, code, 1);
  if (!valid) {
    return res.status(401).json({ ok: false, error: "Kode Google Authenticator salah atau kadaluarsa." });
  }

  const now = Date.now();
  const expiresAt = now + authService.DEVICE_SESSION_TTL_SEC * 1000;
  const nodeId = "node_" + crypto.randomBytes(6).toString("hex");
  const ua = String(req.headers["user-agent"] || "").slice(0, 180);
  const detectedPlatform =
    String(platform || "").slice(0, 32) ||
    (/tizen/i.test(ua)
      ? "tizen"
      : /philips|saphi|titan/i.test(ua)
        ? "philips"
        : /android/i.test(ua)
          ? "android"
          : /iphone|ipad/i.test(ua)
            ? "ios"
            : "web");
  const detectedCategory =
    category === "tv" || /tizen|philips|smart-tv|smarttv|webos|tv/i.test(ua + " " + detectedPlatform)
      ? "tv"
      : "web";

  const cleanName =
    String(deviceName || "").trim().slice(0, 48) ||
    (detectedCategory === "tv"
      ? `Smart TV (${detectedPlatform.toUpperCase()})`
      : `Browser (${detectedPlatform})`);

  const node = {
    id: nodeId,
    name: cleanName,
    category: detectedCategory,
    platform: detectedPlatform,
    userAgent: ua,
    ip: getClientIp(req),
    status: "online",
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    lastError: null,
    lastActivity: "Logged in",
  };

  try {
    await redisStore.upsertNode(node);
  } catch (err) {
    console.error("[auth] Failed to store node in Redis:", err.message);
  }

  const token = authService.signToken(
    { role: "device", nodeId, name: cleanName },
    process.env.AUTH_JWT_SECRET,
    authService.DEVICE_SESSION_TTL_SEC,
  );

  res.json({ ok: true, token, node, expiresAt });
});

app.post("/api/auth/heartbeat", requireDeviceAuth, async (req, res) => {
  const nodeId = req.auth?.nodeId;
  if (!nodeId) return res.json({ ok: true });
  const { lastActivity, errorMessage, clearError } = req.body || {};
  try {
    const updated = await redisStore.recordHeartbeat(nodeId, {
      lastActivity: lastActivity ? String(lastActivity).slice(0, 80) : undefined,
      errorMessage: errorMessage ? String(errorMessage).slice(0, 300) : undefined,
      clearError: Boolean(clearError),
    });
    if (updated && (updated.status === "revoked" || updated.status === "logged_out")) {
      return res.status(401).json({ ok: false, error: "Session revoked" });
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

app.post("/api/auth/logout", requireDeviceAuth, async (req, res) => {
  const nodeId = req.auth?.nodeId;
  if (nodeId) {
    try {
      await redisStore.revokeNode(nodeId, "logged_out");
    } catch {}
  }
  res.json({ ok: true });
});

// ── Admin Auth & Dashboard APIs ──────────────────────────────────────────────
app.post("/api/admin/login", authLimiter, (req, res) => {
  if (!authService.isAdminConfigured()) {
    return res.status(503).json({
      ok: false,
      error: "Admin credentials belum dikonfigurasi di Environment Variables.",
    });
  }
  const { username, password } = req.body || {};
  const userOk = authService.safeEqualString(username, process.env.ADMIN_USERNAME);
  const passOk = authService.verifyPassword(password, process.env.ADMIN_PASSWORD_HASH);
  if (!userOk || !passOk) {
    return res.status(401).json({ ok: false, error: "Username atau password salah." });
  }
  const token = authService.signToken(
    { role: "admin", sub: process.env.ADMIN_USERNAME },
    process.env.AUTH_JWT_SECRET,
    authService.ADMIN_SESSION_TTL_SEC,
  );
  res.json({
    ok: true,
    token,
    expiresAt: Date.now() + authService.ADMIN_SESSION_TTL_SEC * 1000,
  });
});

async function probeUrl(url, options = {}, timeoutMs = 4000) {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return {
      ok: res.status >= 200 && res.status < 500,
      statusCode: res.status,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 0,
      latencyMs: Date.now() - start,
      error: err.name === "AbortError" ? "Timeout" : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

app.get("/api/admin/topology", requireAdminAuth, async (req, res) => {
  const tmdbKey = process.env.TMDB_API_KEY || process.env.TMDB_READ_ACCESS_TOKEN || "";
  const [redisHealth, tmdbHealth, vidriftHealth, vidnestHealth, nodes] = await Promise.all([
    redisStore.pingRedis(),
    tmdbKey
      ? probeUrl("https://api.themoviedb.org/3/configuration", {
          headers: { Authorization: `Bearer ${tmdbKey}` },
        })
      : Promise.resolve({ ok: false, error: "TMDB_API_KEY missing", latencyMs: 0 }),
    probeUrl("https://embed.vidrift.net/", { method: "HEAD" }),
    probeUrl("https://vidnest.fun/", { method: "HEAD" }),
    redisStore.listNodes().catch(() => []),
  ]);

  const services = [
    {
      id: "svc_gateway",
      name: "Vercel Gateway",
      subtitle: process.env.VERCEL_REGION || "Local Node",
      status: "online",
      latencyMs: 1,
      detail: `v${appVersion} • Uptime ${Math.floor(process.uptime())}s`,
    },
    {
      id: "svc_firewall",
      name: "TOTP Firewall",
      subtitle: "Google Auth 6-Digit",
      status: authService.isAuthEnabled() ? "online" : "error",
      latencyMs: 0,
      detail: authService.isAuthEnabled()
        ? "Aktif (Sesi 180 hari)"
        : "TOTP_SECRET belum diset",
    },
    {
      id: "svc_redis",
      name: "Upstash Redis",
      subtitle: redisHealth.mode === "upstash" ? "Cloud KV Store" : "Memory Fallback",
      status: redisHealth.ok ? "online" : "error",
      latencyMs: redisHealth.latencyMs || 0,
      detail: redisHealth.ok
        ? redisHealth.configured
          ? `Connected (${redisHealth.latencyMs}ms)`
          : "Mode lokal (belum pakai Upstash)"
        : redisHealth.error || "Connection failed",
    },
    {
      id: "svc_tmdb",
      name: "TMDB API",
      subtitle: "Metadata & Catalog",
      status: tmdbHealth.ok ? "online" : "error",
      latencyMs: tmdbHealth.latencyMs || 0,
      detail: tmdbHealth.ok
        ? `HTTP ${tmdbHealth.statusCode} (${tmdbHealth.latencyMs}ms)`
        : tmdbHealth.error || `HTTP ${tmdbHealth.statusCode}`,
    },
    {
      id: "svc_vidrift",
      name: "Vidrift Embed",
      subtitle: "Primary Stream (ID/EN)",
      status: vidriftHealth.ok ? "online" : "error",
      latencyMs: vidriftHealth.latencyMs || 0,
      detail: vidriftHealth.ok
        ? `Reachable (${vidriftHealth.latencyMs}ms)`
        : vidriftHealth.error || "Unreachable",
    },
    {
      id: "svc_vidnest",
      name: "Vidnest Embed",
      subtitle: "Backup / Anime Stream",
      status: vidnestHealth.ok ? "online" : "error",
      latencyMs: vidnestHealth.latencyMs || 0,
      detail: vidnestHealth.ok
        ? `Reachable (${vidnestHealth.latencyMs}ms)`
        : vidnestHealth.error || "Unreachable",
    },
  ];

  const summary = {
    total: nodes.length,
    online: nodes.filter((n) => n.displayStatus === "online").length,
    offline: nodes.filter((n) => n.displayStatus === "offline").length,
    error: nodes.filter((n) => n.displayStatus === "error").length,
    servicesHealthy: services.every((s) => s.status === "online"),
  };

  res.json({
    ok: true,
    timestamp: new Date().toISOString(),
    services,
    nodes,
    summary,
  });
});

app.post("/api/admin/nodes/:id/revoke", requireAdminAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ ok: false, error: "Missing node id" });
  try {
    const updated = await redisStore.revokeNode(id, "revoked");
    if (!updated) return res.status(404).json({ ok: false, error: "Node not found" });
    res.json({ ok: true, node: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete("/api/admin/nodes/:id", requireAdminAuth, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ ok: false, error: "Missing node id" });
  try {
    await redisStore.deleteNode(id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/admin/catalog", requireAdminAuth, async (req, res) => {
  const tmdbKey = process.env.TMDB_API_KEY || process.env.TMDB_READ_ACCESS_TOKEN || "";
  if (!tmdbKey) {
    return res.status(500).json({ ok: false, error: "TMDB_API_KEY not configured" });
  }
  const headers = { Authorization: `Bearer ${tmdbKey}` };
  try {
    const [nowPlayingRes, upcomingRes, onAirRes] = await Promise.all([
      fetch("https://api.themoviedb.org/3/movie/now_playing?language=en-US&page=1", { headers }),
      fetch("https://api.themoviedb.org/3/movie/upcoming?language=en-US&page=1", { headers }),
      fetch("https://api.themoviedb.org/3/tv/on_the_air?language=en-US&page=1", { headers }),
    ]);
    const [nowPlaying, upcoming, onAir] = await Promise.all([
      nowPlayingRes.ok ? nowPlayingRes.json() : { results: [] },
      upcomingRes.ok ? upcomingRes.json() : { results: [] },
      onAirRes.ok ? onAirRes.json() : { results: [] },
    ]);
    const pick = (items = [], type) =>
      items.slice(0, 10).map((m) => ({
        id: m.id,
        type,
        title: m.title || m.name,
        releaseDate: m.release_date || m.first_air_date || "",
        rating: m.vote_average ? Number(m.vote_average.toFixed(1)) : 0,
        poster: m.poster_path ? `https://image.tmdb.org/t/p/w185${m.poster_path}` : null,
      }));
    res.json({
      ok: true,
      nowPlaying: pick(nowPlaying.results, "movie"),
      upcoming: pick(upcoming.results, "movie"),
      onAir: pick(onAir.results, "tv"),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Pure on-the-fly GET (nothing stored in Redis) for GitHub commits & Vercel deploys
app.get("/api/admin/deploys", requireAdminAuth, async (req, res) => {
  const repo = (process.env.GITHUB_REPO || "fachhhh/aetherflix").trim();
  const githubToken = (process.env.GITHUB_TOKEN || "").trim();
  const vercelToken = (process.env.VERCEL_TOKEN || "").trim();
  const vercelProject = (process.env.VERCEL_PROJECT_ID || "aetherflix").trim();
  const vercelTeam = (process.env.VERCEL_TEAM_ID || "").trim();

  const ghHeaders = {
    Accept: "application/vnd.github+json",
    "User-Agent": "AetherFlix-Admin",
  };
  if (githubToken) ghHeaders.Authorization = `Bearer ${githubToken}`;

  const fetchCommits = async () => {
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=10`, {
        headers: ghHeaders,
      });
      if (!r.ok) return { ok: false, error: `GitHub HTTP ${r.status}`, items: [] };
      const list = await r.json();
      return {
        ok: true,
        repo,
        items: (Array.isArray(list) ? list : []).map((c) => ({
          sha: (c.sha || "").slice(0, 7),
          message: (c.commit?.message || "").split("\n")[0],
          author: c.commit?.author?.name || c.author?.login || "unknown",
          date: c.commit?.author?.date || null,
          url: c.html_url || "",
        })),
      };
    } catch (err) {
      return { ok: false, error: err.message, items: [] };
    }
  };

  const fetchVercelDeploys = async () => {
    const currentDeployment = {
      env: process.env.VERCEL_ENV || "local",
      region: process.env.VERCEL_REGION || "local",
      branch: process.env.VERCEL_GIT_COMMIT_REF || "main",
      sha: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || null,
      message: process.env.VERCEL_GIT_COMMIT_MESSAGE || null,
      url: process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
    };

    if (!vercelToken) {
      return {
        ok: true,
        configured: false,
        current: currentDeployment,
        items: [],
      };
    }

    try {
      const params = new URLSearchParams({
        app: vercelProject,
        limit: "8",
      });
      if (vercelTeam) params.set("teamId", vercelTeam);
      const r = await fetch(`https://api.vercel.com/v6/deployments?${params}`, {
        headers: { Authorization: `Bearer ${vercelToken}` },
      });
      if (!r.ok) {
        return {
          ok: false,
          configured: true,
          current: currentDeployment,
          error: `Vercel API HTTP ${r.status}`,
          items: [],
        };
      }
      const data = await r.json();
      return {
        ok: true,
        configured: true,
        current: currentDeployment,
        items: (data.deployments || []).map((d) => ({
          uid: d.uid,
          state: d.readyState || d.state || "UNKNOWN",
          target: d.target || "preview",
          url: d.url ? `https://${d.url}` : "",
          inspectorUrl: d.inspectorUrl || "",
          createdAt: d.createdAt || d.created || null,
          readyAt: d.ready || null,
          commitSha: (d.meta?.githubCommitSha || "").slice(0, 7) || "",
          commitMessage: (d.meta?.githubCommitMessage || "").split("\n")[0] || "",
          branch: d.meta?.githubCommitRef || "",
        })),
      };
    } catch (err) {
      return {
        ok: false,
        configured: true,
        current: currentDeployment,
        error: err.message,
        items: [],
      };
    }
  };

  const [commits, vercel] = await Promise.all([fetchCommits(), fetchVercelDeploys()]);
  res.json({ ok: true, commits, vercel });
});

// ── Server Config & Pre-seeded API Keys (Protected by Device Auth) ────────────
app.get("/api/config", requireDeviceAuth, (req, res) => {
  const tmdbKey = process.env.TMDB_API_KEY || process.env.TMDB_READ_ACCESS_TOKEN || null;
  const isVercel = Boolean(process.env.VERCEL);
  const isDocker = Boolean(process.env.DOCKER_CONTAINER || process.env.CONTAINER || fs.existsSync("/.dockerenv"));
  res.json({
    app: "AetherFlix",
    version: appVersion,
    platform: isVercel ? "vercel" : isDocker ? "docker" : "web",
    docker: isDocker,
    tmdbApiKey: tmdbKey,
  });
});

// ── HiAnime Anime Streaming APIs (Protected) ─────────────────────────────────
app.post("/api/hianime/resolve", requireDeviceAuth, async (req, res) => {
  res.json(await hianime.resolveHiAnime(req.body || {}));
});

app.post("/api/hianime/set-player-video", requireDeviceAuth, async (req, res) => {
  try {
    res.json({ playerUrl: await hianime.setPlayerVideo(req.body || {}) });
  } catch (err) {
    res.status(400).json({ error: String(err?.message || err).slice(0, 200) });
  }
});

hianime.mount(app, HIANIME_STREAM_PATH);

// ── Subtitles APIs (Protected) ───────────────────────────────────────────────
app.post("/api/subtitles/search", requireDeviceAuth, async (req, res) => {
  try {
    const result = await subtitlesService.searchSubtitles(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

const ALLOWED_SUBTITLE_HOSTS = new Set([
  "dl.subdl.com",
  "subdl.com",
  "api.subdl.com",
  "sub.wyzie.io",
  "subs.wyzie.ru",
  "wyzie.ru",
  "wyzie.io",
]);

app.post("/api/subtitles/download", requireDeviceAuth, async (req, res) => {
  const { url } = req.body || {};
  if (!url || typeof url !== "string") {
    return res.status(400).json({ ok: false, error: "Missing or invalid subtitle URL" });
  }

  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" ||
      !ALLOWED_SUBTITLE_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return res.status(400).json({
        ok: false,
        error: "Untrusted or disallowed subtitle download URL",
      });
    }
  } catch {
    return res.status(400).json({ ok: false, error: "Invalid subtitle URL format" });
  }

  try {
    const result = await subtitlesService.downloadSubtitle({ url });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── Static Web App Serving (handled by Vercel CDN when running on Vercel) ────
if (!process.env.VERCEL) {
  const distPath = path.join(__dirname, "dist");
  if (fs.existsSync(distPath)) {
    app.use(
      express.static(distPath, {
        maxAge: "1d",
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setHeader("Expires", "0");
          } else if (filePath.includes("/assets/")) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );

    // SPA fallback for client-side routing - always fresh
    app.use((req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    app.use((req, res) => {
      res.send(`
      <!DOCTYPE html>
      <html>
        <head><title>AetherFlix</title></head>
        <body style="font-family: sans-serif; background: #0a0a0a; color: #fff; text-align: center; padding-top: 100px;">
          <h1>AetherFlix</h1>
          <p>Frontend bundle not yet built. Run <code>npm run build</code> first.</p>
        </body>
      </html>
    `);
    });
  }
}

// ── Start Server (only when executed directly, not in Vercel Serverless) ─────
if (require.main === module && !process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`
  ╔══════════════════════════════════════════════════════════════╗
  ║                 AETHERFLIX STREAMING SERVER                   ║
  ║  Ready at: http://localhost:${PORT}                           ║
  ║  Docker mode: ${Boolean(process.env.DOCKER_CONTAINER || fs.existsSync("/.dockerenv")) ? "Active" : "Local"}                                        ║
  ╚══════════════════════════════════════════════════════════════╝
  `);
  });
}

module.exports = app;
