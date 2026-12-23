"""Roster corrections applied before the build (offseason realism).

1. Riot's Global Contract Database is official and often newer than Liquipedia team pages in the offseason.
   A player under an active GCD contract with a partner team is placed on that team, and removed from any
   other roster (a stale Challengers event roster, another partner page).
2. Free agents: players with real VCT rounds in 2025-26 that are on no roster in the snapshot
   (``raw/free_agents.json``) go to one pseudo-team per region, ``tipe = "free_agent"``, so the game can sign
   them. Their Liquipedia profiles are merged into the infobox table.
3. Rostered players whose Liquipedia page has no vlr id get the id found by searching Liquipedia for it.
"""
from __future__ import annotations

import re
import unicodedata

from . import offseason
from .reference import country_info

FREE_AGENT_TEAM = "Bebas transfer ({region})"


def _n(s: str | None) -> str:
    s = s or ""
    ascii_ = re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower())
    return ascii_ or re.sub(r"\s+", "", s.lower())  # handles in Thai/Japanese/Chinese script keep their own key


def _gcd_team(gcd_row: dict, teams: list[dict]) -> dict | None:
    name, tag = _n(gcd_row["team"]), _n(gcd_row["tag"])
    for t in teams:
        tn = _n(t["team"])
        if tn == name or tn.startswith(name) or name.startswith(tn):
            return t
    for t in teams:
        if tag and len(tag) >= 2 and _n(t["team"]).startswith(tag):
            return t
    return None


def _active_ids(team: dict) -> set[str]:
    return {_n(r["id"]) for tab in team.get("tables", []) if tab["h2"] == "Player Roster"
            for r in tab["rows"] if (tab.get("h3") or "Active").lower() == "active"}


def _staff_ids(team: dict) -> set[str]:
    return {_n(r["id"]) for tab in team.get("tables", []) if tab["h2"] != "Player Roster"
            for r in tab["rows"] if (tab.get("h3") or "Active").lower() == "active"}


def _drop_player(teams_raw: dict, handle: str, keep: dict) -> None:
    h = _n(handle)
    for t in teams_raw["teams"]:
        if t is keep:
            continue
        for tab in t.get("tables", []):
            if tab["h2"] == "Player Roster":
                tab["rows"] = [r for r in tab["rows"] if _n(r["id"]) != h]
    for t2 in teams_raw.get("tier2", []):
        t2["persons"] = [p for p in t2["persons"] if p.get("type") == "staff" or _n(p["id"]) != h]


def apply(teams_raw: dict, infobox: dict, gcd: list[dict], free_agents: dict | None, changes: dict | None = None,
          iso: dict[str, str] | None = None) -> dict:
    """Mutates ``teams_raw`` and ``infobox``. ``changes`` = raw/offseason.json, ``iso`` = flag code -> country name.
    Returns a report {gcd_moves, free_agents, vlr_linked, offseason}."""
    report = {"gcd_pindah": [], "bebas_transfer": 0, "vlr_ditautkan": []}
    page_by_handle: dict[str, str] = {}
    for page, ib in infobox.items():
        if ib:
            page_by_handle.setdefault(_n(ib.get("id") or page), page)
            for alt in re.split(r"[,;/]", ib.get("ids") or ""):
                if alt.strip():
                    page_by_handle.setdefault(_n(alt), page)
    fa = (free_agents or {}).get("players", {})
    for vid, f in fa.items():
        if f.get("page") and f.get("infobox"):
            infobox.setdefault(f["page"], f["infobox"])
            page_by_handle.setdefault(_n(f["infobox"].get("id") or f["page"]), f["page"])

    # 3. vlr ids for rostered pages that lack one (same page, or a unique page with the same handle).
    no_vlr: dict[str, list[str]] = {}
    for page, ib in infobox.items():
        if ib and not (ib.get("vlr") or "").strip():
            for h in {_n(ib.get("id") or page)} | {_n(a) for a in re.split(r"[,;/]", ib.get("ids") or "") if a.strip()}:
                no_vlr.setdefault(h, []).append(page)
    for vid, f in fa.items():
        page = f.get("page")
        handle = _n((f.get("infobox") or {}).get("id") or f["handle"])
        if not (page and page in no_vlr.get(_n(infobox.get(page, {}).get("id") or page), [])):
            cands = no_vlr.get(handle, [])
            page = cands[0] if len(cands) == 1 else None
        if page and not (infobox[page].get("vlr") or "").strip():
            infobox[page]["vlr"] = vid
            report["vlr_ditautkan"].append(page)

    # 1. GCD contracts.
    partners = [t for t in teams_raw["teams"] if t.get("partner_2027")]
    for g in gcd:
        if "PLAYER" not in g["role"] or (g.get("status") or "").lower() not in ("active", ""):
            continue
        team = _gcd_team(g, partners)
        if not team or _n(g["handle"]) in _active_ids(team) | _staff_ids(team):
            continue  # already there, or staff Riot registers as a player (e.g. a coach on the emergency list)
        page = page_by_handle.get(_n(g["handle"]))
        if page is None:  # a free agent known by its vlr name (e.g. "whzy" for Liquipedia's "whz")
            vid = next((v for v, f in fa.items() if _n(f["handle"]) == _n(g["handle"])), None)
            page = next((p for p, ib_ in infobox.items() if ib_ and (ib_.get("vlr") or "").strip() == vid), None) if vid else None
        ib = infobox.get(page) or {} if page else {}
        on_team = {r.get("page") for tab in team.get("tables", []) if tab["h2"] == "Player Roster" for r in tab["rows"]}
        if page and (page in on_team or _n(ib.get("id") or "") in _active_ids(team)):
            continue
        _drop_player(teams_raw, g["handle"], team)
        team["tables"].append({
            "h2": "Player Roster", "h3": "Active", "h4": "GCD", "hdr": ["ID", "Name", "", "Join Date"],
            "rows": [{"page": page or g["handle"], "id": ib.get("id") or g["handle"], "flag": ib.get("country"),
                      "cells": [ib.get("name") or "", "", _gcd_date(g.get("updated"))]}],
        })
        report["gcd_pindah"].append(f"{g['handle']} -> {team['team']}")

    # Announced moves newer than both snapshots, on top of everything above.
    off = report["offseason"] = offseason.apply(teams_raw, infobox, changes, iso or {})

    # 2. Free agents: whoever is still on no roster.
    rostered = set()
    for t in teams_raw["teams"]:
        rostered |= _active_ids(t) | {_n(r["id"]) for tab in t.get("tables", []) if tab["h2"] == "Player Roster"
                                       for r in tab["rows"]}
    for t2 in teams_raw.get("tier2", []):
        rostered |= {_n(p["id"]) for p in t2["persons"] if p.get("type") != "staff"} | {_n(r["id"]) for r in t2.get("roster", [])}
    coaches = _coaches(teams_raw, iso or {})
    by_region: dict[str, list[dict]] = {}
    for vid, f in fa.items():
        ib = f.get("infobox") or {}
        handle = ib.get("id") or f["handle"]
        if _n(handle) in rostered or (f.get("page") and f["page"] in infobox and f.get("rostered")):
            continue
        country = ib.get("country")
        if _is_coach(coaches, handle, country):
            continue  # stopped playing: works as a coach now
        region = country_info(country)[1] or f.get("region")
        if not region:
            continue
        by_region.setdefault(region, []).append({
            "page": f.get("page") or handle, "id": handle, "flag": country,
            "cells": [ib.get("name") or "", "", None], "vlr": vid})
        if f.get("page") is None:
            infobox.setdefault(handle, {"id": handle, "vlr": vid})
        rostered.add(_n(handle))
        report["bebas_transfer"] += 1
    pooled = {r["page"] for rows in by_region.values() for r in rows}
    for page, r in off["dilepas"].items():  # released by a club in the offseason file
        region = offseason.region_of({**r, "flag": r.get("flag") or (infobox.get(page) or {}).get("country")})
        if not region or page in pooled or _is_coach(coaches, r["id"], r.get("flag")):
            continue
        by_region.setdefault(region, []).append({"page": page, "id": r["id"], "flag": r.get("flag"), "cells": [r["name"], "", None]})
        report["bebas_transfer"] += 1
    for region, rows in sorted(by_region.items()):
        teams_raw["teams"].append({
            "region": region, "team": FREE_AGENT_TEAM.format(region=region), "type": "free_agent",
            "partner_2026": False, "partner_2027": False, "resolved": None, "first": None,
            "tables": [{"h2": "Player Roster", "h3": "Active", "h4": None, "hdr": ["ID", "Name", "", "Join Date"],
                        "rows": rows}],
        })
    return report


def _coaches(teams_raw: dict, iso: dict[str, str]) -> dict[str, list[str | None]]:
    """Normalized handle -> countries of the coaches and analysts who use it."""
    out: dict[str, list[str | None]] = {}
    for t in teams_raw["teams"]:
        for tab in t.get("tables", []):
            if tab["h2"] != "Player Roster":
                for r in tab["rows"]:
                    if r.get("id") and any(k in str(c).lower() for c in r.get("cells", []) for k in ("coach", "analyst", "instructor")):
                        out.setdefault(_n(r["id"]), []).append(country_info(r.get("flag"))[0])
    for t in teams_raw.get("tier2", []):
        for p in t["persons"]:
            if p.get("type") == "staff":
                out.setdefault(_n(p["id"]), []).append(country_info(iso.get((p.get("flag") or "").lower()))[0])
    return out


def _is_coach(coaches: dict[str, list[str | None]], handle: str, country: str | None) -> bool:
    """Same handle and the same (or an unstated) country."""
    mine = country_info(country)[0]
    return any(c is None or mine is None or c == mine for c in coaches.get(_n(handle), []))


def _gcd_date(d: str | None) -> str | None:
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", d or "")
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None
