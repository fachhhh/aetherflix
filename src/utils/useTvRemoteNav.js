import { useEffect, useRef } from "react";
import {
  moveGamepadFocus,
  confirmGamepadFocus,
  dismissActiveOverlay,
  ensureInitialFocus,
} from "./gamepadSpatialNav";
import { isPlayerGamepadActive } from "./gamepadPlayerState";
import { isTvGridActive, invokeTopTvFocusBack } from "./useTvGridController";
import { isTvMode } from "./tvMode";

/**
 * Universal TV Remote & D-Pad Keyboard Navigation for AetherFlix.
 *
 * Supports:
 * - Android TV / Google TV / Fire TV remotes
 * - Samsung Tizen TV remotes (D-Pad, 10009 Return, colored keys)
 * - LG webOS remotes
 * - Keyboard arrow navigation on desktop browsers
 */
export function useTvRemoteNav({ onBack, onOpenSearch }) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const onOpenSearchRef = useRef(onOpenSearch);
  onOpenSearchRef.current = onOpenSearch;

  useEffect(() => {
    let lastNavTs = 0;

    function handleKeyDown(e) {
      // When the Imperative 2D Grid (HomePage TV mode) is active and no modal is open,
      // stand down completely so there is no double keydown listener or focus conflict.
      if (
        isTvMode &&
        isTvGridActive() &&
        !document.querySelector(
          '[data-gamepad-scope="modal"], .modal-overlay, .tv-exit-overlay',
        )
      ) {
        return;
      }

      // When a video is playing, allow media controls or let the player handle it
      if (isPlayerGamepadActive()) {
        if (
          e.key === "Escape" ||
          e.key === "Back" ||
          e.key === "BrowserBack" ||
          e.key === "XF86Back" ||
          e.keyCode === 10009 ||
          e.keyCode === 27
        ) {
          e.preventDefault();
          if (isTvMode && invokeTopTvFocusBack()) return;
          if (!dismissActiveOverlay()) {
            onBackRef.current?.();
          }
        }
        return;
      }

      // If user is currently typing in an input field, don't intercept typing
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      const isInput = activeTag === "input" || activeTag === "textarea";

      // Samsung Tizen return button keyCode = 10009
      // Android Back button keyCode = 4
      const isBackKey =
        e.key === "Escape" ||
        e.key === "Back" ||
        e.key === "BrowserBack" ||
        e.key === "XF86Back" ||
        e.keyCode === 10009 ||
        e.keyCode === 4 ||
        (isTvMode && !isInput && (e.key === "Backspace" || e.keyCode === 8));

      if (isBackKey) {
        e.preventDefault();
        if (isTvMode && invokeTopTvFocusBack()) return;
        if (!dismissActiveOverlay()) {
          onBackRef.current?.();
        }
        return;
      }

      // Normalize both e.key and legacy TV keyCode (Samsung Tizen / older Chromium)
      const k = e.key;
      const kc = e.keyCode;
      let dir = null;
      if (k === "ArrowUp" || k === "Up" || kc === 38) dir = "up";
      else if (k === "ArrowDown" || k === "Down" || kc === 40) dir = "down";
      else if (k === "ArrowLeft" || k === "Left" || kc === 37) dir = "left";
      else if (k === "ArrowRight" || k === "Right" || kc === 39) dir = "right";

      if (dir) {
        if (isInput && (dir === "left" || dir === "right" || activeTag === "textarea")) {
          return;
        }
        e.preventDefault();
        // Throttle rapid key-repeat on slow TV CPUs so focus doesn't lag behind
        const now = Date.now();
        if (e.repeat && now - lastNavTs < 85) return;
        lastNavTs = now;
        if (isInput) {
          try { document.activeElement.blur(); } catch {}
        }
        moveGamepadFocus(dir);
        return;
      }

      if (k === "Enter" || k === "Select" || kc === 13) {
        if (isInput) return;
        e.preventDefault();
        ensureInitialFocus();
        confirmGamepadFocus();
        return;
      }

      // TV Remote Color Buttons
      if (k === "ColorF0Red" || k === "F1" || kc === 403) {
        e.preventDefault();
        onOpenSearchRef.current?.();
      }
    }

    // Samsung Tizen hardware back button listener
    function handleTizenHwKey(e) {
      if (e.keyName === "back") {
        if (isTvMode && invokeTopTvFocusBack()) return;
        if (!dismissActiveOverlay()) {
          onBackRef.current?.();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("tizenhwkey", handleTizenHwKey);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("tizenhwkey", handleTizenHwKey);
    };
  }, []);
}