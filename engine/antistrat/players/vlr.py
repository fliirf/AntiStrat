"""vlr.gg player pages: per-agent career stats.

vlr.gg has no public API. We read one player page per request, at most one
request every 3 s, cache it, and only keep aggregate numbers (no match rows).
Stats are credited to vlr.gg in every output file.
"""
from __future__ import annotations

import re
import time
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

USER_AGENT = "VM26-player-db/0.1 (personal non-commercial game project)"
ATTRIBUTION = "vlr.gg player pages (https://www.vlr.gg), aggregate per-agent stats"

# Column order kept in the raw snapshot, one list per agent:
AGENT_COLS = ("agent", "maps", "rnd", "rating", "acs", "kast", "adr", "k", "d", "a", "fk", "fd")


class VlrClient:
    def __init__(self, cache_dir: Path, gap: float = 3.0):
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.gap = gap
        self._last = 0.0

    def player_html(self, vlr_id: str, timespan: str = "all") -> str:
        path = self.cache_dir / f"player_{vlr_id}_{timespan}.html"
        if path.exists():
            return path.read_text(encoding="utf-8")
        wait = self.gap - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        req = urllib.request.Request(
            f"https://www.vlr.gg/player/{vlr_id}/?timespan={timespan}", headers={"User-Agent": USER_AGENT}
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            html = resp.read().decode("utf-8", "replace")
        self._last = time.monotonic()
        path.write_text(html, encoding="utf-8")
        return html


def _num(s: str) -> float | None:
    s = s.strip().replace("%", "").replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


class _AgentTable(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows: list[list] = []
        self._in_table = False
        self._in_body = False
        self._row = None
        self._cell = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table" and not self.rows and not self._in_table:
            self._in_table = True
        elif self._in_table and tag == "tbody":
            self._in_body = True
        elif self._in_body and tag == "tr":
            self._row = []
        elif self._row is not None and tag == "td":
            self._cell = []
        elif self._cell is not None and tag == "img":
            alt = a.get("alt") or ""
            if not alt and a.get("src"):
                alt = Path(a["src"]).stem
            self._cell.append("@" + alt.lower())

    def handle_endtag(self, tag):
        if tag == "td" and self._cell is not None:
            self._row.append(" ".join(x.strip() for x in self._cell if x.strip()))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if self._row:
                self.rows.append(self._row)
            self._row = None
        elif tag == "tbody":
            self._in_body = False
        elif tag == "table" and self._in_table:
            self._in_table = False

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def parse_agent_rows(cells: list[str]) -> list | None:
    """One vlr agent-table row -> AGENT_COLS list.

    vlr columns: Agent, Use "(maps) pct", Rnd, R, ACS, K:D, KAST, ADR, KPR, APR, FK:FD, K, D, A, FK, FD
    """
    if len(cells) < 16:
        return None
    agent = re.search(r"@([a-z/\-_.]+)", cells[0])
    name = agent.group(1).split("/")[-1].replace(".png", "") if agent else cells[0].strip().lower()
    maps = re.search(r"\((\d+)\)", cells[1])
    vals = [_num(c) for c in cells]
    return [name, int(maps.group(1)) if maps else None, vals[2], vals[3], vals[4], vals[6], vals[7],
            vals[11], vals[12], vals[13], vals[14], vals[15]]


def summarize(rows: list[list], min_rounds: int = 30, max_agents: int = 10) -> dict:
    """Per-agent rows -> compact summary kept in raw/vlr.json.

    total:  [maps, rnd, rating, acs, kast, adr, k, d, a, fk, fd] (rate stats round-weighted over all agents)
    agents: [[agent, maps, rnd, rating], ...] agents with >= min_rounds, most played first
    """
    rows = [r for r in rows if r[2]]
    rnd = sum(r[2] for r in rows)
    if not rnd:
        return {"total": None, "agents": []}

    def wmean(i):
        vals = [(r[i], r[2]) for r in rows if r[i] is not None]
        n = sum(w for _, w in vals)
        return round(sum(v * w for v, w in vals) / n, 3) if n else None

    tot = [sum(r[1] or 0 for r in rows), rnd, wmean(3), wmean(4), wmean(5), wmean(6)]
    tot += [sum(r[i] or 0 for r in rows) for i in (7, 8, 9, 10, 11)]
    agents = sorted((r for r in rows if r[2] >= min_rounds), key=lambda r: -r[2])[:max_agents]
    return {"total": tot, "agents": [[r[0], r[1], r[2], r[3]] for r in agents]}


def parse_player_page(html: str) -> list[list]:
    p = _AgentTable()
    p.feed(html)
    out = []
    for cells in p.rows:
        row = parse_agent_rows(cells)
        if row and row[2]:
            out.append(row)
    return out
