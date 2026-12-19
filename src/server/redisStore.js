// ── Upstash Redis REST Store (with local in-memory fallback) ─────────────────
// Stores registered family device nodes so Vercel Serverless stays stateful
// across cold starts at $0/month on Upstash Free Tier.

const NODES_HASH_KEY = "aetherflix:nodes";
const memoryFallback = new Map();

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  return url && token ? { url, token } : null;
}

function isRedisConfigured() {
  return Boolean(getRedisConfig());
}

async function redisCommand(commandArray) {
  const cfg = getRedisConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commandArray),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstash HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

async function pingRedis() {
  if (!isRedisConfigured()) {
    return { configured: false, ok: true, mode: "memory", latencyMs: 0 };
  }
  const start = Date.now();
  try {
    const pong = await redisCommand(["PING"]);
    return {
      configured: true,
      ok: pong === "PONG",
      mode: "upstash",
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      mode: "upstash",
      latencyMs: Date.now() - start,
      error: err.message,
    };
  }
}

async function upsertNode(node) {
  if (!node || !node.id) return null;
  const serialized = JSON.stringify(node);
  if (isRedisConfigured()) {
    await redisCommand(["HSET", NODES_HASH_KEY, node.id, serialized]);
  } else {
    memoryFallback.set(node.id, serialized);
  }
  return node;
}

async function getNode(nodeId) {
  if (!nodeId) return null;
  let raw = null;
  if (isRedisConfigured()) {
    raw = await redisCommand(["HGET", NODES_HASH_KEY, nodeId]);
  } else {
    raw = memoryFallback.get(nodeId) || null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function deleteNode(nodeId) {
  if (!nodeId) return false;
  if (isRedisConfigured()) {
    await redisCommand(["HDEL", NODES_HASH_KEY, nodeId]);
  } else {
    memoryFallback.delete(nodeId);
  }
  return true;
}

function computeDisplayStatus(node) {
  const now = Date.now();
  if (
    node.status === "revoked" ||
    node.status === "logged_out" ||
    (node.expiresAt && node.expiresAt <= now)
  ) {
    return "offline"; // Abu-abu: sesi keluar / kicked / expired
  }
  if (
    node.status === "error" ||
    (node.lastError && now - node.lastError.at < 30 * 60 * 1000)
  ) {
    return "error"; // Merah: ada error di node dalam 30 menit terakhir
  }
  return "online"; // Hijau: normal & sesi aktif
}

async function listNodes() {
  let rawMap = {};
  if (isRedisConfigured()) {
    const res = await redisCommand(["HGETALL", NODES_HASH_KEY]);
    if (Array.isArray(res)) {
      for (let i = 0; i < res.length; i += 2) {
        rawMap[res[i]] = res[i + 1];
      }
    } else if (res && typeof res === "object") {
      rawMap = res;
    }
  } else {
    for (const [k, v] of memoryFallback.entries()) {
      rawMap[k] = v;
    }
  }

  const nodes = [];
  for (const val of Object.values(rawMap)) {
    try {
      const parsed = JSON.parse(val);
      nodes.push({
        ...parsed,
        displayStatus: computeDisplayStatus(parsed),
      });
    } catch {}
  }

  nodes.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
  return nodes;
}

async function revokeNode(nodeId, reason = "revoked") {
  const existing = await getNode(nodeId);
  if (!existing) return null;
  const updated = {
    ...existing,
    status: reason === "logged_out" ? "logged_out" : "revoked",
    revokedAt: Date.now(),
  };
  await upsertNode(updated);
  return updated;
}

async function recordHeartbeat(nodeId, { lastActivity, errorMessage, clearError } = {}) {
  const existing = await getNode(nodeId);
  if (!existing) return null;
  if (existing.status === "revoked" || existing.status === "logged_out") {
    return existing;
  }
  const updated = {
    ...existing,
    lastSeenAt: Date.now(),
    lastActivity: lastActivity || existing.lastActivity || "Browsing",
  };
  if (errorMessage) {
    updated.status = "error";
    updated.lastError = {
      message: String(errorMessage).slice(0, 300),
      at: Date.now(),
    };
  } else if (clearError) {
    updated.status = "online";
    updated.lastError = null;
  } else if (
    updated.status === "error" &&
    updated.lastError &&
    Date.now() - updated.lastError.at >= 30 * 60 * 1000
  ) {
    updated.status = "online";
  }
  await upsertNode(updated);
  return updated;
}

module.exports = {
  isRedisConfigured,
  pingRedis,
  upsertNode,
  getNode,
  listNodes,
  revokeNode,
  deleteNode,
  recordHeartbeat,
  computeDisplayStatus,
};
