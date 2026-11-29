"""Liquipedia VALORANT: polite API client and parsers.

Terms we follow (https://liquipedia.net/api-terms-of-use):
- a descriptive User-Agent, gzip accepted;
- at most 1 request per 2 s, and at most 1 ``action=parse`` per 30 s;
- results cached on disk so a re-run does not hit the wiki again;
- content is CC-BY-SA 3.0: attribution is kept in every output file.

The parsers are pure functions so they can be tested offline and fed by any
fetcher (this module, or the browser snapshot used for the first run).
"""
from __future__ import annotations

import gzip
import json
import re
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

API = "https://liquipedia.net/valorant/api.php"
USER_AGENT = "VM26-player-db/0.1 (personal non-commercial game project; github.com/fliirf/AntiStrat)"
ATTRIBUTION = "Liquipedia VALORANT Wiki (https://liquipedia.net/valorant), CC-BY-SA 3.0"

REGION_WORDS = {"americas": "Americas", "china": "China", "emea": "EMEA", "pacific": "Pacific"}


# --------------------------------------------------------------------------
# Client
# --------------------------------------------------------------------------
class LiquipediaClient:
    def __init__(self, cache_dir: Path, query_gap: float = 2.1, parse_gap: float = 31.0):
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.query_gap = query_gap
        self.parse_gap = parse_gap
        self._last_query = 0.0
        self._last_parse = 0.0

    def _get(self, params: dict, is_parse: bool) -> dict:
        params = {**params, "format": "json", "formatversion": "2"}
        url = API + "?" + urllib.parse.urlencode(params)
        key = re.sub(r"[^A-Za-z0-9]+", "_", urllib.parse.urlencode(sorted(params.items())))[:180]
        path = self.cache_dir / f"{key}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        gap, last = (self.parse_gap, self._last_parse) if is_parse else (self.query_gap, self._last_query)
        wait = gap - (time.monotonic() - last)
        if wait > 0:
            time.sleep(wait)
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
            if resp.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
        now = time.monotonic()
        if is_parse:
            self._last_parse = now
        else:
            self._last_query = now
        data = json.loads(raw)
        if "error" in data:
            raise RuntimeError(f"Liquipedia API error for {params}: {data['error']}")
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return data

    def wikitext(self, titles: list[str]) -> dict[str, str]:
        """Wikitext of up to 50 pages per request (redirects followed)."""
        out: dict[str, str] = {}
        for i in range(0, len(titles), 50):
            chunk = titles[i : i + 50]
            data = self._get(
                {"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main",
                 "redirects": "1", "titles": "|".join(chunk)},
                is_parse=False,
            )
            q = data.get("query", {})
            back = {}
            for r in q.get("normalized", []) + q.get("redirects", []):
                back[r["to"]] = back.get(r["from"], r["from"])
            for p in q.get("pages", []):
                if p.get("missing") or not p.get("revisions"):
                    continue
                text = p["revisions"][0]["slots"]["main"]["content"]
                out[p["title"]] = text
                if p["title"] in back:
                    out[back[p["title"]]] = text
        return out

    def parsed_html(self, page: str) -> tuple[str, str]:
        data = self._get(
            {"action": "parse", "page": page, "redirects": "1", "prop": "text",
             "disablelimitreport": "1", "disableeditsection": "1"},
            is_parse=True,
        )
        return data["parse"]["title"], data["parse"]["text"]


# --------------------------------------------------------------------------
# Partnered-teams list (wikitext table)
# --------------------------------------------------------------------------
def parse_partner_list(wikitext: str) -> list[dict]:
    teams, region, cur = [], None, None
    for line in wikitext.split("\n"):
        h = re.match(r"^===(.*)===\s*$", line)
        if h:
            low = h.group(1).lower()
            region = next((v for k, v in REGION_WORDS.items() if k in low), h.group(1).strip())
            continue
        hm = re.match(r"^!\s*scope=\"row\".*\{\{Flag\|(\w+)\}\}\s*'''(.*?)'''", line, re.I)
        if hm:
            if cur:
                teams.append(cur)
            cur = {"region": region, "hq_country": hm.group(1).lower(), "hq_city": hm.group(2), "cells": []}
            continue
        if line.startswith("|-") or line.startswith("|}"):
            continue
        if cur is not None and line.startswith("|"):
            cur["cells"].append(line[1:].strip())
    if cur:
        teams.append(cur)
    out = []
    for t in teams:
        c = t["cells"] + [""] * 5
        m = re.search(r"\{\{Team\|([^}|]+)", c[0])
        out.append({
            "region": t["region"], "team": m.group(1).strip() if m else c[0],
            "hq_country": t["hq_country"], "hq_city": t["hq_city"], "owner": c[1],
            "type": c[2], "first": re.sub(r"<[^>]+>", "", c[3]), "last": c[4],
        })
    return out


def merge_partner_lists(lists: dict[int, list[dict]]) -> list[dict]:
    """Union of several seasons' lists; the latest season's row wins, flags per season."""
    merged: dict[str, dict] = {}
    for season in sorted(lists):
        for t in lists[season]:
            row = merged.setdefault(t["team"], {})
            row.update(t)
            row[f"partner_{season}"] = True
    for row in merged.values():
        for season in lists:
            row.setdefault(f"partner_{season}", False)
    return list(merged.values())


# --------------------------------------------------------------------------
# Team page roster tables (rendered HTML)
# --------------------------------------------------------------------------
class _RosterHTML(HTMLParser):
    """Collects headings and `.table2` tables in document order."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heads = {"h2": None, "h3": None, "h4": None}
        self.tables: list[dict] = []
        self._in_head = None
        self._head_text = []
        self._table = None
        self._depth = 0  # nested table depth inside a .table2 table
        self._row = None
        self._row_kind = None
        self._cell = None
        self._cell_tag = None
        self._sup = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class") or ""
        if tag in ("h2", "h3", "h4") and self._table is None:
            self._in_head, self._head_text = tag, []
            return
        if tag == "table":
            if self._table is not None:
                self._depth += 1
            elif "table2__table" in cls:
                self._table = {**self.heads, "title": None, "hdr": [], "rows": []}
            return
        if self._table is None:
            return
        if tag == "sup":
            self._sup += 1
        if tag == "tr" and self._depth == 0:
            if "table2__row--head-title" in cls:
                self._row_kind = "hdr"
            elif "table2__row--head" in cls:
                self._row_kind = "title"
            elif "table2__row--body" in cls:
                self._row_kind = "body"
            else:
                self._row_kind = None
            self._row = []
        elif tag in ("td", "th") and self._row is not None and self._depth == 0:
            self._cell = {"text": [], "page": None, "link_text": [], "flag": None, "in_a": False}
            self._cell_tag = tag
        elif self._cell is not None:
            if tag == "a" and a.get("title") and self._cell["page"] is None:
                self._cell["page"] = a["title"]
                self._cell["in_a"] = True
            elif tag == "img" and self._cell["flag"] is None and (a.get("alt") or a.get("title")):
                # Flags are the first image in the ID cell (span.flag > img).
                self._cell["flag"] = a.get("alt") or a.get("title")

    def handle_endtag(self, tag):
        if self._in_head == tag:
            text = re.sub(r"\[edit\]", "", "".join(self._head_text)).strip()
            self.heads[tag] = text
            if tag == "h2":
                self.heads["h3"] = self.heads["h4"] = None
            elif tag == "h3":
                self.heads["h4"] = None
            self._in_head = None
            return
        if self._table is None:
            return
        if tag == "sup":
            self._sup = max(0, self._sup - 1)
        if tag == "table":
            if self._depth:
                self._depth -= 1
            else:
                if "Leave Date" not in self._table["hdr"]:
                    self.tables.append(self._table)
                self._table = None
            return
        if tag == "a" and self._cell is not None:
            self._cell["in_a"] = False
        if tag == self._cell_tag and self._cell is not None and self._depth == 0:
            c = self._cell
            c["text"] = re.sub(r"\s+", " ", "".join(c["text"])).strip()
            self._row.append(c)
            self._cell = None
        elif tag == "tr" and self._row is not None and self._depth == 0:
            kind, row = self._row_kind, self._row
            if kind == "hdr":
                self._table["hdr"] = [c["text"] for c in row]
            elif kind == "title":
                self._table["title"] = " ".join(c["text"] for c in row).strip()
            elif kind == "body" and row:
                first = row[0]
                link = re.sub(r"\s+", " ", "".join(first["link_text"])).strip()
                self._table["rows"].append({
                    "page": first["page"], "id": link or first["text"], "flag": first["flag"],
                    "cells": [c["text"] for c in row[1:]],
                })
            self._row = None

    def handle_data(self, data):
        if self._in_head:
            self._head_text.append(data)
        elif self._cell is not None and not self._sup:
            self._cell["text"].append(data)
            if self._cell["in_a"]:
                self._cell["link_text"].append(data)


def extract_roster_tables(html: str) -> list[dict]:
    """Current (non-former) tables of a team page: active/inactive players and organisation."""
    p = _RosterHTML()
    p.feed(html)
    return [t for t in p.tables if t["h2"] in ("Player Roster", "Organization", "Organisation")]


# --------------------------------------------------------------------------
# Player infobox (wikitext)
# --------------------------------------------------------------------------
INFOBOX_KEYS = (
    "id", "romanized_name", "name", "birth_date", "country", "country2", "country3",
    "status", "roles", "role", "role2", "vlr", "team", "team2", "years_active", "ids",
)


def _template_block(text: str, name: str) -> str | None:
    i = text.find("{{" + name)
    if i < 0:
        return None
    depth, j = 0, i
    while j < len(text) - 1:
        two = text[j : j + 2]
        if two == "{{":
            depth += 1
            j += 2
            continue
        if two == "}}":
            depth -= 1
            j += 2
            if depth == 0:
                return text[i:j]
            continue
        j += 1
    return None


def _split_params(block: str) -> dict[str, str]:
    inner = block[2:-2]
    parts, depth, cur = [], 0, []
    k = 0
    while k < len(inner):
        two = inner[k : k + 2]
        if two in ("{{", "[["):
            depth += 1
            cur.append(two)
            k += 2
            continue
        if two in ("}}", "]]"):
            depth -= 1
            cur.append(two)
            k += 2
            continue
        ch = inner[k]
        if ch == "|" and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
        k += 1
    parts.append("".join(cur))
    params = {}
    for p in parts[1:]:
        if "=" in p:
            key, val = p.split("=", 1)
            params[key.strip()] = val.strip()
    return params


def clean_wiki(value: str) -> str:
    v = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->", "", value, flags=re.S)
    v = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"'''?", "", v)
    v = re.sub(r"<[^>]+>", "", v)
    return v.strip()


def parse_player_infobox(wikitext: str) -> dict[str, str] | None:
    block = _template_block(wikitext, "Infobox player")
    if not block:
        return None
    params = _split_params(block)
    return {k: clean_wiki(params[k]) for k in INFOBOX_KEYS if params.get(k, "").strip()}


def parse_team_infobox(wikitext: str) -> dict[str, str]:
    block = _template_block(wikitext, "Infobox team")
    if not block:
        return {}
    params = _split_params(block)
    keep = ("name", "location", "region", "igl", "coaches", "coach")
    return {k: params[k].strip() for k in keep if params.get(k, "").strip()}


# --------------------------------------------------------------------------
# Tier 2: tournament participant lists (wikitext {{TeamParticipants}})
# --------------------------------------------------------------------------
def prefix_titles(client: LiquipediaClient, prefix: str) -> list[str]:
    titles, offset = [], None
    while True:
        params = {"action": "query", "list": "prefixsearch", "pssearch": prefix, "pslimit": "500"}
        if offset:
            params["psoffset"] = str(offset)
        data = client._get(params, is_parse=False)
        titles += [x["title"] for x in data["query"]["prefixsearch"]]
        offset = data.get("continue", {}).get("psoffset")
        if not offset:
            return titles


def infobox_field(wikitext: str, key: str) -> str:
    m = re.search(r"\|" + re.escape(key) + r"=([^\n|]*)", wikitext)
    return m.group(1).strip() if m else ""


def parse_team_participants(wikitext: str) -> list[dict]:
    """``{{Opponent|Team|...|players={{Persons|{{Person|id|flag=..|role=..|type=staff}}...}}}}`` blocks."""
    out = []
    for m in re.finditer(r"\{\{Opponent\|([^|}\n]+)", wikitext):
        block = _template_block(wikitext[m.start():], "Opponent")
        if not block or "players=" not in block:
            continue
        persons = []
        for pm in re.finditer(r"\{\{Person\|([^}]*)\}\}", block):
            parts = pm.group(1).split("|")
            person = {"id": parts[0].strip()}
            for p in parts[1:]:
                if "=" in p:
                    k, v = p.split("=", 1)
                    person[k.strip()] = v.strip()
            if person["id"]:
                persons.append(person)
        if persons:
            out.append({"team": m.group(1).strip(), "persons": persons})
    return out


_SKIP_PAGE = re.compile(r"Qualifier/|Qualifier$|Play-In|Promotion|Relegation|Access Series|Up and Down|ROAD TO")
_REGION_RULES = (
    (re.compile(r"China"), "China"),
    (re.compile(r"North America|Brazil|Latin America|Americas"), "Americas"),
    (re.compile(r"EMEA|DACH|France|Spain|NORTH EAST|Türkiye|MENA|Europe|Middle East|North Africa"), "EMEA"),
)


def page_region(title: str) -> str:
    return next((r for rx, r in _REGION_RULES if rx.search(title)), "Pacific")


def page_subregion(title: str) -> str:
    rest = re.sub(r"^VCT/2027/[^/]+/Kickoff/?", "", title)
    rest = re.sub(r"^VCL/2026/", "", rest)
    skip = re.compile(r"^(Stage|Split|Kickoff|Season|ACE|Pulse|Threshold|Last Chance|Phase|Premier)")
    parts = [p for p in rest.split("/") if p and not skip.match(p)]
    return parts[0] if parts else page_region(title)


def select_tier2(pages: dict[str, str]) -> list[dict]:
    """Latest roster per team across Challengers (VCL 2026) league pages and A-tier 2027 Kickoff qualifiers."""
    best: dict[str, dict] = {}
    for title, text in pages.items():
        tier = infobox_field(text, "liquipediatier")
        if title.startswith("VCT/2027/"):
            if tier != "A-Tier":
                continue
            edate = "2026-12-31"
        else:
            if _SKIP_PAGE.search(title) and not title.endswith("Last Chance Qualifier"):
                continue
            edate = (infobox_field(text, "edate") or infobox_field(text, "sdate")).replace("??", "15")
        for opp in parse_team_participants(text):
            key = re.sub(r"[^a-z0-9]", "", opp["team"].lower())
            if key not in best or best[key]["edate"] < edate:
                best[key] = {"team": opp["team"], "region": page_region(title), "subregion": page_subregion(title),
                             "source": title, "edate": edate, "persons": opp["persons"]}
    return sorted(best.values(), key=lambda t: (t["region"], t["team"].lower()))
