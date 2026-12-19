import { useTranslation } from "react-i18next";
import { StarIcon } from "./Icons";

const label = { fontSize: "0.75em", opacity: 0.7, marginLeft: 2 };

/** Rating chips from OMDb (Rotten Tomatoes, Metacritic) and TVmaze, for .detail-meta. */
export function ExtraRatingChips({ omdb, tvmaze }) {
  return (
    <>
      {omdb?.rottenTomatoes && (
        <span className="detail-rating" title="Rotten Tomatoes">
          {omdb.rottenTomatoes}
          <span style={label}>RT</span>
        </span>
      )}
      {omdb?.metacritic && (
        <span className="detail-rating" title="Metacritic">
          {omdb.metacritic}
          <span style={label}>MC</span>
        </span>
      )}
      {tvmaze?.rating && (
        <span className="detail-rating" title="TVmaze">
          <StarIcon /> {Number(tvmaze.rating).toFixed(1)}
          <span style={label}>TVmaze</span>
        </span>
      )}
    </>
  );
}

/** Network and next episode air time (in the viewer's local time) from TVmaze. */
export function TvmazeSchedule({ tvmaze }) {
  const { t, i18n } = useTranslation();
  if (!tvmaze?.network && !tvmaze?.next) return null;
  const parts = [];
  if (tvmaze.network) parts.push(tvmaze.network);
  if (tvmaze.next?.airstamp)
    parts.push(
      t("tv.nextEpisode", {
        season: tvmaze.next.season,
        episode: tvmaze.next.number,
        date: new Date(tvmaze.next.airstamp).toLocaleString(i18n.language, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
      }),
    );
  return (
    <div
      className="detail-schedule"
      style={{ fontSize: 13, color: "var(--text3)", marginBottom: 16 }}
    >
      {parts.join(" · ")}
    </div>
  );
}
