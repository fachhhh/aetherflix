import { forwardRef, useState, useEffect, useRef, useCallback } from "react";
import DOMPurify from "dompurify";
import { sanitizeIframeSrc } from "../utils/sanitizeUrl";
import { isTvMode } from "../utils/tvMode";
import { pushTvFocusLayer, popTvFocusLayer } from "../utils/useTvGridController";
import {
  TV_SUBTITLE_OPTIONS,
  normalizeSubtitleLang,
  matchVidriftSubtitleTrack,
} from "../utils/subtitles";

const IFRAME_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

const VIDRIFT_ORIGIN = "https://embed.vidrift.net";

// The web build installs a window.electron polyfill, so check for the real bridge.
const isDesktop = () => !!window.electron && !window.electron._isWebPolyfill;

/**
 * Embedded player. On desktop it is a <webview> in its own session
 * (persist:player / persist:trailer), which is where index.js blocks ads and
 * popups, captures streams and applies site tweaks. An <iframe> would run in
 * the main window's session and get none of that. Web and TV builds have no
 * session control, so they use a plain <iframe>.
 *
 * In Samsung Tizen TV Mode (isTvMode && tvControls), wraps the sandboxed
 * iframe with a Focus Guard + auto-hiding 10-foot control HUD + D-Pad Server
 * & Subtitle picker panels so Return (10009) can NEVER get trapped inside a
 * third-party cross-origin iframe and nothing overlaps bottom-left player controls.
 */
const PlayerFrame = forwardRef(function PlayerFrame(
  {
    src,
    partition,
    useragent,
    sandbox,
    style,
    onLoad,
    tvControls,
    ...iframeProps
  },
  ref,
) {
  const safeSrc = DOMPurify.sanitize(sanitizeIframeSrc(src));
  const useTvGuard = Boolean(isTvMode && tvControls);

  const internalIframeRef = useRef(null);
  const setIframeRef = useCallback(
    (node) => {
      internalIframeRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref && typeof ref === "object") ref.current = node;
    },
    [ref],
  );

  const [hudVisible, setHudVisible] = useState(true);
  const [iframeInteractive, setIframeInteractive] = useState(false);
  const [openPicker, setOpenPicker] = useState(null); // null | "server" | "sub"
  const [interactiveToast, setInteractiveToast] = useState(false);
  const [vidriftSubState, setVidriftSubState] = useState({
    tracks: [],
    activeSub: null,
    paused: false,
    commandBlocked: false,
  });
  const vidriftPausedRef = useRef(false);
  vidriftPausedRef.current = Boolean(vidriftSubState.paused);

  const hudBtnRefs = useRef([]);
  const pickerItemRefs = useRef([]);
  const hudFocusIdxRef = useRef(0);
  const pickerFocusIdxRef = useRef(0);
  const hideTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const syncedSubKeyRef = useRef(null);

  const hudVisibleRef = useRef(true);
  hudVisibleRef.current = hudVisible;
  const interactiveRef = useRef(false);
  interactiveRef.current = iframeInteractive;
  const openPickerRef = useRef(null);
  openPickerRef.current = openPicker;
  const tvControlsRef = useRef(tvControls);
  tvControlsRef.current = tvControls;
  const safeSrcRef = useRef(safeSrc);
  safeSrcRef.current = safeSrc;

  const normalizedSubLang =
    normalizeSubtitleLang(tvControls?.subtitleLang) || "id";
  const currentSourceId = tvControls?.sourceId || "vidrift";
  const isVidrift = currentSourceId === "vidrift";

  const paintHudFocus = useCallback((idx) => {
    const btns = hudBtnRefs.current.filter(Boolean);
    btns.forEach((b, i) => {
      if (i === idx) {
        b.classList.add("tv-focused");
        try {
          b.focus({ preventScroll: true });
        } catch {}
      } else {
        b.classList.remove("tv-focused");
      }
    });
  }, []);

  const paintPickerFocus = useCallback((idx) => {
    const items = pickerItemRefs.current.filter(Boolean);
    items.forEach((el, i) => {
      if (i === idx) {
        el.classList.add("tv-focused");
        try {
          el.focus({ preventScroll: true });
        } catch {}
      } else {
        el.classList.remove("tv-focused");
      }
    });
  }, []);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const resetHideTimer = useCallback(() => {
    clearHideTimer();
    if (openPickerRef.current) return; // keep HUD visible while picker is open
    hideTimerRef.current = setTimeout(() => {
      if (!openPickerRef.current) {
        setHudVisible(false);
      }
    }, 3200);
  }, [clearHideTimer]);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    setIframeInteractive(false);
    setInteractiveToast(false);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    try {
      window.focus();
    } catch {}
    resetHideTimer();
    setTimeout(() => paintHudFocus(hudFocusIdxRef.current), 20);
  }, [resetHideTimer, paintHudFocus]);

  const closePicker = useCallback(() => {
    setOpenPicker(null);
    openPickerRef.current = null;
    pickerItemRefs.current = [];
    resetHideTimer();
    setTimeout(() => paintHudFocus(hudFocusIdxRef.current), 20);
  }, [resetHideTimer, paintHudFocus]);

  const openPickerPanel = useCallback(
    (which, initialIdx = 0) => {
      clearHideTimer();
      setHudVisible(true);
      setOpenPicker(which);
      openPickerRef.current = which;
      pickerFocusIdxRef.current = Math.max(0, initialIdx);
      setTimeout(() => paintPickerFocus(pickerFocusIdxRef.current), 30);
    },
    [clearHideTimer, paintPickerFocus],
  );

  // Post a message to Vidrift iframe safely
  const postToVidrift = useCallback((payload) => {
    try {
      const win = internalIframeRef.current?.contentWindow;
      if (win) win.postMessage(payload, VIDRIFT_ORIGIN);
    } catch {}
  }, []);

  // Reset Vidrift track cache whenever iframe src changes
  useEffect(() => {
    if (!useTvGuard) return;
    syncedSubKeyRef.current = null;
    setVidriftSubState({
      tracks: [],
      activeSub: null,
      paused: false,
      commandBlocked: false,
    });
  }, [useTvGuard, safeSrc]);

  // Listen for Vidrift state & command-error events to inspect/enforce real subtitle track
  useEffect(() => {
    if (!useTvGuard || !isVidrift) return;

    function onVidriftMessage(e) {
      if (e.origin !== VIDRIFT_ORIGIN) return;
      const d = e.data;
      if (!d || typeof d !== "object") return;

      if (d.type === "vidrift:state") {
        const tracks = Array.isArray(d.subtitles) ? d.subtitles : [];
        const activeSub = d.subtitle || null;
        setVidriftSubState((prev) => ({
          ...prev,
          tracks,
          activeSub,
          paused: Boolean(d.paused),
        }));

        const desired =
          normalizeSubtitleLang(tvControlsRef.current?.subtitleLang) || "id";
        const syncKey = `${safeSrcRef.current}::${desired}`;
        if (tracks.length > 0 && syncedSubKeyRef.current !== syncKey) {
          const match = matchVidriftSubtitleTrack(tracks, desired);
          syncedSubKeyRef.current = syncKey;
          if (match.matched && match.value && match.value !== activeSub) {
            postToVidrift({ type: "vidrift:set", subtitle: match.value });
          }
        }
      } else if (
        d.type === "vidrift:command-error" &&
        d.command === "set" &&
        d.reason === "click-required"
      ) {
        setVidriftSubState((prev) => ({ ...prev, commandBlocked: true }));
      }
    }

    window.addEventListener("message", onVidriftMessage);
    return () => window.removeEventListener("message", onVidriftMessage);
  }, [useTvGuard, isVidrift, postToVidrift]);

  const handleIframeLoad = useCallback(
    (e) => {
      onLoad?.(e);
      if (useTvGuard && isVidrift) {
        postToVidrift({ type: "vidrift:get-state" });
        setTimeout(() => postToVidrift({ type: "vidrift:get-state" }), 1200);
      }
    },
    [onLoad, useTvGuard, isVidrift, postToVidrift],
  );

  const handleSelectSubtitleOption = useCallback(
    (code) => {
      const normalized = normalizeSubtitleLang(code) || "id";
      if (isVidrift && vidriftSubState.tracks.length > 0) {
        const match = matchVidriftSubtitleTrack(
          vidriftSubState.tracks,
          normalized,
        );
        if (match.matched && match.value) {
          postToVidrift({ type: "vidrift:set", subtitle: match.value });
        }
      }
      tvControlsRef.current?.onSelectSubtitle?.(normalized);
      closePicker();
    },
    [isVidrift, vidriftSubState.tracks, postToVidrift, closePicker],
  );

  const handleSelectServerOption = useCallback(
    (sourceIdVal) => {
      tvControlsRef.current?.onSelectSource?.(sourceIdVal);
      closePicker();
    },
    [closePicker],
  );

  // Register Focus Stack back layer + TV Player key handler
  useEffect(() => {
    if (!useTvGuard) return;

    revealHud();

    pushTvFocusLayer("tv-player-overlay", () => {
      if (openPickerRef.current) {
        closePicker();
        return;
      }
      if (interactiveRef.current || !hudVisibleRef.current) {
        revealHud();
        return;
      }
      tvControlsRef.current?.onClose?.();
    });

    function onKeyDown(e) {
      const k = e.key;
      const kc = e.keyCode;
      const isBack =
        k === "Escape" ||
        k === "Back" ||
        k === "BrowserBack" ||
        k === "XF86Back" ||
        k === "Backspace" ||
        kc === 10009 ||
        kc === 27 ||
        kc === 8 ||
        kc === 4;

      if (isBack) {
        e.preventDefault();
        e.stopPropagation();
        if (openPickerRef.current) {
          closePicker();
        } else if (interactiveRef.current || !hudVisibleRef.current) {
          revealHud();
        } else {
          tvControlsRef.current?.onClose?.();
        }
        return;
      }

      // Picker list active -> ArrowUp / ArrowDown / Enter navigate picker exclusively
      if (openPickerRef.current) {
        const items = pickerItemRefs.current.filter(Boolean);
        if (k === "ArrowUp" || k === "Up" || kc === 38) {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            pickerFocusIdxRef.current = Math.max(
              0,
              pickerFocusIdxRef.current - 1,
            );
            paintPickerFocus(pickerFocusIdxRef.current);
          }
          return;
        }
        if (k === "ArrowDown" || k === "Down" || kc === 40) {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            pickerFocusIdxRef.current = Math.min(
              items.length - 1,
              pickerFocusIdxRef.current + 1,
            );
            paintPickerFocus(pickerFocusIdxRef.current);
          }
          return;
        }
        if (
          k === "ArrowLeft" ||
          k === "Left" ||
          kc === 37 ||
          k === "ArrowRight" ||
          k === "Right" ||
          kc === 39
        ) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (k === "Enter" || k === "Select" || kc === 13) {
          e.preventDefault();
          e.stopPropagation();
          const target = items[pickerFocusIdxRef.current];
          if (target) target.click();
          return;
        }
        return;
      }

      // In interactive Menu Video mode, keep Return/Escape safely captured in parent
      // and bridge D-Pad seek/play-pause to Vidrift via postMessage without trapping focus.
      if (interactiveRef.current) {
        if (k === "ArrowLeft" || k === "Left" || kc === 37) {
          e.preventDefault();
          e.stopPropagation();
          if (tvControlsRef.current?.sourceId === "vidrift") {
            postToVidrift({ type: "vidrift:skip", seconds: -10 });
          }
          return;
        }
        if (k === "ArrowRight" || k === "Right" || kc === 39) {
          e.preventDefault();
          e.stopPropagation();
          if (tvControlsRef.current?.sourceId === "vidrift") {
            postToVidrift({ type: "vidrift:skip", seconds: 10 });
          }
          return;
        }
        if (k === "ArrowUp" || k === "Up" || kc === 38) {
          e.preventDefault();
          e.stopPropagation();
          revealHud();
          return;
        }
        if (k === "Enter" || k === "Select" || k === " " || kc === 13) {
          e.preventDefault();
          e.stopPropagation();
          if (tvControlsRef.current?.sourceId === "vidrift") {
            postToVidrift({
              type: vidriftPausedRef.current ? "vidrift:play" : "vidrift:pause",
            });
          }
          return;
        }
        return;
      }

      const btns = hudBtnRefs.current.filter(Boolean);
      if (!btns.length) return;

      if (
        k === "ArrowLeft" ||
        k === "Left" ||
        kc === 37 ||
        k === "ArrowRight" ||
        k === "Right" ||
        kc === 39 ||
        k === "ArrowUp" ||
        k === "Up" ||
        kc === 38 ||
        k === "ArrowDown" ||
        k === "Down" ||
        kc === 40
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!hudVisibleRef.current) {
          revealHud();
          return;
        }
        resetHideTimer();
        if (k === "ArrowLeft" || k === "Left" || kc === 37) {
          hudFocusIdxRef.current = Math.max(0, hudFocusIdxRef.current - 1);
          paintHudFocus(hudFocusIdxRef.current);
        } else if (k === "ArrowRight" || k === "Right" || kc === 39) {
          hudFocusIdxRef.current = Math.min(
            btns.length - 1,
            hudFocusIdxRef.current + 1,
          );
          paintHudFocus(hudFocusIdxRef.current);
        }
        return;
      }

      if (k === "Enter" || k === "Select" || kc === 13) {
        e.preventDefault();
        e.stopPropagation();
        if (!hudVisibleRef.current) {
          revealHud();
          return;
        }
        resetHideTimer();
        const btn = btns[hudFocusIdxRef.current];
        if (btn) btn.click();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      popTvFocusLayer("tv-player-overlay");
      window.removeEventListener("keydown", onKeyDown, true);
      clearHideTimer();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [
    useTvGuard,
    revealHud,
    closePicker,
    resetHideTimer,
    clearHideTimer,
    paintHudFocus,
    paintPickerFocus,
    postToVidrift,
  ]);

  if (isDesktop()) {
    return (
      <webview
        ref={ref}
        src={safeSrc}
        partition={partition}
        useragent={useragent}
        allowpopups="false"
        sandbox={sandbox}
        style={style}
      />
    );
  }

  const iframeEl = (
    <iframe
      ref={setIframeRef}
      src={safeSrc}
      allow={IFRAME_ALLOW}
      allowFullScreen
      sandbox={sandbox}
      tabIndex={useTvGuard && !iframeInteractive ? -1 : undefined}
      style={style}
      onLoad={handleIframeLoad}
      {...iframeProps}
    />
  );

  if (!useTvGuard) return iframeEl;

  const sourcesList = Array.isArray(tvControls?.sources)
    ? tvControls.sources
    : [];
  const activeVidriftTrackLabel =
    vidriftSubState.activeSub && vidriftSubState.activeSub !== "off"
      ? vidriftSubState.tracks.find((t) => t.value === vidriftSubState.activeSub)
          ?.label || vidriftSubState.activeSub
      : vidriftSubState.activeSub === "off"
        ? "Off"
        : null;

  const subPickerNote = !tvControls?.supportsSubParam
    ? `Server ${tvControls?.sourceLabel || currentSourceId} tidak mendukung parameter subtitle di URL — pilih sub langsung di Menu Video (Resolusi/Audio).`
    : vidriftSubState.commandBlocked
      ? "Embed membatasi ganti sub otomatis sebelum video diklik — pilih sub di Menu Video (Resolusi/Audio) jika belum berubah."
      : activeVidriftTrackLabel
        ? `Track aktif di ${tvControls?.sourceLabel || "Vidrift"}: ${activeVidriftTrackLabel} • Pilih sub di Menu Video jika embed tidak otomatis ganti.`
        : "Pilih sub di Menu Video (Resolusi/Audio) jika embed tidak otomatis ganti atau bahasa belum tersedia di server.";

  const subButtonLabel =
    normalizedSubLang === "off" ? "OFF" : normalizedSubLang.toUpperCase();

  return (
    <>
      {iframeEl}

      {/* Focus Guard prevents third-party iframe from permanently hijacking TV remote */}
      {!iframeInteractive && (
        <div
          className="tv-player-guard"
          onClick={() => {
            if (openPicker) closePicker();
            else revealHud();
          }}
          aria-hidden="true"
        />
      )}

      {/* Brief 2.5s top toast when entering interactive iframe Menu Video mode */}
      {interactiveToast && (
        <div className="tv-player-toast" role="status">
          Gunakan panah untuk kontrol player • Tekan Return untuk kembali ke bar atas
        </div>
      )}

      {/* Unobtrusive top-right pointer escape hatch while in interactive iframe mode */}
      {iframeInteractive && (
        <button
          type="button"
          className="tv-player-exit-interactive"
          onClick={revealHud}
        >
          ← Bar Atas
        </button>
      )}

      {/* Lightweight auto-hiding 10-foot TV top control bar (zero bottom-left overlay) */}
      <div
        className={`tv-player-hud${hudVisible ? "" : " tv-player-hud--hidden"}`}
      >
        <div className="tv-player-hud-left">
          <button
            ref={(el) => {
              hudBtnRefs.current[0] = el;
            }}
            type="button"
            data-tv-hud-btn="back"
            className="tv-player-btn tv-player-btn--primary"
            onClick={() => tvControls?.onClose?.()}
          >
            ← Kembali
          </button>
          <span className="tv-player-hud-title">{tvControls?.title || ""}</span>
          <span className="tv-player-hud-hint">Return: Keluar</span>
        </div>

        <div className="tv-player-hud-right">
          {sourcesList.length > 0 && tvControls?.onSelectSource && (
            <button
              ref={(el) => {
                hudBtnRefs.current[1] = el;
              }}
              type="button"
              data-tv-hud-btn="server"
              className={`tv-player-btn${openPicker === "server" ? " tv-player-btn--open" : ""}`}
              onClick={() => {
                if (openPicker === "server") {
                  closePicker();
                } else {
                  const curIdx = Math.max(
                    0,
                    sourcesList.findIndex((s) => s.id === currentSourceId),
                  );
                  openPickerPanel("server", curIdx);
                }
              }}
            >
              Server: {tvControls.sourceLabel || "Vidrift"} ▾
            </button>
          )}

          {tvControls?.onSelectSubtitle && (
            <button
              ref={(el) => {
                hudBtnRefs.current[2] = el;
              }}
              type="button"
              data-tv-hud-btn="sub"
              className={`tv-player-btn${openPicker === "sub" ? " tv-player-btn--open" : ""}`}
              onClick={() => {
                if (openPicker === "sub") {
                  closePicker();
                } else {
                  const curIdx = Math.max(
                    0,
                    TV_SUBTITLE_OPTIONS.findIndex(
                      (o) => o.code === normalizedSubLang,
                    ),
                  );
                  openPickerPanel("sub", curIdx);
                }
              }}
            >
              Sub: {subButtonLabel} ▾
            </button>
          )}

          <button
            ref={(el) => {
              hudBtnRefs.current[3] = el;
            }}
            type="button"
            data-tv-hud-btn="video-menu"
            className="tv-player-btn"
            onClick={() => {
              setOpenPicker(null);
              openPickerRef.current = null;
              clearHideTimer();
              setIframeInteractive(true);
              setHudVisible(false);
              setInteractiveToast(true);
              if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
              toastTimerRef.current = setTimeout(() => {
                setInteractiveToast(false);
              }, 2500);
              try {
                window.focus();
              } catch {}
            }}
          >
            Menu Video (Resolusi/Audio)
          </button>
        </div>
      </div>

      {/* D-Pad Server Picker Panel */}
      {openPicker === "server" && sourcesList.length > 0 && (
        <div
          className="tv-player-picker"
          data-tv-picker="server"
          role="dialog"
          aria-label="Pilih Server"
        >
          <div className="tv-player-picker-title">
            Pilih Server (↑/↓ pilih • OK konfirmasi • Return batal)
          </div>
          <div className="tv-player-picker-list">
            {sourcesList.map((s, i) => {
              const active = s.id === currentSourceId;
              return (
                <button
                  key={s.id}
                  ref={(el) => {
                    pickerItemRefs.current[i] = el;
                  }}
                  type="button"
                  data-picker-value={s.id}
                  className={`tv-player-picker-item${active ? " tv-player-picker-item--active" : ""}`}
                  onClick={() => handleSelectServerOption(s.id)}
                >
                  <span className="tv-player-picker-item-name">
                    {active ? "✓ " : ""}
                    {s.label}
                  </span>
                  <span className="tv-player-picker-item-meta">
                    {s.supportsSubParam
                      ? "Auto Sub URL ✓"
                      : "Sub via Menu Video"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* D-Pad Subtitle Picker Panel */}
      {openPicker === "sub" && (
        <div
          className="tv-player-picker"
          data-tv-picker="sub"
          role="dialog"
          aria-label="Pilih Subtitle"
        >
          <div className="tv-player-picker-title">
            Pilih Subtitle (↑/↓ pilih • OK konfirmasi • Return batal)
          </div>
          <div className="tv-player-picker-list">
            {TV_SUBTITLE_OPTIONS.map((opt, i) => {
              const active = opt.code === normalizedSubLang;
              const vidriftMatch =
                isVidrift && vidriftSubState.tracks.length > 0
                  ? matchVidriftSubtitleTrack(vidriftSubState.tracks, opt.code)
                  : null;
              return (
                <button
                  key={opt.code}
                  ref={(el) => {
                    pickerItemRefs.current[i] = el;
                  }}
                  type="button"
                  data-picker-value={opt.code}
                  className={`tv-player-picker-item${active ? " tv-player-picker-item--active" : ""}`}
                  onClick={() => handleSelectSubtitleOption(opt.code)}
                >
                  <span className="tv-player-picker-item-name">
                    {active ? "✓ " : ""}
                    {opt.label}
                  </span>
                  {vidriftMatch && opt.code !== "off" && (
                    <span className="tv-player-picker-item-meta">
                      {vidriftMatch.matched ? "Tersedia" : "Cek Menu Video"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="tv-player-picker-note">{subPickerNote}</div>
        </div>
      )}
    </>
  );
});

export default PlayerFrame;
