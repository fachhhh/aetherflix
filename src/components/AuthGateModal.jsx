import { useState, useEffect, useRef } from "react";
import { getServerBaseUrl, setDeviceToken } from "../utils/webAdapter";
import { setGamepadFocus } from "../utils/gamepadSpatialNav";

function detectDefaultDeviceInfo() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  if (typeof window !== "undefined" && (window.tizen || /tizen/i.test(ua))) {
    return { name: "Samsung Smart TV", platform: "tizen", category: "tv" };
  }
  if (/philips|saphi|titan/i.test(ua)) {
    return { name: "Philips Smart TV", platform: "philips", category: "tv" };
  }
  if (/smart-tv|smarttv|webos|netcast|googletv|aftb|aftt/i.test(ua)) {
    return { name: "Smart TV", platform: "tv", category: "tv" };
  }
  if (/iphone|ipad/i.test(ua)) {
    return { name: "iPhone / iPad", platform: "ios", category: "web" };
  }
  if (/android/i.test(ua)) {
    return { name: "Android Device", platform: "android", category: "web" };
  }
  if (/windows/i.test(ua)) {
    return { name: "Windows Browser", platform: "windows", category: "web" };
  }
  if (/mac os x|macintosh/i.test(ua)) {
    return { name: "Mac Browser", platform: "macos", category: "web" };
  }
  return { name: "Web Browser", platform: "web", category: "web" };
}

export default function AuthGateModal({ revoked, onAuthenticated }) {
  const defaults = detectDefaultDeviceInfo();
  const isLocalTvApp =
    typeof window !== "undefined" &&
    (window.location?.protocol === "file:" ||
      Boolean(window.tizen) ||
      Boolean(window.Capacitor));
  const [code, setCode] = useState("");
  const [deviceName, setDeviceName] = useState(defaults.name);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    revoked ? "Sesi perangkat ini telah dicabut oleh Admin. Silakan masukkan kode baru." : "",
  );
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => {
    try {
      return localStorage.getItem("aetherflix_server_url") || "";
    } catch {
      return "";
    }
  });
  const [serverSaved, setServerSaved] = useState(false);
  const hiddenInputRef = useRef(null);
  const firstDigitBtnRef = useRef(null);

  // On Smart TVs, immediately focus numpad button "1" so D-Pad navigation starts cleanly
  useEffect(() => {
    if (defaults.category === "tv" && firstDigitBtnRef.current) {
      setGamepadFocus(firstDigitBtnRef.current, { scroll: false });
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      // Skip when any input (including the hidden OTP input) is focused,
      // otherwise both keydown and input onChange fire and double each digit!
      if (document.activeElement?.tagName === "INPUT") {
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        setCode((prev) => (prev.length < 6 ? prev + e.key : prev));
        setError("");
      } else if (e.key === "Backspace") {
        setCode((prev) => prev.slice(0, -1));
      } else if (e.key === "Enter" && code.length === 6) {
        handleVerify(code);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [code, deviceName]);

  const handleDigit = (d) => {
    if (loading) return;
    setError("");
    setCode((prev) => {
      const next = prev.length < 6 ? prev + d : prev;
      if (next.length === 6) {
        setTimeout(() => handleVerify(next), 120);
      }
      return next;
    });
  };

  const handleVerify = async (overrideCode) => {
    const finalCode = (overrideCode ?? code).replace(/\D/g, "");
    if (finalCode.length !== 6) {
      setError("Masukkan 6 digit kode Google Authenticator.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const base = getServerBaseUrl();
      const res = await fetch(`${base}/api/auth/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: finalCode,
          deviceName: deviceName.trim() || defaults.name,
          platform: defaults.platform,
          category: defaults.category,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.token) {
        setError(data.error || `Gagal verifikasi (HTTP ${res.status})`);
        setCode("");
        return;
      }
      setDeviceToken(data.token, data.node);
      onAuthenticated?.(data.node);
    } catch {
      setError("Tidak dapat menghubungi server. Periksa koneksi atau URL Server.");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveServer = () => {
    const cleaned = serverUrl.trim().replace(/\/+$/, "");
    try {
      if (cleaned) localStorage.setItem("aetherflix_server_url", cleaned);
      else localStorage.removeItem("aetherflix_server_url");
    } catch {}
    window.dispatchEvent(new CustomEvent("aetherflix:server-url-changed"));
    setServerSaved(true);
    setTimeout(() => setServerSaved(false), 2000);
  };

  const digits = Array.from({ length: 6 }, (_, i) => code[i] || "");

  return (
    <div
      data-gamepad-scope="modal"
      data-gamepad-no-dismiss="true"
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 99999,
        background: "radial-gradient(circle at top, #1b1b26 0%, #09090d 70%)",
        color: "#f4f4f7",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        overflowY: "auto",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 440,
          background: "rgba(22, 22, 30, 0.94)",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 18,
          padding: "28px 26px",
          boxShadow: "0 24px 70px rgba(0,0,0,0.65)",
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 52,
            height: 52,
            borderRadius: 14,
            background: "rgba(229, 9, 20, 0.16)",
            border: "1px solid rgba(229, 9, 20, 0.4)",
            marginBottom: 14,
            fontSize: 24,
          }}
        >
          🔐
        </div>

        <h1 style={{ fontSize: 22, fontWeight: 700, margin: "0 0 6px" }}>
          AetherFlix Family Access
        </h1>
        <p style={{ fontSize: 13, color: "#9da0b0", margin: "0 0 20px", lineHeight: 1.5 }}>
          Masukkan 6 digit kode <b>Google Authenticator</b> dari HP Admin untuk mengaktifkan perangkat ini selama <b>180 hari</b>.
        </p>

        {/* Device Name */}
        <div style={{ textAlign: "left", marginBottom: 16 }}>
          <label style={{ display: "block", fontSize: 11, color: "#8c90a4", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Nama Perangkat (Muncul di Topology Admin)
          </label>
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            placeholder="Contoh: TV Ruang Tamu / Laptop Adik"
            maxLength={48}
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: "10px 12px",
              color: "#fff",
              fontSize: 14,
              outline: "none",
            }}
          />
        </div>

        {/* 6-Digit Display Boxes */}
        <div
          onClick={() => hiddenInputRef.current?.focus()}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(6, 1fr)",
            gap: 8,
            marginBottom: 14,
            cursor: "text",
          }}
        >
          {digits.map((d, idx) => (
            <div
              key={idx}
              style={{
                height: 52,
                borderRadius: 10,
                background: d ? "rgba(229, 9, 20, 0.14)" : "rgba(255,255,255,0.04)",
                border:
                  idx === code.length
                    ? "2px solid #e50914"
                    : d
                      ? "1px solid rgba(229, 9, 20, 0.55)"
                      : "1px solid rgba(255,255,255,0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                fontWeight: 700,
                fontFamily: "monospace",
                color: "#fff",
              }}
            >
              {d}
            </div>
          ))}
        </div>

        <input
          ref={hiddenInputRef}
          tabIndex={-1}
          data-gamepad-ignore="true"
          type="tel"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(val);
            setError("");
            if (val.length === 6) handleVerify(val);
          }}
          style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 1, height: 1 }}
        />

        {error && (
          <div
            style={{
              background: "rgba(239, 68, 68, 0.14)",
              border: "1px solid rgba(239, 68, 68, 0.45)",
              color: "#fca5a5",
              borderRadius: 9,
              padding: "9px 12px",
              fontSize: 12.5,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        {/* TV Remote / D-Pad Friendly Numpad */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 8,
            marginBottom: 14,
          }}
        >
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
            <button
              key={n}
              ref={n === "1" ? firstDigitBtnRef : undefined}
              type="button"
              disabled={loading}
              onClick={() => handleDigit(n)}
              style={{
                height: 44,
                borderRadius: 10,
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "#fff",
                fontSize: 18,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setCode("");
              setError("");
            }}
            style={{
              height: 44,
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              color: "#9da0b0",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Clear
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleDigit("0")}
            style={{
              height: 44,
              borderRadius: 10,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.1)",
              color: "#fff",
              fontSize: 18,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            0
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => setCode((prev) => prev.slice(0, -1))}
            style={{
              height: 44,
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              color: "#9da0b0",
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            ⌫
          </button>
        </div>

        <button
          type="button"
          disabled={loading || code.length !== 6}
          onClick={() => handleVerify()}
          style={{
            width: "100%",
            height: 44,
            borderRadius: 10,
            background: code.length === 6 ? "#e50914" : "rgba(229,9,20,0.35)",
            border: "none",
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            cursor: code.length === 6 && !loading ? "pointer" : "not-allowed",
            marginBottom: 14,
          }}
        >
          {loading ? "Memverifikasi..." : "Masuk & Aktifkan Perangkat"}
        </button>

        {/* Footer: Server URL config ONLY shown on native TV/file:// apps */}
        {isLocalTvApp && (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              paddingTop: 10,
              borderTop: "1px solid rgba(255,255,255,0.08)",
              fontSize: 12,
            }}
          >
            <button
              type="button"
              onClick={() => setShowServerCfg((v) => !v)}
              style={{
                background: "none",
                border: "none",
                color: "#8c90a4",
                cursor: "pointer",
                padding: "4px 0",
              }}
            >
              ⚙ Server URL (TV)
            </button>
          </div>
        )}

        {showServerCfg && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 10,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              textAlign: "left",
            }}
          >
            <div style={{ fontSize: 11, color: "#9da0b0", marginBottom: 6 }}>
              URL Backend Vercel (untuk Samsung Tizen TV):
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://aetherflix-eight.vercel.app"
                style={{
                  flex: 1,
                  background: "rgba(0,0,0,0.35)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 8,
                  padding: "7px 10px",
                  color: "#fff",
                  fontSize: 12,
                }}
              />
              <button
                type="button"
                onClick={handleSaveServer}
                style={{
                  background: "#2563eb",
                  border: "none",
                  borderRadius: 8,
                  padding: "0 12px",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {serverSaved ? "Tersimpan ✓" : "Simpan"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
