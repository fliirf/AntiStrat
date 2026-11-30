"""Raw snapshots -> game database (teams.json, players.json, staff.json).

    python -m antistrat.players.build            # writes antistrat/players/data/*.json
    python -m antistrat.players.build --csv DIR  # also writes flat CSVs to DIR (kept out of git)

Inputs (antistrat/players/raw/):
    teams.json    partnered-team list + current roster tables (Liquipedia)
    players.json  player infobox fields by Liquipedia page (Liquipedia)
    vlr.json      per-agent career stats by vlr id (vlr.gg)
    gcd.tsv       Riot's Global Contract Database (contract end, residency)
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import unicodedata
from datetime import date
from pathlib import Path

from . import club, liquipedia, vlr
from . import roster_fix, skills
from .attributes import build_attributes, growth_trend, level_offsets, pool_seasons, primary_role, region_offsets, season_row
from .reference import COUNTRIES, FLAG_CODES, country_info

ISO_TO_COUNTRY = {}
for _name, (_iso, _reg) in COUNTRIES.items():
    ISO_TO_COUNTRY.setdefault(_iso.lower(), _name)
ISO_TO_COUNTRY.update({"uk": "United Kingdom", "kr": "South Korea", "us": "United States", "tr": "Turkey"})

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
OUT = HERE / "data"
SEASON_START = date(2027, 1, 1)
SCHEMA_VERSION = 1

STAFF_KEYWORDS = ("coach", "analyst", "manager", "performance", "psycholog", "scout", "strateg", "director")
MIN_SALARY = 50_000


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def norm_handle(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower())


def _age(birth: str | None, on: date) -> int | None:
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", birth or "")
    if not m:
        return None
    y, mo, d = map(int, m.groups())
    if not mo or not d:
        return on.year - y
    return on.year - y - ((on.month, on.day) < (mo, d))


def _years_since(d: str | None, on: date) -> float | None:
    m = re.match(r"(\d{4})-(\d{2}|\?\?)", d or "")
    if not m:
        return None
    y = int(m.group(1))
    mo = int(m.group(2)) if m.group(2).isdigit() else 6
    return max(0.0, (on.year - y) + (on.month - mo) / 12)


def load_gcd(path: Path) -> list[dict]:
    rows, updated = [], None
    for line in path.read_text(encoding="utf-8").split("\n"):
        if line.startswith("# ") or not line.strip():
            continue
        if line.startswith("#"):
            updated = line[1:].strip()
            continue
        c = line.split("\t") + [""] * 8
        end = re.match(r"(\d{4})", c[5])
        rows.append({
            "league": c[0].strip(), "tag": c[1].strip(), "team": c[2].strip(), "handle": c[3].strip(),
            "role": c[4].strip().upper(), "end_year": int(end.group(1)) if end else None,
            "resident": {"resident": True, "non-resident": False}.get(c[6].strip().lower()),
            "status": c[7].strip(), "updated": updated,
        })
    return rows


def _col(table: dict, row: dict, name: str) -> str | None:
    hdr = table["hdr"]
    if name not in hdr:
        return None
    i = hdr.index(name) - 1  # cells exclude the ID column
    return row["cells"][i] if 0 <= i < len(row["cells"]) else None


def _position(table: dict, row: dict) -> str:
    """The unlabeled (or Position/Role) column: 'Substitute', 'Head Coach', ..."""
    hdr = table["hdr"]
    for j in range(len(hdr) - 1, 0, -1):
        if hdr[j] in ("", "Position", "Role") and j - 1 < len(row["cells"]):
            v = row["cells"][j - 1]
            if v and not re.match(r"\d{4}-", v):
                return v
    return ""


def roster_entries(team: dict) -> tuple[list[dict], list[dict]]:
    """Players and staff currently attached to a team page."""
    players, staff = [], []
    for t in team.get("tables", []):
        section = (t.get("h3") or "Active").lower()
        for r in t["rows"]:
            if not r.get("id"):
                continue
            entry = {
                "page": r.get("page"), "handle": r["id"], "flag": r.get("flag"),
                "full_name": _col(t, r, "Name"), "joined": (_col(t, r, "Join Date") or "").split(" ")[0] or None,
                "position": _position(t, r), "section": section,
            }
            if t["h2"] == "Player Roster":
                players.append(entry)
            elif any(k in entry["position"].lower() for k in STAFF_KEYWORDS):
                staff.append(entry)
    return players, staff


def tier2_as_team(t2: dict) -> dict:
    """A tier-2 participant entry -> same shape as a scraped team page (so one code path builds both)."""
    def flag_name(code):
        return ISO_TO_COUNTRY.get((code or "").lower()) or None

    players, staff = [], []
    for p in t2["persons"]:
        page = p.get("link") or (p["id"][:1].upper() + p["id"][1:])
        if p.get("type") == "staff":
            staff.append({"page": page, "id": p["id"], "flag": flag_name(p.get("flag")),
                          "cells": ["", (p.get("role") or "Coach").title(), ""]})
        else:
            pos = "Substitute" if (p.get("status") or "").lower() in ("sub", "substitute") else ""
            players.append({"page": page, "id": p["id"], "flag": flag_name(p.get("flag")), "cells": ["", pos, ""]})
    hdr = ["ID", "Name", "", "Join Date"]
    return {
        "team": t2["team"], "region": t2["region"], "subregion": t2.get("subregion"), "tier": 2,
        "roster_source": {"halaman": t2["source"], "tanggal": t2["edate"]},
        "tables": [{"h2": "Player Roster", "h3": "Active", "hdr": hdr, "rows": players},
                   {"h2": "Organization", "h3": "Active", "hdr": hdr, "rows": staff}],
    }


def roster_status(entry: dict, gcd_row: dict | None = None) -> str:
    pos, sec = entry["position"].lower(), entry["section"]
    if gcd_row and ("RESERVE" in gcd_row["role"] or gcd_row["status"].lower() == "reserve"):
        return "cadangan"  # Riot registers the player as reserve
    if "inactive" in sec or "inactive" in pos or "benched" in pos:
        return "tidak_aktif"
    if "loan" in pos or "loan" in sec:
        return "dipinjamkan"
    if "stand" in pos or "stand-in" in sec:
        return "stand_in"
    if "sub" in pos or "reserve" in pos or "two-way" in pos:
        return "cadangan"
    return "starter"


def salary_estimate(ca: int, region: str) -> int:
    """Rough annual salary (USD). Public numbers are rare, so this is a stated estimate:
    league minimum ~50k, stars a few hundred k; China/Pacific scaled down a bit."""
    scale = {"Americas": 1.0, "EMEA": 0.85, "Pacific": 0.75, "China": 0.8}.get(region, 0.8)
    raw = MIN_SALARY + max(0, ca - 110) ** 2 * 45
    return int(round(max(MIN_SALARY, raw * scale) / 1000) * 1000)


def build(raw_dir: Path = RAW, out_dir: Path = OUT, csv_dir: Path | None = None) -> dict:
    teams_raw = json.loads((raw_dir / "teams.json").read_text(encoding="utf-8"))
    infobox = json.loads((raw_dir / "players.json").read_text(encoding="utf-8"))["players"]
    vlr_raw = json.loads((raw_dir / "vlr.json").read_text(encoding="utf-8"))["players"]
    gcd = load_gcd(raw_dir / "gcd.tsv")
    fa_path = raw_dir / "free_agents.json"
    roster_report = roster_fix.apply(teams_raw, infobox, gcd,
                                     json.loads(fa_path.read_text(encoding="utf-8")) if fa_path.exists() else None)
    season_path = raw_dir / "vlr_season.json"
    season_raw = json.loads(season_path.read_text(encoding="utf-8")) if season_path.exists() else {"data": {}}
    season_sets = season_raw["data"]
    offsets = level_offsets(season_sets)
    # Players without a vlr id on Liquipedia: match a stats row by handle when exactly one vlr id has it.
    vm_path = raw_dir / "vlr_manual.json"  # handle -> vlr id for players without a Liquipedia page
    vlr_manual = {norm_handle(k): v for k, v in (json.loads(vm_path.read_text(encoding="utf-8")) if vm_path.exists() else {}).items()
                  if not k.startswith("_")}
    by_name: dict[str, set[str]] = {}
    for rows in season_sets.values():
        for vid, row in rows.items():
            by_name.setdefault(norm_handle(row[0]), set()).add(vid)
    gcd_by_handle: dict[str, list[dict]] = {}
    for g in gcd:
        gcd_by_handle.setdefault(norm_handle(g["handle"]), []).append(g)

    tier1 = [{**t, "tier": 1 if t.get("partner_2027") else 2} for t in teams_raw["teams"]]
    t1_names = {norm_handle(t["team"]) for t in tier1}
    t1_players = {norm_handle(r["id"]) for t in tier1 for tab in t.get("tables", [])
                  if tab["h2"] == "Player Roster" for r in tab["rows"]}
    tier2 = []
    for t2 in sorted(teams_raw.get("tier2", []), key=lambda x: x["edate"], reverse=True):
        names = [norm_handle(p["id"]) for p in t2["persons"] if p.get("type") != "staff"]
        if norm_handle(t2["team"]) in t1_names or sum(n in t1_players for n in names) >= 3:
            continue  # a partner team (or its roster) listed in a qualifier: the team page is fresher
        tier2.append(tier2_as_team(t2))

    teams, players, staff = [], [], []
    seen_pages: dict[str, dict] = {}
    seen_staff: set[str] = set()
    used_tids: set[str] = set()
    for t in tier1 + tier2:
        tid = "t_" + slug(t["team"])
        if tid in used_tids:
            tid += "_" + slug(t.get("subregion") or t["region"])
        used_tids.add(tid)
        hq_iso = FLAG_CODES.get(t.get("hq_country", ""), (t.get("hq_country") or "").upper()) or None
        team = {
            "id": tid, "nama": t["team"], "halaman_liquipedia": t.get("resolved") or t["team"],
            "region": t["region"], "subregion": t.get("subregion"), "tier": t["tier"],
            "roster_sumber": t.get("roster_source") or {"halaman": t.get("resolved") or t["team"], "tanggal": None},
            "partner_2026": t.get("partner_2026", False),
            "partner_2027": t.get("partner_2027", False), "tipe": t.get("type"),
            "musim_pertama": t.get("first"), "pemilik": t.get("owner"),
            "markas": {"kota": t.get("hq_city"), "negara": hq_iso}, "pemain": [], "staf": [],
        }
        ps, ss = roster_entries(t)
        team_norm = norm_handle(t["team"])
        for e in ps:
            page = e["page"] or e["handle"]
            if "page does not exist" in page:
                page = e["handle"]
            if page in seen_pages:  # listed twice (loan, moved mid-season): tier-1 page / latest event wins
                continue
            ib = infobox.get(page) or {}
            pid = "p_" + slug(ib.get("id") or e["handle"])
            if any(p["id"] == pid for p in players):
                pid += "_" + slug(page)
            country_name = ib.get("country") or e["flag"]
            iso, home_region = country_info(country_name)
            extra = [country_info(ib[k])[0] or ib[k] for k in ("country2", "country3") if ib.get(k)]
            g_rows = gcd_by_handle.get(norm_handle(e["handle"]), [])
            g = next((x for x in g_rows if "PLAYER" in x["role"] and (
                norm_handle(x["team"]) in team_norm or team_norm in norm_handle(x["team"]) or
                x["league"].lower().startswith(t["region"].lower()[:4]))), None)
            resident = g["resident"] if g else None
            if resident is None:
                resident = home_region == t["region"] if home_region else None
            residency = t["region"] if resident else home_region
            vid = (ib.get("vlr") or "").strip() or vlr_manual.get(norm_handle(ib.get("id") or e["handle"]))
            roles_lp = (ib.get("roles") or "") + "," + (ib.get("role") or "") + "," + (ib.get("role2") or "")
            igl = "igl" in roles_lp.lower() or "in-game leader" in roles_lp.lower()
            if not vid:
                cand = by_name.get(norm_handle(ib.get("id") or e["handle"]), set())
                vid = next(iter(cand)) if len(cand) == 1 else None
                vid_matched = bool(vid)
            else:
                vid_matched = False
            vsum = vlr_raw.get(vid) if vid else None
            seasons = {k: rows[vid] for k, rows in season_sets.items() if vid and vid in rows}
            pooled = pool_seasons(vsum, seasons, offsets, t["tier"])
            intl_rows = [r for r in (season_row(seasons[k]) for k in sorted(seasons) if k.split("_", 1)[1] in ("champions", "masters"))
                         if r["rating"] is not None and r["rnd"]]
            intl = None
            if intl_rows:
                n = sum(r["rnd"] for r in intl_rows)
                intl = {"rnd": n, "rating": sum(r["rnd"] * r["rating"] for r in intl_rows) / n}
            prole = primary_role(pooled.get("role_shares") or {})
            if prole == "flex" and not pooled.get("rnd"):
                lp_role = next((r for r in ("duelist", "initiator", "controller", "sentinel") if r in roles_lp.lower()), None)
                prole = lp_role or "flex"
            p = {
                "id": pid, "nama": ib.get("id") or e["handle"],
                "nama_lengkap": ib.get("romanized_name") or e["full_name"] or ib.get("name"),
                "tanggal_lahir": ib.get("birth_date") if re.match(r"\d{4}-\d{2}-\d{2}", ib.get("birth_date", "")) else None,
                "umur": _age(ib.get("birth_date"), SEASON_START),
                "negara": iso, "negara_nama": country_name, "kewarganegaraan_lain": extra,
                "residensi": residency, "status_impor": (residency != t["region"]) if residency else None,
                "tim": tid, "tier": t["tier"], "status_roster": "bebas" if t.get("type") == "free_agent" else roster_status(e, g), "bergabung": e["joined"],
                "peran_utama": prole, "peran": [prole] + (["igl"] if igl else []), "igl": igl,
                "agent": {}, "map": {},
                "kontrak": {
                    "tim": tid,
                    "habis": f"{g['end_year']}-12" if g and g["end_year"] else None,
                    "sumber": "riot_gcd" if g and g["end_year"] else None,
                    "gcd_diperbarui": g["updated"] if g else None,
                    "gaji_tahunan": None, "gaji_estimasi": True, "buyout": None,
                },
                "statistik": None if not pooled.get("rnd") else {
                    "sumber": "vlr.gg: " + ", ".join(pooled["sets"]) + " (disesuaikan ke level VCT)",
                    **{k: (round(v, 3) if isinstance(v, float) else v) for k, v in pooled.items() if k != "sets"},
                    "musim": {k: {c: (round(v, 3) if isinstance(v, float) else v)
                                  for c, v in season_row(row).items() if c != "agents"}
                              for k, row in sorted(seasons.items())},
                },
                "sumber": {"liquipedia": page if ib else None, "vlr_id": vid, "vlr_cocok_nama": vid_matched},
                "_pooled": pooled, "_intl": intl, "_seasons": seasons, "_vsum": vsum, "_tenure_years": _years_since(e["joined"], SEASON_START),
            }
            seen_pages[page] = p
            players.append(p)
            team["pemain"].append(pid)
        for e in ss:
            sid = "s_" + slug(e["handle"])
            if sid in seen_staff:
                continue
            seen_staff.add(sid)
            g = next((x for x in gcd_by_handle.get(norm_handle(e["handle"]), []) if "PLAYER" not in x["role"]), None)
            iso, _ = country_info(e["flag"])
            staff.append({
                "id": sid, "nama": e["handle"], "nama_lengkap": e["full_name"], "negara": iso,
                "negara_nama": e["flag"], "tim": tid, "jabatan": e["position"], "bergabung": e["joined"],
                "kontrak_habis": f"{g['end_year']}-12" if g and g["end_year"] else None,
                "sumber": {"liquipedia": e["page"]},
            })
            team["staf"].append(sid)
        if team["pemain"] or team["tier"] == 1 or team["partner_2026"]:
            teams.append(team)
        else:  # every player already belongs to another team: drop the empty shell and its staff
            staff = [s for s in staff if s["tim"] != tid]

    # A vlr id matched by handle only counts if no other player claims the same id.
    vid_count: dict[str, int] = {}
    for p in players:
        if p["sumber"]["vlr_id"]:
            vid_count[p["sumber"]["vlr_id"]] = vid_count.get(p["sumber"]["vlr_id"], 0) + 1
    for p in players:
        if p["sumber"]["vlr_cocok_nama"] and vid_count[p["sumber"]["vlr_id"]] > 1:
            p["sumber"].update(vlr_id=None, vlr_cocok_nama=False)
            p["statistik"], p["_pooled"], p["_intl"], p["_seasons"], p["_vsum"] = None, {"rnd": 0}, None, {}, None
    # Same vlr id on two Liquipedia pages: a redirect pair for one person listed by two tier-2 event rosters
    # (same handle) -> keep the first (tier-1 teams come first); otherwise a wrong id on a page -> keep it on the
    # player whose handle matches the vlr name only.
    by_vid: dict[str, list[dict]] = {}
    for p in players:
        if p["sumber"]["vlr_id"]:
            by_vid.setdefault(p["sumber"]["vlr_id"], []).append(p)
    drop: set[str] = set()
    for vid, group in by_vid.items():
        if len(group) < 2:
            continue
        vname = next((norm_handle(rows[vid][0]) for rows in season_sets.values() if vid in rows), None)
        keep = next((p for p in group if norm_handle(p["nama"]) == vname), group[0])
        for p in group:
            if p is keep:
                continue
            if norm_handle(p["nama"]) == norm_handle(keep["nama"]):
                drop.add(p["id"])
            else:
                p["sumber"].update(vlr_id=None, vlr_cocok_nama=False)
                p["statistik"], p["_pooled"], p["_intl"], p["_seasons"], p["_vsum"] = None, {"rnd": 0}, None, {}, None
    if drop:
        players = [p for p in players if p["id"] not in drop]
        for t in teams:
            t["pemain"] = [i for i in t["pemain"] if i not in drop]

    results_path = raw_dir / "results.json"
    results = json.loads(results_path.read_text(encoding="utf-8")) if results_path.exists() else None
    current: dict[str, list] = {}
    team_name = {t["id"]: t["nama"] for t in teams}
    for p in players:
        current.setdefault(team_name[p["tim"]], []).append((p["sumber"]["liquipedia"] or p["nama"], p["bergabung"]))
    prestige = club.player_prestige(results["events"], current) if results else {}
    for p in players:
        pr = prestige.get(club._key(p["sumber"]["liquipedia"] or p["nama"])) or prestige.get(club._key(p["nama"]))
        p["_prestige"] = pr["skor"] if pr else 0.0
        p["prestasi"] = sorted(pr["prestasi"], key=lambda x: x["event"], reverse=True) if pr else []

    # Players without a birth date: estimate age from their debut year (pros usually debut at ~18).
    for p in players:
        if p["umur"] is not None:
            continue
        ib = infobox.get(p["sumber"]["liquipedia"] or "") or {}
        m = re.search(r"(20\d\d)", ib.get("years_active") or "")
        first = int(m.group(1)) if m else min((int(k[:4]) for k in p["_seasons"]), default=None)
        p["_umur_perkiraan"] = max(16, min(30, SEASON_START.year - first + 18)) if first else (21 if p["tier"] == 2 else 23)
        p["umur_perkiraan"] = p["_umur_perkiraan"]

    # Region strength, then re-pool every player's stats with it.
    region_of = {t["id"]: t["region"] for t in teams}
    reg_off = region_offsets([(region_of[p["tim"]], p["_seasons"]) for p in players if p["_seasons"]],
                             results_score=club.region_results(results["events"], teams) if results else None)
    for p in players:
        if p["_seasons"] or p["_pooled"].get("rnd"):
            p["_pooled"] = pool_seasons(p["_vsum"], p["_seasons"], offsets, p["tier"], reg_off.get(region_of[p["tim"]]))
            p["_trend"] = growth_trend(p["_seasons"], offsets, p["tier"], reg_off.get(region_of[p["tim"]]))
            if p["statistik"]:
                p["statistik"]["tren"] = p["_trend"]
            if p["statistik"]:
                p["statistik"].update({k: (round(v, 3) if isinstance(v, float) else v)
                                       for k, v in p["_pooled"].items() if k != "sets"})

    # Maps and recent agent pool from the per-map vlr stats.
    maps_path = raw_dir / "vlr_maps.json"
    maps_raw = json.loads(maps_path.read_text(encoding="utf-8")) if maps_path.exists() else None
    all_maps = sorted(maps_raw["data"]) if maps_raw else []
    for p in players:
        per_map = skills.maps_from_raw(maps_raw, p["sumber"]["vlr_id"])
        p["_recent_agents"] = skills.recent_agent_rounds(per_map)
        p["agent"] = skills.agent_proficiency(p["_recent_agents"], (p["_vsum"] or {}).get("agents"),
                                              p["_pooled"].get("rating"))
        if all_maps:
            p["map"], p["_map_est"] = skills.map_proficiency(per_map, all_maps)
        if p["statistik"] and per_map:
            p["statistik"]["per_map"] = skills.per_map_stats(per_map)

    # Photos and logos: URLs + file page only (no image files in the repo); the game downloads and caches them.
    media_path = raw_dir / "media.json"
    media = json.loads(media_path.read_text(encoding="utf-8")) if media_path.exists() else {"pages": {}, "files": {}}

    def _img(fname):
        if fname and fname.startswith("VALORANT "):  # Liquipedia's game/league placeholder, not the team's logo
            return None
        f = media["files"].get(fname) if fname else None
        return None if not f else {"url": f["url"], "lebar": f.get("w"), "tinggi": f.get("h"), "halaman_file": f.get("desc"),
                                    "lisensi": f.get("license"), "pembuat": f.get("artist")}

    for p in players:
        m = media["pages"].get(p["sumber"]["liquipedia"] or "") or {}
        p["foto"] = _img(m.get("image"))
    for t in teams:
        m = media["pages"].get(t.get("halaman_liquipedia") or "") or {}
        logo = {"terang": _img(m.get("image")), "gelap": _img(m.get("imagedark"))}
        t["logo"] = logo if any(logo.values()) else None

    build_attributes(players)
    manual_path = raw_dir / "trait_manual.json"
    manual = json.loads(manual_path.read_text(encoding="utf-8")) if manual_path.exists() else {}
    skills.assign_traits(players, {k: v for k, v in manual.items() if not k.startswith("_")})
    for p in players:
        if p.get("_map_est"):
            p["estimasi"] = p["estimasi"] + [f"map:{m}" for m in p["_map_est"]]
    for p in players:
        team_region = next(t["region"] for t in teams if t["id"] == p["tim"])
        p["kontrak"]["gaji_tahunan"] = salary_estimate(p["ca"], team_region)
        p.pop("_pooled")
        p.pop("_intl", None)
        p.pop("_prestige", None)
        p.pop("_seasons", None)
        p.pop("_vsum", None)
        p.pop("_recent_agents", None)
        p.pop("_map_est", None)
        p.pop("_trend", None)
        p.pop("_umur_perkiraan", None)
        p.pop("_tenure_years")

    for p in players:  # free agents hold no contract; gaji_tahunan stays as the asking wage
        if p["status_roster"] == "bebas":
            p["kontrak"]["tim"] = None
            p["kontrak"]["buyout"] = None

    if results_path.exists():
        econ = club.team_economy(teams, players, results["events"])
        for t in teams:
            if t.get("tipe") == "free_agent":  # a pool, not a club: no economy, players unsigned
                t.update({k: None for k in econ[t["id"]]})
            else:
                t.update(econ[t["id"]])

    meta = {
        "schema_version": SCHEMA_VERSION,
        "dibuat": date.today().isoformat(),
        "musim_mulai": SEASON_START.isoformat(),
        "snapshot": {
            "liquipedia": teams_raw.get("fetched"), "vlr": json.loads((raw_dir / "vlr.json").read_text(encoding="utf-8")).get("fetched"),
            "gcd": sorted({g["updated"] for g in gcd if g["updated"]}),
        },
        "kekuatan_region": {r: round(v["rating"], 3) for r, v in sorted(reg_off.items())},
        "results_snapshot": json.loads(results_path.read_text(encoding="utf-8")).get("fetched") if results_path.exists() else None,
        "atribusi": [liquipedia.ATTRIBUTION, vlr.ATTRIBUTION,
                     "Riot Games VCT Global Contract Database (public sheet)"],
        "lisensi": "Data from Liquipedia is CC-BY-SA 3.0; this derived file is shared under the same license.",
        "gambar": "foto/logo hanya berupa URL Liquipedia Commons. Hak cipta tetap milik fotografer/pemilik merek; "
                  "lihat halaman_file untuk lisensi, tampilkan kredit, unduh dan cache di perangkat, jangan didistribusikan ulang.",
        "jumlah": {"tim": len(teams), "pemain": len(players), "staf": len(staff),
                   "tim_tier1": sum(t["tier"] == 1 for t in teams), "tim_tier2": sum(t["tier"] == 2 for t in teams)},
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    club.staff_ratings(staff, teams, results["events"] if results else None)
    for name, rows in (("teams", teams), ("players", players), ("staff", staff)):
        (out_dir / f"{name}.json").write_text(
            json.dumps({"meta": meta, name: rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
        )
    (out_dir / "traits.json").write_text(json.dumps({"meta": {"versi_skema": meta.get("versi_skema"),
        "catatan": "Katalog trait. id dengan {x} adalah template per agent (main_{x}) atau map (spesialis_{x})."},
        "traits": skills.catalog()}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if csv_dir:
        write_csv(Path(csv_dir), teams, players, staff)
    return meta


def write_csv(csv_dir: Path, teams, players, staff) -> None:
    from .attributes import HIDDEN, VISIBLE

    csv_dir.mkdir(parents=True, exist_ok=True)
    cols = ["id", "nama", "nama_lengkap", "umur", "negara", "residensi", "status_impor", "tim",
            "status_roster", "peran_utama", "igl", "ca", "pa", "kontrak_habis", "gaji_tahunan"]
    with open(csv_dir / "players.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols + list(VISIBLE) + list(HIDDEN) + ["agent_utama"])
        for p in players:
            w.writerow([p["id"], p["nama"], p["nama_lengkap"], p["umur"], p["negara"], p["residensi"],
                        p["status_impor"], p["tim"], p["status_roster"], p["peran_utama"], p["igl"], p["ca"],
                        p["pa"], p["kontrak"]["habis"], p["kontrak"]["gaji_tahunan"]]
                       + [p["atribut"][a] for a in VISIBLE] + [p["tersembunyi"][h] for h in HIDDEN]
                       + [",".join(list(p["agent"])[:3])])
    with open(csv_dir / "teams.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "nama", "region", "partner_2026", "partner_2027", "jumlah_pemain", "jumlah_staf"])
        for t in teams:
            w.writerow([t["id"], t["nama"], t["region"], t["partner_2026"], t["partner_2027"],
                        len(t["pemain"]), len(t["staf"])])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", type=Path, default=RAW)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--csv", type=Path, default=None, help="also write flat CSVs here (outside git)")
    args = ap.parse_args()
    meta = build(args.raw, args.out, args.csv)
    print(json.dumps(meta["jumlah"]))


if __name__ == "__main__":
    main()
