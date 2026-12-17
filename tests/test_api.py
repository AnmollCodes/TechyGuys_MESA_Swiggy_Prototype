"""API contract tests. Runs the real app against a throwaway database."""
import sys, os, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from mesa.api import create_app
from mesa.db import Store
from mesa.seed import seed

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
db = os.path.join(tempfile.mkdtemp(), "t.db")
cat = os.path.join(root, "catalog.json")
seed(Store(db), json.load(open(cat)))
app = create_app(db, cat)
c = app.test_client()

fails = []
def ok(name, cond, detail=""):
    """Record one assertion and print it as it runs."""
    print(("  ok   " if cond else "  FAIL ") + name + (("  >> " + str(detail)) if not cond and detail else ""))
    if not cond: fails.append(name)

r = c.get("/api/health"); h = r.get_json()
ok("health 200", r.status_code == 200)
ok("health reports mcp discovery state", h["mcp"]["state"] in ("pending","done","failed"))
ok("health lists four engine tiers", len(h["engineTiers"]) == 4)

r = c.get("/api/pools"); pools = r.get_json()["pools"]
ok("pools 200", r.status_code == 200)
ok("two open pools seeded", len(pools) == 2, len(pools))
p = [x for x in pools if x["id"] == "p_c_tonight"][0]
ok("pool reports members", p["memberCount"] == 22, p["memberCount"])
ok("pool reports tier", p["tier"] == "Single drop", p["tier"])
ok("pool reports seconds left", p["secondsLeft"] > 0)

before = p["memberCount"]
r = c.post("/api/pools/p_c_tonight/join", json={"name": "QA", "items": [{"id": "m1", "price": 149, "qty": 1, "packing": 10}]},
           headers={"X-User-Id": "qa_1"})
j = r.get_json()
ok("join 200", r.status_code == 200)
ok("join increments the pool", j["memberCount"] == before + 1, j["memberCount"])
ok("join returns your own bill", j["yourBill"]["id"] == "qa_1")
ok("your bill is cheaper than alone", j["yourBill"]["total"] < j["yourBill"]["solo"])

r2 = c.post("/api/pools/p_c_tonight/join", json={"name": "QA", "items": [{"id": "m1", "price": 149, "qty": 1}]},
            headers={"X-User-Id": "qa_1"})
ok("join is idempotent, not duplicating", r2.get_json()["memberCount"] == j["memberCount"],
   r2.get_json()["memberCount"])

s = c.get("/api/pools/p_c_tonight/split").get_json()
ok("split returns one bill per member", len(s["bills"]) == s["n"])
ok("delivery recovers exactly 45",
   abs(sum(b["delivery"] for b in s["bills"]) - 45) < 0.011,
   sum(b["delivery"] for b in s["bills"]))
ok("platform fee recovers exactly 15",
   abs(sum(b["platform"] for b in s["bills"]) - 15) < 0.011,
   sum(b["platform"] for b in s["bills"]))

e = c.get("/api/pools/p_c_tonight/economics").get_json()
ok("pooled margin beats solo margin", e["cmPooled"] > e["cmSolo"])
ok("rider trips saved is n minus one", e["riderTripsSaved"] == s["n"] - 1)

cv = c.get("/api/model/curve").get_json()["curve"]
ok("curve covers seven sizes", len(cv) == 7)
ok("curve is monotonic in price", all(cv[i]["studentPays"] >= cv[i+1]["studentPays"] for i in range(len(cv)-1)))

r = c.post("/api/pools/p_c_tonight/order", headers={"X-User-Id": "qa_1"})
ok("order without acknowledgement is 409", r.status_code == 409, r.status_code)
ok("409 names the missing terms", bool(r.get_json().get("missing")))

o = c.post("/api/pools/p_c_tonight/order", json={"acknowledge": ["cod_only", "not_cancellable"]},
           headers={"X-User-Id": "qa_1"}).get_json()
ok("order placed once acknowledged", o.get("ok") is True)
ok("order returns an id", bool(o.get("orderId")))
ok("order states how it was dispatched", o.get("dispatch") in ("dispatched","recorded_locally"))

r = c.delete("/api/pools/p_c_tonight/join", headers={"X-User-Id": "qa_1"})
ok("leave 200", r.status_code == 200)
ok("leave decrements", r.get_json()["memberCount"] == before)

ok("unknown pool split is 404", c.get("/api/pools/nope/split").status_code == 404)
ok("routing table is inspectable", "routes" in c.get("/api/mcp/routes").get_json())

print(("\nAPI: OK" if not fails else "\n%d FAILURES: %s" % (len(fails), fails)))
sys.exit(1 if fails else 0)
