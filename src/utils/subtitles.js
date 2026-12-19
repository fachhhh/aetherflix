// ── Shared subtitle helpers ───────────────────────────────────────────────────

export const SUBTITLE_LANGUAGES = [
  { code: "id", label: "Indonesian" },
  { code: "en", label: "English" },
  { code: "de", label: "German" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "nl", label: "Dutch" },
  { code: "pl", label: "Polish" },
  { code: "ru", label: "Russian" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh-CN", label: "Chinese" },
  { code: "ar", label: "Arabic" },
  { code: "tr", label: "Turkish" },
  { code: "sv", label: "Swedish" },
  { code: "da", label: "Danish" },
  { code: "cs", label: "Czech" },
  { code: "hu", label: "Hungarian" },
];

export const LANG_LABEL = Object.fromEntries(
  SUBTITLE_LANGUAGES.map((l) => [l.code, l.label]),
);

export const TV_SUBTITLE_OPTIONS = [
  { code: "id", label: "Indonesian (ID)" },
  { code: "en", label: "English (EN)" },
  { code: "off", label: "Matikan (Off)" },
];

/**
 * Normalize subtitle language code to lowercase ISO 639-1 expected by embeds
 * (e.g. "in", "ind", "in_id", "id-ID", "Indonesian" -> "id"; "en-US" -> "en").
 * Returns "off" for explicit disable values, or null if empty.
 */
export function normalizeSubtitleLang(lang) {
  if (lang == null) return null;
  const raw = String(lang).trim().toLowerCase();
  if (!raw) return null;
  if (raw === "off" || raw === "none" || raw === "disabled") return "off";

  const clean = raw.replace(/_/g, "-");
  if (
    clean === "id" ||
    clean === "in" ||
    clean === "ind" ||
    clean === "id-id" ||
    clean === "in-id" ||
    clean === "indonesian" ||
    clean === "indonesia" ||
    clean.startsWith("id-") ||
    clean.startsWith("in-")
  ) {
    return "id";
  }
  if (
    clean === "en" ||
    clean === "eng" ||
    clean === "english" ||
    clean.startsWith("en-")
  ) {
    return "en";
  }
  return clean;
}

/**
 * Strictly match a Vidrift subtitle track ({ value, label }) to a normalized
 * language target ("id" | "en" | "off"). Avoids loose substring matching so
 * e.g. Portuguese or Hindi tracks can never falsely match "id" or "en".
 */
export function matchVidriftSubtitleTrack(tracks, targetLang) {
  const target = normalizeSubtitleLang(targetLang);
  if (!target) return { value: null, label: null, matched: false };
  if (target === "off") return { value: "off", label: "Off", matched: true };
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return { value: null, label: null, matched: false };
  }

  const extractLangToken = (code) => {
    const c = String(code || "").trim().toLowerCase().replace(/_/g, "-");
    if (!c || c === "off") return "";
    // Strip known Vidrift provider prefixes: mb-id, bb-en, mp-id-0, etc.
    const parts = c.split("-").filter(Boolean);
    const knownPrefixes = ["mb", "bb", "mp", "wy", "sd", "os", "sub", "cc", "orion"];
    let token = parts[0] || "";
    if (knownPrefixes.includes(token) && parts.length > 1) {
      token = parts[1];
    }
    if (token === "in" || token === "ind") return "id";
    if (token === "eng") return "en";
    return token;
  };

  for (const track of tracks) {
    if (!track || !track.value || track.value === "off") continue;
    const token = extractLangToken(track.value);
    const label = String(track.label || "");

    if (target === "id") {
      if (token === "id" || /\bindonesi/i.test(label)) {
        return { value: track.value, label: label || "Indonesian", matched: true };
      }
    } else if (target === "en") {
      if (token === "en" || /\benglish\b/i.test(label)) {
        return { value: track.value, label: label || "English", matched: true };
      }
    } else if (token === target) {
      return { value: track.value, label: label || target.toUpperCase(), matched: true };
    }
  }

  return { value: null, label: null, matched: false };
}

/** Return the style props for a source badge (SubDL / Wyzie) */
export function sourceBadgeStyle(sub) {
  const isSubDL = sub.via_subdl;
  return {
    fontSize: 9,
    fontWeight: 700,
    padding: "1px 5px",
    borderRadius: 3,
    background: isSubDL ? "rgba(99,149,255,0.15)" : "rgba(180,130,255,0.15)",
    color: isSubDL ? "#6395ff" : "#b482ff",
    border: `1px solid ${isSubDL ? "rgba(99,149,255,0.3)" : "rgba(180,130,255,0.3)"}`,
    textTransform: "uppercase",
    flexShrink: 0,
  };
}

export function sourceBadgeLabel(sub) {
  if (sub.via_subdl) return "SubDL";
  return "Wyzie";
}
