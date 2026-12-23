"""Team reputation, fans and finances from real results (GDD "Keuangan, sponsor, dan owner").

Inputs: ``raw/results.json`` (Liquipedia prize-pool placements, 2024-2026) and the built teams/players.
Outputs per team (same units as the manager's ``Team`` type):

    reputasi   0..10000
    fans       count
    saldo      USD at season start
    fasilitas  1..5
    keuangan   yearly breakdown (partner stipend, sponsor, merch, wages) - all estimates

Reputation = status base + results + market + legacy.
  * status: VCT partner 2027 = 3900, ex-partner = 2800, tier 2 = 900.
  * results: sum over events of ``EVENT_WEIGHT[kind] * place_factor * SEASON_DECAY[year]``, mapped through a
    concave curve so one Champions title does not dwarf a career. Tier-1 events count fully; a tier-2 team's
    Challengers results count inside its tier-2 band only.
  * market: home-country size of the VALORANT audience (MARKET) - a Japanese or Brazilian team draws more
    sponsors and fans than a team of the same strength from a small market.
  * legacy: seasons as a partner.
Everything here except prize money is an estimate and is flagged with ``estimasi``.
"""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict

# Placement -> share of the event's value. Uses the top of a range ("5-6" -> 5).
# Steep on purpose: winning is worth far more than a deep run.
PLACE_FACTOR = [(1, 1.0), (2, 0.45), (3, 0.3), (4, 0.25), (6, 0.15), (8, 0.1), (12, 0.05), (16, 0.02)]
EVENT_WEIGHT = {
    "champions": 1000, "masters": 620, "league": 260, "kickoff": 220, "ascension": 170, "challengers": 60,
}
SEASON_DECAY = {2026: 1.0, 2025: 0.6, 2024: 0.35}

# Relative audience/sponsor market per country (1.0 = average). Rough, from viewership and team-sponsor
# activity; tune freely.
MARKET = {
    "JP": 1.35, "BR": 1.3, "KR": 1.15, "CN": 1.2, "US": 1.15, "ID": 1.15, "PH": 1.1, "TR": 1.15, "FR": 1.05,
    "ES": 1.05, "VN": 1.05, "TH": 1.0, "DE": 1.0, "GB": 1.0, "SG": 0.95, "AR": 1.0, "MX": 1.0, "CL": 0.95,
    "IN": 1.0, "SA": 1.05, "RU": 0.95, "UA": 0.9, "PL": 0.95, "IT": 0.95, "NL": 0.9, "HU": 0.85, "HK": 0.9,
    "TW": 0.95, "MY": 0.95, "AU": 0.9, "CA": 1.0, "SE": 0.9, "FI": 0.85, "DK": 0.85,
}
SUBREGION_COUNTRY = {
    "Japan": "JP", "Brazil": "BR", "Korea": "KR", "China": "CN", "North America": "US", "Indonesia": "ID",
    "Philippines": "PH", "Türkiye": "TR", "Turkey": "TR", "France": "FR", "Spain": "ES", "Vietnam": "VN",
    "Thailand": "TH", "DACH": "DE", "Oceania": "AU", "South Asia": "IN", "MENA": "SA", "Latin America": "MX",
    "Latin America North": "MX", "Latin America South": "AR", "Italy": "IT", "Poland": "PL",
}

PARTNER_STIPEND = 900_000  # matches manager FIN.partnerBase
SPONSOR_PER_REP = 60
MERCH_PER_FAN = 0.45


def event_kind(page: str) -> str:
    if page.endswith("/Champions"):
        return "champions"
    if "/Masters" in page:
        return "masters"
    if "Ascension" in page:
        return "ascension"
    if page.startswith("VCL/"):
        return "challengers"
    if page.endswith("/Kickoff"):
        return "kickoff"
    return "league"


def place_factor(place: str) -> float:
    m = re.match(r"(\d+)", place or "")
    if not m:
        return 0.05
    p = int(m.group(1))
    for top, f in PLACE_FACTOR:
        if p <= top:
            return f
    return 0.05


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def results_by_team(results: dict) -> dict[str, dict]:
    """{team key: {"skor": float, "hadiah": usd, "riwayat": [...]}} from raw/results.json events."""
    out: dict[str, dict] = defaultdict(lambda: {"skor": 0.0, "hadiah": 0, "riwayat": []})
    for page, ev in results.items():
        year = int(page.split("/")[1])
        kind = event_kind(page)
        w = EVENT_WEIGHT[kind] * SEASON_DECAY.get(year, 0.2)
        last_usd = 0
        for place, team, usd in ev["placements"]:
            usd = usd or last_usd  # prize cells span tied places
            last_usd = usd
            r = out[_key(team)]
            r["skor"] += w * place_factor(place)
            r["hadiah"] += usd
            if kind != "challengers" or place_factor(place) >= 0.25:
                r["riwayat"].append({"event": page, "tempat": place, "usd": usd})
    return out


def _home_country(team: dict, players: list[dict]) -> str | None:
    if team["markas"].get("negara"):
        return team["markas"]["negara"]
    if team.get("subregion") in SUBREGION_COUNTRY:
        return SUBREGION_COUNTRY[team["subregion"]]
    c = Counter(p["negara"] for p in players if p.get("negara"))
    return c.most_common(1)[0][0] if c else None


def team_economy(teams: list[dict], players: list[dict], results: dict, rng_seed=None) -> dict[str, dict]:
    res = results_by_team(results)
    by_team = defaultdict(list)
    for p in players:
        by_team[p["tim"]].append(p)
    out = {}
    for t in teams:
        r = res.get(_key(t["nama"])) or res.get(_key(t.get("halaman_liquipedia") or "")) or {"skor": 0.0, "hadiah": 0, "riwayat": []}
        roster = by_team[t["id"]]
        country = _home_country(t, roster)
        market = MARKET.get(country or "", 0.9)
        if t["tier"] == 1:
            base = 3900
            results_pts = 4200 * (1 - math.exp(-r["skor"] / 2200))
            first = re.match(r"\d{4}", t["musim_pertama"] or "")
            legacy = 120 * min(4, max(0, 2027 - int(first.group(0)))) if first else 0
        else:
            base = 2800 if t.get("partner_2026") else 900
            results_pts = 1900 * (1 - math.exp(-r["skor"] / 260))
            legacy = 0
        talent = sum(sorted((p["ca"] for p in roster), reverse=True)[:5]) / 5 if roster else 0
        rep = base + results_pts + legacy + 500 * (market - 1) * 2 + max(0, talent - 100) * 4
        rep = int(max(300, min(9900, rep)))
        fans = int(round(rep * 55 * market * (rep / 6000) ** 0.7, -3))
        fac = 1 + (rep >= 2500) + (rep >= 4500) + (rep >= 6500) + (rep >= 8200)
        partner = PARTNER_STIPEND if t["partner_2027"] else 0
        sponsor = int(round(rep * SPONSOR_PER_REP * (0.6 + 0.4 * market), -4))
        merch = int(round(fans * MERCH_PER_FAN, -3))
        wages = sum(p["kontrak"]["gaji_tahunan"] for p in roster)
        saldo = int(round((500_000 + rep * 150) if t["tier"] == 1 else (40_000 + rep * 45), -4))
        out[t["id"]] = {
            "reputasi": rep, "fans": fans, "fasilitas": fac, "saldo": saldo, "pasar": country, "faktor_pasar": market,
            "hasil": {"skor": round(r["skor"], 1), "hadiah_2024_2026": r["hadiah"],
                      "riwayat": sorted(r["riwayat"], key=lambda x: x["event"], reverse=True)[:12]},
            "keuangan": {"stipend_riot": partner, "sponsor": sponsor, "merch_konten": merch,
                         "gaji_pemain": wages, "estimasi": True},
        }
    return out


# Player achievements: only the international stage counts (GDD "reputasi pemain").
PRESTIGE_WEIGHT = {"champions": 1.0, "masters": 0.55, "league": 0.18, "kickoff": 0.12}


def player_prestige(results: dict, current: dict[str, list[tuple[str, str | None]]] | None = None) -> dict[str, dict]:
    """{normalized player id: {"skor": float, "prestasi": [...]}}.

    Masters/Champions use the event roster. Regional league stages and Kickoffs have no roster in the
    snapshot, so they credit the players of ``current`` ({team name: [(player id, join date)]}) who had
    joined the team before the event ended.
    """
    out: dict[str, dict] = defaultdict(lambda: {"skor": 0.0, "prestasi": []})
    current = {_key(k): v for k, v in (current or {}).items()}
    for page, ev in results.items():
        kind = event_kind(page)
        if kind not in PRESTIGE_WEIGHT:
            continue
        year = int(page.split("/")[1])
        place_of = {_key(team): place for place, team, _usd in ev["placements"]}
        roster_of = ev.get("roster")
        if roster_of is None:
            end = ev.get("tanggal") or f"{year}-12-31"
            roster_of = {}
            for _place, team, _usd in ev["placements"]:
                members = current.get(_key(team)) or []
                roster_of[team] = [pid for pid, joined in members if joined and joined[:10] <= end]
        for team, roster in roster_of.items():
            place = place_of.get(_key(team))
            if place is None:
                continue
            pts = PRESTIGE_WEIGHT[kind] * place_factor(place) * SEASON_DECAY.get(year, 0.2)
            if kind in ("league", "kickoff") and place_factor(place) < 0.25:
                continue  # regional results only count for a top-4 finish
            for pid in roster:
                r = out[_key(pid)]
                r["skor"] += pts
                r["prestasi"].append({"event": page, "tim": team, "tempat": place})
    return out


def region_results(results: dict, teams: list[dict]) -> dict[str, float]:
    """Mean Masters/Champions placement factor (season-decayed) of each league region's teams."""
    region = {_key(t["nama"]): t["region"] for t in teams}
    agg: dict[str, list[float]] = defaultdict(list)
    for page, ev in results.items():
        if event_kind(page) not in ("champions", "masters"):
            continue
        year = int(page.split("/")[1])
        for place, team, _usd in ev["placements"]:
            r = region.get(_key(team))
            if r:
                agg[r].append(place_factor(place) * SEASON_DECAY.get(year, 0.2))
    return {r: sum(v) / len(v) for r, v in agg.items() if v}


# Staff (coach, analyst, manager): no public measure exists, so ratings are estimates from what is public:
# the job, the level of the team, and how the team placed in events since the person joined.
STAFF_BASE = {"head coach": 11, "coach": 9.5, "assistant coach": 9, "analyst": 9, "performance coach": 9,
              "manager": 8, "general manager": 8, "team manager": 8}
STAFF_ATTRS = ("taktik", "latih_mekanik", "latih_taktik", "latih_muda", "manajemen_pemain", "analisis", "motivasi")


def staff_ratings(staff: list[dict], teams: list[dict], results: dict | None, seed: int = 2027) -> None:
    """Fill ``s["atribut"]`` (1-20, all estimates) and ``s["reputasi"]`` (0-10000) in place."""
    import random

    rng = random.Random(seed)
    team_of = {t["id"]: t for t in teams}
    by_name = {_key(t["nama"]): t for t in teams}
    events = []
    for page, ev in (results or {}).items():
        kind = event_kind(page)
        w = {"champions": 1.0, "masters": 0.7, "league": 0.35, "kickoff": 0.3, "ascension": 0.25, "challengers": 0.12}[kind]
        events.append((ev.get("tanggal") or page.split("/")[1] + "-12-31", w, {_key(t): place for place, t, _u in ev["placements"]}))
    for s in staff:
        # between jobs: judged on the last club, a little lower than somebody who kept the job
        t = team_of.get(s["tim"]) or by_name.get(_key(s.get("tim_terakhir") or "")) or {}
        job = (s.get("jabatan") or "").lower()
        base = next((v for k, v in STAFF_BASE.items() if k == job), None) or next(
            (v for k, v in STAFF_BASE.items() if k in job), 8.5)
        rep = t.get("reputasi") or 900
        joined = (s.get("bergabung") or "0000")[:10]
        key = _key(t.get("nama") or s.get("tim_terakhir") or "")
        won = sum(w * place_factor(places[key]) for end, w, places in events if key in places and end >= joined)
        level = 4 * max(-0.5, min(1.0, (rep - 3000) / 5000))
        form = 4 * (1 - math.exp(-won / 1.2))
        q = base + level + form - (0 if s["tim"] else 1)

        def r(bias=0.0, spread=2.0):
            return int(max(1, min(20, round(q + bias + rng.uniform(-spread, spread)))))
        coach = "coach" in job
        s["atribut"] = {
            "taktik": r(1 if coach else -3), "latih_mekanik": r(-1 if coach else -4), "latih_taktik": r(0.5 if coach else -3),
            "latih_muda": r((1.5 if t.get("tier") == 2 else -0.5) if coach else -4, 3), "manajemen_pemain": r(0 if coach else 1),
            "analisis": r(1.5 if "analyst" in job else -0.5), "motivasi": r(0, 3),
        }
        s["reputasi"] = int(max(300, min(9900, (rep * 0.6 + 900 * form + 250 * base) * (1.0 if coach else 0.75))))
        s["atribut_estimasi"] = True
