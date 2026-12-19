import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import MediaCard from "../components/MediaCard";
import MediaRow from "../components/MediaRow";
import {
  PlayIcon,
  StarIcon,
  InfoIcon,
  AetherFlixWordmark,
} from "../components/Icons";
import { imgUrl, tmdbFetch } from "../utils/api";
import { useRatings, getRatingForItem } from "../utils/useRatings";
import { isRestricted, getAgeLimitSetting } from "../utils/ageRating";
import { storage } from "../utils/storage";
import { loadHomeLayout, loadHomeViewMode } from "../utils/homeLayout";

/**
 * Extract up to `count` unique, recently watched items from the user's
 * history (within the last 30 days).  Returns newest-first and dedupes
 * by TMDB id + media_type so we don't fire duplicate API calls.
 */
function getRecentHistoryItems(history, count = 5) {
  if (!history || history.length === 0) return [];
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = history
    .filter((h) => h.watchedAt && h.watchedAt > thirtyDaysAgo)
    .sort((a, b) => b.watchedAt - a.watchedAt);

  const seen = new Set();
  const unique = [];
  for (const item of recent) {
    const key = `${item.media_type || "movie"}_${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= count) break;
  }
  return unique;
}

export default function HomePage({
  trending,
  trendingTV,
  loading,
  onSelect,
  progress,
  inProgress,
  offline,
  onRetry,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  history,
  apiKey,
}) {
  const { t } = useTranslation();
  const hero = trending[0];

  const [recommendedItems, setRecommendedItems] = useState([]);
  const [topRatedItems, setTopRatedItems] = useState([]);

  // Load layout config (order + visibility) once on mount
  const [layout] = useState(() => loadHomeLayout());
  const { order: rowOrder, visible: rowVisible } = layout;

  const [viewMode] = useState(() => loadHomeViewMode());
  const ageLimitConfigured = useMemo(() => Number(getAgeLimitSetting(storage)) > 0, []);

  const [genreNames, setGenreNames] = useState({});
  useEffect(() => {
    if (!apiKey || offline) return;
    tmdbFetch("/genre/movie/list", apiKey)
      .then((d) =>
        setGenreNames(
          Object.fromEntries((d.genres || []).map((g) => [g.id, g.name])),
        ),
      )
      .catch(() => {});
  }, [apiKey, offline]);
  const heroGenres = (hero?.genre_ids || [])
    .map((id) => genreNames[id])
    .filter(Boolean)
    .slice(0, 3);

  // Only fetch per-card age ratings on Home when an age limit is actually enabled
  // (avoids firing ~100 TMDB + Agregarr requests and 50x re-renders on Home boot).
  const allItems = useMemo(
    () =>
      ageLimitConfigured
        ? [
            ...inProgress,
            ...trending.map((i) => ({ ...i, media_type: "movie" })),
            ...trendingTV.map((i) => ({ ...i, media_type: "tv" })),
            ...recommendedItems,
            ...topRatedItems,
          ]
        : [],
    [ageLimitConfigured, inProgress, trending, trendingTV, recommendedItems, topRatedItems],
  );

  const { ratingsMap, ageLimitSetting } = useRatings(allItems);
  const imdbRatingFor = useCallback((item) => item?.vote_average || null, []);

  const getRating = useCallback(
    (item) => getRatingForItem(item, ratingsMap),
    [ratingsMap],
  );
  const itemRestricted = useCallback(
    (item) =>
      isRestricted(getRatingForItem(item, ratingsMap).minAge, ageLimitSetting),
    [ratingsMap, ageLimitSetting],
  );

  // Enrich ratingsMap with restricted flag for carousels
  const enrichedRatingsMap = useMemo(() => {
    const out = {};
    for (const [k, v] of Object.entries(ratingsMap)) {
      out[k] = { ...v, restricted: isRestricted(v.minAge, ageLimitSetting) };
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratingsMap, ageLimitSetting]);

  // Filter recommended items that exceed age limit setting
  const filteredRecommendedItems = useMemo(() => {
    return recommendedItems.filter((item) => !itemRestricted(item));
  }, [recommendedItems, itemRestricted]);

  // Fetch personalised recommendations from multiple recent history items
  useEffect(() => {
    if (!apiKey || offline || !history || history.length === 0) return;
    const sources = getRecentHistoryItems(history, 5);
    if (sources.length === 0) return;

    const controller = new AbortController();

    // Build a Set of already-watched TMDB ids for dedup
    const watchedIds = new Set(
      (history || []).map((h) => `${h.media_type || "movie"}_${h.id}`),
    );

    // For each source, try /recommendations first, fall back to /similar
    const fetches = sources.map((source) => {
      const type = source.media_type === "tv" ? "tv" : "movie";
      return tmdbFetch(`/${type}/${source.id}/recommendations`, apiKey, {
        signal: controller.signal,
      })
        .then((data) => {
          const results = (data.results || []).map((i) => ({
            ...i,
            media_type: type,
          }));
          if (results.length > 0) return results;
          // Fall back to /similar if /recommendations returned nothing
          return tmdbFetch(`/${type}/${source.id}/similar`, apiKey, {
            signal: controller.signal,
          }).then((d) =>
            (d.results || []).map((i) => ({ ...i, media_type: type })),
          );
        })
        .catch(() => []);
    });

    Promise.all(fetches)
      .then((arrays) => {
        // Interleave results from each source for variety
        const merged = [];
        const maxLen = Math.max(...arrays.map((a) => a.length));
        for (let i = 0; i < maxLen; i++) {
          for (const arr of arrays) {
            if (arr[i]) merged.push(arr[i]);
          }
        }

        // Deduplicate and filter out already-watched items
        const seen = new Set();
        const deduped = merged.filter((item) => {
          const key = `${item.media_type}_${item.id}`;
          if (seen.has(key) || watchedIds.has(key)) return false;
          seen.add(key);
          return true;
        });

        setRecommendedItems(deduped.slice(0, 20));
      })
      .catch((e) => {
        if (e.name !== "AbortError")
          console.warn("Recommendations fetch failed", e);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, offline, history?.length]);

  // Fetch top rated movies + TV, merge and shuffle
  useEffect(() => {
    if (!apiKey || offline) return;
    const controller = new AbortController();
    Promise.all([
      tmdbFetch("/movie/top_rated?page=1", apiKey, {
        signal: controller.signal,
      }),
      tmdbFetch("/tv/top_rated?page=1", apiKey, { signal: controller.signal }),
    ])
      .then(([moviesData, tvData]) => {
        const movies = (moviesData.results || [])
          .slice(0, 8)
          .map((i) => ({ ...i, media_type: "movie" }));
        const tv = (tvData.results || [])
          .slice(0, 8)
          .map((i) => ({ ...i, media_type: "tv" }));
        // Interleave movies and TV for variety
        const merged = [];
        const max = Math.max(movies.length, tv.length);
        for (let i = 0; i < max; i++) {
          if (movies[i]) merged.push(movies[i]);
          if (tv[i]) merged.push(tv[i]);
        }
        setTopRatedItems(merged);
      })
      .catch((e) => {
        if (e.name !== "AbortError") console.warn("Top rated fetch failed", e);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, offline]);

  // Stable pre-built item arrays for carousels, capped at 10
  const trendingMovieItems = useMemo(
    () => trending.slice(0, 10).map((i) => ({ ...i, media_type: "movie" })),
    [trending],
  );
  const trendingTVItems = useMemo(
    () => trendingTV.slice(0, 10).map((i) => ({ ...i, media_type: "tv" })),
    [trendingTV],
  );

  const progressFor = (item) =>
    progress[
      item.media_type === "movie"
        ? `movie_${item.id}`
        : `tv_${item.id}_s${item.season}e${item.episode}`
    ] || 0;

  const rowProps = {
    imdbRatingFor,
    onSelect,
    ratingsMap: enrichedRatingsMap,
    watched,
    onMarkWatched,
    onMarkUnwatched,
  };

  return (
    <>
      <div className="home-panel fade-in">
        {/* ── Offline ── */}
        {offline && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "60vh",
              gap: 16,
              color: "var(--text2)",
            }}
          >
            <div style={{ fontSize: 48 }}>📡</div>
            <div
              style={{ fontSize: 20, fontWeight: 600, color: "var(--text)" }}
            >
              {t("home.offline.title")}
            </div>
            <div style={{ fontSize: 14, color: "var(--text3)" }}>
              {t("home.offline.text")}
            </div>
            <button
              className="btn btn-primary"
              style={{ marginTop: 8 }}
              onClick={onRetry}
            >
              {t("home.offline.retry")}
            </button>
          </div>
        )}

        {!offline && loading && (
          <div className="loader">
            <div className="spinner" />
          </div>
        )}

        {/* ── Hero (always first) ── */}
        {!loading && hero && (
          <section className="hero-card">
            <img
              className="hero-card-bg"
              src={imgUrl(hero.backdrop_path, "w1280")}
              decoding="async"
              fetchPriority="high"
              alt=""
            />
            <div className="hero-card-shade" />
            <div className="hero-card-brand">
              <AetherFlixWordmark />
            </div>
            <div className="hero-card-body">
              <h1 className="hero-card-title">{hero.title || hero.name}</h1>
              <div className="hero-meta">
                {hero.vote_average > 0 && (
                  <span className="hero-rating">
                    <StarIcon /> {hero.vote_average.toFixed(1)}
                  </span>
                )}
                <span>{hero.release_date?.slice(0, 4)}</span>
                {heroGenres.length > 0 && <span>{heroGenres.join(" · ")}</span>}
                <span>{t("home.heroRank")}</span>
              </div>
              <p className="hero-card-overview">{hero.overview}</p>
              <div className="hero-actions">
                <button
                  className="btn btn-primary"
                  onClick={() => onSelect(hero)}
                >
                  <PlayIcon /> {t("home.watchNow")}
                </button>
                <button
                  className="btn btn-glass"
                  onClick={() => onSelect(hero)}
                >
                  <InfoIcon /> {t("home.moreInfo")}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ── Rows in user-configured order ── */}
        {rowOrder.map((id) => {
          if (!rowVisible[id]) return null;

          if (id === "continue") {
            if (inProgress.length === 0) return null;
            if (viewMode !== "list")
              return (
                <MediaRow
                  key="continue"
                  title={t("home.rows.continue")}
                  items={inProgress}
                  progressFor={progressFor}
                  {...rowProps}
                />
              );
            return (
              <div key="continue" className="section">
                <div className="section-title">{t("home.rows.continue")}</div>
                <div className="cards-grid">
                  {inProgress.map((item) => {
                    const r = getRating(item);
                    const restr = itemRestricted(item);
                    return (
                      <MediaCard
                        key={`${item.media_type}_${item.id}`}
                        item={item}
                        onClick={() => onSelect(item)}
                        progress={progressFor(item)}
                        watched={watched}
                        onMarkWatched={onMarkWatched}
                        onMarkUnwatched={onMarkUnwatched}
                        ageRating={r.cert}
                        imdbRating={imdbRatingFor(item)}
                        restricted={restr}
                      />
                    );
                  })}
                </div>
              </div>
            );
          }

          // Render a section as a flat cards-grid (list view)
          const renderList = (key, title, titleHighlight, items) => {
            if (!items || items.length === 0) return null;
            return (
              <div key={key} className="section">
                <div className="section-title">
                  {titleHighlight ? (
                    <>
                      {title}&nbsp;
                      <span style={{ color: "var(--red)" }}>
                        {titleHighlight}
                      </span>
                    </>
                  ) : (
                    title
                  )}
                </div>
                <div className="cards-grid">
                  {items.map((item) => {
                    const type = item.media_type === "tv" ? "tv" : "movie";
                    const rk = `${type}_${item.id}`;
                    const rd = enrichedRatingsMap[rk] || {};
                    return (
                      <MediaCard
                        key={`${item.media_type}_${item.id}`}
                        item={item}
                        onClick={() => onSelect(item)}
                        progress={0}
                        watched={watched}
                        onMarkWatched={onMarkWatched}
                        onMarkUnwatched={onMarkUnwatched}
                        ageRating={rd.cert}
                        imdbRating={imdbRatingFor(item)}
                        restricted={rd.restricted}
                      />
                    );
                  })}
                </div>
              </div>
            );
          };

          if (id === "recommended") {
            if (filteredRecommendedItems.length === 0) return null;
            if (viewMode === "list")
              return renderList(
                "recommended",
                t("home.rows.recommended"),
                null,
                filteredRecommendedItems,
              );
            return (
              <MediaRow
                key="recommended"
                title={t("home.rows.recommended")}
                items={filteredRecommendedItems}
                {...rowProps}
              />
            );
          }

          if (id === "trendingMovies") {
            if (trendingMovieItems.length === 0) return null;
            if (viewMode === "list")
              return renderList(
                "trendingMovies",
                t("home.rows.trendingMovies"),
                null,
                trendingMovieItems,
              );
            return (
              <MediaRow
                key="trendingMovies"
                title={t("home.rows.top10Movies")}
                items={trendingMovieItems}
                ranked
                {...rowProps}
              />
            );
          }

          if (id === "trendingTV") {
            if (trendingTVItems.length === 0) return null;
            if (viewMode === "list")
              return renderList(
                "trendingTV",
                t("home.rows.trendingTV"),
                null,
                trendingTVItems,
              );
            return (
              <MediaRow
                key="trendingTV"
                title={t("home.rows.trendingTV")}
                items={trendingTVItems}
                {...rowProps}
              />
            );
          }

          if (id === "topRated") {
            if (topRatedItems.length === 0) return null;
            if (viewMode === "list")
              return renderList("topRated", t("home.rows.topRated"), null, topRatedItems);
            return (
              <MediaRow
                key="topRated"
                title={t("home.rows.topRated")}
                items={topRatedItems}
                {...rowProps}
              />
            );
          }

          return null;
        })}
      </div>
    </>
  );
}
