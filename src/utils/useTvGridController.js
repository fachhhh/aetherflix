// ── Imperative 2D Grid Focus Engine & Focus Stack (Samsung Tizen 60fps) ──────
// Hard Constraints:
//   - ZERO getBoundingClientRect / getComputedStyle / scrollIntoView in keydown
//   - ZERO React re-render on horizontal col movement (useRef + direct DOM class/transform)
//   - Fixed pixel geometry constants (CARD_STEP_X, ROW_STEP_Y, VISIBLE_CARDS)

import { useEffect, useRef, useState, useCallback } from "react";

export const TV_CARD_STEP_X = 234; // 210px card width + 24px margin-right
export const TV_ROW_STEP_Y = 380; // Fixed row container height
export const TV_VISIBLE_CARDS = 6; // Cards visible across 1920px TV stage

// Shared lock so gamepadSpatialNav / useTvRemoteNav stand down while 2D Grid owns keys
let _tvGridActive = false;
export function setTvGridActive(active) {
  _tvGridActive = Boolean(active);
}
export function isTvGridActive() {
  return _tvGridActive;
}

// ── Global Focus Stack (for Return/10009 consistent back traversal) ──────────
// Order: Player Overlay -> Detail Page -> Home Grid -> Sidebar -> Exit Dialog
const _focusStack = [];

export function pushTvFocusLayer(id, onBack) {
  const idx = _focusStack.findIndex((l) => l.id === id);
  if (idx !== -1) _focusStack.splice(idx, 1);
  _focusStack.push({ id, onBack });
}

export function popTvFocusLayer(id) {
  const idx = _focusStack.findIndex((l) => l.id === id);
  if (idx !== -1) _focusStack.splice(idx, 1);
}

export function invokeTopTvFocusBack() {
  if (_focusStack.length === 0) return false;
  const top = _focusStack[_focusStack.length - 1];
  if (top && typeof top.onBack === "function") {
    top.onBack();
    return true;
  }
  return false;
}

export function useTvGridController({
  enabled,
  rows,
  onSelectItem,
  onFocusItem,
  onEnterSidebar,
  onRequestExit,
  sidebarActive,
  onExitSidebar,
  cardStepX = TV_CARD_STEP_X,
  rowStepY = TV_ROW_STEP_Y,
  visibleCards = TV_VISIBLE_CARDS,
}) {
  // Only vertical row index triggers React state (for Row Windowing: |rowIndex - activeRow| <= 2)
  const [activeRow, setActiveRow] = useState(0);

  // All focus coordinates & DOM handles live in refs (ZERO re-render on horizontal move!)
  const rowRef = useRef(0);
  const colRef = useRef(0);
  const rowMemoryRef = useRef([]);
  const rowsTrackRef = useRef(null);
  const rowTrackRefs = useRef([]);
  const cardRefs = useRef([]);
  const focusedElRef = useRef(null);
  const rowsDataRef = useRef(rows);
  rowsDataRef.current = rows;

  const callbacksRef = useRef({
    onSelectItem,
    onFocusItem,
    onEnterSidebar,
    onRequestExit,
    onExitSidebar,
  });
  callbacksRef.current = {
    onSelectItem,
    onFocusItem,
    onEnterSidebar,
    onRequestExit,
    onExitSidebar,
  };

  const sidebarActiveRef = useRef(sidebarActive);
  sidebarActiveRef.current = sidebarActive;

  const registerRowTrack = useCallback((rowIdx, el) => {
    rowTrackRefs.current[rowIdx] = el || null;
  }, []);

  const registerCard = useCallback((rowIdx, colIdx, el) => {
    if (!cardRefs.current[rowIdx]) cardRefs.current[rowIdx] = [];
    cardRefs.current[rowIdx][colIdx] = el || null;
  }, []);

  const applyFocusDom = useCallback(
    (r, c, notifyHero = true) => {
      if (focusedElRef.current) {
        focusedElRef.current.classList.remove("tv-focused");
        focusedElRef.current = null;
      }

      const list = rowsDataRef.current || [];
      if (!list.length) return;

      const safeRow = Math.max(0, Math.min(r, list.length - 1));
      const rowItems = list[safeRow]?.items || [];
      if (!rowItems.length) return;
      const safeCol = Math.max(0, Math.min(c, rowItems.length - 1));

      rowRef.current = safeRow;
      colRef.current = safeCol;
      rowMemoryRef.current[safeRow] = safeCol;

      // Vertical translate3d on rows viewport track
      if (rowsTrackRef.current) {
        const offsetY = safeRow * rowStepY;
        rowsTrackRef.current.style.transform = `translate3d(0, -${offsetY}px, 0)`;
      }

      // Horizontal translate3d on active row track (anchor focused card within visible window)
      const trackEl = rowTrackRefs.current[safeRow];
      if (trackEl) {
        const maxScrollCols = Math.max(0, rowItems.length - visibleCards);
        const scrollCol = Math.min(safeCol, maxScrollCols);
        const offsetX = scrollCol * cardStepX;
        trackEl.style.transform = `translate3d(-${offsetX}px, 0, 0)`;
      }

      // Highlight focused card imperatively
      if (!sidebarActiveRef.current) {
        const cardEl = cardRefs.current[safeRow]?.[safeCol] || null;
        if (cardEl) {
          cardEl.classList.add("tv-focused");
          focusedElRef.current = cardEl;
        }
      }

      if (notifyHero && callbacksRef.current.onFocusItem) {
        callbacksRef.current.onFocusItem(rowItems[safeCol], safeRow, safeCol);
      }
    },
    [cardStepX, rowStepY, visibleCards],
  );

  // Sync focus highlight when entering/leaving sidebar
  useEffect(() => {
    if (!enabled) return;
    if (sidebarActive) {
      if (focusedElRef.current) {
        focusedElRef.current.classList.remove("tv-focused");
        focusedElRef.current = null;
      }
    } else {
      applyFocusDom(rowRef.current, colRef.current, false);
    }
  }, [enabled, sidebarActive, applyFocusDom]);

  // Initial focus once rows arrive
  useEffect(() => {
    if (!enabled || !rows || rows.length === 0) return;
    const safeRow = Math.min(rowRef.current, rows.length - 1);
    const maxCol = Math.max(0, (rows[safeRow]?.items?.length || 1) - 1);
    const safeCol = Math.min(colRef.current, maxCol);
    if (!sidebarActiveRef.current) {
      applyFocusDom(safeRow, safeCol, true);
    }
  }, [enabled, rows.length, applyFocusDom]);

  // Register active 2D Grid ownership + keydown listener
  useEffect(() => {
    if (!enabled) {
      setTvGridActive(false);
      return;
    }

    setTvGridActive(true);
    let lastRepeatTs = 0;

    function handleKeyDown(e) {
      // Do not intercept if a modal (Search, Exit dialog, Auth, Admin) is open
      const modalOpen = document.querySelector(
        '[data-gamepad-scope="modal"], .modal-overlay, .tv-exit-overlay',
      );
      if (modalOpen) return;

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
        if (sidebarActiveRef.current) {
          callbacksRef.current.onRequestExit?.();
        } else {
          callbacksRef.current.onEnterSidebar?.();
        }
        return;
      }

      // If focus is currently on Sidebar, let ArrowRight return directly to the last grid card
      if (sidebarActiveRef.current) {
        if (k === "ArrowRight" || k === "Right" || kc === 39) {
          e.preventDefault();
          e.stopPropagation();
          callbacksRef.current.onExitSidebar?.();
        }
        return;
      }

      let dir = null;
      if (k === "ArrowLeft" || k === "Left" || kc === 37) dir = "left";
      else if (k === "ArrowRight" || k === "Right" || kc === 39) dir = "right";
      else if (k === "ArrowUp" || k === "Up" || kc === 38) dir = "up";
      else if (k === "ArrowDown" || k === "Down" || kc === 40) dir = "down";

      if (dir) {
        e.preventDefault();
        e.stopPropagation();
        const now = Date.now();
        if (e.repeat && now - lastRepeatTs < 75) return;
        lastRepeatTs = now;

        const list = rowsDataRef.current || [];
        if (!list.length) return;
        const curRow = rowRef.current;
        const curCol = colRef.current;
        const curLen = list[curRow]?.items?.length || 0;

        if (dir === "left") {
          if (curCol === 0) {
            callbacksRef.current.onEnterSidebar?.();
          } else {
            applyFocusDom(curRow, curCol - 1, true);
          }
          return;
        }

        if (dir === "right") {
          if (curCol < curLen - 1) {
            applyFocusDom(curRow, curCol + 1, true);
          }
          return;
        }

        if (dir === "up") {
          if (curRow > 0) {
            const nextRow = curRow - 1;
            const nextLen = list[nextRow]?.items?.length || 1;
            const memCol = rowMemoryRef.current[nextRow] ?? 0;
            const nextCol = Math.min(memCol, nextLen - 1);
            applyFocusDom(nextRow, nextCol, true);
            setActiveRow(nextRow);
          }
          return;
        }

        if (dir === "down") {
          if (curRow < list.length - 1) {
            const nextRow = curRow + 1;
            const nextLen = list[nextRow]?.items?.length || 1;
            const memCol = rowMemoryRef.current[nextRow] ?? 0;
            const nextCol = Math.min(memCol, nextLen - 1);
            applyFocusDom(nextRow, nextCol, true);
            setActiveRow(nextRow);
          }
          return;
        }
      }

      if (k === "Enter" || k === "Select" || kc === 13) {
        e.preventDefault();
        e.stopPropagation();
        const list = rowsDataRef.current || [];
        const item = list[rowRef.current]?.items?.[colRef.current];
        if (item) {
          callbacksRef.current.onSelectItem?.(item);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      setTvGridActive(false);
      window.removeEventListener("keydown", handleKeyDown, true);
      if (focusedElRef.current) {
        focusedElRef.current.classList.remove("tv-focused");
        focusedElRef.current = null;
      }
    };
  }, [enabled, applyFocusDom]);

  return {
    activeRow,
    rowsTrackRef,
    registerRowTrack,
    registerCard,
    focusCell: applyFocusDom,
  };
}
