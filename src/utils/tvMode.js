// ── Dual-Mode Detection: Samsung Tizen TV 10-Foot Mode vs Standard Web ───────
// Activates TV Mode ONLY when:
//   1. Running on Samsung Tizen TV (window.tizen or Tizen Smart TV User-Agent), OR
//   2. URL contains ?tv=1 (persisted in sessionStorage across route changes; ?tv=0 disables).
// Desktop browsers, phones, tablets, and Philips TVs stay in standard Web mode (isTvMode === false).

const TV_SESSION_KEY = "aetherflix_tv_mode";

export function detectTvMode() {
  if (typeof window === "undefined") return false;

  try {
    const params = new URLSearchParams(window.location.search || "");
    const param = params.get("tv");
    if (param === "1") {
      sessionStorage.setItem(TV_SESSION_KEY, "1");
      return true;
    }
    if (param === "0") {
      sessionStorage.removeItem(TV_SESSION_KEY);
      return false;
    }
    if (sessionStorage.getItem(TV_SESSION_KEY) === "1") {
      return true;
    }
  } catch {}

  if (window.tizen) return true;

  // Hosted HTTPS fallback on Samsung Tizen TVs where window.tizen may not be injected
  try {
    const ua = navigator.userAgent || "";
    if (/Tizen/i.test(ua) && /SMART-TV|SmartTV|TV/i.test(ua)) {
      return true;
    }
  } catch {}

  return false;
}

export const isTvMode = detectTvMode();

export function getIsTvMode() {
  return isTvMode;
}
