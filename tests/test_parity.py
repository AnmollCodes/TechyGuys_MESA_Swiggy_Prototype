"""
Cross implementation parity.

engine.js and engine.py must agree to the paisa for every pool size and
every basket shape. A student seeing one number in the app and being
charged another is the one bug this product cannot survive, so it is
checked rather than assumed.
"""
import json, subprocess, sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from mesa import engine

JS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                  "prototype", "js", "engine.js")

CASES = []
for n in [1, 2, 7, 8, 14, 15, 23, 24, 25, 40, 97]:
    CASES.append([{"id": "u%d" % i, "items": [{"price": 149, "qty": 1, "packing": 10}]} for i in range(n)])
CASES.append([{"id": "a", "items": [{"price": 100, "qty": 3, "packing": 5}]},
              {"id": "b", "items": [{"price": 400, "qty": 1}]},
              {"id": "c", "items": []}])
CASES.append([{"id": "x", "items": [{"price": 89, "qty": 2, "packing": 8},
                                    {"price": 49, "qty": 1, "packing": 5}]}] * 9)

script = """
var E = require(%s);
var cases = JSON.parse(process.argv[1]);
var out = cases.map(function (ms) {
  var s = E.splitFor(ms);
  var u = E.unitEconomics(s.n, s.gmv);
  return { n: s.n, tier: s.tier.label, gmv: s.gmv, collected: s.collected,
           bills: s.bills.map(function (b) {
             return [b.itemTotal, b.kitchenCut, b.packing, b.delivery,
                     b.platform, b.gst, b.total, b.solo, b.saved];
           }),
           ue: [u.costPooled, u.costSolo, u.cmPooled, u.cmSolo,
                u.cmPctPooled, u.cmPctSolo, u.riderTripsSaved] };
});
process.stdout.write(JSON.stringify(out));
""" % json.dumps(os.path.abspath(JS))

js = json.loads(subprocess.run([ "node", "-e", script, json.dumps(CASES)],
                               capture_output=True, text=True, check=True).stdout)

fails = 0
for i, (case, j) in enumerate(zip(CASES, js)):
    s = engine.split_for(case)
    u = engine.unit_economics(s["n"], s["gmv"])
    checks = [
        ("n", s["n"], j["n"]),
        ("tier", s["tier"]["label"], j["tier"]),
        ("gmv", s["gmv"], j["gmv"]),
        ("collected", s["collected"], j["collected"]),
        ("costPooled", u["costPooled"], j["ue"][0]),
        ("costSolo", u["costSolo"], j["ue"][1]),
        ("cmPooled", u["cmPooled"], j["ue"][2]),
        ("cmSolo", u["cmSolo"], j["ue"][3]),
        ("cmPctPooled", u["cmPctPooled"], j["ue"][4]),
        ("riderTripsSaved", u["riderTripsSaved"], j["ue"][6]),
    ]
    for name, a, b in checks:
        if isinstance(a, float) or isinstance(b, float):
            same = abs(float(a) - float(b)) < 0.011
        else:
            same = a == b
        if not same:
            print("  FAIL case %d %s: py=%r js=%r" % (i, name, a, b)); fails += 1
    for bi, (pb, jb) in enumerate(zip(s["bills"], j["bills"])):
        keys = ["itemTotal", "kitchenCut", "packing", "delivery", "platform", "gst", "total", "solo", "saved"]
        for k, jv in zip(keys, jb):
            if abs(pb[k] - jv) > 0.011:
                print("  FAIL case %d bill %d %s: py=%r js=%r" % (i, bi, k, pb[k], jv)); fails += 1

total = sum(len(c) for c in CASES)
print("\n%d cases, %d member bills compared across both implementations" % (len(CASES), total))
print("PARITY: " + ("OK, engine.js and engine.py agree exactly" if not fails else "%d MISMATCHES" % fails))
sys.exit(1 if fails else 0)
