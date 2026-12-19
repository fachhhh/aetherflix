import { useRef, memo } from "react";
import MediaCard from "./MediaCard";
import { ChevronLeftIcon, ChevronRightIcon } from "./Icons";
import { isTvMode } from "../utils/tvMode";

/**
 * Horizontal strip of cards.
 * - In Standard Web/Mobile/Philips mode: native scrollable snap strip.
 * - In Samsung Tizen TV mode: imperative translate3d track with VRAM row windowing.
 */
const MediaRow = memo(function MediaRow({
  title,
  items,
  onSelect,
  onPreview,
  ratingsMap,
  ranked,
  progressFor,
  imdbRatingFor,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  tvRowIndex,
  shouldLoadImages = true,
  registerRowTrack,
  registerCard,
}) {
  const strip = useRef(null);

  if (isTvMode && typeof tvRowIndex === "number") {
    return (
      <section className="tv-row">
        <h2 className="tv-row-title">{title}</h2>
        <div className="tv-row-clip">
          <div
            className="tv-row-track"
            ref={(el) => registerRowTrack && registerRowTrack(tvRowIndex, el)}
          >
            {items.map((item, colIdx) => {
              const type = item.media_type === "tv" ? "tv" : "movie";
              const key = `${type}_${item.id}_${colIdx}`;
              return (
                <MediaCard
                  key={key}
                  ref={(el) => registerCard && registerCard(tvRowIndex, colIdx, el)}
                  item={item}
                  tvRowMode
                  shouldLoadImage={shouldLoadImages}
                  rankNumber={ranked ? colIdx + 1 : null}
                  onClick={() => onSelect(item)}
                  progress={progressFor ? progressFor(item) : 0}
                  watched={watched}
                />
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  const page = (dir) =>
    strip.current?.scrollBy({
      left: dir * strip.current.clientWidth * 0.85,
      behavior: "smooth",
    });

  return (
    <section className="row">
      <div className="row-head">
        <h2 className="row-title">{title}</h2>
        <div className="row-nav">
          <button
            className="row-nav-btn"
            onClick={() => page(-1)}
            aria-label={`Scroll ${title} back`}
          >
            <ChevronLeftIcon size={18} />
          </button>
          <button
            className="row-nav-btn"
            onClick={() => page(1)}
            aria-label={`Scroll ${title} forward`}
          >
            <ChevronRightIcon size={18} />
          </button>
        </div>
      </div>
      <div
        className={`row-strip${ranked ? " row-strip--ranked" : ""}`}
        ref={strip}
      >
        {items.map((item, i) => {
          const type = item.media_type === "tv" ? "tv" : "movie";
          const rd = ratingsMap[`${type}_${item.id}`] || {};
          const key = `${type}_${item.id}`;
          const card = (
            <MediaCard
              key={key}
              item={item}
              variant={ranked ? undefined : "landscape"}
              onClick={() => onSelect(item)}
              onPreview={onPreview}
              progress={progressFor ? progressFor(item) : 0}
              watched={watched}
              onMarkWatched={onMarkWatched}
              onMarkUnwatched={onMarkUnwatched}
              ageRating={rd.cert}
              restricted={rd.restricted}
              imdbRating={imdbRatingFor?.(item)}
            />
          );
          return ranked ? (
            <div className="rank-item" key={key}>
              <span className="rank-num" aria-hidden="true">
                {i + 1}
              </span>
              {card}
            </div>
          ) : (
            card
          );
        })}
      </div>
    </section>
  );
});

export default MediaRow;
