"""Map proficiency, recent agent proficiency and player traits (GDD "kemahiran map/agent", FM-style traits).

Inputs: ``raw/vlr_maps.json`` (vlr.gg /stats per map, 2025-01-01..2026-10-20, tier VCT and Challengers) and
the pooled stats already on each player.

Map (0-20): familiarity from rounds played on the map (log curve, Challengers rounds count 0.7) plus how the
player rates on that map against his own average on all maps (shrunk with a 150-round prior). A map the player
has not played in 2025-26 (e.g. a map that just entered the pool) starts at 7 and is listed in ``estimasi``.

Agent (0-20): recent rounds (2025-26, from the per-map agent shares) weigh fully, career rounds from the
vlr profile count 0.25, so a player's current pool tops the list and old agents fade. Only a main agent
reaches 18-20.

Traits: measured ones fire when a stat is in the top band of the player's tier (percentile within tier),
derived ones (lurk, operator) come from a combination, and unmeasurable ones (fake, eco) are rare draws
weighted by game sense / composure and flagged ``estimasi``. At most 4 per player.
"""
from __future__ import annotations

import math
import random
from collections import defaultdict

from .reference import AGENT_CLASS

MAP_POOL_2027 = None  # set by the game; every map with data is rated
NEW_MAP_DEFAULT = 7
VCL_ROUND_WEIGHT = 0.7
MAP_PRIOR_ROUNDS = 150
CAREER_AGENT_WEIGHT = 0.25

# Trait catalog. Each: label, description, group, trainable in game, conflicts (cannot hold both).
# "{x}" traits are templates expanded per agent / map. Sources on a player: terukur (stat in the top band of
# the tier), turunan (combination of stats/attributes), manual (raw/trait_manual.json, curated), estimasi
# (unmeasurable, rare draw weighted by attributes).
T = dict
TRAITS: dict[str, dict] = {
    # agent / role
    "main_{x}": T(nama="{X} main", deskripsi="Agent andalan: hampir selalu main {X} kalau ada di komposisi.", grup="agent", latih=True),
    "flex_agent": T(nama="Flexibel agent", deskripsi="Nyaman di beberapa kelas agent, gampang ditaruh di komposisi apa pun.", grup="agent", latih=True),
    "pool_luas": T(nama="Pool agent luas", deskripsi="Punya banyak agent siap tanding dalam satu kelas.", grup="agent", latih=True),
    "sentinel_agresif": T(nama="Sentinel agresif", deskripsi="Main sentinel tapi suka ambil duel pembuka dan space.", grup="agent", latih=True, konflik=["anchor_kokoh"]),
    "duelis_pendukung": T(nama="Duelis pendukung", deskripsi="Duelis yang lebih banyak buka jalan dan utility untuk rekan daripada cari kill.", grup="agent", latih=True),
    # weapons
    "operator": T(nama="Operator", deskripsi="AWPer tim: nyaman pegang Operator dan memenangkan angle panjang.", grup="senjata", latih=True),
    "sheriff": T(nama="Sheriff", deskripsi="Berbahaya di pistol dan eco dengan Sheriff one-tap.", grup="senjata", latih=True),
    "outlaw_marshal": T(nama="Outlaw / Marshal", deskripsi="Suka sniper murah untuk force buy dan off-angle.", grup="senjata", latih=True),
    "judge_dekat": T(nama="Judge / jarak dekat", deskripsi="Pakai Judge atau Bucky untuk hold sudut sempit dan retake.", grup="senjata", latih=True),
    "spray_transfer": T(nama="Spray transfer", deskripsi="Bisa ambil beberapa kill beruntun dalam satu spray.", grup="senjata", latih=True),
    "ronde_pistol": T(nama="Spesialis ronde pistol", deskripsi="Statistik ronde pistol di atas rata-rata.", grup="senjata", latih=True),
    # opening duels / aim
    "pembuka_agresif": T(nama="Cari duel pembuka", deskripsi="Selalu jadi yang pertama kontak di awal ronde.", grup="duel", latih=True, konflik=["lurker"]),
    "raja_duel": T(nama="Raja duel pembuka", deskripsi="Menang duel pembuka jauh lebih sering daripada kalah.", grup="duel", latih=False),
    "suka_overpeek": T(nama="Suka overpeek", deskripsi="Sering mati duluan karena peek berlebihan (bisa dihilangkan lewat latihan).", grup="duel", latih=True, negatif=True),
    "flick": T(nama="Flick / one-tap", deskripsi="Headshot rate sangat tinggi, mematikan di peluru pertama.", grup="aim", latih=True),
    "jiggle_peek": T(nama="Jiggle dan movement", deskripsi="Movement licin: jiggle, counter-strafe, dan swing yang susah dibaca.", grup="aim", latih=True),
    "wide_swing": T(nama="Wide swing", deskripsi="Suka wide swing bareng rekan untuk menang duel 2v1.", grup="aim", latih=True),
    # output
    "pemburu_kill": T(nama="Pemburu kill", deskripsi="Kill per ronde di papan atas, pusat damage tim.", grup="output", latih=False),
    "mesin_damage": T(nama="Mesin damage", deskripsi="ADR tinggi: selalu melukai walau tidak dapat kill.", grup="output", latih=False),
    "selalu_berguna": T(nama="Selalu berkontribusi", deskripsi="KAST tinggi, jarang ronde kosong.", grup="output", latih=False),
    "partner_trade": T(nama="Partner trade", deskripsi="Selalu dekat rekan untuk trade kill.", grup="output", latih=True, konflik=["lurker"]),
    "multikill": T(nama="Multikill", deskripsi="Sering dapat 3K-4K dalam satu ronde.", grup="output", latih=False),
    # positioning / utility
    "lurker": T(nama="Lurker", deskripsi="Jarang ambil duel pembuka tapi tetap dapat kill: main sisi sepi dan timing.", grup="posisi", latih=True, konflik=["pembuka_agresif", "partner_trade"]),
    "anchor_kokoh": T(nama="Anchor kokoh", deskripsi="Tahan satu site sendirian dan jarang mati duluan.", grup="posisi", latih=True, konflik=["sentinel_agresif"]),
    "spesialis_retake": T(nama="Spesialis retake", deskripsi="Kuat di retake post-plant.", grup="posisi", latih=True),
    "off_angle": T(nama="Off-angle", deskripsi="Suka posisi tak terduga yang bikin lawan kaget.", grup="posisi", latih=True),
    "support_utility": T(nama="Pemain utility", deskripsi="Assist tinggi: flash, info, dan setup buat rekan.", grup="utility", latih=True),
    "lineup": T(nama="Lineup", deskripsi="Hafal lineup panjang untuk post-plant dan retake.", grup="utility", latih=True),
    "timing_smoke": T(nama="Timing smoke", deskripsi="Smoke selalu tepat waktu dan tempat.", grup="utility", latih=True),
    "pencari_info": T(nama="Pencari info", deskripsi="Utility info dipakai cerdas, tim jarang buta informasi.", grup="utility", latih=True),
    # tactics / leadership
    "igl_terstruktur": T(nama="IGL terstruktur", deskripsi="Playbook rapi dan default disiplin.", grup="taktik", latih=True, konflik=["igl_mid_round"]),
    "igl_mid_round": T(nama="IGL mid-round", deskripsi="Kuat baca situasi dan ubah rencana di tengah ronde.", grup="taktik", latih=True, konflik=["igl_terstruktur"]),
    "fake": T(nama="Jago fake", deskripsi="Suka fake eksekusi dan mind game.", grup="taktik", latih=True),
    "eco_ninja": T(nama="Raja eco", deskripsi="Berbahaya di ronde eco dan force buy.", grup="taktik", latih=True),
    "tempo_cepat": T(nama="Tempo cepat", deskripsi="Suka rush dan eksekusi cepat.", grup="taktik", latih=True, konflik=["sabar"]),
    "sabar": T(nama="Sabar", deskripsi="Main lambat, menunggu lawan buat kesalahan.", grup="taktik", latih=True, konflik=["tempo_cepat"]),
    # mental
    "clutch": T(nama="Clutch", deskripsi="Tenang di situasi 1vX, menang clutch di atas rata-rata.", grup="mental", latih=False),
    "big_match": T(nama="Pemain big match", deskripsi="Main lebih bagus di Masters dan Champions.", grup="mental", latih=False),
    "konsisten": T(nama="Konsisten", deskripsi="Jarang main jelek, performa stabil tiap map.", grup="mental", latih=False),
    "mudah_tilt": T(nama="Mudah tilt", deskripsi="Performa turun setelah kalah beberapa ronde beruntun.", grup="mental", latih=True, negatif=True),
    "pembakar_semangat": T(nama="Pembakar semangat", deskripsi="Komunikasi positif yang menaikkan moral tim.", grup="mental", latih=True),
    # maps
    "spesialis_{x}": T(nama="Spesialis {X}", deskripsi="Jauh lebih kuat di {X} daripada map lain.", grup="map", latih=True),
}
MEASURED_BAND = 0.88  # top 12% of the tier
MAX_TRAITS = 5
SIGNATURE_AGENTS_TO_OP = {"jett": 0.35, "chamber": 0.5}  # share of recent rounds that hints Operator use


def trait_entry(tid: str, source: str) -> dict:
    """Expanded catalog entry, e.g. "main_chamber" -> "Chamber main"."""
    key, x = tid, None
    for prefix in ("main_", "spesialis_"):
        if tid.startswith(prefix) and prefix + "{x}" in TRAITS and tid not in TRAITS:
            key, x = prefix + "{x}", tid[len(prefix):]
    t = TRAITS[key]
    fmt = (lambda s: s.replace("{X}", x.capitalize()).replace("{x}", x)) if x else (lambda s: s)
    return {"id": tid, "nama": fmt(t["nama"]), "deskripsi": fmt(t["deskripsi"]), "grup": t["grup"], "sumber": source}


def catalog() -> list[dict]:
    return [{"id": k, **{f: v for f, v in t.items()}, "latih": t.get("latih", True), "konflik": t.get("konflik", []),
             "negatif": t.get("negatif", False)} for k, t in TRAITS.items()]


def maps_from_raw(raw: dict | None, vlr_id: str | None) -> dict[str, dict]:
    """{map: {"vct": [rnd, rating, acs, agents], "vcl": [...]}} for one player."""
    out: dict[str, dict] = {}
    if not raw or not vlr_id:
        return out
    for mname, by_level in raw["data"].items():
        for level, rows in by_level.items():
            r = rows.get(vlr_id)
            if r:
                out.setdefault(mname, {})[level] = r
    return out


def per_map_stats(per_map: dict[str, dict]) -> dict[str, dict]:
    """{map: {rnd, rating, acs, kd}}, VCT and Challengers combined (round-weighted, unadjusted)."""
    out = {}
    for m, lv in sorted(per_map.items()):
        rows = [r for r in lv.values() if r[0] and r[1] is not None]
        n = sum(r[0] for r in rows)
        if not n:
            continue
        wavg = lambda i: round(sum(r[0] * r[i] for r in rows if r[i] is not None) / max(1, sum(r[0] for r in rows if r[i] is not None)), 3)
        out[m] = {"rnd": n, "rating": wavg(1), "acs": wavg(2), "kd": wavg(4) if len(rows[0]) > 4 else None}
    return out


def map_proficiency(per_map: dict[str, dict], all_maps: list[str]) -> tuple[dict[str, int], list[str]]:
    """(map -> 0-20, maps that are estimates)."""
    tot_r = tot_w = 0.0
    for lv in per_map.values():
        for level, (rnd, rating, _acs, _ag, *_rest) in lv.items():
            if rating is not None and rnd:
                w = rnd * (1 if level == "vct" else VCL_ROUND_WEIGHT)
                tot_r += rating * w
                tot_w += w
    avg = tot_r / tot_w if tot_w else None
    out, est = {}, []
    for m in all_maps:
        lv = per_map.get(m) or {}
        rounds = sum(r[0] * (1 if level == "vct" else VCL_ROUND_WEIGHT) for level, r in lv.items() if r[0])
        if rounds < 12 or avg is None:
            out[m] = NEW_MAP_DEFAULT
            est.append(m)
            continue
        rating = sum(r[1] * r[0] * (1 if level == "vct" else VCL_ROUND_WEIGHT)
                     for level, r in lv.items() if r[1] is not None and r[0]) / rounds
        perf = (rating - avg) * rounds / (rounds + MAP_PRIOR_ROUNDS)
        base = 5 + 3.4 * math.log2(1 + rounds / 60) + max(-3.0, min(3.0, perf * 20))
        out[m] = int(max(1, min(20, round(base))))
    return dict(sorted(out.items(), key=lambda kv: -kv[1])), est


def recent_agent_rounds(per_map: dict[str, dict]) -> dict[str, float]:
    agents: dict[str, float] = defaultdict(float)
    for lv in per_map.values():
        for level, (rnd, _rating, _acs, ag, *_rest) in lv.items():
            for name, pct in ag or []:
                if pct:
                    agents[name] += rnd * pct / 100 * (1 if level == "vct" else VCL_ROUND_WEIGHT)
    return dict(agents)


def agent_proficiency(recent: dict[str, float], career: list | None, player_rating: float | None) -> dict[str, int]:
    """0-20 per agent: recent rounds weigh fully, career rounds 0.25 (1.0 when there is no recent data); relative career rating +-2."""
    rating_of = {}
    rounds = defaultdict(float, recent)
    w = CAREER_AGENT_WEIGHT if recent else 1.0  # no recent split known: career is all we have
    for name, _maps, rnd, rating in career or []:
        rounds[name] += w * rnd
        rating_of[name] = rating
    out = {}
    for name, r in rounds.items():
        if r < 25:
            continue
        base = 4 + 3.3 * math.log2(1 + r / 120)
        if rating_of.get(name) is not None and player_rating:
            base += max(-2.0, min(2.0, (rating_of[name] - player_rating) * 10))
        out[name] = int(max(1, min(20, round(base))))
    return dict(sorted(out.items(), key=lambda kv: -kv[1]))


def _pct_rank(values: list[float]) -> dict[int, float]:
    order = sorted(range(len(values)), key=lambda i: values[i])
    n = max(1, len(values) - 1)
    return {i: k / n for k, i in enumerate(order)}


METRICS = {
    "open": lambda s: (s.get("fkpr") or 0) + (s.get("fdpr") or 0),
    "fkshare": lambda s: (s.get("fkpr") or 0) / max(1e-6, (s.get("fkpr") or 0) + (s.get("fdpr") or 0)),
    "fd": lambda s: s.get("fdpr") or 0,
    "hs": lambda s: s.get("hs") or 0,
    "kpr": lambda s: s.get("kpr") or 0,
    "adr": lambda s: s.get("adr") or 0,
    "apr": lambda s: s.get("apr") or 0,
    "kast": lambda s: s.get("kast") or 0,
    "clutch": lambda s: ((s.get("cl_won") or 0) + 3) / ((s.get("cl_played") or 0) + 30),
}


def assign_traits(players: list[dict], manual: dict[str, list[str]] | None = None, seed: int = 2027) -> None:
    """Fill ``p["trait"]`` (most distinctive first, max ``MAX_TRAITS``; manual ones always kept).

    Needs ``p["_pooled"]``, ``p["_recent_agents"]``, ``p["tier"]``, ``p["atribut"]``, ``p["tersembunyi"]``,
    ``p["map"]``, ``p["peran_utama"]``, ``p["igl"]``, optional ``p["_intl"]``.
    """
    rng = random.Random(seed)
    manual = {k.lower(): v for k, v in (manual or {}).items()}
    by_tier: dict[int, list[dict]] = defaultdict(list)
    for p in players:
        if p["_pooled"].get("rnd_efektif", 0) >= 300 and p["_pooled"].get("rating") is not None:
            by_tier[p["tier"]].append(p)
    pct: dict[str, dict[str, float]] = defaultdict(dict)
    for group in by_tier.values():
        by_role: dict[str, list[dict]] = defaultdict(list)
        for p in group:
            by_role[p["peran_utama"]].append(p)
        for key, f in METRICS.items():
            ranks = _pct_rank([f(p["_pooled"]) for p in group])
            for i, p in enumerate(group):
                pct[p["id"]][key] = ranks[i]
        for role_group in by_role.values():  # within-role ranks for role-shaped stats
            for key in ("open", "apr", "fd"):
                ranks = _pct_rank([METRICS[key](p["_pooled"]) for p in role_group])
                for i, p in enumerate(role_group):
                    pct[p["id"]]["role_" + key] = ranks[i]
    for p in players:
        got: list[tuple[float, str, str]] = []  # (strength, id, source)
        q = pct.get(p["id"])
        role = p.get("peran_utama")
        a, h = p["atribut"], p.get("tersembunyi") or {}
        if q:
            if q["open"] >= MEASURED_BAND:
                got.append((q["open"], "pembuka_agresif", "terukur"))
            if q["fkshare"] >= MEASURED_BAND and q["open"] >= 0.5:
                got.append((q["fkshare"] + 0.02, "raja_duel", "terukur"))
            if q["role_fd"] >= 0.92 and q["fkshare"] <= 0.35:
                got.append((0.8, "suka_overpeek", "terukur"))
            if q["hs"] >= MEASURED_BAND:
                got.append((q["hs"], "flick", "terukur"))
            if q["kpr"] >= 0.9:
                got.append((q["kpr"], "pemburu_kill", "terukur"))
            if q["adr"] >= 0.92 and q["kpr"] < 0.9:
                got.append((q["adr"] - 0.01, "mesin_damage", "terukur"))
            if q["clutch"] >= MEASURED_BAND and (p["_pooled"].get("cl_played") or 0) >= 60:
                got.append((q["clutch"], "clutch", "terukur"))
            if q["role_apr"] >= MEASURED_BAND:
                got.append((q["role_apr"] - 0.01, "support_utility", "terukur"))
            if q["kast"] >= 0.9:
                got.append((q["kast"] - 0.02, "selalu_berguna", "terukur"))
            if q["role_open"] <= 0.25 and q["kpr"] >= 0.5 and role != "duelist":
                got.append((0.82, "lurker", "turunan"))
            if role == "sentinel" and q["role_open"] >= 0.85:
                got.append((q["role_open"] - 0.03, "sentinel_agresif", "turunan"))
            if role == "sentinel" and q["role_fd"] <= 0.15 and q["kast"] >= 0.6:
                got.append((0.8, "anchor_kokoh", "turunan"))
            if role == "duelist" and q["role_apr"] >= 0.85 and q["kpr"] < 0.6:
                got.append((0.8, "duelis_pendukung", "turunan"))
            if q["kast"] >= 0.75 and role in ("duelist", "initiator") and q["role_open"] < 0.6:
                got.append((0.7, "partner_trade", "turunan"))
        recent = p.get("_recent_agents") or {}
        tot = sum(recent.values())
        if tot >= 300:
            top_agent, top_r = max(recent.items(), key=lambda kv: kv[1])
            if top_r / tot >= 0.45:
                got.append((0.84 + 0.1 * top_r / tot, "main_" + top_agent, "terukur"))
            cls = defaultdict(float)
            for ag, r in recent.items():
                cls[AGENT_CLASS.get(ag, "flex")] += r / tot
            if sum(1 for v in cls.values() if v >= 0.2) >= 3:
                got.append((0.9, "flex_agent", "terukur"))
            elif sum(1 for ag, r in recent.items() if r / tot >= 0.15) >= 4:
                got.append((0.78, "pool_luas", "terukur"))
            op_hint = sum(recent.get(ag, 0) / tot >= share for ag, share in SIGNATURE_AGENTS_TO_OP.items())
            if a.get("operator", 0) >= 14 and op_hint:
                got.append((0.83, "operator", "turunan"))
        # Map specialist: clearly better rating on one map than on the rest (not just played most).
        pm = (p.get("statistik") or {}).get("per_map") or {}
        if len(pm) >= 4:
            n_all = sum(v["rnd"] for v in pm.values())
            avg = sum(v["rnd"] * v["rating"] for v in pm.values()) / n_all
            best, v = max(pm.items(), key=lambda kv: (kv[1]["rating"] - avg) * kv[1]["rnd"] / (kv[1]["rnd"] + 150))
            gain = (v["rating"] - avg) * v["rnd"] / (v["rnd"] + 150)
            if v["rnd"] >= 200 and gain >= 0.07:
                got.append((0.79 + gain, "spesialis_" + best.lower(), "terukur"))
        intl = p.get("_intl")
        if intl and intl["rnd"] >= 400 and p["_pooled"].get("rating") and intl["rating"] - p["_pooled"]["rating"] >= 0.06:
            got.append((0.86, "big_match", "terukur"))
        if h.get("konsistensi", 0) >= 17:
            got.append((0.6, "konsisten", "turunan"))
        if p.get("igl"):
            got.append((0.75, "igl_mid_round" if a.get("game_sense", 10) >= 15 else "igl_terstruktur", "estimasi"))
        # Unmeasurable playstyles: rare draws, more likely with the matching attribute.
        draws = [
            ("fake", 0.02 + 0.006 * max(0, a.get("game_sense", 10) - 12)),
            ("eco_ninja", 0.025 + 0.006 * max(0, a.get("aim", 10) - 13)),
            ("sheriff", 0.03 + 0.008 * max(0, a.get("headshot", 10) - 13)),
            ("outlaw_marshal", 0.02 + 0.006 * max(0, a.get("operator", 10) - 12)),
            ("judge_dekat", 0.025 if role in ("sentinel", "controller") else 0.01),
            ("spray_transfer", 0.02 + 0.006 * max(0, a.get("spray_control", 10) - 13)),
            ("ronde_pistol", 0.03),
            ("jiggle_peek", 0.02 + 0.006 * max(0, a.get("movement", 10) - 13)),
            ("wide_swing", 0.03 if role in ("duelist", "initiator") else 0.01),
            ("off_angle", 0.03 if role == "sentinel" else 0.015),
            ("spesialis_retake", 0.03),
            ("lineup", 0.04 if role in ("initiator", "sentinel") else 0.0),
            ("timing_smoke", 0.05 if role == "controller" else 0.0),
            ("pencari_info", 0.05 if role == "initiator" else 0.0),
            ("tempo_cepat", 0.025), ("sabar", 0.025),
            ("mudah_tilt", 0.06 if h.get("temperamen", 12) <= 8 else 0.0),
            ("pembakar_semangat", 0.03 + 0.01 * max(0, a.get("komunikasi", 10) - 14)),
            ("multikill", 0.02 + (0.04 if q and q["kpr"] >= 0.8 else 0)),
        ]
        for tid, prob in draws:
            if rng.random() < prob:
                got.append((0.4 + rng.random() * 0.1, tid, "estimasi"))
        for tid in manual.get(p["nama"].lower(), []):
            got.append((2.0, tid, "manual"))
        # Strongest first, drop duplicates and conflicts with something already kept.
        got.sort(key=lambda g: -g[0])
        kept: list[tuple[str, str]] = []
        for _s, tid, src in got:
            base = tid if tid in TRAITS else ("main_{x}" if tid.startswith("main_") else "spesialis_{x}")
            if any(k == tid for k, _ in kept) or any(k in TRAITS[base].get("konflik", []) for k, _ in kept):
                continue
            if tid.startswith("main_") and any(k.startswith("main_") for k, _ in kept):
                continue
            kept.append((tid, src))
            if len(kept) >= MAX_TRAITS:
                break
        p["trait"] = [trait_entry(t, src) for t, src in kept]
