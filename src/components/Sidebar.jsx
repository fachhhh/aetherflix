import { useState, useRef, useEffect } from "react";
import { imgUrl } from "../utils/api";
import { useSeasonalEvent } from "../components/seasonalEvents.jsx";
import { isTvMode } from "../utils/tvMode";
import {
  AetherFlixLogo,
  HomeIcon,
  TagIcon,
  SearchIcon,
  HistoryIcon,
  FilmIcon,
  SettingsIcon,
  DownloadsQueueIcon,
  QuitIcon,
  BackIcon,
  HelpIcon,
} from "./Icons";

export default function Sidebar({
  page,
  onNavigate,
  onSearch,
  savedList,
  activeDownloads,
  onReorderSaved,
  onRemoveSaved,
  canGoBack,
  onBack,
  onShowShortcuts,
  tvSidebarActive,
  onTvExitSidebar,
  onTvRequestExit,
}) {
  const tvNavRefs = useRef([]);
  const tvFocusIdxRef = useRef(1); // Default to Home button

  // Imperative TV Sidebar vertical navigation (zero layout queries, zero re-renders)
  useEffect(() => {
    if (!isTvMode || !tvSidebarActive) {
      tvNavRefs.current.forEach((el) => el && el.classList.remove("tv-focused"));
      return;
    }

    const items = tvNavRefs.current.filter(Boolean);
    if (!items.length) return;

    const activeIdx = items.findIndex((el) => el.classList.contains("tv-selected"));
    tvFocusIdxRef.current = activeIdx >= 0 ? activeIdx : 0;

    const paintFocus = (idx) => {
      items.forEach((el, i) => {
        if (i === idx) el.classList.add("tv-focused");
        else el.classList.remove("tv-focused");
      });
    };
    paintFocus(tvFocusIdxRef.current);

    function onKeyDown(e) {
      const modalOpen = document.querySelector(
        '[data-gamepad-scope="modal"], .modal-overlay, .tv-exit-overlay',
      );
      if (modalOpen) return;

      const k = e.key;
      const kc = e.keyCode;

      if (k === "ArrowUp" || k === "Up" || kc === 38) {
        e.preventDefault();
        e.stopPropagation();
        tvFocusIdxRef.current = Math.max(0, tvFocusIdxRef.current - 1);
        paintFocus(tvFocusIdxRef.current);
      } else if (k === "ArrowDown" || k === "Down" || kc === 40) {
        e.preventDefault();
        e.stopPropagation();
        tvFocusIdxRef.current = Math.min(items.length - 1, tvFocusIdxRef.current + 1);
        paintFocus(tvFocusIdxRef.current);
      } else if (k === "ArrowRight" || k === "Right" || kc === 39) {
        e.preventDefault();
        e.stopPropagation();
        onTvExitSidebar?.();
      } else if (k === "Enter" || k === "Select" || kc === 13) {
        e.preventDefault();
        e.stopPropagation();
        const target = items[tvFocusIdxRef.current];
        if (target) target.click();
        onTvExitSidebar?.();
      } else if (
        k === "Escape" ||
        k === "Back" ||
        k === "BrowserBack" ||
        k === "XF86Back" ||
        k === "Backspace" ||
        kc === 10009 ||
        kc === 27 ||
        kc === 8
      ) {
        e.preventDefault();
        e.stopPropagation();
        onTvRequestExit?.();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      items.forEach((el) => el.classList.remove("tv-focused"));
    };
  }, [tvSidebarActive, onTvExitSidebar, onTvRequestExit]);
  const [dragOver, setDragOver] = useState(null);
  const dragItem = useRef(null);
  const dragNode = useRef(null);
  const seasonalEvent = useSeasonalEvent();

  const [tooltip, setTooltip] = useState(null); // { title, y }
  const [contextMenu, setContextMenu] = useState(null); // { item, x, y }

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
    };
  }, []);

  const handleContextMenu = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    setTooltip(null);
    setContextMenu({ item, x: e.clientX, y: e.clientY });
  };

  const handleDragStart = (e, index) => {
    dragItem.current = index;
    dragNode.current = e.currentTarget;
    setTimeout(() => {
      if (dragNode.current) dragNode.current.style.opacity = "0.4";
    }, 0);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = () => {
    if (dragNode.current) dragNode.current.style.opacity = "1";
    dragItem.current = null;
    dragNode.current = null;
    setDragOver(null);
  };

  const handleDragEnter = (e, index) => {
    if (dragItem.current === index) return;
    setDragOver(index);
  };

  const handleDrop = (e, dropIndex) => {
    e.preventDefault();
    const fromIndex = dragItem.current;
    if (fromIndex === null || fromIndex === dropIndex) return;

    const newList = [...savedList];
    const [moved] = newList.splice(fromIndex, 1);
    newList.splice(dropIndex, 0, moved);

    const newOrder = newList.map((item) => `${item.media_type}_${item.id}`);
    onReorderSaved(newOrder);
    setDragOver(null);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleMouseEnter = (e, title) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({ title, y: rect.top + rect.height / 2 });
  };

  const handleMouseLeave = () => {
    setTooltip(null);
  };

  return (
      <>
        {/* ── Desktop / Smart TV Navigation Rail ── */}
        <aside
          className={`sidebar desktop-only${isTvMode && tvSidebarActive ? " tv-sidebar-expanded" : ""}`}
        >
          <div
            className="sidebar-logo"
            onClick={() => onNavigate("home")}
            title="AetherFlix"
            style={{ position: "relative" }}
          >
            <AetherFlixLogo />
            {isTvMode && <span className="tv-sidebar-brand">AetherFlix</span>}
            {seasonalEvent && seasonalEvent.render()}
          </div>

            <nav className="sidebar-pill" aria-label="Main">
              {!isTvMode && canGoBack && (
                <SideBtn onClick={onBack} icon={<BackIcon />} label="Back (Ctrl+Z)" />
              )}

              <SideBtn
                btnRef={(el) => { tvNavRefs.current[0] = el; }}
                onClick={onSearch}
                icon={<SearchIcon />}
                label="Search  (⌘F)"
                tvLabel="Search"
              />
              <SideBtn
                btnRef={(el) => { tvNavRefs.current[1] = el; }}
                active={page === "home"}
                onClick={() => onNavigate("home")}
                icon={<HomeIcon />}
                label="Home"
                tvLabel="Home"
              />
              <SideBtn
                btnRef={(el) => { tvNavRefs.current[2] = el; }}
                active={page === "genres"}
                onClick={() => onNavigate("genres")}
                icon={<TagIcon />}
                label="Genres"
                tvLabel="Genres"
              />
              <SideBtn
                btnRef={(el) => { tvNavRefs.current[3] = el; }}
                active={page === "history"}
                onClick={() => onNavigate("history")}
                icon={<HistoryIcon />}
                label="Library & History"
                tvLabel="Library"
              />
              {!isTvMode && (
                <SideBtn
                  active={page === "downloads"}
                  onClick={() => onNavigate("downloads")}
                  icon={<DownloadsQueueIcon />}
                  label="Downloads"
                  badge={activeDownloads > 0 ? activeDownloads : null}
                />
              )}

              <div className="sidebar-sep" />

              <div className="sidebar-saved">
                {savedList.map((item, index) => {
                  const key = `${item.media_type}_${item.id}`;
                  const title = item.title || item.name;
                  return (
                    <div
                      key={key}
                      className={`saved-thumb${dragOver === index ? " drag-over" : ""}`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, index)}
                      onDragEnd={handleDragEnd}
                      onDragEnter={(e) => handleDragEnter(e, index)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, index)}
                      onClick={() =>
                        onNavigate(item.media_type === "tv" ? "tv" : "movie", item)
                      }
                      onContextMenu={(e) => handleContextMenu(e, item)}
                      onMouseEnter={(e) => handleMouseEnter(e, title)}
                      onMouseLeave={handleMouseLeave}
                      style={{ cursor: "grab", position: "relative" }}
                    >
                      {item.poster_path ? (
                        <img src={imgUrl(item.poster_path, "w200")} alt={title} />
                      ) : (
                        <div className="no-img">
                          <FilmIcon />
                        </div>
                      )}
                      {dragOver === index && (
                        <div
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            height: 3,
                            background: "var(--accent, #dd3324)",
                            borderRadius: 2,
                            pointerEvents: "none",
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

            <SideBtn
              btnRef={(el) => { tvNavRefs.current[4] = el; }}
              active={page === "settings"}
              onClick={() => onNavigate("settings")}
              icon={<SettingsIcon />}
              label="Settings"
              tvLabel="Settings"
            />
          </nav>

          {tooltip && (
            <div className="saved-thumb-tooltip" style={{ top: tooltip.y }}>
              {tooltip.title}
            </div>
          )}

              {contextMenu && (
                <div
                    className = "sidebar-context-menu"
                    style = {{
                      position: "fixed",
                        top: contextMenu.y,
              left: contextMenu.x,
              zIndex: 9999,
            }}
              onClick={(e) => e.stopPropagation()}
          >
              <div
                className="sidebar-context-menu-item"
                onClick={() => {
                  onRemoveSaved && onRemoveSaved(contextMenu.item);
                  setContextMenu(null);
                }}
              >
                Remove
              </div>
            </div>
          )}

          {!isTvMode && (
            <div className="sidebar-bottom">
              <SideBtn
                onClick={onShowShortcuts}
                icon={<HelpIcon />}
                label="Help & Shortcuts (?)"
              />
              {window.electron && !window.electron?._isWebPolyfill ? (
                <button
                  className="sidebar-btn"
                  onClick={() => window.electron?.quitApp?.()}
                  title="Quit App"
                  style={{ color: "#e53e3e" }}
                >
                  <QuitIcon />
                  <span className="tooltip">Quit App</span>
                </button>
              ) : (
                <button
                  className="sidebar-btn"
                  onClick={() => window.electron?.windowToggleMaximize?.()}
                  title="Fullscreen"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                  <span className="tooltip">Fullscreen</span>
                </button>
              )}
            </div>
          )}
        </aside>

            {/* ── Mobile Top Header (Phones) ── */ }
            < header className="mobile-header mobile-only">
          <div className="mobile-header-left">
            {canGoBack && (
              <button
                className="mobile-header-btn"
                onClick={onBack}
                aria-label="Back"
                title="Back"
              >
                <BackIcon />
              </button>
            )}
            <div
              className="mobile-header-brand"
              onClick={() => onNavigate("home")}
              role="button"
              tabIndex={0}
              title="AetherFlix Home"
            >
              <div className="mobile-logo-wrap">
                <AetherFlixLogo />
                {seasonalEvent && seasonalEvent.render()}
              </div>
              <span className="mobile-brand-title">AetherFlix</span>
            </div>
          </div>

          <div className="mobile-header-right">
            <button
              className="mobile-header-btn"
              onClick={onSearch}
              aria-label="Search"
              title="Search"
            >
              <SearchIcon />
            </button>
            <button
              className="mobile-header-btn"
              onClick={onShowShortcuts}
              aria-label="Help"
              title="Help & Shortcuts"
            >
              <HelpIcon />
            </button>
      </div>
    </header>

      {/* ── Mobile Bottom Navigation Bar (Phones) ── */ }
  <nav className="mobile-bottom-nav mobile-only" aria-label="Mobile Navigation">
    <button
      className={`mobile-nav-item ${page === "home" ? "active" : ""}`}
      onClick={() => onNavigate("home")}
      aria-label="Home"
      aria-current={page === "home" ? "page" : undefined}
    >
      <div className="mobile-nav-icon">
        <HomeIcon />
      </div>
      <span className="mobile-nav-label">Home</span>
    </button>

    <button
      className={`mobile-nav-item ${page === "genres" ? "active" : ""}`}
      onClick={() => onNavigate("genres")}
      aria-label="Genres"
      aria-current={page === "genres" ? "page" : undefined}
    >
      <div className="mobile-nav-icon">
        <TagIcon />
      </div>
      <span className="mobile-nav-label">Genres</span>
    </button>

    <button
      className="mobile-nav-item"
      onClick={onSearch}
      aria-label="Search"
    >
      <div className="mobile-nav-icon">
        <SearchIcon />
      </div>
      <span className="mobile-nav-label">Search</span>
    </button>

    <button
      className={`mobile-nav-item ${page === "history" ? "active" : ""}`}
      onClick={() => onNavigate("history")}
      aria-label="Library"
      aria-current={page === "history" ? "page" : undefined}
    >
      <div className="mobile-nav-icon">
        <HistoryIcon />
      </div>
      <span className="mobile-nav-label">Library</span>
    </button>

    <button
      className={`mobile-nav-item ${page === "downloads" ? "active" : ""}`}
      onClick={() => onNavigate("downloads")}
      aria-label="Downloads"
      aria-current={page === "downloads" ? "page" : undefined}
    >
      <div className="mobile-nav-icon">
        <DownloadsQueueIcon />
        {activeDownloads > 0 && (
          <span className="mobile-nav-badge">{activeDownloads}</span>
        )}
      </div>
      <span className="mobile-nav-label">Downloads</span>
    </button>

    <button
      className={`mobile-nav-item ${page === "settings" ? "active" : ""}`}
      onClick={() => onNavigate("settings")}
      aria-label="Settings"
      aria-current={page === "settings" ? "page" : undefined}
    >
      <div className="mobile-nav-icon">
        <SettingsIcon />
      </div>
      <span className="mobile-nav-label">Settings</span>
    </button>
  </nav>
    </>
  );
}

function SideBtn({ active, onClick, icon, label, tvLabel, badge, btnRef }) {
  return (
    <button
      ref={btnRef}
      className={`sidebar-btn ${active ? "active" : ""} ${isTvMode && active ? "tv-selected" : ""}`}
      onClick={onClick}
      style={{ position: "relative" }}
      aria-label={label}
      aria-current={active ? "page" : undefined}
    >
      <span className="sidebar-btn-icon">{icon}</span>
      {isTvMode && tvLabel && <span className="tv-sidebar-label">{tvLabel}</span>}
      {!isTvMode && <span className="tooltip">{label}</span>}
      {badge && (
        <span
          style={{
            position: "absolute",
            top: 4,
            right: 4,
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            background: "var(--red)",
            color: "white",
            fontSize: 10,
            fontWeight: 700,
            lineHeight: "16px",
            textAlign: "center",
            padding: "0 4px",
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
