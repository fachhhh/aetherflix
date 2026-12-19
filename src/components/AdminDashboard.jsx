import { useState, useEffect, useCallback } from "react";
import { getServerBaseUrl } from "../utils/webAdapter";

const ADMIN_TOKEN_KEY = "aetherflix_admin_token";

const STATUS_STYLE = {
  online: { color: "#22c55e", bg: "rgba(34,197,94,0.14)", border: "rgba(34,197,94,0.5)", label: "Normal (Aktif)" },
  offline: { color: "#9ca3af", bg: "rgba(156,163,175,0.14)", border: "rgba(156,163,175,0.45)", label: "Sesi Keluar / Revoked" },
  error: { color: "#ef4444", bg: "rgba(239,68,68,0.16)", border: "rgba(239,68,68,0.55)", label: "Error Terdeteksi" },
};

function formatRelativeTime(ts) {
  if (!ts) return "-";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  return `${Math.floor(diffHr / 24)} hari lalu`;
}

function formatDaysLeft(expiresAt) {
  if (!expiresAt) return "-";
  const diffDays = Math.ceil((expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? `${diffDays} hari tersisa` : "Expired";
}

function TopologyNodeCard({ title, subtitle, status, icon, selected, onClick }) {
  const st = STATUS_STYLE[status] || STATUS_STYLE.offline;
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 5,
        padding: "10px 10px",
        minWidth: 112,
        maxWidth: 145,
        borderRadius: 11,
        background: selected ? "rgba(255,255,255,0.11)" : "rgba(15, 18, 28, 0.9)",
        border: selected ? `2px solid ${st.color}` : `1px solid ${st.border}`,
        boxShadow: status === "error" ? "0 0 16px rgba(239,68,68,0.28)" : "0 4px 12px rgba(0,0,0,0.3)",
        color: "#f3f4f6",
        cursor: "pointer",
        textAlign: "center",
        position: "relative",
        transition: "transform 0.12s ease, border-color 0.12s ease",
      }}
    >
      {/* Status indicator dot */}
      <span
        title={st.label}
        style={{
          position: "absolute",
          top: 7,
          right: 7,
          width: 10,
          height: 10,
          borderRadius: "50%",
          background: st.color,
          boxShadow: `0 0 8px ${st.color}`,
        }}
      />
      <div style={{ fontSize: 22, lineHeight: 1 }}>{icon}</div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          maxWidth: "100%",
        }}
      >
        {title}
      </div>
      <div
        style={{
          fontSize: 10.5,
          color: "#9ca3af",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          maxWidth: "100%",
        }}
      >
        {subtitle}
      </div>
    </button>
  );
}

export default function AdminDashboard({ onClose }) {
  const [adminToken, setAdminToken] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState("topology"); // "topology" | "catalog" | "deploys"
  const [topology, setTopology] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [deploys, setDeploys] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null); // { kind: "service"|"node", data }
  const [actionBusy, setActionBusy] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const adminFetch = useCallback(
    async (path, options = {}) => {
      const base = getServerBaseUrl();
      const res = await fetch(`${base}${path}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
          ...(options.headers || {}),
        },
      });
      if (res.status === 401 || res.status === 403) {
        try {
          sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        } catch {}
        setAdminToken("");
        throw new Error("Sesi admin berakhir. Silakan login kembali.");
      }
      return res.json();
    },
    [adminToken],
  );

  const fetchTopology = useCallback(async () => {
    if (!adminToken) return;
    setLoadingData(true);
    try {
      const data = await adminFetch("/api/admin/topology");
      if (data?.ok) {
        setTopology(data);
        setSelectedItem((prev) => {
          if (!prev) return null;
          if (prev.kind === "node") {
            const refreshed = data.nodes.find((n) => n.id === prev.data.id);
            return refreshed ? { kind: "node", data: refreshed } : null;
          }
          if (prev.kind === "service") {
            const refreshed = data.services.find((s) => s.id === prev.data.id);
            return refreshed ? { kind: "service", data: refreshed } : null;
          }
          return prev;
        });
      }
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoadingData(false);
    }
  }, [adminToken, adminFetch]);

  const fetchCatalog = useCallback(async () => {
    if (!adminToken) return;
    setLoadingData(true);
    try {
      const data = await adminFetch("/api/admin/catalog");
      if (data?.ok) setCatalog(data);
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoadingData(false);
    }
  }, [adminToken, adminFetch]);

  const fetchDeploys = useCallback(async () => {
    if (!adminToken) return;
    setLoadingData(true);
    try {
      const data = await adminFetch("/api/admin/deploys");
      if (data?.ok) setDeploys(data);
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoadingData(false);
    }
  }, [adminToken, adminFetch]);

  useEffect(() => {
    if (!adminToken) return;
    fetchTopology();
    fetchCatalog();
  }, [adminToken, fetchTopology, fetchCatalog]);

  useEffect(() => {
    if (adminToken && tab === "deploys" && !deploys) {
      fetchDeploys();
    }
  }, [adminToken, tab, deploys, fetchDeploys]);

  useEffect(() => {
    if (!adminToken || !autoRefresh) return;
    const id = setInterval(fetchTopology, 30000);
    return () => clearInterval(id);
  }, [adminToken, autoRefresh, fetchTopology]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const base = getServerBaseUrl();
      const res = await fetch(`${base}/api/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.token) {
        setLoginError(data.error || "Login admin gagal.");
        return;
      }
      try {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      } catch {}
      setAdminToken(data.token);
      setPassword("");
    } catch {
      setLoginError("Gagal terhubung ke server.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleRevokeNode = async (nodeId) => {
    setActionBusy(true);
    try {
      await adminFetch(`/api/admin/nodes/${encodeURIComponent(nodeId)}/revoke`, {
        method: "POST",
      });
      await fetchTopology();
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteNode = async (nodeId) => {
    setActionBusy(true);
    try {
      await adminFetch(`/api/admin/nodes/${encodeURIComponent(nodeId)}`, {
        method: "DELETE",
      });
      setSelectedItem(null);
      await fetchTopology();
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdminLogout = () => {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {}
    setAdminToken("");
    setTopology(null);
    setCatalog(null);
  };

  // ── Admin Login Gate ────────────────────────────────────────────────────────
  if (!adminToken) {
    return (
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 100000,
          background: "rgba(7, 8, 13, 0.96)",
          backdropFilter: "blur(8px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          color: "#f4f4f7",
        }}
      >
        <form
          onSubmit={handleAdminLogin}
          style={{
            width: "100%",
            maxWidth: 400,
            background: "#151722",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 16,
            padding: 28,
            boxShadow: "0 24px 64px rgba(0,0,0,0.65)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>🛡 Admin Console</h2>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#9ca3af" }}>
                Login khusus Admin (scrypt encrypted)
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "rgba(255,255,255,0.08)",
                border: "none",
                borderRadius: 8,
                width: 32,
                height: 32,
                color: "#fff",
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", fontSize: 12, color: "#9ca3af", marginBottom: 6 }}>
              Admin Username
            </label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 9,
                padding: "10px 12px",
                color: "#fff",
                fontSize: 14,
              }}
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, color: "#9ca3af", marginBottom: 6 }}>
              Admin Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 9,
                padding: "10px 12px",
                color: "#fff",
                fontSize: 14,
              }}
            />
          </div>

          {loginError && (
            <div
              style={{
                background: "rgba(239,68,68,0.15)",
                border: "1px solid rgba(239,68,68,0.45)",
                color: "#fca5a5",
                borderRadius: 8,
                padding: "8px 10px",
                fontSize: 12,
                marginBottom: 14,
              }}
            >
              {loginError}
            </div>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            style={{
              width: "100%",
              height: 42,
              borderRadius: 10,
              background: "#e50914",
              border: "none",
              color: "#fff",
              fontSize: 14,
              fontWeight: 700,
              cursor: loggingIn ? "wait" : "pointer",
            }}
          >
            {loggingIn ? "Memeriksa..." : "Masuk ke Admin Dashboard"}
          </button>
        </form>
      </div>
    );
  }

  // ── Authenticated Admin Dashboard ──────────────────────────────────────────
  const services = topology?.services || [];
  const gatewaySvc = services.find((s) => s.id === "svc_gateway");
  const firewallSvc = services.find((s) => s.id === "svc_firewall");
  const backendServices = services.filter((s) => s.id !== "svc_gateway" && s.id !== "svc_firewall");
  const nodes = topology?.nodes || [];
  const tvNodes = nodes.filter((n) => n.category === "tv");
  const webNodes = nodes.filter((n) => n.category !== "tv");
  const summary = topology?.summary || { total: 0, online: 0, offline: 0, error: 0, servicesHealthy: true };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 100000,
        background: "#0b0d14",
        color: "#f3f4f6",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "14px 22px",
          background: "#121521",
          borderBottom: "1px solid rgba(255,255,255,0.09)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 18, fontWeight: 800 }}>🛡 AetherFlix Admin NOC</span>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              padding: "3px 10px",
              borderRadius: 999,
              background: summary.servicesHealthy && summary.error === 0 ? "rgba(34,197,94,0.16)" : "rgba(239,68,68,0.18)",
              color: summary.servicesHealthy && summary.error === 0 ? "#4ade80" : "#f87171",
              border: `1px solid ${summary.servicesHealthy && summary.error === 0 ? "rgba(34,197,94,0.45)" : "rgba(239,68,68,0.5)"}`,
            }}
          >
            {summary.servicesHealthy && summary.error === 0 ? "● Sistem Stabil" : "● Ada Gangguan / Error"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={() => setTab("topology")}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              border: "none",
              background: tab === "topology" ? "#e50914" : "rgba(255,255,255,0.07)",
              color: "#fff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🌐 Interactive Topology
          </button>
          <button
            type="button"
            onClick={() => setTab("catalog")}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              border: "none",
              background: tab === "catalog" ? "#e50914" : "rgba(255,255,255,0.07)",
              color: "#fff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🎬 Update & Coming Soon
          </button>
          <button
            type="button"
            onClick={() => setTab("deploys")}
            style={{
              padding: "7px 14px",
              borderRadius: 8,
              border: "none",
              background: tab === "deploys" ? "#e50914" : "rgba(255,255,255,0.07)",
              color: "#fff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🚀 Deploy &amp; Commits
          </button>
          <button
            type="button"
            onClick={() => {
              if (tab === "deploys") fetchDeploys();
              else if (tab === "catalog") fetchCatalog();
              else fetchTopology();
            }}
            disabled={loadingData}
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(255,255,255,0.05)",
              color: "#fff",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {loadingData ? "Sync..." : "↻ Refresh"}
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            style={{
              padding: "7px 10px",
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,0.12)",
              background: autoRefresh ? "rgba(34,197,94,0.15)" : "rgba(255,255,255,0.04)",
              color: autoRefresh ? "#4ade80" : "#9ca3af",
              fontSize: 11.5,
              cursor: "pointer",
            }}
          >
            Auto 30s: {autoRefresh ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              border: "1px solid rgba(239,68,68,0.4)",
              background: "rgba(239,68,68,0.12)",
              color: "#fca5a5",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Logout Admin
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              border: "none",
              background: "rgba(255,255,255,0.1)",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            ✕ Tutup
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: 22 }}>
        {tab === "topology" ? (
          <div style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
            {/* Summary Pills */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
              {[
                { label: "Total Node Terdaftar", value: summary.total, color: "#60a5fa" },
                { label: "Hijau — Normal", value: summary.online, color: "#22c55e" },
                { label: "Abu-abu — Sesi Keluar", value: summary.offline, color: "#9ca3af" },
                { label: "Merah — Error", value: summary.error, color: "#ef4444" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    background: "#131726",
                    border: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: 12,
                    padding: "12px 16px",
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "#9ca3af" }}>{stat.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: stat.color, marginTop: 4 }}>{stat.value}</div>
                </div>
              ))}
            </div>

            {/* Hierarchical Interactive Topology Canvas */}
            <div
              style={{
                background: "linear-gradient(180deg, #10131f 0%, #0d101a 100%)",
                border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 16,
                padding: "24px 18px",
                position: "relative",
              }}
            >
              {/* Tier 1: Internet Cloud */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div
                  style={{
                    padding: "10px 26px",
                    borderRadius: 999,
                    background: "rgba(56, 189, 248, 0.14)",
                    border: "1px solid rgba(56, 189, 248, 0.5)",
                    color: "#7dd3fc",
                    fontWeight: 700,
                    fontSize: 13.5,
                  }}
                >
                  ☁️ Internet (TMDB &amp; Stream CDNs)
                </div>

                {/* Vertical Connector */}
                <div style={{ width: 2, height: 24, background: "rgba(255,255,255,0.28)" }} />

                {/* Tier 2: Vercel Gateway + Dashed Security Line to TOTP Firewall */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0, flexWrap: "wrap" }}>
                  <TopologyNodeCard
                    title={gatewaySvc?.name || "Vercel Gateway"}
                    subtitle={gatewaySvc?.subtitle || "Serverless"}
                    status={gatewaySvc?.status || "online"}
                    icon="🌐"
                    selected={selectedItem?.data?.id === "svc_gateway"}
                    onClick={() => gatewaySvc && setSelectedItem({ kind: "service", data: gatewaySvc })}
                  />
                  <div
                    style={{
                      width: 64,
                      borderTop: "2px dashed #f59e0b",
                      margin: "0 6px",
                      position: "relative",
                    }}
                    title="Koneksi Keamanan TOTP"
                  />
                  <TopologyNodeCard
                    title={firewallSvc?.name || "TOTP Firewall"}
                    subtitle={firewallSvc?.subtitle || "Google Auth"}
                    status={firewallSvc?.status || "online"}
                    icon="🧱"
                    selected={selectedItem?.data?.id === "svc_firewall"}
                    onClick={() => firewallSvc && setSelectedItem({ kind: "service", data: firewallSvc })}
                  />
                </div>

                {/* Vertical Trunk to Core Router Bus */}
                <div style={{ width: 2, height: 24, background: "rgba(255,255,255,0.28)" }} />

                <div
                  style={{
                    padding: "7px 20px",
                    borderRadius: 9,
                    background: "#1b2135",
                    border: "1px solid rgba(255,255,255,0.2)",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#e5e7eb",
                  }}
                >
                  🔀 AetherFlix Core Router (Express API &amp; Session Bus)
                </div>

                {/* Distribution Trunk */}
                <div style={{ width: 2, height: 18, background: "rgba(255,255,255,0.28)" }} />
                <div style={{ width: "74%", height: 2, background: "rgba(255,255,255,0.25)", marginBottom: 18 }} />
              </div>

              {/* Tier 3: 3 Segmented Zones (matching user's reference diagram) */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
                  gap: 16,
                }}
              >
                {/* Segment 1: Backend & Services */}
                <div
                  style={{
                    background: "rgba(34, 197, 94, 0.06)",
                    border: "1px solid rgba(34, 197, 94, 0.25)",
                    borderRadius: 14,
                    padding: 16,
                  }}
                >
                  <div style={{ textAlign: "center", marginBottom: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "#86efac" }}>
                      Segmen Server &amp; Layanan
                    </div>
                    <div style={{ fontSize: 11, color: "#9ca3af" }}>Health &amp; Latency Real-time</div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                    {backendServices.map((svc) => (
                      <TopologyNodeCard
                        key={svc.id}
                        title={svc.name}
                        subtitle={svc.latencyMs ? `${svc.latencyMs} ms` : svc.subtitle}
                        status={svc.status}
                        icon={svc.id === "svc_redis" ? "🗄️" : svc.id === "svc_tmdb" ? "🎞️" : "📡"}
                        selected={selectedItem?.data?.id === svc.id}
                        onClick={() => setSelectedItem({ kind: "service", data: svc })}
                      />
                    ))}
                  </div>
                </div>

                {/* Segment 2: Smart TV Clients */}
                <div
                  style={{
                    background: "rgba(59, 130, 246, 0.07)",
                    border: "1px solid rgba(59, 130, 246, 0.28)",
                    borderRadius: 14,
                    padding: 16,
                  }}
                >
                  <div style={{ textAlign: "center", marginBottom: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "#93c5fd" }}>
                      Segmen Smart TV (Tizen / Philips)
                    </div>
                    <div style={{ fontSize: 11, color: "#9ca3af" }}>
                      {tvNodes.length} perangkat terdaftar
                    </div>
                  </div>
                  {tvNodes.length === 0 ? (
                    <div style={{ textAlign: "center", color: "#6b7280", fontSize: 12, padding: "24px 10px" }}>
                      Belum ada Smart TV yang login.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                      {tvNodes.map((n) => (
                        <TopologyNodeCard
                          key={n.id}
                          title={n.name}
                          subtitle={formatRelativeTime(n.lastSeenAt)}
                          status={n.displayStatus}
                          icon="📺"
                          selected={selectedItem?.data?.id === n.id}
                          onClick={() => setSelectedItem({ kind: "node", data: n })}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Segment 3: Web / Mobile Clients */}
                <div
                  style={{
                    background: "rgba(245, 158, 11, 0.06)",
                    border: "1px solid rgba(245, 158, 11, 0.26)",
                    borderRadius: 14,
                    padding: 16,
                  }}
                >
                  <div style={{ textAlign: "center", marginBottom: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "#fcd34d" }}>
                      Segmen Web &amp; Mobile (Wi-Fi)
                    </div>
                    <div style={{ fontSize: 11, color: "#9ca3af" }}>
                      {webNodes.length} browser/perangkat terdaftar
                    </div>
                  </div>
                  {webNodes.length === 0 ? (
                    <div style={{ textAlign: "center", color: "#6b7280", fontSize: 12, padding: "24px 10px" }}>
                      Belum ada browser/HP yang login.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                      {webNodes.map((n) => (
                        <TopologyNodeCard
                          key={n.id}
                          title={n.name}
                          subtitle={formatRelativeTime(n.lastSeenAt)}
                          status={n.displayStatus}
                          icon={n.platform === "ios" || n.platform === "android" ? "📱" : "💻"}
                          selected={selectedItem?.data?.id === n.id}
                          onClick={() => setSelectedItem({ kind: "node", data: n })}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Legend */}
              <div
                style={{
                  marginTop: 18,
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.07)",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 18,
                  justifyContent: "center",
                  fontSize: 12,
                  color: "#cbd5e1",
                }}
              >
                <span><b style={{ color: "#22c55e" }}>● Hijau:</b> Normal / Sesi Aktif</span>
                <span><b style={{ color: "#9ca3af" }}>● Abu-abu:</b> Sesi Keluar / Di-Kick</span>
                <span><b style={{ color: "#ef4444" }}>● Merah:</b> Error Terdeteksi</span>
                <span><b style={{ color: "#f59e0b" }}>- - -</b> Koneksi Keamanan (Google TOTP)</span>
                <span style={{ color: "#94a3b8" }}>Klik node mana saja untuk detail &amp; aksi</span>
              </div>
            </div>

            {/* Selected Node / Service Inspector */}
            {selectedItem && (
              <div
                style={{
                  background: "#131726",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 14,
                  padding: 18,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                }}
              >
                {selectedItem.kind === "service" ? (
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{selectedItem.data.name}</div>
                    <div style={{ fontSize: 12.5, color: "#9ca3af", marginTop: 4 }}>
                      Status: <b style={{ color: STATUS_STYLE[selectedItem.data.status]?.color }}>{STATUS_STYLE[selectedItem.data.status]?.label}</b> • {selectedItem.data.detail}
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 16, fontWeight: 700 }}>{selectedItem.data.name}</span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: STATUS_STYLE[selectedItem.data.displayStatus]?.bg,
                            color: STATUS_STYLE[selectedItem.data.displayStatus]?.color,
                            border: `1px solid ${STATUS_STYLE[selectedItem.data.displayStatus]?.border}`,
                          }}
                        >
                          {STATUS_STYLE[selectedItem.data.displayStatus]?.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af" }}>
                        ID: <code>{selectedItem.data.id}</code> • Platform: <b>{selectedItem.data.platform}</b> • IP: <code>{selectedItem.data.ip}</code>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af" }}>
                        Terakhir aktif: <b>{formatRelativeTime(selectedItem.data.lastSeenAt)}</b> • Masa sesi: <b>{formatDaysLeft(selectedItem.data.expiresAt)}</b> • Aktivitas: <b>{selectedItem.data.lastActivity || "-"}</b>
                      </div>
                      {selectedItem.data.lastError && (
                        <div style={{ fontSize: 12, color: "#fca5a5", marginTop: 4 }}>
                          ⚠ Error terakhir ({formatRelativeTime(selectedItem.data.lastError.at)}): {selectedItem.data.lastError.message}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 10 }}>
                      {selectedItem.data.displayStatus !== "offline" && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleRevokeNode(selectedItem.data.id)}
                          style={{
                            padding: "9px 14px",
                            borderRadius: 9,
                            border: "1px solid rgba(239,68,68,0.5)",
                            background: "rgba(239,68,68,0.18)",
                            color: "#fca5a5",
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          🚫 Kick / Cabut Sesi
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleDeleteNode(selectedItem.data.id)}
                        style={{
                          padding: "9px 14px",
                          borderRadius: 9,
                          border: "1px solid rgba(255,255,255,0.15)",
                          background: "rgba(255,255,255,0.06)",
                          color: "#d1d5db",
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        🗑 Hapus Node
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : tab === "catalog" ? (
          /* Tab 2: Film Update & Coming Soon */
          <div style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>
            {[
              { title: "🔥 Now Playing / Baru Update (Movies)", items: catalog?.nowPlaying || [] },
              { title: "📅 Coming Soon (Movies)", items: catalog?.upcoming || [] },
              { title: "📺 TV Series On The Air (Update Episode)", items: catalog?.onAir || [] },
            ].map((section) => (
              <div key={section.title}>
                <h3 style={{ margin: "0 0 12px", fontSize: 15.5, fontWeight: 700 }}>{section.title}</h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                    gap: 12,
                  }}
                >
                  {section.items.map((m) => (
                    <div
                      key={`${m.type}-${m.id}`}
                      style={{
                        background: "#131726",
                        border: "1px solid rgba(255,255,255,0.08)",
                        borderRadius: 11,
                        overflow: "hidden",
                      }}
                    >
                      {m.poster ? (
                        <img
                          src={m.poster}
                          alt={m.title}
                          style={{ width: "100%", height: 205, objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <div style={{ height: 205, display: "flex", alignItems: "center", justifyContent: "center", color: "#6b7280", fontSize: 12 }}>
                          No Poster
                        </div>
                      )}
                      <div style={{ padding: "8px 10px" }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {m.title}
                        </div>
                        <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 3, display: "flex", justifyContent: "space-between" }}>
                          <span>{m.releaseDate || "-"}</span>
                          <span style={{ color: "#fbbf24" }}>★ {m.rating || "-"}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Tab 3: Live Vercel Deploys & GitHub Commits (on-the-fly GET, zero storage) */
          <div
            style={{
              maxWidth: 1280,
              margin: "0 auto",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
              gap: 18,
            }}
          >
            {/* Vercel Deployments Column */}
            <div
              style={{
                background: "#131726",
                border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 14,
                padding: 18,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>▲ Vercel Deployments</h3>
                <span style={{ fontSize: 11, color: "#9ca3af" }}>Live GET (tanpa simpan)</span>
              </div>

              {deploys?.vercel?.current && (
                <div
                  style={{
                    background: "rgba(34,197,94,0.08)",
                    border: "1px solid rgba(34,197,94,0.3)",
                    borderRadius: 10,
                    padding: "10px 12px",
                    marginBottom: 14,
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#4ade80", marginBottom: 4 }}>
                    ● Active Build ({deploys.vercel.current.env} • {deploys.vercel.current.region})
                  </div>
                  <div style={{ color: "#d1d5db" }}>
                    Branch: <code>{deploys.vercel.current.branch}</code>
                    {deploys.vercel.current.sha ? (
                      <> • Commit: <code>{deploys.vercel.current.sha}</code></>
                    ) : null}
                  </div>
                  {deploys.vercel.current.message && (
                    <div style={{ color: "#9ca3af", marginTop: 3 }}>
                      {deploys.vercel.current.message}
                    </div>
                  )}
                </div>
              )}

              {!deploys?.vercel?.configured ? (
                <div
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    border: "1px dashed rgba(255,255,255,0.14)",
                    borderRadius: 10,
                    padding: 14,
                    fontSize: 12.5,
                    color: "#9ca3af",
                    lineHeight: 1.6,
                  }}
                >
                  Untuk menampilkan riwayat lengkap deploy Vercel di sini, tambahkan Environment Variable opsional{" "}
                  <code style={{ color: "#e5e7eb" }}>VERCEL_TOKEN</code> (dari Vercel Account → Tokens) di project Vercel.
                </div>
              ) : deploys?.vercel?.error ? (
                <div style={{ color: "#fca5a5", fontSize: 12.5 }}>{deploys.vercel.error}</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {(deploys?.vercel?.items || []).map((d) => {
                    const isReady = d.state === "READY";
                    const isErr = d.state === "ERROR" || d.state === "CANCELED";
                    const badgeColor = isReady ? "#22c55e" : isErr ? "#ef4444" : "#f59e0b";
                    return (
                      <a
                        key={d.uid}
                        href={d.inspectorUrl || d.url || "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: "block",
                          textDecoration: "none",
                          background: "rgba(255,255,255,0.03)",
                          border: "1px solid rgba(255,255,255,0.08)",
                          borderRadius: 10,
                          padding: "10px 12px",
                          color: "#f3f4f6",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {d.commitMessage || d.url || d.uid}
                          </span>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: badgeColor,
                              flexShrink: 0,
                            }}
                          >
                            ● {d.state}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                          <span>
                            {d.target} {d.commitSha ? `• ${d.commitSha}` : ""}
                          </span>
                          <span>{d.createdAt ? formatRelativeTime(d.createdAt) : "-"}</span>
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            {/* GitHub Commits Column */}
            <div
              style={{
                background: "#131726",
                border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 14,
                padding: 18,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>🐙 GitHub Commits</h3>
                <span style={{ fontSize: 11, color: "#9ca3af" }}>{deploys?.commits?.repo || "fachhhh/aetherflix"}</span>
              </div>

              {deploys?.commits?.error ? (
                <div style={{ color: "#fca5a5", fontSize: 12.5 }}>{deploys.commits.error}</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {(deploys?.commits?.items || []).map((c) => (
                    <a
                      key={c.sha}
                      href={c.url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "block",
                        textDecoration: "none",
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        borderRadius: 10,
                        padding: "10px 12px",
                        color: "#f3f4f6",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {c.message}
                        </span>
                        <code
                          style={{
                            fontSize: 11,
                            color: "#60a5fa",
                            background: "rgba(96,165,250,0.12)",
                            padding: "2px 6px",
                            borderRadius: 5,
                            flexShrink: 0,
                          }}
                        >
                          {c.sha}
                        </code>
                      </div>
                      <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                        <span>{c.author}</span>
                        <span>{c.date ? formatRelativeTime(new Date(c.date).getTime()) : "-"}</span>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
