import { useState, useEffect, useRef, useCallback, memo, forwardRef } from "react";
import { useTranslation } from "react-i18next";
import { imgUrl, isAnimeContent } from "../utils/api";
import { isTvMode } from "../utils/tvMode";
import {
  PlayIcon,
  FilmIcon,
  TVIcon,
  WatchedIcon,
  RatingShieldIcon,
  RatingLockIcon,
  StarIcon,
} from "./Icons";

const MediaCard = memo(forwardRef(function MediaCard({
  item,
  onClick,
  progress,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  ageRating,
  restricted,
  variant,
  onPreview,
  overview,
  imdbRating,
  tvRowMode,
  shouldLoadImage = true,
  rankNumber = null,
}, ref) {
  const { t } = useTranslation();
  const title = item.title || item.name;
  const year = (item.release_date || item.first_air_date || "").slice(0, 4);
  const isTV = item.media_type === "tv";
  const isAnime = isAnimeContent(item);

  // Unreleased detection
  const rawDate = item.release_date || item.first_air_date;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isUnreleased = rawDate ? new Date(rawDate) > today : false;

  // Build watched key for TV cards from Continue Watching we get season/episode
  const watchedKey = isTV
    ? item.season != null && item.episode != null
      ? `tv_${item.id}_s${item.season}e${item.episode}`
      : `tv_${item.id}`
    : `movie_${item.id}`;

  const isWatched = !!watched?.[watchedKey];

  // Context menu state
  const [menu, setMenu] = useState(null); // { x, y }
  const menuRef = useRef(null);

  // For TV series cards without a specific episode, watched marking is disabled
  const canMarkWatched = !isTV || (item.season != null && item.episode != null);

  const openMenu = useCallback(
    (e) => {
      if (!canMarkWatched) return; // no context menu for whole series
      e.preventDefault();
      e.stopPropagation();
      setMenu({ x: e.clientX, y: e.clientY });
    },
    [canMarkWatched],
  );

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
    };
  }, [menu]);

  const handleMarkWatched = (e) => {
    e.stopPropagation();
    onMarkWatched?.(watchedKey);
    setMenu(null);
  };
  const handleMarkUnwatched = (e) => {
    e.stopPropagation();
    onMarkUnwatched?.(watchedKey);
    setMenu(null);
  };

  // ── Samsung Tizen 10-Foot TV Card (VRAM-safe w342, fixed geometry, zero flex gap) ──
  if (isTvMode && tvRowMode) {
    const tvPosterSrc = shouldLoadImage
      ? imgUrl(item.poster_path || item.backdrop_path, "w342")
      : null;
    const tvSub =
      isTV && item.season != null && item.episode != null
        ? `S${item.season} E${item.episode}`
        : `${year}${year ? " · " : ""}${isTV ? t("common.series") : t("common.movie")}`;

    return (
      <div
        ref={ref}
        className="tv-card"
        onClick={onClick}
        role="button"
        aria-label={`${title} (${isTV ? "Series" : "Movie"})`}
      >
        <div className="tv-card-poster">
          {tvPosterSrc ? (
            <img src={tvPosterSrc} alt={title} decoding="async" />
          ) : (
            <div className="tv-card-placeholder" />
          )}
          {rankNumber != null && (
            <span className="tv-card-rank">#{rankNumber}</span>
          )}
          {!isUnreleased && progress > 0 && !isWatched && (
            <div className="tv-card-progress">
              <div
                className="tv-card-progress-fill"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </div>
          )}
        </div>
        <div className="tv-card-info">
          <div className="tv-card-title">{title}</div>
          <div className="tv-card-meta">{tvSub}</div>
        </div>
      </div>
    );
  }

  // Standard Web / Mobile / Philips TV card (100% preserved)
  return (
    <>
      <div
        ref={ref}
        className={`card${variant === "landscape" ? " card--landscape" : ""}${isWatched ? " ep-watched" : ""}${isUnreleased ? " card--unreleased" : ""}`}
        onClick={onClick}
        onMouseEnter={onPreview && (() => onPreview(item))}
        onFocus={onPreview && (() => onPreview(item))}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick?.();
          }
        }}
        tabIndex={0}
        role="button"
        aria-label={`${title} (${isTV ? "Series" : "Movie"})`}
        onContextMenu={isUnreleased ? undefined : openMenu}
      >
        <div className="card-poster">
          {variant === "landscape" && item.backdrop_path ? (
            <img
              src={imgUrl(item.backdrop_path, isTvMode ? "w342" : "w500")}
              alt={title}
              loading="lazy"
              decoding="async"
            />
          ) : item.poster_path ? (
            <img
              src={imgUrl(item.poster_path, "w342")}
              alt={title}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="no-poster">
              {isTV ? <TVIcon /> : <FilmIcon />}
              <span style={{ fontSize: 10, color: "var(--text3)" }}>
                {t("mediaCard.noImage")}
              </span>
            </div>
          )}
          {ageRating && (
            <div
              className={`card-age-badge${restricted ? " card-age-badge--restricted" : ""}`}
            >
              {restricted ? (
                <RatingLockIcon size={9} />
              ) : (
                <RatingShieldIcon size={9} />
              )}
              {ageRating}
            </div>
          )}
          {imdbRating && (
            <div className="card-imdb-badge" title={t("mediaCard.imdbRating")}>
              <StarIcon size={9} />
              {Number(imdbRating).toFixed(1)}
            </div>
          )}

          <div className="card-overlay">
            {isUnreleased ? (
              <div className="card-unreleased-overlay">
                <span className="card-unreleased-label">{t("mediaCard.unreleased")}</span>
              </div>
            ) : (
              <div className="card-play">
                <PlayIcon />
              </div>
            )}
            {overview && <div className="card-overview">{overview}</div>}
          </div>
          {!isUnreleased && progress > 0 && !isWatched && (
            <div className="card-progress">
              <div
                className="card-progress-fill"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </div>
          )}
          {!isUnreleased && isWatched && (
            <div className="card-watched-badge">
              <WatchedIcon size={26} />
            </div>
          )}
        </div>
        <div className="card-info">
          <div className="card-title" title={title}>
            {title}
          </div>
          <div className="card-year">
            {isTV && item.season != null && item.episode != null
              ? `S${item.season}E${item.episode}${item.episodeName ? ` · ${item.episodeName}` : ""}`
              : `${year} · ${isTV ? t("common.series") : t("common.movie")}`}
          </div>
        </div>
        <span
          className={`card-badge${isUnreleased ? " card-badge--unreleased" : ""}${isAnime && !isUnreleased ? " card-badge--anime" : ""}`}
        >
          {isUnreleased
            ? t("mediaCard.badgeSoon")
            : isAnime
              ? t("mediaCard.badgeAnime")
              : isTV
                ? t("mediaCard.badgeTV")
                : t("mediaCard.badgeHD")}
        </span>
      </div>

      {menu && (
        <div
          ref={menuRef}
          className="context-menu"
          style={{ top: menu.y, left: menu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {isWatched ? (
            <button className="context-menu-item" onClick={handleMarkUnwatched}>
              {t("mediaCard.markUnwatched")}
            </button>
          ) : (
            <button className="context-menu-item" onClick={handleMarkWatched}>
              {t("mediaCard.markWatched")}
            </button>
          )}
        </div>
      )}
    </>
  );
}));
export default MediaCard;
