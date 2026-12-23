#!/usr/bin/env python3
"""Trim the real player database (engine/antistrat/players/data/*.json, built in the dataset pipeline)
into the compact file the manager game loads: manager/src/game/data/realdb.json.

Usage: python3 scripts/build_realdb.py [DATA_DIR]
DATA_DIR defaults to ../engine/antistrat/players/data. Re-run after every pipeline refresh
(each transfer window) to pull new rosters into new saves.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "engine", "antistrat", "players", "data")
OUT = os.path.join(HERE, "..", "src", "game", "data", "realdb.json")

# game attribute order (manager/src/game/types.ts ATTR_GROUPS) -> database key
ATTRS = ["aim", "reaksi", "spray_control", "headshot", "movement", "operator",
         "game_sense", "positioning", "utility", "trading", "timing", "map_awareness",
         "composure", "clutch", "agresi", "teamwork", "komunikasi", "leadership",
         "stamina", "ketahanan_pergelangan"]
HIDDEN = ["profesionalisme", "ambisi", "konsistensi", "big_match", "temperamen", "loyalitas", "adaptabilitas", "rawan_cedera"]
ROLES = ["entry", "lurk", "anchor", "support", "igl", "flex"]
AGENT = {"kayo": "KAY/O"}

def load(name):
    with open(os.path.join(SRC, name)) as f:
        return json.load(f)

T, P, S = load("teams.json"), load("players.json"), load("staff.json")
meta = T["meta"]

def r1(x):
    return None if x is None else round(x, 2)

def r3(x):
    return None if x is None else round(x, 3)

def media(m):
    return [m["url"], m.get("halaman_file")] if m and m.get("url") else None

teams, free = [], {}
for t in T["teams"]:
    if t.get("tipe") == "free_agent":
        # pseudo-team of unattached players: not a club; its players go to the market
        free[t["region"].lower()] = t["pemain"]
        continue
    if t.get("bubar") and not t["pemain"]:
        continue  # organisation left the scene this offseason; its players are elsewhere or in the pools
    k = t.get("keuangan") or {}
    lg = t.get("logo") or {}
    teams.append({
        "id": t["id"], "n": t["nama"], "r": t["region"].lower(), "sr": t.get("subregion"), "t": t["tier"],
        "p26": t.get("partner_2026", False), "p27": t.get("partner_2027", False), "k27": t.get("kickoff_2027", False), "tipe": t.get("tipe"),
        "rep": t.get("reputasi") or 1000, "fans": t.get("fans") or 0, "fas": t.get("fasilitas") or 1, "saldo": t.get("saldo") or 0,
        "lg": media(lg.get("gelap") or lg.get("terang")),
        "cc": (t.get("markas") or {}).get("negara") or t.get("pasar"), "city": (t.get("markas") or {}).get("kota"),
        "fin": [k.get("stipend_riot", 0), k.get("sponsor", 0), k.get("merch_konten", 0)],
        "res": [[h["event"], h["tempat"]] for h in (t.get("hasil") or {}).get("riwayat", [])[:4]],
        "pl": t["pemain"], "st": t["staf"],
    })

players = []
for p in P["players"]:
    s = p.get("statistik") or {}
    shares = s.get("role_shares") or {}
    pm = s.get("per_map") or {}
    players.append({
        "id": p["id"], "h": p["nama"], "fn": p.get("nama_lengkap"), "b": p.get("tanggal_lahir"),
        "age": p.get("umur") or p.get("umur_perkiraan"), "nat": p.get("negara"), "natn": p.get("negara_nama"),
        "res": (p.get("residensi") or "").lower() or None, "tm": p["tim"], "st": p["status_roster"],
        "cls": p["peran_utama"], "sh": max(shares, key=shares.get) if shares else None, "igl": p.get("igl", False),
        "rf": [p["kecocokan_peran"].get(r, 8) for r in ROLES],
        "a": [p["atribut"][k] for k in ATTRS], "hd": [p["tersembunyi"][k] for k in HIDDEN],
        "ca": p["ca"], "pa": p["pa"], "par": p.get("pa_rentang"),
        "ag": {AGENT.get(a, a.capitalize()): v for a, v in p.get("agent", {}).items()},
        "mp": {m.lower(): v for m, v in (p.get("map") or {}).items()}, "mpe": [e[4:].lower() for e in p.get("estimasi", []) if e.startswith("map:")],
        "end": (p.get("kontrak") or {}).get("habis"), "w": (p.get("kontrak") or {}).get("gaji_tahunan"),
        "bo": (p.get("kontrak") or {}).get("buyout"),
        # s: [rating, acs, kast, kpr, dpr, maps, fkpr, fdpr, apr, adr, clutches won, clutches played, effective rounds, VCT rounds]
        # on the VCT-league scale (event- and region-weighted in attributes.py); scripts/calibrate.ts fits attributes to them.
        "s": None if not s else [r1(s.get("rating")), round(s.get("acs") or 0), r1(s.get("kast")), r3(s.get("kpr")), r3(s.get("dpr")), s.get("maps_karier") or s.get("maps") or 0,
                                 r3(s.get("fkpr")), r3(s.get("fdpr")), r3(s.get("apr")), r1(s.get("adr")), r1(s.get("cl_won")), r1(s.get("cl_played")),
                                 s.get("rnd_efektif") or 0, s.get("rnd_vct") or 0],
        "pm": {m.lower(): [v.get("rnd", 0), r1(v.get("rating"))] for m, v in pm.items()},
        "pr": [[x["event"], x["tim"], x["tempat"]] for x in p.get("prestasi", [])[:4]],
        "tr": [[x.get("id"), x.get("nama")] for x in p.get("trait", [])] if p.get("trait") else [],
        "ph": media(p.get("foto")),
    })

SATTR = ["taktik", "latih_mekanik", "latih_taktik", "latih_muda", "manajemen_pemain", "analisis", "motivasi"]
staff = [{"id": s["id"], "n": s["nama"], "fn": s.get("nama_lengkap"), "nat": s.get("negara"), "natn": s.get("negara_nama"),
          "tm": s["tim"], **({} if s["tim"] else {"last": s["tim_terakhir"], "r": s["region"].lower()}), "j": s["jabatan"], "end": s.get("kontrak_habis"),
          "a": [(s.get("atribut") or {}).get(k) for k in SATTR] if s.get("atribut") else None, "rep": s.get("reputasi")} for s in S["staff"]]

out = {"meta": {"dibuat": meta.get("dibuat"), "snapshot": meta.get("snapshot"), "atribusi": meta.get("atribusi"), "lisensi": meta.get("lisensi"), "gambar": meta.get("gambar"),
                "kekuatan_region": meta.get("kekuatan_region")},
       "teams": teams, "players": players, "staff": staff, "free": free}
with open(OUT, "w") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print(f"wrote {OUT}: {len(teams)} teams, {len(players)} players, {len(staff)} staff, {os.path.getsize(OUT) // 1024} KB")
