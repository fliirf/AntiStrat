"""Hand-checked roster changes newer than the Liquipedia/GCD snapshots (``raw/offseason.json``).

Liquipedia team pages can only be re-fetched from a browser on a home network, and Riot's contract sheet
lags (the China tab by months). Announced signings are therefore kept in one dated, sourced file and applied
on top of both. For every team listed there, the lists are the *complete* roster:

* ``pemain`` starters, ``cadangan`` substitutes, ``tidak_aktif`` benched but contracted,
  ``kabar`` reported but not announced (used so the club is not empty, flagged ``roster_kabar``);
* a player moved to a listed team leaves every other roster;
* a player dropped from a listed team or a dissolved club, and on no other roster, becomes a free agent.
"""
from __future__ import annotations

import re

from .reference import country_info

HDR = ["ID", "Name", "", "Join Date"]
STATUS = (("pemain", "starter"), ("cadangan", "cadangan"), ("tidak_aktif", "tidak_aktif"), ("kabar", "starter"))


def norm(s: str | None) -> str:
    from .roster_fix import _n
    return _n(s)


def _clean(page: str | None) -> str | None:
    return None if not page or "page does not exist" in page else page


def _t2_page(p: dict) -> str:
    return p.get("link") or (p["id"][:1].upper() + p["id"][1:])


def _find(teams_raw: dict, name: str) -> tuple[dict | None, bool]:
    for t in teams_raw["teams"]:
        if t["team"] == name:
            return t, False
    for t in teams_raw.get("tier2", []):
        if t["team"] == name:
            return t, True
    return None, False


def _players(team: dict, tier2: bool, iso: dict[str, str]) -> list[dict]:
    """The team's players in one shape: {page, id, flag (country name), name, joined}."""
    out = []
    if tier2:
        for p in team["persons"]:
            if p.get("type") != "staff":
                out.append({"page": _t2_page(p), "id": p["id"], "flag": iso.get((p.get("flag") or "").lower()), "name": "", "joined": ""})
        return out
    for tab in team.get("tables", []):
        if tab["h2"] == "Player Roster":
            for r in tab["rows"]:
                if r.get("id"):
                    cells = r["cells"]
                    out.append({"page": _clean(r.get("page")) or r["id"], "id": r["id"], "flag": r.get("flag"),
                                "name": cells[0] if cells else "", "joined": (cells[-1] if cells else "") or ""})
    return out


def _set_players(team: dict, tier2: bool, rows: list[dict]) -> None:
    if tier2:  # tier-2 entries carry the same row shape as team pages from here on (build.tier2_as_team)
        team["persons"] = [p for p in team["persons"] if p.get("type") == "staff"]
        team["roster"] = rows
        return
    team["tables"] = [t for t in team.get("tables", []) if t["h2"] != "Player Roster"] + [roster_table(rows)]


def roster_table(rows: list[dict]) -> dict:
    return {"h2": "Player Roster", "h3": "Active", "h4": "Offseason", "hdr": HDR, "rows": [
        {"page": r["page"], "id": r["id"], "flag": r["flag"], "cells": [r["name"], "", r["joined"]],
         "status": r.get("status"), "kabar": r.get("kabar", False), "end": r.get("end")} for r in rows]}


def merge_infobox(infobox: dict, profil: dict) -> None:
    """Facts for players Liquipedia lacks or that are wrong there; a stated field replaces the old one."""
    for page, f in profil.items():
        infobox[page] = {**(infobox.get(page) or {}), **{k: v for k, v in f.items() if k != "sumber"}}


def apply(teams_raw: dict, infobox: dict, data: dict | None, iso: dict[str, str]) -> dict:
    """Mutates ``teams_raw``/``infobox``. Returns {pindah, dilepas: {page: row}, bubar, tidak_ditemukan}."""
    report = {"pindah": [], "dilepas": {}, "bubar": [], "tidak_ditemukan": []}
    if not data:
        return report
    merge_infobox(infobox, data.get("profil", {}))
    # a club with its own page is built from that page: its old event entry must not keep players "rostered"
    own_page = {norm(t["team"]) for t in teams_raw["teams"]}
    teams_raw["tier2"] = [t for t in teams_raw.get("tier2", []) if norm(t["team"]) not in own_page]
    released: dict[str, dict] = report["dilepas"]

    # Who is where now (before any change), and every known handle.
    before: dict[str, tuple[str, dict]] = {}
    by_team: dict[str, dict[str, dict]] = {}
    for group, tier2 in ((teams_raw["teams"], False), (teams_raw.get("tier2", []), True)):
        for t in group:
            for r in _players(t, tier2, iso):
                for h in (r["id"], (infobox.get(r["page"]) or {}).get("id")):
                    if h:
                        by_team.setdefault(t["team"], {}).setdefault(norm(h), r)
                before.setdefault(r["page"], (t["team"], r))
    pages: dict[str, list[str]] = {}
    for page, ib in infobox.items():
        if ib:
            for h in {ib.get("id") or page, page, *re.split(r"[,;/]", ib.get("ids") or "")}:
                if norm(h) and page not in pages.setdefault(norm(h), []):
                    pages[norm(h)].append(page)

    def resolve(team: str, handle: str) -> dict:
        h = norm(handle)
        ref = data.get("halaman", {}).get(f"{team}/{handle}")
        if ref and ref.startswith("@"):
            return dict(by_team[ref[1:]][h])
        if ref is None:
            if h in by_team.get(team, {}):
                return dict(by_team[team][h])
            on_teams = {r["page"]: r for rows in by_team.values() for k, r in rows.items() if k == h}
            if len(on_teams) == 1:
                return dict(next(iter(on_teams.values())))
            cand = [p for p in pages.get(h, []) if not on_teams or p in on_teams]
            if len(on_teams) > 1 and len(cand) != 1:
                raise ValueError(f"offseason.json: {handle} ({team}) is ambiguous: {sorted(on_teams)}; add it to 'halaman'")
            if cand:
                # an exact id beats an alternative id of somebody else
                ref = next((p for p in cand if norm((infobox[p] or {}).get("id") or p) == h), cand[0])
        ib = infobox.get(ref) or {}
        if ref in before:
            return dict(before[ref][1])
        if not ib:
            report["tidak_ditemukan"].append(f"{handle} ({team})")
        return {"page": ref or handle, "id": ib.get("id") or handle, "flag": ib.get("country"),
                "name": ib.get("romanized_name") or ib.get("name") or "", "joined": ""}

    new: dict[str, list[dict]] = {}
    ends = {norm(k): v for k, v in data.get("kontrak", {}).items() if not k.startswith("_")}
    for e in data["tim"]:
        rows, had = [], {r["page"] for r in by_team.get(e["tim"], {}).values()}
        for key, status in STATUS:
            for handle in e.get(key, []):
                r = resolve(e["tim"], handle)
                if r["page"] not in had:
                    r["joined"] = e["per"]
                    old = before.get(r["page"], ("-",))[0]
                    report["pindah"].append(f"{r['id']}: {old} -> {e['tim']}")
                r.update(status=status, kabar=key == "kabar", end=ends.get(norm(handle)))
                rows.append(r)
        new[e["tim"]] = rows
    placed = {r["page"]: name for name, rows in new.items() for r in rows}
    if len(placed) != sum(len(r) for r in new.values()):
        raise ValueError("offseason.json lists a player on two teams")

    gone = {b["tim"] for b in data.get("bubar", [])} | {a for a, _ in data.get("gabung", [])}
    dissolved = {b["tim"] for b in data.get("bubar", [])}
    merged_into = dict(data.get("gabung", []))
    known = {t["team"] for t in teams_raw["teams"] + teams_raw.get("tier2", [])}
    missing = (gone | set(merged_into.values())) - known - set(new)
    if missing:
        raise ValueError(f"offseason.json names unknown teams: {sorted(missing)}")

    # New clubs, then rosters.
    template = {t["team"]: t for t in teams_raw.get("tier2", [])}
    for e in data["tim"]:
        if e["tim"] not in known:
            src = template.get(next((a for a, b in merged_into.items() if b == e["tim"]), None), {})
            teams_raw.setdefault("tier2", []).append({
                "team": e["tim"], "region": e.get("region") or src["region"], "subregion": e.get("subregion") or src.get("subregion"),
                "source": e["sumber"][0], "edate": e["per"], "persons": []})
    for e in data["tim"]:
        t, tier2 = _find(teams_raw, e["tim"])
        for r in _players(t, tier2, iso):
            if r["page"] not in placed:
                released.setdefault(r["page"], {**r, "home": t["region"]})
        _set_players(t, tier2, new[e["tim"]])
        if tier2:
            t["edate"] = max(t["edate"], e["per"])
            t["roster_per"] = e["per"]
        else:
            t["roster_source"] = {"halaman": ", ".join(data["sumber"][s] for s in e["sumber"]), "tanggal": e["per"]}
        _staff(t, tier2, e)
    # Players who moved leave every other roster.
    for group, tier2 in ((teams_raw["teams"], False), (teams_raw.get("tier2", []), True)):
        for t in group:
            if t["team"] in new:
                continue
            if tier2:
                t["persons"] = [p for p in t["persons"] if p.get("type") == "staff" or _t2_page(p) not in placed]
            else:
                for tab in t.get("tables", []):
                    if tab["h2"] == "Player Roster":
                        tab["rows"] = [r for r in tab["rows"] if (_clean(r.get("page")) or r.get("id")) not in placed]
    # Dissolved and merged clubs.
    for group, tier2 in ((teams_raw["teams"], False), (teams_raw.get("tier2", []), True)):
        for t in [t for t in group if t["team"] in gone]:
            for r in _players(t, tier2, iso):
                released.setdefault(r["page"], {**r, "home": t["region"]})
            if t["team"] in dissolved and not tier2:
                t["bubar"] = True  # keeps its history for region strength; carries no roster or staff
                t["tables"] = []
            else:
                target, target_t2 = _find(teams_raw, merged_into.get(t["team"], ""))
                if tier2 and target:
                    _merge_staff(t, target, target_t2, iso)
                group.remove(t)
            report["bubar"].append(t["team"])
    # Still listed on some other (tier-2 event) roster -> not a free agent.
    still = set()
    for group, tier2 in ((teams_raw["teams"], False), (teams_raw.get("tier2", []), True)):
        for t in group:
            still |= {r["page"] for r in _players(t, tier2, iso)} | {r["page"] for r in t.get("roster", [])}
    for page in still:
        released.pop(page, None)
    for page, region in data.get("bebas", {}).items():
        if page not in still:
            ib = infobox[page]
            released.setdefault(page, {"page": page, "id": ib.get("id") or page, "flag": ib.get("country"),
                                       "name": ib.get("romanized_name") or ib.get("name") or "", "joined": ""})
            released[page]["region"] = region
    for old, name in data.get("nama", {}).items():
        t, _ = _find(teams_raw, old)
        t["team"] = name
    return report


def _staff(t: dict, tier2: bool, e: dict) -> None:
    out = {norm(x) for x in e.get("staf_keluar", [])}
    add = e.get("staf", [])
    names = out | {norm(n) for n, _ in add}
    has_head = any(r == "Head Coach" for _, r in add)
    if tier2:
        t["persons"] = [p for p in t["persons"] if p.get("type") != "staff" or not (
            norm(p["id"]) in names or (has_head and (p.get("role") or "").lower() in ("head coach", "coach")))]
        t["persons"] += [{"id": n, "role": r, "type": "staff"} for n, r in add]
        return
    flags = {}
    for tab in t.get("tables", []):
        if tab["h2"] == "Player Roster":
            continue
        keep = []
        for r in tab["rows"]:
            if norm(r.get("id")) in names:
                flags[norm(r["id"])] = r
            elif not (has_head and "head coach" in [str(c).lower() for c in r["cells"]]):
                keep.append(r)
        tab["rows"] = keep
    if add:
        rows = []
        for n, role in add:
            old = flags.get(norm(n))
            cells = old["cells"] if old else ["", "", e["per"]]
            rows.append({"page": old["page"] if old else n, "id": old["id"] if old else n, "flag": old["flag"] if old else None,
                         "cells": [cells[0], role, cells[-1]]})
        t.setdefault("tables", []).append({"h2": "Organization", "h3": "Active", "h4": "Offseason", "hdr": HDR, "rows": rows})


def _merge_staff(src: dict, dst: dict, dst_tier2: bool, iso: dict[str, str]) -> None:
    """Staff listed only on a duplicate event entry of a club go to the club itself."""
    staff = [p for p in src["persons"] if p.get("type") == "staff"]
    if dst_tier2:
        have = {norm(p["id"]) for p in dst["persons"]}
        dst["persons"] += [p for p in staff if norm(p["id"]) not in have]
        return
    have = {norm(r.get("id")) for tab in dst.get("tables", []) for r in tab["rows"]}
    rows = [{"page": _t2_page(p), "id": p["id"], "flag": iso.get((p.get("flag") or "").lower()),
             "cells": ["", (p.get("role") or "Coach").title(), ""]} for p in staff if norm(p["id"]) not in have]
    if rows:
        dst.setdefault("tables", []).append({"h2": "Organization", "h3": "Active", "h4": "Offseason", "hdr": HDR, "rows": rows})


def region_of(row: dict) -> str | None:
    """Market a free agent belongs to: stated, else his country's, else his last club's."""
    return row.get("region") or country_info(row.get("flag"))[1] or row.get("home")
