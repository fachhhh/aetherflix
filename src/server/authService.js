// ── Security & Auth Service ──────────────────────────────────────────────────
// Zero-dependency implementation of:
//   - RFC 6238 TOTP (Google Authenticator 6-digit, 30s step, ±1 window)
//   - scrypt password hashing with 16-byte random salt + timingSafeEqual
//   - HMAC-SHA256 stateless signed tokens (180d device session, 12h admin session)

const crypto = require("crypto");

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEVICE_SESSION_TTL_SEC = 180 * 24 * 60 * 60; // 180 days
const ADMIN_SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

// ── Base32 helpers (RFC 4648) ────────────────────────────────────────────────
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str) {
  const cleaned = String(str || "")
    .toUpperCase()
    .replace(/[\s\-=]+/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) throw new Error("Invalid Base32 character in TOTP_SECRET");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// ── Constant-time comparison ─────────────────────────────────────────────────
function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) {
    // Compare against itself to keep timing uniform before returning false
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// ── TOTP (Google Authenticator) ──────────────────────────────────────────────
function generateTotpAt(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1000000).padStart(6, "0");
}

function verifyTotp(secretBase32, rawCode, windowSteps = 1) {
  const code = String(rawCode || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code) || !secretBase32) return false;
  const nowStep = Math.floor(Date.now() / 1000 / 30);
  try {
    for (let delta = -windowSteps; delta <= windowSteps; delta++) {
      const expected = generateTotpAt(secretBase32, nowStep + delta);
      if (safeEqualString(code, expected)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

// ── Password Hashing (scrypt + random 16-byte salt) ──────────────────────────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 })
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.trim().split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derivedHex = crypto
      .scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 })
      .toString("hex");
    return safeEqualString(derivedHex, expectedHex);
  } catch {
    return false;
  }
}

// ── Stateless HMAC-SHA256 Signed Tokens ──────────────────────────────────────
function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Buffer.from(s, "base64").toString("utf8");
}

function signToken(payload, secret, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "AFX" }));
  const body = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + ttlSeconds,
    }),
  );
  const sig = toBase64Url(
    crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest(),
  );
  return `${header}.${body}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || !secret || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = toBase64Url(
    crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest(),
  );
  if (!safeEqualString(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(fromBase64Url(body));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

function isAuthEnabled() {
  return Boolean(process.env.TOTP_SECRET && process.env.AUTH_JWT_SECRET);
}

function isAdminConfigured() {
  return Boolean(
    process.env.ADMIN_USERNAME &&
      process.env.ADMIN_PASSWORD_HASH &&
      process.env.AUTH_JWT_SECRET,
  );
}

function extractBearerToken(req) {
  const auth = req.headers?.authorization || "";
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

module.exports = {
  DEVICE_SESSION_TTL_SEC,
  ADMIN_SESSION_TTL_SEC,
  base32Encode,
  base32Decode,
  safeEqualString,
  generateTotpAt,
  verifyTotp,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  isAuthEnabled,
  isAdminConfigured,
  extractBearerToken,
};
