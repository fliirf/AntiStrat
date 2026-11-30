"""Turn vlr.gg /stats exports into the compact raw files, keeping only players the build can use.

Both fetch routes produce the same export shape, so this is the single converter:
  * ``fetch.py`` (direct HTTP, needs a network that reaches vlr.gg), or
  * the browser scripts in ``browser/`` (paste into a vlr.gg tab; they download a JSON file).

    python -m antistrat.players.ingest stats  <export.json>   -> raw/vlr_season.json
    python -m antistrat.players.ingest maps   <export.json>   -> raw/vlr_maps.json
    python -m antistrat.players.ingest pages                  -> page titles for browser/liquipedia_media.js
    python -m antistrat.players.ingest media  <export.json>   -> raw/media.json
    python -m antistrat.players.ingest thumbs <export.json> <out_dir>   -> <out_dir>/{pemain,tim}/*, index.json

Export shape: ``{"fetched": iso, "sets": {name: [row, ...]}}`` where a stats row is
``{"id", "name", "team", "agents": [[agent, "45%"]], <column>: str}`` (season) or ``{"id", "name", "agents", "v": [...]}``
(per map, ``v`` = the table cells after the agent column).
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

RAW = Path(__file__).parent / "raw"
OUT = Path(__file__).parent / "data"

SEASON_COLUMNS = ["name", "team", "maps", "rnd", "rating", "acs", "kast", "adr", "kpr", "apr", "fkpr", "fdpr", "hs",
                  "cl_won", "cl_played", "kmax", "agents", "kd"]


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower())


def _num(x) -> float | None:
    if x in (None, ""):
        return None
    try:
        return float(str(x).replace("%", ""))
    except ValueError:
        return None


def wanted(raw_dir: Path = RAW, out_dir: Path = OUT) -> tuple[set[str], set[str]]:
    """(vlr ids, normalized handles) of rostered players + free agents."""
    ids, names = set(), set()
    pf = out_dir / "players.json"
    if pf.exists():
        for p in json.loads(pf.read_text(encoding="utf-8"))["players"]:
            if p["sumber"]["vlr_id"]:
                ids.add(p["sumber"]["vlr_id"])
            names.add(_norm(p["nama"]))
    fa = raw_dir / "free_agents.json"
    if fa.exists():
        ids |= set(json.loads(fa.read_text(encoding="utf-8"))["players"])
    ib = raw_dir / "players.json"
    if ib.exists():
        ids |= {(v.get("vlr") or "").strip() for v in json.loads(ib.read_text(encoding="utf-8"))["players"].values()
                if v and v.get("vlr")}
    ids.discard("")
    return ids, names


def season_rows(src: dict, ids: set[str], names: set[str]) -> dict:
    out = {}
    for key, rows in src["sets"].items():
        d = {}
        for r in rows:
            if r["id"] not in ids and _norm(r["name"]) not in names:
                continue
            cl = r.get("cl") or [None, None]
            d[r["id"]] = [r["name"], r.get("team"), int(_num(r["maps"]) or 0), int(_num(r["rnd"]) or 0), _num(r["rating"]),
                          _num(r["acs"]), _num(r["kast"]), _num(r["adr"]), _num(r["kpr"]), _num(r["apr"]), _num(r["fkpr"]),
                          _num(r["fdpr"]), _num(r.get("hsp")), int(_num(cl[0]) or 0), int(_num(cl[1]) or 0),
                          int(_num(r.get("kmax")) or 0), [[a, _num(s)] for a, s in r["agents"]], _num(r.get("kd"))]
        out[key] = dict(sorted(d.items(), key=lambda kv: int(kv[0])))
    return out


def map_rows(src: dict, ids: set[str]) -> dict:
    data: dict[str, dict] = {}
    for key, rows in src["sets"].items():
        m, level = key.rsplit("_", 1)
        d = {}
        for r in rows:
            if r["id"] not in ids:
                continue
            v = r["v"]
            d[r["id"]] = [int(_num(v[1]) or 0), _num(v[2]), _num(v[3]), [[a, _num(p)] for a, p in r["agents"]], _num(v[4])]
        data.setdefault(m, {})[level] = dict(sorted(d.items(), key=lambda kv: int(kv[0])))
    return data


def write_stats(src: dict, raw_dir: Path = RAW) -> int:
    ids, names = wanted(raw_dir)
    data = season_rows(src, ids, names)
    (raw_dir / "vlr_season.json").write_text(json.dumps({
        "fetched": src["fetched"], "source": "vlr.gg/stats",
        "sets": {
            "YYYY_champions": "tier[]=vct, Champions date range (region[]=intl; 2024 without region filter)",
            "YYYY_masters": "tier[]=vct, region[]=intl, both Masters of the year",
            "YYYY_league": "tier[]=vct, region[]=americas/emea/pacific/china, Jan 1..Oct 20 (Kickoff + Stage 1/2)",
            "YYYY_vcl": "tier[]=vcl, span=year (Challengers)",
            "2026_q": "tier[]=vct, 2026-10-21..2026-11-29 (VCT 2027 qualifiers: tier-2/3 level)",
        },
        "columns": SEASON_COLUMNS, "data": data,
    }, ensure_ascii=False, indent=0), encoding="utf-8")
    return sum(len(v) for v in data.values())


def write_maps(src: dict, raw_dir: Path = RAW, span: str = "2025-01-01..2026-10-20") -> int:
    ids, _ = wanted(raw_dir)
    data = map_rows(src, ids)
    (raw_dir / "vlr_maps.json").write_text(json.dumps({
        "fetched": src["fetched"], "source": "vlr.gg/stats?map_id[]=..", "range": span,
        "levels": {"vct": "tier[]=vct", "vcl": "tier[]=vcl (Challengers)"},
        "columns": ["rnd", "rating", "acs", "agents [[agent, % of maps]]", "kd"], "data": data,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return sum(len(x) for lv in data.values() for x in lv.values())


def pages(out_dir: Path = OUT) -> dict[str, list[str]]:
    """Liquipedia page titles of the current build, for the media script."""
    load = lambda f, k: json.loads((out_dir / f).read_text(encoding="utf-8"))[k]
    return {
        "pemain": sorted({p["sumber"]["liquipedia"] for p in load("players.json", "players") if p["sumber"]["liquipedia"]}),
        "tim": sorted({t["halaman_liquipedia"] for t in load("teams.json", "teams") if t.get("tipe") != "free_agent"}),
        "staf": sorted({s["sumber"]["liquipedia"] for s in load("staff.json", "staff") if s["sumber"]["liquipedia"]}),
    }


def write_media(src: dict, raw_dir: Path = RAW) -> int:
    """Merge into raw/media.json so a partial re-run (e.g. only new players) keeps older entries."""
    path = raw_dir / "media.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"pages": {}, "files": {}}
    pg = {**old["pages"], **{k: {"kind": v.get("kind"), "image": v.get("image"), "imagedark": v.get("imagedark")}
                             for k, v in src["pages"].items()}}
    files = {**old["files"], **src["files"]}
    path.write_text(json.dumps({"fetched": src["fetched"], "source": "liquipedia infobox image + commons imageinfo",
                                "pages": dict(sorted(pg.items())), "files": dict(sorted(files.items()))},
                               ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(src["pages"])


_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg"}


def write_thumbs(src: dict, out_dir: Path) -> int:
    """Unpack browser/liquipedia_thumbs.js output into image files plus index.json (key -> file + credit).

    Layout: pemain/<player id>.<ext>, tim/<team id>_{terang,gelap}.<ext>. Keep it out of the repo."""
    import base64
    idx_path = out_dir / "index.json"  # merge, so a retry run for failed files adds to the earlier one
    index = json.loads(idx_path.read_text(encoding="utf-8"))["files"] if idx_path.exists() else {}
    for key, f in src["files"].items():
        head, b64 = f["data"].split(",", 1)
        ext = _EXT.get(head[5:].split(";")[0], "bin")
        rel = f"{key}.{ext}"
        path = out_dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(base64.b64decode(b64))
        index[key] = {"file": rel, "halaman_file": f.get("halaman_file")}
    (out_dir / "index.json").write_text(json.dumps({"fetched": src["fetched"], "lebar": src.get("lebar"), "files": index},
                                                   ensure_ascii=False, indent=0), encoding="utf-8")
    return len(index)


def main() -> None:
    kind = sys.argv[1]
    if kind == "pages":
        print(json.dumps(pages(), ensure_ascii=False))
        return
    src = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    if kind == "thumbs":
        print(kind, write_thumbs(src, Path(sys.argv[3])), "files written")
        return
    n = {"stats": write_stats, "maps": write_maps, "media": write_media}[kind](src)
    print(kind, n, "rows kept")


if __name__ == "__main__":
    main()
