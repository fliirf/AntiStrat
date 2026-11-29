"""Stats -> GDD player model (20 visible attributes 1-20, 8 hidden, CA/PA 1-200).

Method (meant to be re-fitted by the calibration step in the GDD):
1. Pool each player's tournament stats from vlr.gg (the same per-match numbers Riot shows on broadcast:
   rating, ACS, KAST, ADR, K/D, first kills/deaths, HS%, clutches), split by event level and season.
   Weight = ``LEVEL_WEIGHT`` (Champions 2.0 > Masters 1.6 > VCT league 1.0 > Challengers 0.35 >
   qualifiers 0.25) x ``SEASON_WEIGHT`` (2026 1.0, 2025 0.55, 2024 0.25); career is a capped minor sample.
2. Put every sample on the VCT-league scale: Challengers and qualifier numbers are lowered by the
   measured gap for players who played both (``level_offsets``), so a 1.25 in Challengers is not a 1.25
   in VCT; Masters/Champions numbers are never lowered.
3. Shrink every rate toward the mean of the player's tier and role, with a prior worth
   ``PRIOR_ROUNDS`` rounds, so a player with 300 rounds is not judged like one with 5,000.
4. Turn the shrunk stats into percentiles within the same tier and role, and map them onto the tier's
   band (``TIER_BAND``: tier 1 = 10.5..19, tier 2 = 6.5..15, top 2% +1). Rating and ACS are relative to
   the lobby, so cross-tier comparisons go through the band, not the raw numbers.
   Tier-1 players with under ``PROVEN_ROUNDS`` VCT rounds are pulled toward a lower-table level:
   a Challengers star who just signed is a prospect until VCT numbers back it up.
5. Achievements at Masters/Champions (placement with the player on the roster) (and top-4 regional league finishes)
   add up to +20 CA and lift Big Match.
6. CA blends the GDD role-weighted attribute mean with an impact score built from the stats casters use
   (rating, ACS, KAST, ADR, opening duels).
7. Attributes no public stat measures (Operator, Komunikasi, Leadership, physicals, most hidden ones) are
   estimates and listed in ``estimasi`` so the UI can show them as scouting ranges.

Everything is deterministic: same input -> same output (seeded by player id).
"""
from __future__ import annotations

import hashlib
import math
import random
from statistics import mean, median

from .reference import AGENT_CLASS

PRIOR_ROUNDS = 500
PRIOR_CLUTCHES = 40
# Attribute band per competitive tier (percentile 0..98% maps onto [lo, hi], top 2% gets +1).
# Percentiles are taken inside the tier because Rating/ACS are relative to the lobby: a 1.40 in an open
# qualifier is not a 1.40 in VCT. Tier 2 overlaps the lower half of tier 1, so the best Challengers
# players look like mid-table VCT pros.
TIER_BAND = {1: (10.5, 19.0), 2: (6.5, 15.0)}
TIER_FLOOR = {t: b[0] for t, b in TIER_BAND.items()}
# Sample weight = event level x season. Bigger stages count more: performance at Champions says more
# about a player than the same numbers in a regional league, and far more than Challengers or an open
# qualifier. Lower levels are also moved onto the VCT-league scale by ``level_offsets``.
LEVEL_WEIGHT = {"champions": 2.0, "masters": 1.6, "league": 1.0, "vcl": 0.35, "q": 0.25}
SEASON_WEIGHT = {2026: 1.0, 2025: 0.55, 2024: 0.25}
CAREER_WEIGHT = 0.15
CAREER_CAP_ROUNDS = 2500  # career counts as at most 2500 * 0.15 = 375 effective rounds
VCT_LEVELS = ("champions", "masters", "league")
INTL_LEVELS = ("champions", "masters")
# Achievements (club.player_prestige: Champions win this season = 1.0, Masters win = 0.6, older
# seasons decay) add up to PRESTIGE_MAX_CA to CA.
# Rating points per unit of a region's mean Masters/Champions placement factor above the average region.
REGION_RESULT_SCALE = 0.6
PRESTIGE_MAX_CA = 20.0
PRESTIGE_PER_POINT = 14.0  # a Champions title this season = +14 CA, a Masters title = +7.7
# Tier-1 players with little VCT play are pulled toward a lower-table percentile until proven.
PROVEN_ROUNDS = 1500
VCT_PROVEN_FOR_TIER1 = 1000  # VCT rounds (2024-2026) that rate a tier-2 player on the tier-1 scale
UNPROVEN_PCT = 0.35
UNPROVEN_PULL = 0.45
# Fallback gaps (VCT league minus other level, so negative for lower levels) if too few players played
# both, from the 2025-2026 snapshot. Adding the gap puts a sample on the VCT-league scale.
DEFAULT_OFFSET = {
    "vcl": {"rating": -0.14, "acs": -15.0, "kast": -4.0, "adr": -13.0, "kpr": -0.06, "dpr": 0.04,
            "apr": 0.0, "fkpr": -0.01, "fdpr": 0.005, "hs": 0.0},
    "q": {"rating": -0.2, "acs": -14.0, "kast": -6.0, "adr": -15.0, "kpr": -0.065, "dpr": 0.05,
          "apr": -0.04, "fkpr": -0.01, "fdpr": 0.01, "hs": -1.0},
    "masters": {"rating": 0.02, "acs": 4.0, "kast": 1.0, "adr": 2.5, "kpr": 0.01, "dpr": -0.005,
                "apr": 0.01, "fkpr": 0.0, "fdpr": 0.0, "hs": 0.0},
    "champions": {"rating": 0.02, "acs": 4.0, "kast": 1.0, "adr": 2.5, "kpr": 0.01, "dpr": -0.005,
                  "apr": 0.01, "fkpr": 0.0, "fdpr": 0.0, "hs": 0.0},
}


def split_set(name: str) -> tuple[int, str]:
    year, level = name.split("_", 1)
    return int(year), level


RATE_KEYS = ("rating", "acs", "kast", "adr", "kpr", "dpr", "apr", "fkpr", "fdpr", "hs")
ROLES = ("duelist", "initiator", "controller", "sentinel")

VISIBLE = (
    "aim", "reaksi", "spray_control", "headshot", "movement", "operator",
    "game_sense", "positioning", "utility", "trading", "timing", "map_awareness",
    "composure", "clutch", "agresi", "teamwork", "komunikasi", "leadership",
    "stamina", "ketahanan_pergelangan",
)
HIDDEN = (
    "profesionalisme", "ambisi", "konsistensi", "big_match", "temperamen", "loyalitas",
    "adaptabilitas", "rawan_cedera",
)
ESTIMATED = ("operator", "komunikasi", "leadership", "stamina", "ketahanan_pergelangan")

# Stat -> attribute blend. Keys are derived stats (higher = better, see derive_stats).
BLEND = {
    "aim": {"adr": 0.3, "acs": 0.25, "kpr": 0.2, "kd": 0.25},
    "reaksi": {"fk_win": 0.5, "fkpr": 0.5},
    "spray_control": {"adr": 0.5, "kd": 0.3, "acs": 0.2},
    "headshot": {"hs": 1.0},
    "movement": {"fkpr": 0.4, "survival": 0.3, "fk_win": 0.3},
    "game_sense": {"kast": 0.4, "rating": 0.4, "acs": 0.2},
    "positioning": {"survival": 0.6, "kast": 0.4},
    "utility": {"apr": 0.7, "kast": 0.3},
    "trading": {"kast": 0.5, "apr": 0.25, "kpr": 0.25},
    "timing": {"fk_win": 0.6, "kast": 0.4},
    "map_awareness": {"kast": 0.5, "survival": 0.5},
    "composure": {"clutch": 0.4, "rating": 0.35, "survival": 0.25},
    "clutch": {"clutch": 0.8, "rating": 0.2},
    "agresi": {"opening": 1.0},
    "teamwork": {"apr": 0.5, "kast": 0.5},
}
# Impact score for CA: the numbers on the broadcast stat card.
IMPACT = {"rating": 0.3, "acs": 0.25, "kast": 0.15, "adr": 0.15, "fk_diff": 0.15}

# GDD: CA = 10 * weighted mean of attributes, weights by role (+ IGL bonus).
_BASE_W = {a: 1.0 for a in VISIBLE}
_BASE_W.update({"stamina": 0.3, "ketahanan_pergelangan": 0.3, "leadership": 0.5})
ROLE_WEIGHTS = {
    "duelist": {"aim": 3, "reaksi": 3, "movement": 2.5, "agresi": 2, "spray_control": 2, "headshot": 2},
    "controller": {"utility": 3, "timing": 2.5, "komunikasi": 2.5, "game_sense": 2, "positioning": 1.5},
    "sentinel": {"positioning": 3, "composure": 2.5, "map_awareness": 2, "game_sense": 1.5, "aim": 1.5},
    "initiator": {"utility": 3, "game_sense": 2.5, "trading": 2.5, "aim": 1.5, "teamwork": 1.5},
    "flex": {"game_sense": 2, "aim": 2, "utility": 2, "trading": 2},
}


def _seed(*parts) -> random.Random:
    h = hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()
    return random.Random(int(h[:16], 16))


def pool_agents(summary: dict | None) -> dict:
    """vlr.summarize() output (career, per agent) -> pooled rates + role shares (by rounds on listed agents)."""
    tot = (summary or {}).get("total")
    if not tot or not tot[1]:
        return {"rnd": 0}
    maps, rnd, rating, acs, kast, adr, k, d, a, fk, fd = tot
    agents = summary.get("agents") or []
    listed = sum(x[2] for x in agents) or 1
    shares = {c: 0.0 for c in ROLES}
    for name, _maps, n, _r in agents:
        cls = AGENT_CLASS.get(name)
        if cls:
            shares[cls] += n / listed
    return {
        "rnd": rnd, "maps": maps, "rating": rating, "acs": acs, "kast": kast, "adr": adr,
        "kpr": k / rnd, "dpr": d / rnd, "apr": a / rnd, "fkpr": fk / rnd, "fdpr": fd / rnd,
        "role_shares": {c: round(v, 3) for c, v in shares.items()},
    }


def season_row(row: list) -> dict:
    """One vlr /stats row (raw/vlr_season.json column order) -> rates on the career scale."""
    (_name, _team, maps, rnd, rating, acs, kast, adr, kpr, apr, fkpr, fdpr, hs, clw, clp, kmax, agents, *rest) = row
    kd = rest[0] if rest else None
    return {
        "maps": maps, "rnd": rnd, "rating": rating, "acs": acs, "kast": kast, "adr": adr, "kpr": kpr,
        "dpr": (kpr / kd) if kpr and kd else None, "apr": apr,
        "fkpr": fkpr / 100 if fkpr is not None else None, "fdpr": fdpr / 100 if fdpr is not None else None,
        "hs": hs, "cl_won": clw, "cl_played": clp, "kmax": kmax, "agents": agents,
    }


def level_offsets(sets: dict[str, dict[str, list]], min_overlap: int = 30) -> dict[str, dict[str, float]]:
    """Median gap (same-season VCT league minus this set) per stat, from players with rounds in both."""
    out = {}
    for name in sets:
        year, level = split_set(name)
        if level == "league" or level not in DEFAULT_OFFSET:
            continue
        ref = sets.get(f"{year}_league", {})
        if level == "q":
            ref = sets.get("2026_league", {})
        low = sets[name]
        min_rnd = 40 if level in INTL_LEVELS else 100
        both = [i for i in ref if i in low and ref[i][3] >= 100 and low[i][3] >= min_rnd]
        off = {}
        for k, dv in DEFAULT_OFFSET[level].items():
            diffs = []
            for i in both:
                x, y = season_row(ref[i])[k], season_row(low[i])[k]
                if x is not None and y is not None:
                    diffs.append(x - y)
            off[k] = median(diffs) if len(diffs) >= min_overlap else dv
        if level in INTL_LEVELS:  # never penalise the biggest stage
            off = {k: max(0.0, v) if k not in ("dpr", "fdpr") else min(0.0, v) for k, v in off.items()}
        out[name] = off
    return out


def region_offsets(entries: list[tuple[str, dict[str, list]]], prior_players: int = 30,
                   results_score: dict[str, float] | None = None) -> dict[str, dict[str, float]]:
    """Region strength, half from how much a region's players drop from their league to Masters/Champions,
    half from how its teams place there (``results_score``: mean placement factor per region, optional).

    ``entries``: (league region, {set name: vlr row}) per player. Returns, per region, an offset vector to
    add to that region's domestic samples (league, Challengers, qualifiers): a region whose players fall
    off more on the international stage gets its domestic numbers lowered, relative to the average region.
    """
    drops: dict[str, list[float]] = {}
    for region, seasons in entries:
        for name, row in seasons.items():
            year, level = split_set(name)
            if level not in INTL_LEVELS or f"{year}_league" not in seasons:
                continue
            a, b = season_row(row), season_row(seasons[f"{year}_league"])
            if a["rating"] is None or b["rating"] is None or a["rnd"] < 60 or b["rnd"] < 200:
                continue
            drops.setdefault(region, []).append(a["rating"] - b["rating"])
    if not drops:
        return {}
    overall = mean(d for v in drops.values() for d in v)
    base = DEFAULT_OFFSET["vcl"]
    out = {}
    res_mean = mean(results_score.values()) if results_score else 0.0
    for region, v in drops.items():
        delta = (mean(v) - overall) * len(v) / (len(v) + prior_players)
        if results_score and region in results_score:
            delta = 0.5 * delta + 0.5 * REGION_RESULT_SCALE * (results_score[region] - res_mean)
        out[region] = {k: x * delta / base["rating"] for k, x in base.items()}
    return out


def pool_seasons(career: dict | None, seasons: dict[str, list], offsets: dict, tier: int,
                 region_off: dict[str, float] | None = None) -> dict:
    """Weighted, level-adjusted pool of career + season samples. ``seasons``: set name -> vlr /stats row."""
    region_off = region_off or {}
    samples = []
    for name, row in seasons.items():
        year, level = split_set(name)
        if level not in LEVEL_WEIGHT or year not in SEASON_WEIGHT:
            continue
        r = season_row(row)
        if r["rating"] is None or not r["rnd"]:
            continue
        off = dict(offsets.get(name, DEFAULT_OFFSET.get(level, {})))
        if level not in INTL_LEVELS:  # domestic numbers carry the region's strength
            for k, v in region_off.items():
                off[k] = off.get(k, 0.0) + v
        samples.append((name, LEVEL_WEIGHT[level] * SEASON_WEIGHT[year], r, off))
    c = pool_agents(career)
    if c.get("rnd"):
        # Career mixes every level; treat it like the player's current tier.
        off = {} if tier == 1 else {k: v * 0.5 for k, v in DEFAULT_OFFSET["vcl"].items()}
        # Cap the career sample so a long-retired peak cannot outweigh the last seasons.
        w = CAREER_WEIGHT * min(1.0, CAREER_CAP_ROUNDS / c["rnd"])
        samples.append(("career", w, c, off))
    if not samples:
        return {"rnd": 0}
    out = {}
    for k in RATE_KEYS:
        num = den = 0.0
        for _n, w, r, off in samples:
            v = r.get(k)
            if v is None or not r.get("rnd"):
                continue
            num += w * r["rnd"] * (v + off.get(k, 0.0))
            den += w * r["rnd"]
        out[k] = num / den if den else None
    eff = sum(w * r["rnd"] for _n, w, r, _o in samples if r.get("rnd"))
    clw = sum(w * (r.get("cl_won") or 0) for _n, w, r, _o in samples if _n != "career")
    clp = sum(w * (r.get("cl_played") or 0) for _n, w, r, _o in samples if _n != "career")
    shares = dict(c.get("role_shares") or {})
    recent = [(w * r["rnd"], r["agents"]) for _n, w, r, _o in samples if _n != "career" and r.get("agents")]
    if recent:  # recent agent picks (top-3 share per set) outweigh the career pool
        rs = {k: 0.0 for k in ROLES}
        tot = 0.0
        for wt, ags in recent:
            for ag, pct in ags:
                cls = AGENT_CLASS.get(ag)
                if cls and pct:
                    rs[cls] += wt * pct
                    tot += wt * pct
        if tot:
            rs = {k: v / tot for k, v in rs.items()}
            shares = {k: 0.7 * rs[k] + 0.3 * shares.get(k, rs[k]) for k in ROLES}
    return {
        **out,
        "rnd": int(sum(r["rnd"] for _n, _w, r, _o in samples)), "rnd_efektif": round(eff),
        "maps": int(sum(r.get("maps") or 0 for _n, _w, r, _o in samples if _n != "career") or c.get("maps") or 0),
        "maps_karier": c.get("maps") or 0,
        "cl_won": round(clw, 1), "cl_played": round(clp, 1),
        "rnd_vct": int(sum(r["rnd"] for n, _w, r, _o in samples
                           if n != "career" and split_set(n)[1] in VCT_LEVELS)),
        "rnd_intl": int(sum(r["rnd"] for n, _w, r, _o in samples
                            if n != "career" and split_set(n)[1] in INTL_LEVELS)),
        "role_shares": {k: round(v, 3) for k, v in shares.items()},
        "sets": sorted(n for n, *_ in samples),
    }


def primary_role(shares: dict[str, float]) -> str:
    if not shares:
        return "flex"
    best = max(shares, key=shares.get)
    return best if shares[best] >= 0.4 else "flex"


def derive_stats(p: dict) -> dict:
    fk, fd = p["fkpr"] or 0.0, p["fdpr"] or 0.0
    dpr = p.get("dpr") or 0.7
    return {
        "rating": p["rating"], "acs": p["acs"], "adr": p["adr"], "kpr": p["kpr"], "apr": p["apr"],
        "kast": p["kast"], "kd": p["kpr"] / dpr if dpr else 1.0, "survival": 1 - dpr, "fkpr": fk,
        "fk_win": fk / (fk + fd) if fk + fd else 0.5, "opening": fk + fd, "fk_diff": fk - fd,
    }


def _percentile(value: float, pool: list[float]) -> float:
    if not pool:
        return 0.5
    below = sum(1 for v in pool if v < value)
    equal = sum(1 for v in pool if v == value)
    return (below + 0.5 * equal) / len(pool)


def _to_attr(pct: float, tier: int = 1) -> float:
    lo, hi = TIER_BAND.get(tier, TIER_BAND[2])
    base = lo + (hi - lo) * min(pct, 0.98) / 0.98
    return base + (1.0 if pct > 0.98 else 0.0)


def _clamp(x: float, lo: float = 1, hi: float = 20) -> int:
    return int(max(lo, min(hi, round(x))))


LEVEL_ORDER = {"q": 0, "vcl": 1, "league": 2, "masters": 3, "champions": 4}


def growth_trend(seasons: dict[str, list], offsets: dict, tier: int, region_off: dict | None) -> dict:
    """Level-adjusted rating change 2025 -> 2026 (shrunk by sample size) and levels climbed."""
    by_year = {y: {k: v for k, v in seasons.items() if split_set(k)[0] == y} for y in (2025, 2026)}
    out = {"delta": 0.0, "naik_level": 0}
    pools = {y: pool_seasons(None, s, offsets, tier, region_off) for y, s in by_year.items() if s}
    if 2025 in pools and 2026 in pools and pools[2025].get("rating") and pools[2026].get("rating"):
        n = min(pools[2025]["rnd"], pools[2026]["rnd"])
        out["delta"] = round((pools[2026]["rating"] - pools[2025]["rating"]) * n / (n + 400), 3)
    top = {y: max((LEVEL_ORDER[split_set(k)[1]] for k in s if split_set(k)[1] in LEVEL_ORDER), default=None)
           for y, s in by_year.items()}
    if top[2025] is not None and top[2026] is not None:
        out["naik_level"] = max(0, top[2026] - top[2025])
    elif top[2025] is None and top[2026] is not None and top[2026] >= LEVEL_ORDER["league"]:
        out["naik_level"] = 1  # broke straight into VCT this season
    return out


# Development curve, measured from players' level-adjusted rating 2024->2025->2026 (vlr.gg, players with a
# known birth date, both seasons >= 150 rounds; ages 23-28 gain ~+0.005/season, taken as the zero line):
#   age 17 +0.064, 18 +0.048, 19 +0.028, 20 +0.016, 21 +0.018, 22 +0.009, 23+ ~0.
# Fit: g(age) = AGE_GROWTH_PEAK * exp(-(age - 17) / AGE_GROWTH_TAU) rating points per season.
# The same data shows a season's rating change is mostly noise: consecutive changes correlate at -0.44, so a
# hot season is NOT extrapolated. From that correlation the real (non-noise) spread of growth between players
# is about 0.03 rating per development season (GROWTH_SD).
AGE_GROWTH_PEAK = 0.06
AGE_GROWTH_TAU = 3.0
GROWTH_SD = 0.031
CA_PER_RATING = 190      # slope of CA on pooled rating, tier-1 players with > 1500 rounds (measured 196)
GROWTH_SHRINK = 0.55     # longitudinal gain is inflated by regression to the mean and survivorship (see below)
PA_IDEAL_Z = 0.5         # PA is the ceiling under good development, not the average outcome


def age_growth(age: float) -> float:
    return AGE_GROWTH_PEAK * math.exp(-(max(age, 17) - 17) / AGE_GROWTH_TAU)


def potential(ca: int, age: float, age_estimated: bool, drive_z: float, rng: random.Random) -> tuple[int, list[int]]:
    """(PA, [low, high] scout range around it). Gain = expected remaining growth from the age curve plus an individual
    draw (half from ambition+professionalism, half luck), squeezed near the top because CA is a percentile
    scale: a CA-196 player has little room left to climb past."""
    seasons = [age_growth(a) for a in range(max(17, int(age)), 31)]
    gain = CA_PER_RATING * GROWTH_SHRINK * sum(seasons)
    sd = CA_PER_RATING * GROWTH_SD * math.sqrt(sum(seasons) / AGE_GROWTH_PEAK)
    if age_estimated:
        sd *= 1.3
    room = max(0.1, min(1.0, (200 - ca) / 40))

    def at(z: float) -> int:
        return int(max(ca, min(200, round(ca + room * max(0.0, gain + z * sd)))))

    z = PA_IDEAL_Z + 0.5 * max(-2.0, min(2.0, drive_z)) + 0.87 * rng.gauss(0, 1)
    # Scout range: about +-1 sd around a guess that is itself off by up to half an sd, so the true PA is
    # inside the range but not always its middle.
    guess = z + rng.uniform(-0.5, 0.5)
    pa = at(z)
    return pa, [min(pa, at(guess - 1.0)), max(pa, at(guess + 1.0))]


def level_tier(p: dict) -> int:
    """Level a player is rated at: tier 1 if on a partner team or proven in VCT (ex-partner rosters
    like a Masters winner that lost its slot keep tier-1 ratings), else tier 2."""
    if p.get("tier", 1) == 1 or p["_pooled"].get("rnd_vct", 0) >= VCT_PROVEN_FOR_TIER1:
        return 1
    return 2


def build_attributes(players: list[dict], season_year: int = 2027) -> None:
    """Fill ``atribut``, ``tersembunyi``, ``ca``, ``pa``, ``estimasi`` in-place.

    Each player dict needs: id, umur (or None), igl (bool), peran_utama, tier (1/2, default 1),
    _pooled (pool_seasons/pool_agents output or {"rnd": 0}), _tenure_years (float or None),
    optionally _intl (vlr /stats rows from Masters/Champions, for Big Match).
    """
    for p in players:
        p["_lvl"] = level_tier(p)
    with_stats = [p for p in players if p["_pooled"].get("rnd", 0) > 0 and p["_pooled"].get("rating") is not None]
    derived = {p["id"]: derive_stats(p["_pooled"]) for p in with_stats}
    keys = list(next(iter(derived.values()))) if derived else []
    groups: dict[tuple, list[dict]] = {}
    for p in with_stats:
        groups.setdefault((p["_lvl"], p["peran_utama"]), []).append(p)
    tier_mean = {}
    for t in {p["_lvl"] for p in with_stats}:
        ps = [q for q in with_stats if q["_lvl"] == t]
        tier_mean[t] = {k: mean(derived[q["id"]][k] for q in ps) for k in keys}
    prior = {g: ({k: mean(derived[q["id"]][k] for q in ps) for k in keys} if len(ps) >= 8 else tier_mean[g[0]])
             for g, ps in groups.items()}
    # Clutch: share of clutches won, shrunk toward the pool rate.
    cl_rate = (sum(p["_pooled"].get("cl_won", 0) for p in with_stats)
               / max(1.0, sum(p["_pooled"].get("cl_played", 0) for p in with_stats)))
    hs_vals = [p["_pooled"]["hs"] for p in with_stats if p["_pooled"].get("hs") is not None]
    hs_mean = mean(hs_vals) if hs_vals else 25.0
    shrunk = {}
    for p in with_stats:
        n = p["_pooled"].get("rnd_efektif", p["_pooled"]["rnd"])
        pr = prior[(p["_lvl"], p["peran_utama"])]
        s = {k: (n * v + PRIOR_ROUNDS * pr[k]) / (n + PRIOR_ROUNDS) for k, v in derived[p["id"]].items()}
        clp, clw = p["_pooled"].get("cl_played", 0), p["_pooled"].get("cl_won", 0)
        s["clutch"] = (clw + PRIOR_CLUTCHES * cl_rate) / (clp + PRIOR_CLUTCHES)
        hs = p["_pooled"].get("hs")
        s["hs"] = hs_mean if hs is None else (n * hs + PRIOR_ROUNDS * hs_mean) / (n + PRIOR_ROUNDS)
        shrunk[p["id"]] = s
    pools = {}
    for (t, r), ps in groups.items():
        src = ps if len(ps) >= 10 else [q for q in with_stats if q["_lvl"] == t]
        pools[(t, r)] = {k: [shrunk[q["id"]][k] for q in src] for k in shrunk[ps[0]["id"]]}
    measured_hs = {p["id"] for p in with_stats if p["_pooled"].get("hs") is not None}
    measured_cl = {p["id"] for p in with_stats if p["_pooled"].get("cl_played", 0) >= 10}

    for p in players:
        rng = _seed("attr", p["id"])
        role = p["peran_utama"]
        tier = p.pop("_lvl")
        floor = TIER_FLOOR.get(tier, TIER_FLOOR[2])
        age = p.get("umur")
        exp_maps = p["_pooled"].get("maps_karier") or p["_pooled"].get("maps", 0) or 0
        experience = min(1.0, math.log10(1 + exp_maps) / math.log10(1 + 600))  # 0..1, 600 maps = veteran
        attrs: dict[str, float] = {}
        estimated = set(ESTIMATED)
        if p["id"] in shrunk:
            s = shrunk[p["id"]]
            pool = pools[(tier, role)]
            pct = {k: _percentile(v, pool[k]) for k, v in s.items()}
            if tier == 1:
                proven = min(1.0, p["_pooled"].get("rnd_vct", 0) / PROVEN_ROUNDS)
                pull = UNPROVEN_PULL * (1 - proven)
                pct = {k: (1 - pull) * v + pull * UNPROVEN_PCT for k, v in pct.items()}
            for attr, blend in BLEND.items():
                attrs[attr] = _to_attr(sum(wt * pct[k] for k, wt in blend.items()), tier)
            overall = sum(w * pct[k] for k, w in IMPACT.items())
            if p["id"] not in measured_hs:
                estimated.add("headshot")
            if p["id"] not in measured_cl:
                estimated.add("clutch")
        else:
            # No public stats: a little under the typical player of this tier.
            overall = 0.55 if tier == 1 else 0.2
            for attr in BLEND:
                attrs[attr] = _to_attr(overall, tier) + rng.uniform(-1, 1)
            estimated |= set(BLEND)

        attrs["operator"] = 0.5 * attrs["aim"] + 0.5 * floor + (2.5 if role in ("duelist", "sentinel") else -1.5) + rng.uniform(-2.5, 2.5)
        attrs["komunikasi"] = floor + 1 + 4 * experience + (3 if p.get("igl") else 0) + rng.uniform(-1.5, 1.5)
        attrs["leadership"] = (floor + 4 + 3 * experience if p.get("igl") else floor - 3 + 5 * experience) + rng.uniform(-1.5, 1.5)
        attrs["game_sense"] += 1.5 * experience + (1.0 if p.get("igl") else 0)
        if age:
            # GDD: mechanics peak by ~25, tactics keep growing to ~30.
            if age >= 26:
                for m in ("aim", "reaksi", "movement", "spray_control"):
                    attrs[m] -= 0.3 * (age - 25)
            attrs["stamina"] = 15 - max(0, age - 24) * 0.6 + rng.uniform(-2, 2)
            attrs["ketahanan_pergelangan"] = 15 - max(0, age - 22) * 0.5 + rng.uniform(-2.5, 2)
        else:
            attrs["stamina"] = 13 + rng.uniform(-2, 2)
            attrs["ketahanan_pergelangan"] = 13 + rng.uniform(-2, 2)
        p["atribut"] = {a: _clamp(attrs[a]) for a in VISIBLE}

        # Role suitability (GDD "Peran" group), 1-20.
        sh = p["_pooled"].get("role_shares") or {}
        a = p["atribut"]
        p["kecocokan_peran"] = {
            "entry": _clamp(0.5 * a["agresi"] + 0.5 * a["reaksi"] + 4 * (sh.get("duelist", 0) - 0.3)),
            "lurk": _clamp(0.5 * a["map_awareness"] + 0.3 * a["timing"] + 0.2 * a["positioning"]),
            "anchor": _clamp(0.5 * a["positioning"] + 0.5 * a["composure"] + 4 * (sh.get("sentinel", 0) - 0.3)),
            "support": _clamp(0.6 * a["utility"] + 0.4 * a["teamwork"]
                              + 4 * (sh.get("initiator", 0) + sh.get("controller", 0) - 0.5)),
            "igl": _clamp(a["leadership"] if p.get("igl") else min(a["leadership"], 12)),
            "flex": _clamp(8 + 12 * (1 - max(sh.values()) if sh else 0.4)),
        }

        # Hidden attributes: mostly unobservable, seeded around plausible pro means.
        h = {}
        tenure = p.get("_tenure_years")
        h["profesionalisme"] = rng.gauss(13, 3) + (1.5 if exp_maps > 400 else 0)
        h["ambisi"] = rng.gauss(14, 3) - (0.15 * max(0, (age or 23) - 25))
        h["konsistensi"] = rng.gauss(10, 2.5) + 6 * (experience - 0.5) + (overall - 0.5) * 3
        intl = p.get("_intl")
        if intl and intl["rnd"] >= 80 and p["_pooled"].get("rating"):
            # Big Match measured: Masters/Champions rating vs the player's own level-adjusted rating.
            delta = (intl["rating"] - p["_pooled"]["rating"]) * min(1.0, intl["rnd"] / 400)
            h["big_match"] = 11 + 30 * delta + (overall - 0.5) * 3 + rng.uniform(-1, 1)
        else:
            h["big_match"] = rng.gauss(11, 3) + (overall - 0.5) * 4
        h["big_match"] += 4 * (1 - math.exp(-(p.get("_prestige") or 0.0)))
        h["temperamen"] = rng.gauss(12, 3)
        h["loyalitas"] = rng.gauss(10, 3) + (min(tenure, 4) * 1.2 if tenure else 0)
        h["adaptabilitas"] = rng.gauss(11, 3) + 4 * (1 - max(sh.values()) if sh else 0)
        h["rawan_cedera"] = rng.gauss(7, 2.5) + max(0, (age or 23) - 26) * 0.4
        p["tersembunyi"] = {k: _clamp(v) for k, v in h.items()}

        # CA: GDD role-weighted attribute mean, blended with the broadcast-stat impact score.
        weights = dict(_BASE_W)
        for k, v in ROLE_WEIGHTS.get(role, ROLE_WEIGHTS["flex"]).items():
            weights[k] = v
        if p.get("igl"):
            weights["leadership"] = weights.get("leadership", 1) + 1
            weights["game_sense"] = weights.get("game_sense", 1) + 1
        attr_ca = 10 * sum(weights[k] * p["atribut"][k] for k in VISIBLE) / sum(weights[k] for k in VISIBLE)
        impact_ca = 10 * _to_attr(overall, tier)
        ca = 0.6 * attr_ca + 0.4 * impact_ca
        # Proven on the biggest stage: Masters/Champions results with the player on the roster.
        prestige = p.get("_prestige") or 0.0
        ca += min(PRESTIGE_MAX_CA, PRESTIGE_PER_POINT * prestige)
        p["ca"] = int(max(1, min(200, round(ca))))

        # PA: hidden ceiling from the measured age curve (see ``potential``), not from last season's trend.
        drive_z = (p["tersembunyi"]["ambisi"] + p["tersembunyi"]["profesionalisme"] - 27) / 4.2
        p["pa"], p["pa_rentang"] = potential(p["ca"], age or p.get("_umur_perkiraan") or 23, age is None, drive_z, rng)
        p["estimasi"] = [k for k in VISIBLE if k in estimated] + ["tersembunyi", "pa"]


def agent_proficiency(summary: dict | None, player_rating: float | None) -> dict[str, int]:
    """0-20 per agent from rounds played on it and relative rating on it."""
    out = {}
    for name, _maps, rnd, rating in (summary or {}).get("agents") or []:
        if rnd < 20:
            continue
        base = 6 + 4.2 * math.log2(1 + rnd / 150)
        if rating is not None and player_rating:
            base += max(-2.0, min(2.0, (rating - player_rating) * 10))
        out[name] = _clamp(base, 0, 20)
    return dict(sorted(out.items(), key=lambda kv: -kv[1]))
