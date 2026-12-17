"""Seed the database from the same catalog.json the browser uses."""
import json, time, sys
from .db import Store

def seed(store: Store, catalog: dict, members_per_pool=None):
    """Load the catalogue into the database and open the seed pools."""
    c = catalog["campus"]
    store.w("INSERT OR REPLACE INTO campus VALUES(?,?,?,?)",
            c["id"], c["name"], c["city"], c["students"])
    for b in c["blocks"]:
        store.w("INSERT OR REPLACE INTO block VALUES(?,?,?,?,?)",
                b["id"], c["id"], b["name"], b["students"], c["gate"]["name"])
    for k in catalog["kitchens"]:
        store.w("INSERT OR REPLACE INTO kitchen VALUES(?,?,?,?,?,?)",
                k["id"], k["name"], json.dumps(k["cuisines"]), k["rating"], k["km"],
                k.get("blockRate", 0.10))
        for sec in k["menu"]:
            for it in sec["items"]:
                store.w("INSERT OR REPLACE INTO menu_item VALUES(?,?,?,?,?,?,?,?,?)",
                        it["id"], k["id"], sec["title"], it["name"], it.get("desc", ""),
                        it["price"], it.get("packing", 0),
                        1 if it.get("veg") else 0, 1 if it.get("bestseller") else 0)
    now = int(time.time() * 1000)
    names = ["Riya", "Arjun", "Sana", "Dev", "Kabir", "Meera", "Ishaan", "Nikita"]
    for p in catalog["pools"]:
        store.w("INSERT OR REPLACE INTO pool VALUES(?,?,?,?,?,?,?,?,?)",
                p["id"], p["blockId"], p["kitchenId"], now,
                now + p["windowMin"] * 60000, p["minimum"], "open",
                catalog["mess"]["tonight"],
                "Same dish 4 of the last 6 on this weekday")
        n = members_per_pool if members_per_pool is not None else p["seedMembers"]
        for i in range(n):
            store.join(p["id"], "blk_%s_%d" % (p["id"], i),
                       "%s %s." % (names[i % len(names)], chr(65 + (i * 7) % 26)),
                       [{"id": "m1", "price": 149, "qty": 1, "packing": 10}])
    return store

if __name__ == "__main__":
    cat = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "catalog.json"))
    seed(Store(sys.argv[2] if len(sys.argv) > 2 else "mesa.db"), cat)
    print("seeded")
