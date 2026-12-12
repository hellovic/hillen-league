import { useState } from "react";
import { useLocale } from "../locale.jsx";

const QUARTERS = [1, 2, 3, 4];

export default function GameVideo({ videos = {} }) {
  const { t } = useLocale();
  const [selected, setSelected] = useState(null);
  const [playing, setPlaying] = useState(false);
  const available = QUARTERS.filter((quarter) => /^[\w-]{11}$/.test(videos[quarter] || ""));
  const quarter = available.includes(selected) ? selected : available[0];

  if (!quarter) {
    return <p className="game-video-empty">{t("Game video isn’t available yet.")}</p>;
  }

  const id = videos[quarter];
  const playLabel = t("Play Q{quarter}", { quarter });
  const missing = QUARTERS.filter((q) => !available.includes(q)).map((q) => `Q${q}`);
  return (
    <details className="card game-video" onToggle={(event) => {
      if (!event.currentTarget.open) setPlaying(false);
    }}>
      <summary><span aria-hidden="true">▷</span> {t("Game video")}</summary>
      <div className="game-video-quarters" role="group" aria-label={t("Video quarter")}>
        {QUARTERS.map((q) => (
          <button key={q} type="button" disabled={!available.includes(q)}
            aria-pressed={q === quarter} onClick={() => { setSelected(q); setPlaying(false); }}>
            Q{q}
          </button>
        ))}
      </div>
      <div className="game-video-frame">
        {playing ? (
          <iframe title={t("Game video: Q{quarter}", { quarter })}
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
            allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
        ) : (
          <button type="button" className="game-video-play" onClick={() => setPlaying(true)}>
            <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} loading="lazy" alt="" />
            <span aria-hidden="true">▶</span><strong>{playLabel}</strong>
          </button>
        )}
      </div>
      {!!missing.length && <p className="muted game-video-note">
        {t("Video not yet available: {quarters}", { quarters: missing.join(", ") })}
      </p>}
    </details>
  );
}
