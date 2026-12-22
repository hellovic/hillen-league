import { useT } from "../locale.jsx";
import { contextHash } from "../utils.js";
import { useState } from "react";
import { storySpotlights } from "../data.js";

export default function StoryPromo({ currentPlayerId, overview, ctx }) {
  const tr = useT();
  const [player] = useState(() => {
    const candidates = storySpotlights.filter(({ ids }) => !ids.includes(currentPlayerId));
    return candidates[Math.floor(Math.random() * candidates.length)];
  });

  const feature = player && (
    <a className="story-promo" href={`#/player-story/${player.ids[0]}`}>
      <span className="story-promo-badge">{tr("Story")}</span>
      <span className="story-promo-player">
        <strong title={player.name}>{player.name}</strong>
        <span className="story-promo-stats">· {tr("{points} PTS ({games} GP)", player)}</span>
      </span>
      <span className="story-promo-go">{tr("View story")} <span aria-hidden="true">›</span></span>
    </a>
  );
  if (!overview) return feature;
  return <div className="story-discovery">
    {feature}
    <a className="story-browse" href={contextHash("player-story", ctx)}>
      <strong>{tr("Browse player stories")}</strong>
      <span>{tr("Career stats and personal bests")}</span>
      <b aria-hidden="true">›</b>
    </a>
  </div>;
}
