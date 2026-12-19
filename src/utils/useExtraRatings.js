import { useState, useEffect } from "react";
import { fetchImdbId } from "./api";
import { storage, STORAGE_KEYS } from "./storage";

const CACHE_KEY = "extraRatingsCache";
const CACHE_TTL = 1000 * 60 * 60 * 24; // 1 day: keeps OMDb under its 1,000/day free limit

function cached(id, load) {
  const cache = storage.get(CACHE_KEY) || {};
  const hit = cache[id];
  if (hit && Date.now() - hit.ts < CACHE_TTL) return Promise.resolve(hit.data);
  return load().then((data) => {
    const fresh = storage.get(CACHE_KEY) || {};
    for (const k of Object.keys(fresh))
      if (Date.now() - fresh[k].ts >= CACHE_TTL) delete fresh[k];
    fresh[id] = { data, ts: Date.now() };
    storage.set(CACHE_KEY, fresh);
    return data;
  });
}

// OMDb (free key from omdbapi.com): IMDb, Rotten Tomatoes and Metacritic scores.
export function fetchOmdb(imdbId, key) {
  return cached(`omdb_${imdbId}`, async () => {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${imdbId}&apikey=${encodeURIComponent(key)}`,
    );
    const d = await res.json();
    if (d.Response !== "True") return null;
    const score = (src) => d.Ratings?.find((r) => r.Source === src)?.Value;
    const num = (v) => (v && v !== "N/A" ? v : null);
    return {
      imdb: num(d.imdbRating),
      rottenTomatoes: score("Rotten Tomatoes") || null,
      metacritic: num(d.Metascore),
    };
  });
}

// TVmaze (no key): rating, network and next episode for a show.
export function fetchTvmaze(imdbId) {
  return cached(`tvmaze_${imdbId}`, async () => {
    const res = await fetch(
      `https://api.tvmaze.com/lookup/shows?imdb=${imdbId}`,
    );
    if (!res.ok) return null;
    const { id } = await res.json();
    const show = await fetch(
      `https://api.tvmaze.com/shows/${id}?embed=nextepisode`,
    ).then((r) => r.json());
    const next = show._embedded?.nextepisode;
    return {
      rating: show.rating?.average || null,
      network: show.network?.name || show.webChannel?.name || null,
      next: next
        ? { season: next.season, number: next.number, airstamp: next.airstamp }
        : null,
    };
  });
}

/** OMDb + (for TV) TVmaze data for a TMDB title. Each part is null until loaded or if unavailable. */
export function useExtraRatings(type, tmdbId, apiKey) {
  const [omdb, setOmdb] = useState(null);
  const [tvmaze, setTvmaze] = useState(null);

  useEffect(() => {
    setOmdb(null);
    setTvmaze(null);
    if (!apiKey || !tmdbId) return;
    let mounted = true;
    const omdbKey = (storage.get(STORAGE_KEYS.OMDB_API_KEY) || "").trim();
    fetchImdbId(type, tmdbId, apiKey)
      .then((imdbId) => {
        if (omdbKey)
          fetchOmdb(imdbId, omdbKey)
            .then((d) => mounted && setOmdb(d))
            .catch(() => {});
        if (type === "tv")
          fetchTvmaze(imdbId)
            .then((d) => mounted && setTvmaze(d))
            .catch(() => {});
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [type, tmdbId, apiKey]);

  return { omdb, tvmaze };
}
