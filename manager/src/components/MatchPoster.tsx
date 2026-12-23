import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { computeCA } from "../game/player";
import type { Fixture, GameState, Team } from "../game/types";
import { duelColors } from "./clubColor";
import { Crest } from "./ui";

export const starterCA = (g: GameState, t: Team) => Math.round(t.starters.reduce((s, id) => s + computeCA(g.players[id]), 0) / Math.max(1, t.starters.length));

/** Last five results of any team, oldest first. */
export function FormDots({ g, teamId }: { g: GameState; teamId: string }) {
  const last = g.fixtures.filter((f) => f.result && (f.home === teamId || f.away === teamId)).sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
  if (!last.length) return <span className="sub">Belum main</span>;
  return (
    <span className="row" style={{ gap: 3 }}>
      {last.map((f) => {
        const won = f.result!.winner === teamId;
        return <span key={f.id} className={`fdot ${won ? "w" : "l"}`} title={`${won ? "Menang" : "Kalah"} ${f.result!.score.join("-")} · ${f.round}`}>{won ? "M" : "K"}</span>;
      })}
    </span>
  );
}

/** Head-to-head poster in both clubs' colours; `score` replaces the form line with the result.
 * `compact` is the one-row version for pages where the work sits below it. */
export function MatchPoster({ g, f, score, compact, children }: { g: GameState; f: Fixture; score?: [number, number]; compact?: boolean; children?: ReactNode }) {
  const teams = [g.teams[f.home], g.teams[f.away]];
  const colors = duelColors(teams[0], teams[1]);
  return (
    <div>
      <div className={`poster ${compact ? "compact" : ""}`}>
        {teams.map((t, i) => (
          <div key={t.id} className={`poster-side ${i ? "away" : "home-side"}`} style={{ background: colors[i].bg, color: colors[i].ink }}>
            <Link to={`/team/${t.id}`} className="who">
              <Crest team={t} size="lg" />
              <span><b>{t.name}</b><span className="sub">CA starter {starterCA(g, t)}</span></span>
            </Link>
            {score
              ? <div className={`big ${score[i] < score[1 - i] ? "lost" : ""}`}>{score[i]}</div>
              : compact ? <FormDots g={g} teamId={t.id} /> : <><div className="short" style={t.short.length > 4 ? { fontSize: "clamp(48px, 12cqw, 120px)" } : undefined}>{t.short}</div><FormDots g={g} teamId={t.id} /></>}
          </div>
        ))}
      </div>
      {children && <div className="poster-foot">{children}</div>}
    </div>
  );
}
