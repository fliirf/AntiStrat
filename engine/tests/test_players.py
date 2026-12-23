"""Offline tests for the player-database pipeline (parsers, attributes, build)."""
import copy
import json

from antistrat.players import attributes, build, fetch, liquipedia, offseason, vlr

VLR_TABLE = (
    '<table class="st-table mod-agent-rows"><thead><tr><th></th><th>Use</th><th>Rnd</th><th>R</th><th>ACS</th>'
    '<th>K:D</th><th>KAST</th><th>ADR</th><th>KPR</th><th>APR</th><th>FK:FD</th><th>K</th><th>D</th><th>A</th>'
    '<th>FK</th><th>FD</th></tr></thead><tbody>'
    '<tr><td class="mod-agent"><img src="/img/vlr/game/agents/raze.png" alt="raze"></td><td>(187) 27%</td>'
    '<td>3875</td><td>1.07</td><td>252.0</td><td>1.08</td><td>73%</td><td>163.7</td><td>0.82</td><td>0.27</td>'
    '<td>1.16</td><td>3196</td><td>2958</td><td>1033</td><td>700</td><td>603</td></tr>'
    '<tr><td class="mod-agent"><img src="/img/vlr/game/agents/kayo.png" alt="kayo"></td><td>(10) 2%</td>'
    '<td>210</td><td>0.98</td><td>200.0</td><td>0.95</td><td>70%</td><td>140.0</td><td>0.70</td><td>0.40</td>'
    '<td>0.90</td><td>147</td><td>155</td><td>84</td><td>20</td><td>22</td></tr></tbody></table>'
)

TEAM_HTML = (
    '<h2><span>Player Roster</span></h2><h3>Active</h3>'
    '<div class="table2"><table class="table2__table"><thead>'
    '<tr class="table2__row--head table2__row--head-title"><th>ID</th><th>Name</th><th></th><th>Join Date</th></tr>'
    '</thead><tbody>'
    '<tr class="table2__row--body"><td><b><span class="flag"><img alt="Morocco"></span>&nbsp;'
    '<a href="/valorant/Johnqt" title="Johnqt">johnqt</a></b></td><td>Mohamed Amine Ouarid</td><td></td>'
    '<td>2023-09-13 <sup class="reference"><a href="#c">[64]</a></sup></td></tr>'
    '<tr class="table2__row--body"><td><span class="flag"><img alt="Canada"></span>'
    '<a href="/valorant/Zellsis" title="Zellsis">Zellsis</a></td><td>Jordan Montemurro</td><td>Substitute</td>'
    '<td>2026-11-07</td></tr></tbody></table></div>'
    '<h2>Organization</h2><h3>Active</h3><div class="table2"><table class="table2__table"><thead>'
    '<tr class="table2__row--head table2__row--head-title"><th>ID</th><th>Name</th><th></th><th>Join Date</th></tr>'
    '</thead><tbody><tr class="table2__row--body"><td><span class="flag"><img alt="South Africa"></span>'
    '<a href="/valorant/Ewok" title="Ewok">Ewok</a></td><td>Someone</td><td>Head Coach</td><td>2025-11-01</td></tr>'
    '</tbody></table></div>'
    '<h2>Former</h2><div class="table2"><table class="table2__table"><thead>'
    '<tr class="table2__row--head table2__row--head-title"><th>ID</th><th>Name</th><th>Join Date</th>'
    '<th>Leave Date</th></tr></thead><tbody><tr class="table2__row--body"><td>x</td><td>y</td><td>z</td><td>w</td>'
    '</tr></tbody></table></div>'
)

PARTNER_WIKI = """===[[File:x.png|x30px]] Americas===
{| class="sortable wikitable"
|-
! scope="row" style="text-align: left;" | {{Flag|us}} '''Los Angeles'''
| {{Team|Sentinels}} <ref>{{cite web|url=x}}</ref>
| Sentinels Corporation
| Partner
| 2023
| -
|}
==={{Template:LeagueIconSmall/vct emea 2024}} EMEA===
{| class="sortable wikitable"
|-
! scope="row" style="text-align: left;" | {{Flag|uk}} '''London'''
| {{Team|Fnatic}}
| Fnatic Ltd.
| Partner
| 2023
| -
|}"""

INFOBOX = """{{Infobox player
|id=johnqt
|image=x.jpg
|romanized_name=Mohamed Amine Ouarid
|birth_date=1998-09-21
|country=Morocco
|roles=igl
|vlr=1265
|history={{TeamHistoryAuto}}
}}
Some text {{other}}"""


TP_WIKI = """{{Infobox league
|liquipediatier=B-Tier
|edate=2026-07-12
}}
==Participants==
{{TeamParticipants
|{{Opponent|Shopify Rebellion Black|qualification={{Qualification|method=invite}}
  |players={{Persons
    |{{Person|zander|flag=us}}
    |{{Person|NiSMO|status=sub}}
    |{{Person|Zellsis}}
    |{{Person|effys|role=Head Coach|type=staff}}
  }}
}}
|{{Opponent|TBD}}
}}"""


def test_vlr_parser():
    rows = vlr.parse_player_page(VLR_TABLE)
    assert rows[0] == ["raze", 187, 3875, 1.07, 252.0, 73.0, 163.7, 3196, 2958, 1033, 700, 603]
    assert rows[1][0] == "kayo"
    s = vlr.summarize(rows)
    assert s["total"][:2] == [197, 4085] and s["total"][6:] == [3343, 3113, 1117, 720, 625]
    assert s["agents"] == [["raze", 187, 3875, 1.07], ["kayo", 10, 210, 0.98]]


def test_partner_list():
    teams = liquipedia.parse_partner_list(PARTNER_WIKI)
    assert [(t["region"], t["team"], t["hq_country"]) for t in teams] == [
        ("Americas", "Sentinels", "us"), ("EMEA", "Fnatic", "uk")]
    merged = liquipedia.merge_partner_lists({2026: teams, 2027: teams[:1]})
    by = {t["team"]: t for t in merged}
    assert by["Sentinels"]["partner_2027"] and not by["Fnatic"]["partner_2027"]


def test_roster_tables_skip_former():
    tables = liquipedia.extract_roster_tables(TEAM_HTML)
    assert [t["h2"] for t in tables] == ["Player Roster", "Organization"]
    rows = tables[0]["rows"]
    assert rows[0] == {"page": "Johnqt", "id": "johnqt", "flag": "Morocco",
                       "cells": ["Mohamed Amine Ouarid", "", "2023-09-13"]}
    players, staff = build.roster_entries({"tables": tables})
    assert [build.roster_status(p) for p in players] == ["starter", "cadangan"]
    assert staff[0]["position"] == "Head Coach"


def test_infobox():
    ib = liquipedia.parse_player_infobox(INFOBOX)
    assert ib == {"id": "johnqt", "romanized_name": "Mohamed Amine Ouarid", "birth_date": "1998-09-21",
                  "country": "Morocco", "roles": "igl", "vlr": "1265"}


def _fake_players(n=30):
    import random
    rng = random.Random(1)
    out = []
    for i in range(n):
        role_agent = ["jett", "omen", "sova", "killjoy"][i % 4]
        rnd = rng.randint(300, 4000)
        k = int(rnd * rng.uniform(0.6, 0.9))
        rows = [[role_agent, rnd // 22, rnd, rng.uniform(0.9, 1.2), 200.0, rng.uniform(68, 78), rng.uniform(120, 160),
                 k, int(rnd * rng.uniform(0.6, 0.75)), int(rnd * rng.uniform(0.2, 0.45)), int(rnd * 0.12), int(rnd * 0.11)]]
        pooled = attributes.pool_agents(vlr.summarize(rows))
        out.append({"id": f"p{i}", "umur": 17 + i % 12, "igl": i == 3, "_pooled": pooled,
                    "peran_utama": attributes.primary_role(pooled["role_shares"]), "_tenure_years": 1.0})
    out.append({"id": "nostats", "umur": 20, "igl": False, "_pooled": {"rnd": 0}, "peran_utama": "flex",
                "_tenure_years": None})
    return out


def test_attributes_ranges_and_determinism():
    a, b = _fake_players(), _fake_players()
    attributes.build_attributes(a)
    attributes.build_attributes(b)
    for p, q in zip(a, b):
        assert p["atribut"] == q["atribut"] and p["pa"] == q["pa"]
        assert set(p["atribut"]) == set(attributes.VISIBLE)
        assert set(p["tersembunyi"]) == set(attributes.HIDDEN)
        assert all(1 <= v <= 20 for v in list(p["atribut"].values()) + list(p["tersembunyi"].values()))
        assert 1 <= p["ca"] <= p["pa"] <= 200
    assert "aim" in a[-1]["estimasi"]  # no stats -> stat attributes flagged as estimates


def test_build_end_to_end(tmp_path):
    raw = tmp_path / "raw"
    raw.mkdir()
    tables = liquipedia.extract_roster_tables(TEAM_HTML)
    (raw / "teams.json").write_text(json.dumps({"fetched": "2026-11-29", "teams": [
        {"team": "Sentinels", "region": "Americas", "hq_country": "us", "hq_city": "Los Angeles",
         "partner_2026": True, "partner_2027": True, "tables": tables}],
        "tier2": liquipedia.select_tier2({"VCL/2026/North America/Stage 3": TP_WIKI})}))
    (raw / "players.json").write_text(json.dumps({"players": {
        "Johnqt": liquipedia.parse_player_infobox(INFOBOX), "Zellsis": {"id": "Zellsis", "country": "United States"}}}))
    (raw / "vlr.json").write_text(json.dumps({"fetched": "2026-11-29", "players": {
        "1265": vlr.summarize(vlr.parse_player_page(VLR_TABLE))}}))
    (raw / "gcd.tsv").write_text("#19/11/2026\nAMERICAS\tSEN\tSENTINELS\tjohnqt\tPLAYER\t2028\tNon-Resident\tActive\n")
    meta = build.build(raw, tmp_path / "out", tmp_path / "csv")
    assert meta["jumlah"] == {"tim": 2, "pemain": 4, "staf": 2, "tim_tier1": 1, "tim_tier2": 1}
    players = json.loads((tmp_path / "out" / "players.json").read_text())["players"]
    jq = next(p for p in players if p["nama"] == "johnqt")
    assert jq["igl"] and jq["negara"] == "MA" and jq["umur"] == 28
    assert jq["kontrak"]["habis"] == "2028-12" and jq["status_impor"] is True
    assert jq["agent"] and "_pooled" not in jq
    z = next(p for p in players if p["nama"] == "Zellsis")
    assert z["status_roster"] == "cadangan" and z["kontrak"]["habis"] is None
    assert (tmp_path / "csv" / "players.csv").exists()
    t2 = next(p for p in players if p["nama"] == "zander")
    assert t2["tier"] == 2 and t2["negara"] == "US" and t2["tim"] == "t_shopify_rebellion_black"
    assert set(t2["estimasi"]) >= {"aim", "pa"}  # no vlr stats -> everything estimated
    assert next(p for p in players if p["nama"] == "NiSMO")["status_roster"] == "cadangan"
    # tier-1 player also listed on a tier-2 roster stays on the tier-1 team
    assert sum(p["nama"] == "Zellsis" for p in players) == 1


def test_tier2_selection():
    old = TP_WIKI.replace("zander", "oldguy")
    t2 = liquipedia.select_tier2({
        "VCL/2026/North America/Stage 1": old.replace("2026-07-12", "2026-02-26"),
        "VCL/2026/North America/Stage 3": TP_WIKI,
        "VCL/2026/North America/Stage 3/Promotion Relegation": TP_WIKI,  # skipped page type
    })
    assert len(t2) == 1 and t2[0]["source"] == "VCL/2026/North America/Stage 3"
    assert t2[0]["region"] == "Americas" and t2[0]["subregion"] == "North America"
    assert [p["id"] for p in t2[0]["persons"]] == ["zander", "NiSMO", "Zellsis", "effys"]


def test_pool_seasons_puts_lower_levels_on_vct_scale():
    # name, team, maps, rnd, rating, acs, kast, adr, kpr, apr, fkpr%, fdpr%, hs%, clw, clp, kmax, agents, kd
    vct = ["a", "T", 20, 400, 1.00, 200.0, 70.0, 130.0, 0.75, 0.25, 12.0, 11.0, 25.0, 5, 40, 25, [["sova", 80.0]], 1.0]
    vcl = ["a", "T", 20, 400, 1.20, 230.0, 74.0, 150.0, 0.85, 0.25, 14.0, 10.0, 25.0, 8, 40, 28, [["sova", 80.0]], 1.3]
    off = attributes.DEFAULT_OFFSET["vcl"]
    offsets = {"2026_vcl": dict(off)}
    only_vcl = attributes.pool_seasons(None, {"2026_vcl": vcl}, offsets, 2)
    assert abs(only_vcl["rating"] - (1.20 + off["rating"])) < 1e-9
    both = attributes.pool_seasons(None, {"2026_league": vct, "2026_vcl": vcl}, offsets, 1)
    # VCT rounds count fully, Challengers rounds only LEVEL_WEIGHT["vcl"]
    assert both["rating"] < (1.00 + 1.20 + off["rating"]) / 2
    champs = attributes.pool_seasons(None, {"2026_champions": vct, "2026_vcl": vcl}, offsets, 1)
    # the bigger stage outweighs Challengers even more (Champions numbers get a small credit, never a cut)
    champ_off = attributes.DEFAULT_OFFSET["champions"]["rating"]
    assert abs(champs["rating"] - (1.00 + champ_off)) < abs(both["rating"] - 1.00)
    assert champs["rnd_intl"] == 400
    assert both["rnd_vct"] == 400
    assert both["role_shares"]["initiator"] > 0.9


def test_club_prestige_and_reputation_order():
    from antistrat.players import club

    events = {
        "VCT/2026/Champions": {"placements": [["1", "Alpha", 1000000], ["2", "Beta", 400000], ["13-16", "Gamma", 20000]],
                               "roster": {"Alpha": ["ace", "bob"], "Beta": ["cat"]}},
        "VCL/2026/North America/Stage 1": {"placements": [["1", "Delta", 10000]]},
    }
    pr = club.player_prestige(events)
    assert pr["ace"]["skor"] == 1.0 and pr["cat"]["skor"] < pr["ace"]["skor"]
    teams = [
        {"id": f"t_{n.lower()}", "nama": n, "halaman_liquipedia": n, "tier": tier, "partner_2026": tier == 1,
         "partner_2027": tier == 1, "musim_pertama": "2023", "subregion": None, "markas": {"negara": "US"}}
        for n, tier in (("Alpha", 1), ("Gamma", 1), ("Delta", 2))
    ]
    econ = club.team_economy(teams, [], events)
    assert econ["t_alpha"]["reputasi"] > econ["t_gamma"]["reputasi"] > econ["t_delta"]["reputasi"]
    assert econ["t_alpha"]["keuangan"]["stipend_riot"] == club.PARTNER_STIPEND
    assert econ["t_delta"]["keuangan"]["stipend_riot"] == 0
    assert 1 <= econ["t_delta"]["fasilitas"] <= econ["t_alpha"]["fasilitas"] <= 5


def test_potential_follows_age_curve():
    import random
    from antistrat.players.attributes import potential

    def avg_gain(age, ca=150):
        rng = random.Random(1)
        return sum(potential(ca, age, False, 0.0, rng)[0] - ca for _ in range(300)) / 300

    assert avg_gain(18) > avg_gain(21) > avg_gain(25) >= avg_gain(30) >= 0
    assert avg_gain(30) < 2
    assert avg_gain(19, ca=196) < 3  # little room left at the top
    rng = random.Random(2)
    for age in (17, 20, 24, 29):
        pa, (lo, hi) = potential(140, age, True, 0.0, rng)
        assert 140 <= lo <= pa <= hi <= 200


def test_skills_map_agent_and_traits():
    from antistrat.players import skills

    per_map = {"Bind": {"vct": [800, 1.20, 240, [["chamber", 80.0], ["jett", 20.0]], 1.3]},
               "Haven": {"vct": [600, 0.95, 190, [["chamber", 100.0]], 1.0]}}
    maps, est = skills.map_proficiency(per_map, ["Bind", "Haven", "Summit"])
    assert maps["Bind"] > maps["Haven"] > maps["Summit"] == skills.NEW_MAP_DEFAULT and est == ["Summit"]
    recent = skills.recent_agent_rounds(per_map)
    agents = skills.agent_proficiency(recent, [["sova", 50, 3000, 1.0]], 1.05)
    assert list(agents)[0] == "chamber"
    assert skills.trait_entry("main_chamber", "manual")["nama"] == "Chamber main"
    p = {"id": "x", "nama": "Yay", "tier": 1, "peran_utama": "sentinel", "igl": False, "_pooled": {"rnd": 0},
         "_recent_agents": recent, "atribut": {"operator": 17}, "tersembunyi": {}, "map": maps}
    skills.assign_traits([p], {"yay": ["sheriff"]})
    ids = [t["id"] for t in p["trait"]]
    assert ids[0] == "sheriff" and "main_chamber" in ids and len(ids) <= skills.MAX_TRAITS
    ids_cat = {t["id"] for t in skills.catalog()}
    assert len(ids_cat) >= 40 and all(k in ids_cat for t in skills.catalog() for k in t["konflik"])


def test_roster_fix_gcd_move_and_free_agents():
    from antistrat.players import roster_fix

    def roster(*ids):
        return [{"h2": "Player Roster", "h3": "Active", "h4": None, "hdr": [],
                 "rows": [{"page": i, "id": i, "flag": None, "cells": ["", "", None]} for i in ids]}]
    teams_raw = {"teams": [
        {"team": "Sentinels", "region": "Americas", "partner_2027": True, "tables": roster("zekken")},
        {"team": "Old Team", "region": "Americas", "partner_2027": False, "tables": roster("johnqt")},
    ], "tier2": [{"persons": [{"id": "johnqt", "type": "player"}]}]}
    infobox = {"johnqt": {"id": "johnqt", "vlr": "1265", "country": "Morocco"}, "kiwi": {"id": "kiwi", "vlr": ""}}
    teams_raw["teams"][0]["tables"].append({"h2": "Organization", "h3": "Active", "rows": [{"page": "coachy", "id": "coachy"}]})
    gcd = [{"team": "SENTINELS", "tag": "SEN", "handle": "johnqt", "role": "PLAYER", "status": "Active", "updated": "19/11/2026"},
           {"team": "SENTINELS", "tag": "SEN", "handle": "coachy", "role": "PLAYER", "status": "Active", "updated": "19/11/2026"}]
    fa = {"players": {
        "77": {"handle": "kiwi", "page": None, "region": "Americas"},  # links vlr id to the rostered-less page
        "88": {"handle": "nova", "page": None, "region": "EMEA", "infobox": {"id": "nova", "country": "Germany"}},
        "99": {"handle": "zekken", "page": None, "region": "Americas"},  # already rostered -> not a free agent
    }}
    rep = roster_fix.apply(teams_raw, infobox, gcd, fa)
    sen, old = teams_raw["teams"][0], teams_raw["teams"][1]
    assert rep["gcd_pindah"] == ["johnqt -> Sentinels"]
    assert roster_fix._active_ids(sen) == {"zekken", "johnqt"} and not roster_fix._active_ids(old)
    assert teams_raw["tier2"][0]["persons"] == []
    assert sen["tables"][-1]["rows"][0]["cells"][2] == "2026-11-19"
    assert infobox["kiwi"]["vlr"] == "77" and rep["vlr_ditautkan"] == ["kiwi"]
    pools = {t["team"]: t for t in teams_raw["teams"] if t.get("type") == "free_agent"}
    assert set(pools) == {"Bebas transfer (Americas)", "Bebas transfer (EMEA)"}
    assert [r["id"] for r in pools["Bebas transfer (EMEA)"]["tables"][0]["rows"]] == ["nova"]
    assert rep["bebas_transfer"] == 2


def test_staff_ratings_follow_reputation_and_results():
    from antistrat.players import club
    teams = [{"id": "t_a", "nama": "Alpha", "reputasi": 8000, "tier": 1}, {"id": "t_b", "nama": "Beta", "reputasi": 900, "tier": 2}]
    staff = [{"tim": "t_a", "jabatan": "Head Coach", "bergabung": "2025-01-01"},
             {"tim": "t_b", "jabatan": "Head Coach", "bergabung": "2025-01-01"},
             {"tim": "t_a", "jabatan": "Analyst", "bergabung": "2025-01-01"}]
    results = {"VCT/2026/Champions": {"tanggal": "2026-10-18", "placements": [["1", "Alpha", 1000000]]}}
    club.staff_ratings(staff, teams, results)
    a, b, an = staff
    for s in staff:
        assert set(s["atribut"]) == {"taktik", "latih_mekanik", "latih_taktik", "latih_muda", "manajemen_pemain",
                                     "analisis", "motivasi"}
        assert all(1 <= v <= 20 for v in s["atribut"].values()) and s["atribut_estimasi"] is True
    assert sum(a["atribut"].values()) > sum(b["atribut"].values())
    assert a["reputasi"] > b["reputasi"] and a["reputasi"] > an["reputasi"]


def test_roster_status_uses_gcd_reserve():
    e = {"position": "", "section": "Active"}
    assert build.roster_status(e) == "starter"
    assert build.roster_status(e, {"role": "RESERVE PLAYER", "status": "Reserve"}) == "cadangan"
    assert build.roster_status(e, {"role": "PLAYER", "status": "Active"}) == "starter"


def test_gcd_html_rows():
    page = ('<table><tr><th>1</th><td class="s0">Last Update: 07/12/2026</td></tr>'
            '<tr><th>2</th><td>EMEA</td><td><b>Gentle &amp; Mates</b></td><td></td></tr></table>')
    assert fetch.gcd_rows(page) == [["Last Update: 07/12/2026"], ["EMEA", "Gentle & Mates", ""]]


def test_clean_birth():
    assert build.clean_birth("2002-8-16") == "2002-08-16"
    assert build.clean_birth("29/08/2002") == "2002-08-29"
    assert build.clean_birth("????-03-20") is None and build.clean_birth(None) is None
    assert build.clean_birth("2002-02-30") is None


def test_tag_fits():
    assert build.tag_fits("YDG", "Yellow Dragon Gaming") and build.tag_fits("NXT", "Next")
    assert not build.tag_fits("SEN", "Fnatic") and not build.tag_fits("", "Fnatic")


ISO = {"us": "United States", "ca": "Canada", "br": "Brazil"}


def _club(name, *players):
    return {"team": name, "region": "Americas", "tables": [{"h2": "Player Roster", "h3": "Active", "h4": "", "hdr": [], "rows": [
        {"page": p, "id": p, "flag": "United States", "cells": ["", "", "2025-01-01"]} for p in players]}]}


def _event(name, *players):
    return {"team": name, "region": "Americas", "subregion": "North America", "source": "x", "edate": "2026-07-01",
            "persons": [{"id": p, "flag": "ca"} for p in players]}


def _world():
    return {"teams": [_club("Alpha", "Ann", "Bob"), _club("Gone", "Cat", "Dan")],
            "tier2": [_event("Beta", "Eve", "Fay"), _event("bta", "Gil")]}


def _pages(team):
    return [r["page"] for r in build.roster_entries(team)[0]]


def test_offseason_moves_releases_and_dissolved_clubs():
    raw, info = _world(), {}
    rep = offseason.apply(raw, info, {
        "diperiksa": "2026-12-20", "sumber": {"s": "https://example.com"},
        "tim": [{"tim": "Alpha", "per": "2026-12-01", "sumber": ["s"], "pemain": ["Ann", "eve"], "kabar": ["Cat"]}],
        "kontrak": {"Ann": 2028}, "bubar": [{"tim": "Gone", "tanggal": "2026-12", "sumber": "s"}], "gabung": [["bta", "Beta"]],
    }, ISO)
    alpha, gone = raw["teams"]
    rows = {r["page"]: r for r in alpha["tables"][0]["rows"]}
    assert list(rows) == ["Ann", "Eve", "Cat"]
    assert rows["Ann"]["end"] == 2028 and rows["Eve"]["cells"][-1] == "2026-12-01"
    assert rows["Cat"]["kabar"] and not rows["Eve"]["kabar"]
    assert gone["bubar"] and gone["tables"] == []
    # Eve left Beta, the duplicate entry is gone, and nobody disappears: the rest are free agents
    assert [(t["team"], [p["id"] for p in t["persons"]]) for t in raw["tier2"]] == [("Beta", ["Fay"])]
    assert set(rep["dilepas"]) == {"Bob", "Dan", "Gil"} and not rep["tidak_ditemukan"]


def test_offseason_refuses_ambiguous_handles():
    raw = _world()
    raw["tier2"][1]["persons"] = [{"id": "Ann", "link": "Ann_(Canada)", "flag": "ca"}]
    change = {"sumber": {"s": "u"}, "tim": [{"tim": "Beta", "per": "2026-12-01", "sumber": ["s"], "pemain": ["Ann"]}]}
    try:
        offseason.apply(copy.deepcopy(raw), {}, change, ISO)
        raise AssertionError("expected an ambiguity error")
    except ValueError as err:
        assert "ambiguous" in str(err)
    change["halaman"] = {"Beta/Ann": "Ann_(Canada)"}
    offseason.apply(raw, {}, change, ISO)
    assert [r["page"] for r in raw["tier2"][0]["roster"]] == ["Ann_(Canada)"]


def test_built_data_is_consistent():
    """The committed files: every club of Kickoff 2027 can field a team and nobody plays twice."""
    data = {n: json.loads((build.HERE / "data" / f"{n}.json").read_text(encoding="utf-8")) for n in ("teams", "players", "staff")}
    teams, players = data["teams"]["teams"], {p["id"]: p for p in data["players"]["players"]}
    seen = [i for t in teams for i in t["pemain"]]
    assert len(seen) == len(set(seen)) and set(seen) == set(players)
    assert all(players[i]["tim"] == t["id"] for t in teams for i in t["pemain"])
    vlr_ids = [p["sumber"]["vlr_id"] for p in players.values() if p["sumber"]["vlr_id"]]
    assert len(vlr_ids) == len(set(vlr_ids))
    assert all(len(t["pemain"]) >= 5 for t in teams if t["partner_2027"])
    assert sum(t["kickoff_2027"] for t in teams) >= 48
    pools = {t["id"] for t in teams if t["tipe"] == "free_agent"}
    coaches = {(s["nama"].lower(), s["nama_lengkap"]) for s in data["staff"]["staff"] if s["nama_lengkap"]}
    assert not [p["nama"] for p in players.values() if p["tim"] in pools and (p["nama"].lower(), p["nama_lengkap"]) in coaches]
    assert not [p["nama"] for p in players.values() if (p["kontrak"]["habis"] or "2027") < "2027"]


def test_free_staff():
    entry = {"full_name": "", "position": "Head Coach", "page": None, "region": "EMEA"}
    before = [{**entry, "handle": "Ann", "flag": "Canada", "team": "Gone"}, {**entry, "handle": "ann", "flag": "Canada", "team": "Older"},
              {**entry, "handle": "Bob", "flag": "Canada", "team": "Gone"}, {**entry, "handle": "Cat", "flag": "Canada", "team": "Gone"}]
    staff = [{"id": "s_bob", "nama": "Bob", "negara": "CA"}]
    players = [{"id": "p_cat", "nama": "Cat", "negara": "US"}]  # a player with the same handle from another country
    announced = [{"id": "Dee", "nama": "D. Dee", "jabatan": "Analyst", "tim_terakhir": "Alpha", "region": "Pacific"}]
    free = build.free_staff(before, announced, staff, players)
    assert [(s["id"], s["tim"], s["tim_terakhir"], s["jabatan"]) for s in free] == [
        ("s_dee", None, "Alpha", "Analyst"), ("s_ann", None, "Gone", "Head Coach"), ("s_cat", None, "Gone", "Head Coach")]
