/* =====================================================================
   MESA Campus · Pooling Engine
   ---------------------------------------------------------------------
   Pure, deterministic, side effect free. No DOM, no network, no clock
   unless a clock is passed in. Everything here is unit tested in
   test/engine.test.js and runs identically in the browser and in node.

   Two sets of numbers live here and they are deliberately kept apart:

     STUDENT SIDE   what a student is charged. A pricing decision.
     PLATFORM SIDE  what the delivery actually costs Swiggy. Physics.

   Conflating the two is how food delivery unit economics decks lie.
   ===================================================================== */

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MESAEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------------------------------------------------------
     1. CONSTANTS
     Sourced from Swiggy's public fee structure and disclosed
     delivery economics. Every one of these is a named, auditable
     assumption rather than a magic number buried in a formula.
     --------------------------------------------------------------- */
  var C = {
    PLATFORM_FEE: 15,        // Rs per order, flagship Swiggy app
    GST_FOOD: 0.05,          // 5% on restaurant food
    BASE_DELIVERY: 45,       // Rs, single drop to campus at standard distance
    TRIP_COST: 45,           // Rs, true cost of dispatching one rider one trip
    MARGINAL_DROP: 4,        // Rs, true marginal cost of each extra handover
                             // at the SAME node (no travel, handling only)
    TAKE_RATE: 0.225,        // blended commission + ads, mid of disclosed band
    SUBSTITUTION: 0.35,      // share of pooled orders cannibalising solo orders
    SURGE_FLOOR: 0.0,
    LADDER: [
      { n: 1,  kitchenCut: 0.00, label: "Open" },
      { n: 8,  kitchenCut: 0.10, label: "Block rate" },
      { n: 15, kitchenCut: 0.10, label: "Single drop" },
      { n: 25, kitchenCut: 0.15, label: "Prep batch" }
    ]
  };

  function r2(x) { return Math.round(x * 100) / 100; }
  function rupee(x) { return Math.round(x); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------------------------------------------------------------
     2. THRESHOLD LADDER
     Which tier a pool of size n has unlocked, and what is next.
     --------------------------------------------------------------- */
  function tierFor(n) {
    var t = C.LADDER[0];
    for (var i = 0; i < C.LADDER.length; i++) if (n >= C.LADDER[i].n) t = C.LADDER[i];
    return t;
  }

  function nextTier(n) {
    for (var i = 0; i < C.LADDER.length; i++) if (C.LADDER[i].n > n) return C.LADDER[i];
    return null;
  }

  function ladderProgress(n) {
    var nt = nextTier(n), cur = tierFor(n);
    if (!nt) return { pct: 1, need: 0, next: null, tier: cur };
    var span = nt.n - cur.n;
    return {
      pct: clamp(span <= 0 ? 1 : (n - cur.n) / span, 0, 1),
      need: nt.n - n,
      next: nt,
      tier: cur
    };
  }

  /* ---------------------------------------------------------------
     3. STUDENT SIDE  ·  fair split
     Principle: you pay for exactly what you ordered, and you share
     only what is genuinely shared. Food and packing are yours.
     Delivery and the platform fee belong to the trip, so they divide.
     Nobody ever cross subsidises anybody else's biryani.
     --------------------------------------------------------------- */
  function lineTotal(items) {
    var food = 0, packing = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i], q = it.qty == null ? 1 : it.qty;
      food += it.price * q;
      packing += (it.packing || 0) * q;
    }
    return { food: r2(food), packing: r2(packing) };
  }

  /**
   * splitFor(members, opts) -> per member bill + pool totals
   * members: [{ id, name, items:[{price, qty, packing}] }]
   */
  /* Split an exact number of paise into n shares that sum to it exactly.
     4500 paise over 31 people, rounded per share, gives 4495: the pool
     under-recovers five paise and a student's own lines stop summing to
     their total. Largest remainder hands the leftover out one paisa at a
     time in a fixed order, so the sum is exact and no two students differ
     by more than one paisa. engine.py does the identical thing and
     tests/test_parity.py proves they agree. */
  function allocate(totalPaise, n) {
    var base = Math.floor(totalPaise / n), rem = totalPaise - base * n, out = [];
    for (var i = 0; i < n; i++) out.push(base + (i < rem ? 1 : 0));
    return out;
  }

  function splitFor(members, opts) {
    opts = opts || {};
    var n = members.length || 1;
    var tier = tierFor(n);
    var cut = opts.ignoreKitchenCut ? 0 : tier.kitchenCut;

    // Shared costs: one trip, one order ticket.
    var deliveryPool = opts.deliveryPool == null ? C.BASE_DELIVERY : opts.deliveryPool;
    var platformPool = opts.platformPool == null ? C.PLATFORM_FEE : opts.platformPool;

    var deliveryEach = deliveryPool / n;
    var platformEach = platformPool / n;
    var dShares = allocate(Math.round(deliveryPool * 100), n);
    var pShares = allocate(Math.round(platformPool * 100), n);

    var bills = members.map(function (m, idx) {
      var dEach = dShares[idx] / 100, pEach = pShares[idx] / 100;
      var lt = lineTotal(m.items || []);
      var foodAfter = lt.food * (1 - cut);
      var gst = foodAfter * C.GST_FOOD;
      var total = foodAfter + lt.packing + dEach + pEach + gst;

      // What this exact basket would have cost alone, tonight.
      var soloGst = lt.food * C.GST_FOOD;
      var solo = lt.food + lt.packing + C.BASE_DELIVERY + C.PLATFORM_FEE + soloGst;

      return {
        id: m.id,
        name: m.name,
        itemTotal: r2(lt.food),
        kitchenCut: r2(lt.food - foodAfter),
        packing: r2(lt.packing),
        delivery: r2(dEach),
        platform: r2(pEach),
        gst: r2(gst),
        total: r2(total),
        totalRounded: rupee(total),
        solo: r2(solo),
        soloRounded: rupee(solo),
        saved: r2(solo - total),
        savedRounded: rupee(solo - total),
        savedPct: solo > 0 ? r2(((solo - total) / solo) * 100) : 0
      };
    });

    var gmv = bills.reduce(function (a, b) { return a + b.itemTotal; }, 0);
    var collected = bills.reduce(function (a, b) { return a + b.total; }, 0);
    var saved = bills.reduce(function (a, b) { return a + b.saved; }, 0);

    return {
      n: n,
      tier: tier,
      kitchenCut: cut,
      deliveryEach: r2(deliveryEach),
      platformEach: r2(platformEach),
      bills: bills,
      gmv: r2(gmv),
      collected: r2(collected),
      savedTotal: r2(saved),
      savedEach: r2(saved / n)
    };
  }

  /* ---------------------------------------------------------------
     4. PLATFORM SIDE  ·  true unit economics
     One rider, one trip, n handovers at one gate. The travel cost
     does not repeat. Only the handover does.
     --------------------------------------------------------------- */
  function tripCost(n) {
    if (n <= 0) return 0;
    return C.TRIP_COST + C.MARGINAL_DROP * (n - 1);
  }

  function unitEconomics(n, gmv, opts) {
    opts = opts || {};
    var take = opts.takeRate == null ? C.TAKE_RATE : opts.takeRate;

    var pooledCost = tripCost(n);
    var soloCost = C.TRIP_COST * n;

    var revenue = gmv * take + C.PLATFORM_FEE;        // one ticket, one platform fee
    var soloRevenue = gmv * take + C.PLATFORM_FEE * n; // n tickets, n platform fees

    var cmPooled = revenue - pooledCost;
    var cmSolo = soloRevenue - soloCost;

    return {
      n: n,
      gmv: r2(gmv),
      costPooled: r2(pooledCost),
      costSolo: r2(soloCost),
      costPerOrderPooled: r2(pooledCost / n),
      costPerOrderSolo: r2(C.TRIP_COST),
      revenuePooled: r2(revenue),
      revenueSolo: r2(soloRevenue),
      cmPooled: r2(cmPooled),
      cmSolo: r2(cmSolo),
      cmPerOrderPooled: r2(cmPooled / n),
      cmPerOrderSolo: r2(cmSolo / n),
      cmPctPooled: gmv > 0 ? r2((cmPooled / gmv) * 100) : 0,
      cmPctSolo: gmv > 0 ? r2((cmSolo / gmv) * 100) : 0,
      costSaved: r2(soloCost - pooledCost),
      riderTripsSaved: n - 1
    };
  }

  /* ---------------------------------------------------------------
     5. FREQUENCY MODEL
     Swiggy's disclosed platform frequency has fallen four straight
     quarters. The claim MESA makes is that pooling adds occasions,
     not that every pooled order is incremental. The substitution
     haircut is applied here, in the open, not hidden in a footnote.
     --------------------------------------------------------------- */
  function frequencyLift(baseline, poolsPerMonth, opts) {
    opts = opts || {};
    var sub = opts.substitution == null ? C.SUBSTITUTION : opts.substitution;
    var net = poolsPerMonth * (1 - sub);
    return {
      baseline: r2(baseline),
      gross: r2(poolsPerMonth),
      substitution: sub,
      net: r2(net),
      projected: r2(baseline + net),
      liftPct: baseline > 0 ? r2((net / baseline) * 100) : 0
    };
  }

  /* ---------------------------------------------------------------
     6. POOL LIFECYCLE
     --------------------------------------------------------------- */
  var STATE = {
    OPEN: "open",         // accepting joins
    LOCKED: "locked",     // window shut, order placed
    COOKING: "cooking",
    ON_WAY: "on_way",
    DELIVERED: "delivered",
    EXPIRED: "expired"    // window shut below minimum
  };

  function poolState(pool, now) {
    now = now == null ? Date.now() : now;
    if (pool.state && pool.state !== STATE.OPEN) return pool.state;
    if (now >= pool.closesAt) {
      return (pool.memberCount || 0) >= (pool.minimum || 1) ? STATE.LOCKED : STATE.EXPIRED;
    }
    return STATE.OPEN;
  }

  function secondsLeft(pool, now) {
    now = now == null ? Date.now() : now;
    return Math.max(0, Math.floor((pool.closesAt - now) / 1000));
  }

  function mmss(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* ---------------------------------------------------------------
     7. ETA
     A pooled order is not slower because it waits. It is slower by
     exactly the window it still has left, plus prep, plus one trip.
     Honest ETA beats optimistic ETA every time.
     --------------------------------------------------------------- */
  function eta(pool, now, opts) {
    opts = opts || {};
    var prep = opts.prep == null ? 18 : opts.prep;
    var ride = opts.ride == null ? 9 : opts.ride;
    var handover = Math.ceil(((pool.memberCount || 1) * C.MARGINAL_DROP) / 10);
    var wait = Math.ceil(secondsLeft(pool, now) / 60);
    return { wait: wait, prep: prep, ride: ride, handover: handover,
             total: wait + prep + ride + handover };
  }

  return {
    C: C, STATE: STATE,
    tierFor: tierFor, nextTier: nextTier, ladderProgress: ladderProgress,
    lineTotal: lineTotal, splitFor: splitFor,
    tripCost: tripCost, unitEconomics: unitEconomics,
    frequencyLift: frequencyLift,
    poolState: poolState, secondsLeft: secondsLeft, mmss: mmss, eta: eta,
    r2: r2, rupee: rupee, clamp: clamp
  };
});
