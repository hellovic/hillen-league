import { useRef, useState } from "react";
import { useLocale } from "../locale.jsx";
import { calendarEvent } from "../calendar.js";
import { trackAction } from "../analytics.js";
import { hasResult, shareBase } from "../utils.js";

function draw(canvas, heading, title, subtitle, rows, footer) {
  const ctx = canvas.getContext("2d");
  const accent = "#ffa668";
  function text(value, x, y, size, width, color = "#fff") {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.fillText(value ?? "—", x, y, width);
  }
  ctx.fillStyle = "#151619";
  ctx.fillRect(0, 0, 960, 720);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 960, 12);
  text("HILLEN LEAGUE   /   " + heading, 54, 85, 30, 852, accent);
  text(title, 54, 188, 72, 852);
  text(subtitle, 54, 249, 34, 852, "#cdced4");
  const width = 864 / rows.length;
  rows.forEach(([label, value], i) => {
    const x = 54 + i * width;
    ctx.fillStyle = "#24262b";
    ctx.fillRect(x, 310, width - 12, 254);
    text(label, x + 22, 381, 34, width - 56);
    text(value, x + 22, 513, 98, width - 56, accent);
  });
  text(footer, 54, 658, 32, 852, "#cdced4");
}

function CardButton({ name, label, lines, kind, id }) {
  const tr = useLocale().t;
  const dialog = useRef(null);
  const canvas = useRef(null);
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);
  function preview() {
    setFailed(false);
    setFile(null);
    draw(canvas.current, ...lines);
    dialog.current.showModal();
    canvas.current.toBlob(blob => {
      if (blob) setFile(new File([blob], name + ".png", { type: "image/png" }));
      else setFailed(true);
    });
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    trackAction("card_downloaded", kind, id);
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }
  async function share() {
    try {
      trackAction("native_share_requested", kind, id);
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== "AbortError") setFailed(true);
    }
  }
  return <>
    <button className="csv-btn preview-card" onClick={preview}>{label}</button>
    <dialog className="share-card" ref={dialog} aria-label={label}>
      <div className="card-head">
        <strong>{label}</strong>
        <button className="csv-btn" onClick={() => dialog.current.close()}>{tr("Close")}</button>
      </div>
      <canvas width="960" height="720" ref={canvas} role="img" aria-label={lines.flat(2).join(" · ")} />
      <button className="csv-btn download-card" disabled={!file} onClick={download}>{tr("Download PNG")}</button>
      {file && navigator.share && navigator.canShare?.({ files: [file] }) &&
        <button className="csv-btn" onClick={share}>{tr("Share image")}</button>}
      <a className="csv-btn whatsapp-link" target="_blank" rel="noopener noreferrer"
        href={"https://wa.me/?text=" + encodeURIComponent(shareBase() + kind + "s/" + id + "/")}
        onClick={() => trackAction("whatsapp_clicked", kind, id)}>{tr("WhatsApp link")}</a>
      {failed && <p role="alert">{tr("Image sharing unavailable")}</p>}
    </dialog>
  </>;
}

export function GameActions({ game }) {
  const { t, group } = useLocale();
  const event = calendarEvent(game);
  if (!event && !hasResult(game)) return null;
  const label = t("Scorecard");
  return <div className="card-actions">
    {event && <a className="csv-btn" href={"data:text/calendar;charset=utf-8," + encodeURIComponent(event)}
      download={`hillen-${game.event_id}.ics`}>{t("Add to calendar")}</a>}
    {hasResult(game) && <CardButton kind="game" id={game.event_id} name={`hillen-game-${game.event_id}`} label={label}
      lines={[t("Season {season}", { season: game.season_id }), group(game.group_name),
        game.game_date + " · " + t(game.status === "forfeit" ? "Forfeit" : "Final"),
        [[game.home_name, game.home_score], [game.away_name, game.away_score]], game.venue || t("Venue TBC")]} />}
  </div>;
}

export function PlayerCard({ player, season, id }) {
  const { t } = useLocale();
  return <CardButton kind="player" id={id} name={`hillen-player-${id}-${season}`} label={t("Player card")}
    lines={[t("Season {season}", { season }), player.player_name, player.team_name,
      [["GP", player.gp], ["PTS", player.pts], ["REB", player.reb], ["AST", player.ast]], t("Season totals")]} />;
}
