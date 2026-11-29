"""Small HTTP API that the manager game UI (manager/) calls to play a series with the
quick-mode engine. Run it next to the UI dev server:

    uvicorn antistrat.quick.service:app --port 8000

The UI sends both line-ups with attributes it has already adjusted for morale, map and agent
proficiency and chemistry; this module only plays the maps and returns a round log plus the
per-player box score for each map.
"""
from __future__ import annotations

import os
import random

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .match import MapResult, load_maps, play_map
from .model import ATTRS, Player, Team
from .params import Params
from .round_sim import ATK

app = FastAPI(title="VM26 quick engine", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("VM26_CORS", "http://localhost:5173").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class PlayerIn(BaseModel):
    id: str
    name: str
    attrs: dict[str, float] = Field(default_factory=dict)


class TeamIn(BaseModel):
    id: str
    name: str
    players: list[PlayerIn] = Field(min_length=5, max_length=5)


class SeriesIn(BaseModel):
    team_a: TeamIn
    team_b: TeamIn
    maps: list[str] = Field(min_length=1, max_length=5)
    best_of: int = Field(3, ge=1, le=5)
    seed: int | None = None
    # style edge from the manager's tactics: duel logit for each team while it attacks
    team_bias: tuple[float, float] = (0.0, 0.0)


def _team(t: TeamIn) -> Team:
    players = []
    for p in t.players:
        attrs = {k: min(20.0, max(1.0, float(p.attrs.get(k, 10.0)))) for k in ATTRS}
        players.append(Player(p.name, attrs))
    return Team(t.name, players)


def map_payload(res: MapResult, ids: tuple[list[str], list[str]]) -> dict:
    """Round log and box score for one map, with player indices mapped back to team order."""
    n_rounds = len(res.rounds)
    box = {pid: {"k": 0, "d": 0, "fk": 0, "fd": 0, "kast": 0, "clutch_won": 0} for side in ids for pid in side}
    rounds = []
    for r in res.rounds:
        rr = r.result
        team_of = {ATK: r.attacker, "def": 1 - r.attacker}
        kills: dict[str, int] = {}
        for (side, i), n in rr.kills.items():
            pid = ids[team_of[side]][i]
            kills[pid] = n
            box[pid]["k"] += n
        for (side, i), n in rr.deaths.items():
            box[ids[team_of[side]][i]]["d"] += n
        for side, surv in ((ATK, rr.survived_atk), ("def", rr.survived_def)):
            for i, alive in enumerate(surv):
                pid = ids[team_of[side]][i]
                if alive or kills.get(pid, 0) > 0:
                    box[pid]["kast"] += 1
        fb_team = team_of[rr.first_blood] if rr.first_blood else None
        if rr.first_blood and rr.first_duel:
            killer, victim = rr.first_duel
            other = "def" if rr.first_blood == ATK else ATK
            box[ids[team_of[rr.first_blood]][killer]]["fk"] += 1
            box[ids[team_of[other]][victim]]["fd"] += 1
        clutch = [{"team": team_of[s], "vs": x, "won": w} for s, x, w in rr.clutches]
        rounds.append({
            "no": r.no,
            "attacker": r.attacker,
            "buys": list(r.buys),
            "winner": r.winner,
            "how": rr.how,
            "planted": rr.planted,
            "first_blood": fb_team,
            "clutches": clutch,
            "kills": kills,
            "feed": [[ids[team_of[sd]][k], ids[team_of["def" if sd == ATK else ATK]][v]] for sd, k, v in rr.kill_log],
            "plant_after": rr.plant_after,
        })
    return {"score": list(res.score), "overtime": res.overtime, "rounds": rounds,
            "n_rounds": n_rounds, "box": box}


def play_series(body: SeriesIn) -> dict:
    rng = random.Random(body.seed)
    p = Params()
    teams = (_team(body.team_a), _team(body.team_b))
    ids = ([x.id for x in body.team_a.players], [x.id for x in body.team_b.players])
    need = body.best_of // 2 + 1
    wins = [0, 0]
    maps_out = []
    known = load_maps()
    for m in body.maps:
        if max(wins) >= need:
            break
        res = play_map(teams[0], teams[1], m if m in known else None, p, rng,
                       a_attacks_first=rng.random() < 0.5,
                       team_bias=tuple(max(-0.3, min(0.3, x)) for x in body.team_bias))
        wins[res.winner] += 1
        out = map_payload(res, ids)
        out["map"] = m
        maps_out.append(out)
    return {"engine": "python-quick", "maps": maps_out, "score": wins,
            "winner": 0 if wins[0] > wins[1] else 1}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "engine": "python-quick", "maps": sorted(load_maps())}


@app.post("/api/quick/series")
def series(body: SeriesIn) -> dict:
    return play_series(body)
