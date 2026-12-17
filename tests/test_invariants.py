"""
Money invariants.

These are properties that must hold for every pool, not assertions about
chosen examples. They are the rules a reviewer would actually want proved
before letting an agent split real money between real students.
"""
import sys, os, random, itertools
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from mesa import engine

random.seed(20261211)          # deterministic: a failing build is reproducible
fails = []

def check(name, cond, detail=""):
    """Record a failed property with its detail."""
    if not cond:
        fails.append(name + ("  >> " + detail if detail else ""))

def basket():
    """Generate one random, plausible student basket."""
    return [{"price": random.choice([59, 89, 119, 129, 139, 149, 169, 199]),
             "qty": random.choice([1, 1, 1, 2]),
             "packing": random.choice([0, 5, 8, 10, 12])}
            for _ in range(random.randint(1, 3))]

CASES = 0
for trial in range(400):
    n = random.randint(1, 60)
    members = [{"id": "u%d" % i, "items": basket()} for i in range(n)]
    s = engine.split_for(members)
    bills = s["bills"]
    CASES += 1

    # 1. Pooling must never cost a student more than ordering alone.
    for b in bills:
        check("never worse than alone (n=%d)" % n, b["total"] <= b["solo"] + 1e-6,
              "total %.2f vs solo %.2f" % (b["total"], b["solo"]))

    # 2. No cross subsidy: the food you pay for depends only on your basket.
    for b, m in zip(bills, members):
        own = engine.line_total(m["items"])["food"]
        check("food charged is own food (n=%d)" % n,
              abs(b["itemTotal"] - own) < 0.011, "%.2f vs %.2f" % (b["itemTotal"], own))

    # 3. Shared costs divide equally. Everyone pays the same share of the trip.
    ds = [round(b["delivery"], 2) for b in bills]
    ps = [round(b["platform"], 2) for b in bills]
    check("delivery shares within one paisa (n=%d)" % n,
          max(ds) - min(ds) <= 0.0101, "spread %.4f" % (max(ds) - min(ds)))
    check("platform shares within one paisa (n=%d)" % n,
          max(ps) - min(ps) <= 0.0101, "spread %.4f" % (max(ps) - min(ps)))

    # 4. The shared costs recovered equal the shared costs incurred.
    check("delivery fully recovered (n=%d)" % n,
          abs(sum(b["delivery"] for b in bills) - engine.BASE_DELIVERY) < 0.02)
    check("platform fee fully recovered (n=%d)" % n,
          abs(sum(b["platform"] for b in bills) - engine.PLATFORM_FEE) < 0.02)

    # 5. Each bill is exactly the sum of its own lines. No unexplained rupees.
    for b in bills:
        parts = (b["itemTotal"] - b["kitchenCut"]) + b["packing"] + b["delivery"] + b["platform"] + b["gst"]
        check("bill reconciles to its lines (n=%d)" % n, abs(parts - b["total"]) < 0.011,
              "%.4f vs %.4f" % (parts, b["total"]))

    # 6. Nobody is charged a negative amount, and no saving is invented.
    for b in bills:
        check("non negative total (n=%d)" % n, b["total"] >= 0)
        check("saving never exceeds solo cost (n=%d)" % n, b["saved"] <= b["solo"] + 1e-6)

# 7. Monotonicity: one identical basket should never get dearer as the pool grows.
prev = None
for n in range(1, 61):
    ms = [{"id": i, "items": [{"price": 149, "qty": 1, "packing": 10}]} for i in range(n)]
    t = engine.split_for(ms)["bills"][0]["total"]
    if prev is not None:
        check("price never rises as the pool grows (n=%d)" % n, t <= prev + 1e-6,
              "%.2f then %.2f" % (prev, t))
    prev = t

# 8. The platform must do better pooled than solo at every size above one.
for n in range(2, 61):
    ms = [{"id": i, "items": [{"price": 149, "qty": 1, "packing": 10}]} for i in range(n)]
    s = engine.split_for(ms)
    u = engine.unit_economics(n, s["gmv"])
    check("pooled beats solo for the platform (n=%d)" % n, u["cmPooled"] > u["cmSolo"])
    check("one trip, not n (n=%d)" % n, u["riderTripsSaved"] == n - 1)

print("%d randomised pools and 120 swept sizes checked" % CASES)
if fails:
    print("\n%d INVARIANT FAILURES" % len(fails))
    for f in fails[:12]: print("   ", f)
    sys.exit(1)
print("\nINVARIANTS: OK, all money properties hold")
