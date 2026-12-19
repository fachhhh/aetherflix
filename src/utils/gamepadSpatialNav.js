// Generic spatial navigation over whatever's currently in the DOM. Works
// without touching individual pages/components. It just looks at real
// interactive elements (cards, buttons, links, inputs) and moves a virtual
// "gamepad focus" between them based on on-screen geometry.
//
// Add `data-gamepad-ignore` to any container to exclude it (and everything
// inside it) from navigation. Add `data-gamepad-close` to a modal's
// close/cancel button so the B button can find it reliably.

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  '[role="button"]:not([aria-disabled="true"])',
  ".card",
  ".episode-card",
  ".season-btn",
  ".sidebar-btn",
  '[tabindex]:not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
].join(",");

const FOCUS_CLASS = "gamepad-focused";

let currentEl = null;

// Fast visibility + bounding rect check in ONE pass (avoids calling getComputedStyle 100x per D-Pad press)
function measureVisible(el) {
  if (!el || !(el instanceof HTMLElement)) return null;
  if (el.hasAttribute("data-gamepad-ignore") || el.closest("[data-gamepad-ignore]")) return null;
  if (el.offsetWidth === 0 && el.offsetHeight === 0) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  // Allow a little overscroll so off-screen-but-scrollable items still count.
  if (rect.bottom <= -80 || rect.top >= window.innerHeight + 80) return null;
  return rect;
}

function isModalRoot(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.position !== "fixed") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return (
    rect.width >= window.innerWidth * 0.6 &&
    rect.height >= window.innerHeight * 0.6
  );
}

function getScopeRoot() {
  const overlays = document.querySelectorAll(
    '[class*="overlay"], [data-gamepad-scope="modal"], .tv-exit-overlay',
  );
  let topModal = null;
  for (let i = 0; i < overlays.length; i++) {
    if (isModalRoot(overlays[i])) topModal = overlays[i];
  }
  return topModal || document;
}

function getCandidatesWithRects() {
  const root = getScopeRoot();
  const semantic = root.querySelectorAll(FOCUSABLE_SELECTOR);
  const out = [];
  for (let i = 0; i < semantic.length; i++) {
    const el = semantic[i];
    const rect = measureVisible(el);
    if (rect) out.push({ el, rect });
  }
  return out;
}

function clearHighlight() {
  if (currentEl) currentEl.classList.remove(FOCUS_CLASS);
}

export function setGamepadFocus(el, { scroll = true } = {}) {
  if (currentEl === el && el && el.classList.contains(FOCUS_CLASS)) return;
  clearHighlight();
  currentEl = el || null;
  if (!currentEl) return;
  currentEl.classList.add(FOCUS_CLASS);
  try {
    currentEl.focus({ preventScroll: true });
  } catch {}
  if (scroll) {
    try {
      currentEl.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "auto",
      });
    } catch {
      currentEl.scrollIntoView(false);
    }
  }
}

export function getGamepadFocus() {
  return currentEl && document.contains(currentEl) ? currentEl : null;
}

export function clearGamepadFocus() {
  clearHighlight();
  currentEl = null;
}

export function confirmGamepadFocus() {
  const el = getGamepadFocus();
  if (!el) return false;
  el.click();
  return true;
}

// Best-effort dismiss for the B button while a modal is open. Returns false
// if there's nothing to dismiss, so the caller can fall back to page-back.
export function dismissActiveOverlay() {
  const root = getScopeRoot();
  if (root === document) return false;
  if (root.hasAttribute("data-gamepad-no-dismiss")) return false;
  const closeBtn = root.querySelector(
    '[data-gamepad-close], [aria-label="Close" i], .modal-close, .close-btn',
  );
  if (closeBtn instanceof HTMLElement) {
    closeBtn.click();
    return true;
  }
  if (root instanceof HTMLElement) {
    root.click();
    return true;
  }
  return false;
}

function pickInitial(candidates) {
  if (candidates.length === 0) return null;
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const { el, rect: r } = candidates[i];
    const score = Math.max(0, r.top) * 2 + Math.max(0, r.left);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

const DIR_VECTOR = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

export function moveGamepadFocus(direction) {
  const candidates = getCandidatesWithRects();
  if (candidates.length === 0) return;

  const from = getGamepadFocus();
  const fromEntry = from ? candidates.find((c) => c.el === from) : null;
  if (!fromEntry) {
    setGamepadFocus(pickInitial(candidates));
    return;
  }

  const fromRect = fromEntry.rect;
  const fromX = fromRect.left + fromRect.width * 0.5;
  const fromY = fromRect.top + fromRect.height * 0.5;
  const [dx, dy] = DIR_VECTOR[direction];

  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const { el, rect: r } = candidates[i];
    if (el === from) continue;
    const vx = r.left + r.width * 0.5 - fromX;
    const vy = r.top + r.height * 0.5 - fromY;
    const primary = vx * dx + vy * dy;
    if (primary <= 0) continue;
    const perpendicular = Math.abs(vx * dy - vy * dx);
    const score = primary + perpendicular * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) setGamepadFocus(best);
}

export function ensureInitialFocus() {
  if (getGamepadFocus()) return;
  setGamepadFocus(pickInitial(getCandidatesWithRects()));
}
