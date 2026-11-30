"""Fetch raw snapshots for the player database (run on a machine that can reach the sites).

    python -m antistrat.players.fetch --cache ~/.cache/vm26            # all sources
    python -m antistrat.players.fetch --cache ~/.cache/vm26 --skip-vlr
    python -m antistrat.players.build                                   # then build

Writes antistrat/players/raw/{teams,players,vlr}.json. The Riot GCD sheet is
read as CSV (gcd.tsv). A full first run takes ~30 min because Liquipedia
allows one page render per 30 s; later runs reuse the cache.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import urllib.request
from datetime import date
from pathlib import Path

from .liquipedia import (
    LiquipediaClient, extract_roster_tables, merge_partner_lists, parse_partner_list, parse_player_infobox,
    prefix_titles, select_tier2,
)
from .vlr import VlrClient, parse_player_page, summarize

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
SEASONS = (2026, 2027)
GCD_BASE = ("https://docs.google.com/spreadsheets/d/e/2PACX-1vRmmWiBmMMD43m5VtZq54nKlmj0ZtythsA1qCpegwx-"
            "iRptx2HEsG0T3cQlG1r2AIiKxBWnaurJZQ9Q/pub?output=csv&single=true&gid=")
GCD_TABS = ("0", "1474170664", "1819901194", "1856086064")  # EMEA, CN, PACIFIC, AMERICAS


def fetch_teams(lp: LiquipediaClient) -> dict:
    titles = [f"VCT/{s}/Partnered Teams" for s in SEASONS]
    text = lp.wikitext(titles)
    teams = merge_partner_lists({s: parse_partner_list(text[f"VCT/{s}/Partnered Teams"]) for s in SEASONS})
    for t in teams:
        resolved, html = lp.parsed_html(t["team"])
        t["resolved"] = resolved
        t["tables"] = extract_roster_tables(html)
        print(f"  roster {t['team']}: {sum(len(x['rows']) for x in t['tables'])} rows", flush=True)
    tier2 = fetch_tier2(lp)
    return {"fetched": date.today().isoformat(), "source": "liquipedia", "teams": teams, "tier2": tier2}


TIER2_SKIP = ("Statistics", "Results", "Circuit Points", "League Points", "EMEA Points", "Weekly",
              "Showmatch", "Open Qualifier", "Swiss Stage", "Round ")


def fetch_tier2(lp: LiquipediaClient) -> list[dict]:
    """Tier 2 = Challengers (VCL 2026) league teams + A-tier 2027 Kickoff qualifier teams."""
    titles = [t for t in prefix_titles(lp, "VCL/2026/") + prefix_titles(lp, "VCT/2027/")
              if (t.startswith("VCL/") or "/Kickoff" in t) and not any(s in t for s in TIER2_SKIP)]
    return select_tier2(lp.wikitext(titles))


def player_pages(teams: dict) -> list[str]:
    pages = []
    for t in teams["teams"]:
        for tab in t["tables"]:
            if tab["h2"] == "Player Roster":
                pages += [r["page"] for r in tab["rows"] if r.get("page") and "page does not exist" not in r["page"]]
    for t in teams.get("tier2", []):
        pages += [person_page(p) for p in t["persons"] if p.get("type") != "staff"]
    return sorted(set(pages))


def person_page(p: dict) -> str:
    return p.get("link") or (p["id"][:1].upper() + p["id"][1:])


def fetch_players(lp: LiquipediaClient, teams: dict) -> dict:
    text = lp.wikitext(player_pages(teams))
    out = {}
    for page in player_pages(teams):
        ib = parse_player_infobox(text.get(page, ""))
        out[page] = ib
    return {"fetched": date.today().isoformat(), "source": "liquipedia", "players": out}


def fetch_vlr(vc: VlrClient, players: dict) -> dict:
    out = {}
    ids = sorted({(ib or {}).get("vlr") for ib in players["players"].values()} - {None, ""})
    for i, vid in enumerate(ids):
        out[vid] = summarize(parse_player_page(vc.player_html(vid)))
        if i % 25 == 0:
            print(f"  vlr {i}/{len(ids)}", flush=True)
    return {"fetched": date.today().isoformat(), "source": "vlr.gg", "timespan": "all", "players": out}


def fetch_gcd() -> str:
    lines = ["# Riot Games VCT Global Contract Database (public sheet). Contact info and legal names dropped.",
             "# '#<date>' lines = \"Last Update\" of the next league tab. Columns: league tag team handle role end resident status"]
    for gid in GCD_TABS:
        with urllib.request.urlopen(GCD_BASE + gid, timeout=60) as r:
            rows = list(csv.reader(io.StringIO(r.read().decode("utf-8"))))
        lines.append("#" + rows[0][1])
        for c in rows[2:]:
            c = c + [""] * 11
            if c[2].strip():
                lines.append("\t".join(x.strip().replace("\t", " ") for x in (c[0], c[9], c[1], c[2], c[3], c[6], c[7], c[8])))
    return "\n".join(lines) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, required=True, help="HTTP cache directory (outside the repo)")
    ap.add_argument("--raw", type=Path, default=RAW)
    ap.add_argument("--skip-vlr", action="store_true")
    ap.add_argument("--skip-gcd", action="store_true")
    args = ap.parse_args()
    args.raw.mkdir(parents=True, exist_ok=True)
    lp = LiquipediaClient(args.cache / "liquipedia")
    teams = fetch_teams(lp)
    (args.raw / "teams.json").write_text(json.dumps(teams, ensure_ascii=False, indent=0), encoding="utf-8")
    players = fetch_players(lp, teams)
    (args.raw / "players.json").write_text(json.dumps(players, ensure_ascii=False, indent=0), encoding="utf-8")
    if not args.skip_vlr:
        v = fetch_vlr(VlrClient(args.cache / "vlr"), players)
        (args.raw / "vlr.json").write_text(json.dumps(v, ensure_ascii=False, indent=0), encoding="utf-8")
    if not args.skip_gcd:
        (args.raw / "gcd.tsv").write_text(fetch_gcd(), encoding="utf-8")


if __name__ == "__main__":
    main()
