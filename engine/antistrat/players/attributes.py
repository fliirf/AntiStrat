"""Stats -> GDD player model (20 visible attributes 1-20, 8 hidden, CA/PA 1-200).

Method (first pass, meant to be re-fitted by the calibration step in the GDD):
1. Pool each player's vlr.gg per-agent stats into one line weighted by rounds.
2. Shrink every rate toward the mean of the player's role, with a prior worth
   ``PRIOR_ROUNDS`` rounds, so a player with 300 rounds is not judged like one
   with 5,000.
3. Turn the shrunk stats into percentiles *within the same tier and role*
   (tier-1 duelists vs tier-1 duelists, ...). Stats are not comparable across
   tiers because the opposition differs.
4. Each attribute is a weighted blend of stat percentiles, mapped onto the
   tier's band (``TIER_BAND``: tier 1 = 11..19, tier 2 = 7..15; top ~2% +1).
5. Attributes we cannot see in public stats (Headshot, Operator, Clutch,
   Leadership, physicals, all hidden ones) are estimates and listed in
   ``estimasi`` so the game and the UI can show them with wider scouting ranges.

Everything is deterministic: same input -> same output (seeded by player id).
"""
from __future__ import annotations

import hashlib
import math
import random
from statistics import mean

from .reference import AGENT_CLASS

PRIOR_ROUNDS = 600
# Attribute band per competitive tier (percentile 0..98% maps onto [lo, hi], top 2% gets +1).
# Tier 2 overlaps the lower half of tier 1: the best Challengers players look like mid tier-1 pros.
TIER_BAND = {1: (11.0, 19.0), 2: (7.0, 15.0)}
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
ESTIMATED = ("headshot", "operator", "clutch", "komunikasi", "leadership", "stamina", "ketahanan_pergelangan")

# Stat -> attribute blend. Keys are derived stats (higher = better, see derive_stats).
BLEND = {
    "aim": {"adr": 0.4, "kpr": 0.3, "kd": 0.3},
    "reaksi": {"fk_win": 0.5, "fkpr": 0.5},
    "spray_control": {"adr": 0.6, "kd": 0.4},
    "movement": {"fkpr": 0.4, "survival": 0.3, "fk_win": 0.3},
    "game_sense": {"kast": 0.5, "rating": 0.5},
    "positioning": {"survival": 0.6, "kast": 0.4},
    "utility": {"apr": 0.7, "kast": 0.3},
    "trading": {"kast": 0.5, "apr": 0.25, "kpr": 0.25},
    "timing": {"fk_win": 0.6, "kast": 0.4},
    "map_awareness": {"kast": 0.5, "survival": 0.5},
    "composure": {"rating": 0.6, "survival": 0.4},
    "agresi": {"opening": 1.0},
    "teamwork": {"apr": 0.5, "kast": 0.5},
}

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
    """vlr.summarize() output -> pooled rates + role shares (by rounds on listed agents)."""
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


def primary_role(shares: dict[str, float]) -> str:
    if not shares:
        return "flex"
    best = max(shares, key=shares.get)
    return best if shares[best] >= 0.4 else "flex"


def derive_stats(p: dict) -> dict:
    fk, fd = p["fkpr"], p["fdpr"]
    return {
        "rating": p["rating"], "adr": p["adr"], "kpr": p["kpr"], "apr": p["apr"], "kast": p["kast"],
        "kd": p["kpr"] / p["dpr"] if p["dpr"] else 1.0, "survival": 1 - p["dpr"], "fkpr": fk,
        "fk_win": fk / (fk + fd) if fk + fd else 0.5, "opening": fk + fd,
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


def build_attributes(players: list[dict], season_year: int = 2027) -> None:
    """Fill ``atribut``, ``tersembunyi``, ``ca``, ``pa``, ``estimasi`` in-place.

    Each player dict needs: id, umur (or None), igl (bool), peran_utama, tier (1/2, default 1),
    _pooled (pool_agents output or {"rnd": 0}), _tenure_years (float or None).
    """
    tiers = sorted({p.get("tier", 1) for p in players})
    for tier in tiers:
        _build_tier([p for p in players if p.get("tier", 1) == tier], tier)


def _build_tier(players: list[dict], tier: int) -> None:
    with_stats = [p for p in players if p["_pooled"].get("rnd", 0) > 0]
    # Role priors (means of raw derived stats) and pools of shrunk stats.
    derived = {p["id"]: derive_stats(p["_pooled"]) for p in with_stats}
    by_role: dict[str, list[dict]] = {}
    for p in with_stats:
        by_role.setdefault(p["peran_utama"], []).append(p)
    all_mean = {k: mean(d[k] for d in derived.values()) for k in next(iter(derived.values()))} if derived else {}
    role_mean = {
        r: {k: mean(derived[p["id"]][k] for p in ps) for k in all_mean} if len(ps) >= 5 else all_mean
        for r, ps in by_role.items()
    }
    shrunk = {}
    for p in with_stats:
        n = p["_pooled"]["rnd"]
        prior = role_mean.get(p["peran_utama"], all_mean)
        shrunk[p["id"]] = {k: (n * v + PRIOR_ROUNDS * prior[k]) / (n + PRIOR_ROUNDS) for k, v in derived[p["id"]].items()}
    pools = {}
    for r, ps in by_role.items():
        src = ps if len(ps) >= 5 else with_stats
        pools[r] = {k: [shrunk[q["id"]][k] for q in src] for k in all_mean}

    for p in players:
        rng = _seed("attr", p["id"])
        role = p["peran_utama"]
        age = p.get("umur")
        exp_maps = p["_pooled"].get("maps", 0) or 0
        experience = min(1.0, math.log10(1 + exp_maps) / math.log10(1 + 600))  # 0..1, 600 maps = veteran
        attrs: dict[str, float] = {}
        if p["id"] in shrunk:
            s = shrunk[p["id"]]
            pct = {k: _percentile(v, pools[role][k]) for k, v in s.items()}
            for attr, blend in BLEND.items():
                attrs[attr] = _to_attr(sum(wt * pct[k] for k, wt in blend.items()), tier)
            overall = _percentile(s["rating"], pools[role]["rating"])
        else:
            overall = 0.35  # no public stats: assume a lower-end tier-1 player
            for attr in BLEND:
                attrs[attr] = _to_attr(overall, tier) + rng.uniform(-1, 1)

        # Estimated attributes (no public stat measures them directly).
        lo = TIER_BAND.get(tier, TIER_BAND[2])[0]
        attrs["headshot"] = 0.6 * attrs["aim"] + 0.4 * _to_attr(overall, tier) + rng.uniform(-1.5, 1.5)
        op_bias = 2.5 if role in ("duelist", "sentinel") else -1.5
        attrs["operator"] = 0.5 * attrs["aim"] + 0.5 * lo + op_bias + rng.uniform(-2.5, 2.5)
        attrs["clutch"] = 0.5 * attrs["composure"] + 0.5 * _to_attr(overall, tier) + rng.uniform(-2, 2)
        attrs["komunikasi"] = lo + 1 + 4 * experience + (3 if p.get("igl") else 0) + rng.uniform(-1.5, 1.5)
        attrs["leadership"] = (lo + 4 + 3 * experience if p.get("igl") else lo - 3 + 5 * experience) + rng.uniform(-1.5, 1.5)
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

        # Hidden attributes: unobservable, so seeded around plausible pro means.
        h = {}
        tenure = p.get("_tenure_years")
        h["profesionalisme"] = rng.gauss(13, 3) + (1.5 if exp_maps > 400 else 0)
        h["ambisi"] = rng.gauss(14, 3) - (0.15 * max(0, (age or 23) - 25))
        h["konsistensi"] = rng.gauss(10, 2.5) + 6 * (experience - 0.5) + (overall - 0.5) * 3
        h["big_match"] = rng.gauss(11, 3) + (overall - 0.5) * 4
        h["temperamen"] = rng.gauss(12, 3)
        h["loyalitas"] = rng.gauss(10, 3) + (min(tenure, 4) * 1.2 if tenure else 0)
        h["adaptabilitas"] = rng.gauss(11, 3) + 4 * (1 - max(sh.values()) if sh else 0)
        h["rawan_cedera"] = rng.gauss(7, 2.5) + max(0, (age or 23) - 26) * 0.4
        p["tersembunyi"] = {k: _clamp(v) for k, v in h.items()}

        # CA from the role-weighted mean (GDD formula).
        weights = dict(_BASE_W)
        for k, v in ROLE_WEIGHTS.get(role, ROLE_WEIGHTS["flex"]).items():
            weights[k] = v
        if p.get("igl"):
            weights["leadership"] = weights.get("leadership", 1) + 1
            weights["game_sense"] = weights.get("game_sense", 1) + 1
        ca = 10 * sum(weights[k] * p["atribut"][k] for k in VISIBLE) / sum(weights[k] for k in VISIBLE)
        p["ca"] = int(max(1, min(200, round(ca))))

        # PA: hidden ceiling. Young + already good = more headroom; >=26 is ~at peak.
        # Headroom shrinks as CA nears 200 so only a handful of real players get PA 190+.
        a_ = age or 23
        headroom = max(0.0, 24 - a_) * (2 + 3 * overall) + rng.uniform(0, 5)
        if a_ >= 27:
            headroom = rng.uniform(0, 3)
        headroom *= (200 - p["ca"]) / 60
        p["pa"] = int(max(p["ca"], min(200, round(p["ca"] + headroom))))
        p["estimasi"] = list(ESTIMATED) + ["tersembunyi", "pa"] + ([] if p["id"] in shrunk else list(BLEND))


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
