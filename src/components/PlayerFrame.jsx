import { forwardRef, useState, useEffect, useRef, useCallback } from "react";
import DOMPurify from "dompurify";
import { sanitizeIframeSrc } from "../utils/sanitizeUrl";
import { isTvMode } from "../utils/tvMode";
import { pushTvFocusLayer, popTvFocusLayer } from "../utils/useTvGridController";

const IFRAME_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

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
 * iframe with a Focus Guard + auto-hiding 10-foot control HUD so Return (10009)
 * can NEVER get trapped inside a third-party cross-origin iframe.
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

  const [hudVisible, setHudVisible] = useState(true);
  const [iframeInteractive, setIframeInteractive] = useState(false);
  const hudBtnRefs = useRef([]);
  const hudFocusIdxRef = useRef(0);
  const hideTimerRef = useRef(null);
  const hudVisibleRef = useRef(true);
  hudVisibleRef.current = hudVisible;
  const interactiveRef = useRef(false);
  interactiveRef.current = iframeInteractive;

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

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setHudVisible(false);
    }, 2800);
  }, []);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    setIframeInteractive(false);
    resetHideTimer();
    setTimeout(() => paintHudFocus(hudFocusIdxRef.current), 20);
  }, [resetHideTimer, paintHudFocus]);

  // Register Focus Stack back layer + TV Player key handler
  useEffect(() => {
    if (!useTvGuard) return;

    revealHud();

    pushTvFocusLayer("tv-player-overlay", () => {
      if (interactiveRef.current) {
        revealHud();
        return;
      }
      if (!hudVisibleRef.current) {
        revealHud();
        return;
      }
      tvControls?.onClose?.();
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
        if (interactiveRef.current || !hudVisibleRef.current) {
          revealHud();
        } else {
          tvControls?.onClose?.();
        }
        return;
      }

      // If user explicitly unlocked iframe interaction, let non-Back keys reach the player
      if (interactiveRef.current) return;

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
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [useTvGuard, tvControls, revealHud, resetHideTimer, paintHudFocus]);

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
      ref={ref}
      src={safeSrc}
      allow={IFRAME_ALLOW}
      allowFullScreen
      sandbox={sandbox}
      tabIndex={useTvGuard && !iframeInteractive ? -1 : undefined}
      style={style}
      onLoad={onLoad}
      {...iframeProps}
    />
  );

  if (!useTvGuard) return iframeEl;

  return (
    <>
      {iframeEl}
      {/* Focus Guard prevents third-party iframe from permanently hijacking TV remote */}
      {!iframeInteractive && (
        <div
          className="tv-player-guard"
          onClick={revealHud}
          aria-hidden="true"
        />
      )}

      {/* Lightweight auto-hiding 10-foot TV control bar */}
      <div
        className={`tv-player-hud${hudVisible ? "" : " tv-player-hud--hidden"}`}
      >
        <div className="tv-player-hud-left">
          <button
            ref={(el) => { hudBtnRefs.current[0] = el; }}
            type="button"
            className="tv-player-btn tv-player-btn--primary"
            onClick={() => tvControls?.onClose?.()}
          >
            ← Kembali
          </button>
          <span className="tv-player-hud-title">{tvControls?.title || ""}</span>
        </div>

        <div className="tv-player-hud-right">
          {tvControls?.onCycleSource && (
            <button
              ref={(el) => { hudBtnRefs.current[1] = el; }}
              type="button"
              className="tv-player-btn"
              onClick={() => {
                resetHideTimer();
                tvControls.onCycleSource();
              }}
            >
              Server: {tvControls.sourceLabel || "Vidrift"}
            </button>
          )}
          {tvControls?.onToggleSubtitle && (
            <button
              ref={(el) => { hudBtnRefs.current[2] = el; }}
              type="button"
              className="tv-player-btn"
              onClick={() => {
                resetHideTimer();
                tvControls.onToggleSubtitle();
              }}
            >
              Sub: {(tvControls.subtitleLang || "id").toUpperCase()}
            </button>
          )}
          <button
            ref={(el) => { hudBtnRefs.current[3] = el; }}
            type="button"
            className="tv-player-btn"
            onClick={() => {
              setIframeInteractive(true);
              setHudVisible(false);
              if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
              try {
                if (ref && typeof ref === "object" && ref.current) {
                  ref.current.focus();
                }
              } catch {}
            }}
          >
            Kontrol Player
          </button>
        </div>
      </div>

      <div
        className={`tv-player-hint${hudVisible ? "" : " tv-player-hud--hidden"}`}
      >
        Tekan Return untuk {iframeInteractive ? "kembali ke menu TV" : "keluar player"}
      </div>
    </>
  );
});

export default PlayerFrame;
