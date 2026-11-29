from fastapi.testclient import TestClient

from antistrat.quick.service import app


def _team(tid: str, level: float) -> dict:
    return {"id": tid, "name": tid,
            "players": [{"id": f"{tid}{i}", "name": f"{tid}{i}",
                         "attrs": {"aim": level, "reaksi": level, "konsistensi": 14}} for i in range(5)]}


def test_series_bo3_box_score_adds_up():
    c = TestClient(app)
    assert c.get("/api/health").json()["ok"]
    r = c.post("/api/quick/series", json={"team_a": _team("a", 14), "team_b": _team("b", 12),
                                          "maps": ["haven", "lotus", "bind"], "best_of": 3, "seed": 7})
    assert r.status_code == 200
    body = r.json()
    assert max(body["score"]) == 2 and 2 <= len(body["maps"]) <= 3
    for m in body["maps"]:
        assert len(m["rounds"]) == sum(m["score"])
        kills = sum(v["k"] for v in m["box"].values())
        deaths = sum(v["d"] for v in m["box"].values())
        assert kills == deaths > 0
        assert all(0 <= v["kast"] <= m["n_rounds"] for v in m["box"].values())
        first_bloods = sum(1 for r in m["rounds"] if r["first_blood"] is not None)
        assert sum(v["fk"] for v in m["box"].values()) == first_bloods == sum(v["fd"] for v in m["box"].values())
        for r in m["rounds"]:
            assert len(r["feed"]) == sum(r["kills"].values())
            assert r["plant_after"] is None or (r["planted"] and 0 <= r["plant_after"] <= len(r["feed"]))


def test_rejects_short_lineup():
    c = TestClient(app)
    bad = _team("a", 12)
    bad["players"] = bad["players"][:4]
    r = c.post("/api/quick/series", json={"team_a": bad, "team_b": _team("b", 12), "maps": ["haven"]})
    assert r.status_code == 422


def test_team_bias_shifts_results():
    c = TestClient(app)
    def wins(bias):
        w = 0
        for s in range(30):
            r = c.post("/api/quick/series", json={"team_a": _team("a", 13), "team_b": _team("b", 13), "maps": ["haven"],
                                                  "best_of": 1, "seed": s, "team_bias": bias}).json()
            w += sum(m["score"][0] for m in r["maps"]) - sum(m["score"][1] for m in r["maps"])
        return w
    assert wins([0.25, -0.25]) > wins([0.0, 0.0]) + 30
