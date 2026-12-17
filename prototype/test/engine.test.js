var E = require("../js/engine.js");
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra ? "  >> " + extra : "")); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps == null ? 0.011 : eps); }

console.log("\n-- ladder --");
ok("n=1 open", E.tierFor(1).label === "Open");
ok("n=7 still open", E.tierFor(7).label === "Open");
ok("n=8 block rate", E.tierFor(8).label === "Block rate");
ok("n=23 single drop", E.tierFor(23).label === "Single drop");
ok("n=30 prep batch", E.tierFor(30).label === "Prep batch");
ok("next from 5 is 8", E.nextTier(5).n === 8);
ok("next from 30 is null", E.nextTier(30) === null);
ok("progress 5 needs 3", E.ladderProgress(5).need === 3);
ok("progress clamped 0..1", E.ladderProgress(30).pct === 1);

console.log("\n-- solo baseline, n=1 --");
var one = E.splitFor([{ id: "a", name: "A", items: [{ price: 149, qty: 1, packing: 10 }] }]);
var b0 = one.bills[0];
ok("item total 149", b0.itemTotal === 149);
ok("no kitchen cut at n=1", b0.kitchenCut === 0);
ok("delivery full 45", b0.delivery === 45);
ok("platform full 15", b0.platform === 15);
ok("gst 5% of 149 = 7.45", near(b0.gst, 7.45));
ok("total 226.45", near(b0.total, 149 + 10 + 45 + 15 + 7.45), b0.total);
ok("saved nothing alone", near(b0.saved, 0), b0.saved);

console.log("\n-- pooled, n=23 --");
var members = [];
for (var i = 0; i < 23; i++) members.push({ id: "u" + i, name: "U" + i, items: [{ price: 149, qty: 1, packing: 10 }] });
var p = E.splitFor(members);
var b = p.bills[0];
ok("tier is single drop", p.tier.label === "Single drop");
ok("kitchen cut 10%", p.kitchenCut === 0.10);
ok("delivery each ~1.96", near(b.delivery, 45 / 23), b.delivery);
ok("delivery rounds to 2", Math.round(b.delivery) === 2);
ok("platform each ~0.65", near(b.platform, 15 / 23), b.platform);
ok("item after cut 134.10", near(b.itemTotal - b.kitchenCut, 134.1));
ok("each saves > 65", b.saved > 65, b.saved);
ok("saving is real not discount", near(b.solo - b.total, b.saved));
ok("23 bills returned", p.bills.length === 23);
ok("collected = sum of bills", near(p.collected, p.bills.reduce(function(a,x){return a+x.total;},0)));

console.log("\n-- no cross subsidy --");
var mixed = E.splitFor([
  { id: "a", name: "A", items: [{ price: 100, qty: 1 }] },
  { id: "b", name: "B", items: [{ price: 400, qty: 1 }] }
]);
ok("A pays own food", mixed.bills[0].itemTotal === 100);
ok("B pays own food", mixed.bills[1].itemTotal === 400);
ok("delivery identical", mixed.bills[0].delivery === mixed.bills[1].delivery);
ok("B total > A total", mixed.bills[1].total > mixed.bills[0].total);
ok("shared part equal", near(
  mixed.bills[0].delivery + mixed.bills[0].platform,
  mixed.bills[1].delivery + mixed.bills[1].platform));

console.log("\n-- platform economics --");
ok("tripCost(1) = 45", E.tripCost(1) === 45);
ok("tripCost(23) = 133", E.tripCost(23) === 45 + 4 * 22);
var ue = E.unitEconomics(23, 23 * 149);
ok("solo cost 23 trips", ue.costSolo === 45 * 23);
ok("pooled cost one trip", ue.costPooled === 133);
ok("cost per order falls", ue.costPerOrderPooled < 6, ue.costPerOrderPooled);
ok("22 trips saved", ue.riderTripsSaved === 22);
ok("pooled CM beats solo CM", ue.cmPooled > ue.cmSolo, ue.cmPooled + " vs " + ue.cmSolo);
ok("pooled CM positive", ue.cmPooled > 0, ue.cmPooled);
ok("CM% pooled > CM% solo", ue.cmPctPooled > ue.cmPctSolo);

console.log("\n-- honesty check: solo CM should be ugly --");
ok("solo CM is thin or negative", ue.cmSolo < ue.cmPooled, ue.cmSolo);

console.log("\n-- frequency --");
var f = E.frequencyLift(4.01, 6);
ok("haircut applied", f.net < f.gross);
ok("net = 6 * 0.65 = 3.9", near(f.net, 3.9));
ok("projected 7.91", near(f.projected, 7.91));
ok("substitution surfaced", f.substitution === 0.35);

console.log("\n-- lifecycle --");
var now = 1000000;
ok("open before close", E.poolState({ closesAt: now + 5000, memberCount: 3, minimum: 8 }, now) === "open");
ok("expired under minimum", E.poolState({ closesAt: now - 1, memberCount: 3, minimum: 8 }, now) === "expired");
ok("locked over minimum", E.poolState({ closesAt: now - 1, memberCount: 9, minimum: 8 }, now) === "locked");
ok("explicit state wins", E.poolState({ closesAt: now - 1, memberCount: 9, state: "on_way" }, now) === "on_way");
ok("mmss pads", E.mmss(61) === "01:01");
ok("mmss zero", E.mmss(0) === "00:00");
ok("secondsLeft floors at 0", E.secondsLeft({ closesAt: now - 9999 }, now) === 0);

console.log("\n-- eta honesty --");
var e1 = E.eta({ closesAt: now + 600000, memberCount: 23 }, now);
ok("eta includes remaining window", e1.wait === 10, e1.wait);
ok("eta total > prep+ride", e1.total > e1.prep + e1.ride);

console.log("\n-- edge cases --");
ok("empty items ok", E.splitFor([{ id: "x", name: "X", items: [] }]).bills[0].itemTotal === 0);
ok("missing items ok", E.splitFor([{ id: "x", name: "X" }]).bills[0].total > 0);
ok("qty respected", E.lineTotal([{ price: 50, qty: 3 }]).food === 150);
ok("packing per unit", E.lineTotal([{ price: 50, qty: 3, packing: 5 }]).packing === 15);
ok("clamp works", E.clamp(5, 0, 1) === 1 && E.clamp(-5, 0, 1) === 0);

console.log("\n" + pass + " passed, " + fail + " failed\n");
process.exit(fail ? 1 : 0);
