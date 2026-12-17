"""
MESA Campus · pooling engine (server side)

A line for line port of js/engine.js. The two implementations are kept
deliberately identical and are checked against each other by
tests/test_parity.py, because a client that computes a different bill
from the server is the single worst failure this product could have.
"""
import math
from dataclasses import dataclass, field

from .config import load_config
from typing import List, Dict, Any, Optional

_CONFIG = load_config()
_PRICING = _CONFIG["pricing"]

# Every figure below comes from config.yaml. Nothing in this module
# hardcodes a tunable, so a pilot can change the take rate or the
# marginal drop cost without a code change, and the tests read the same
# source the service does.
PLATFORM_FEE: int = _PRICING["platform_fee"]
GST_FOOD: float = _PRICING["gst_food"]
BASE_DELIVERY: int = _PRICING["base_delivery"]
TRIP_COST: int = _PRICING["trip_cost"]
MARGINAL_DROP: int = _PRICING["marginal_drop"]
TAKE_RATE: float = _PRICING["take_rate"]
SUBSTITUTION: float = _PRICING["substitution"]

#: Threshold ladder. Each rung is a real change in cost, not a promotion.
LADDER: List[Dict[str, Any]] = [
    {"n": rung["at"], "kitchenCut": rung["kitchen_cut"], "label": rung["label"]}
    for rung in _CONFIG["ladder"]
]


def _half_up(x: float) -> int:
    """Round half away from zero.

    Python's built in round() is banker's rounding (half to even), while
    JavaScript's Math.round() rounds half up. On currency those two
    disagree, and a server that disagrees with the app about a bill is
    a bug that shows up as missing paise in reconciliation months later.
    tests/test_parity.py exists because of this exact divergence.
    """
    return math.floor(x + 0.5) if x >= 0 else math.ceil(x - 0.5)


def r2(x: float) -> float:
    """Round to two decimal places, half away from zero."""
    return _half_up(x * 100) / 100


def rupee(x: float) -> int:
    """Round to whole rupees, half away from zero."""
    return _half_up(x)


def tier_for(n: int) -> Dict[str, Any]:
    """The ladder rung a pool of this size has reached."""
    t = LADDER[0]
    for rung in LADDER:
        if n >= rung["n"]:
            t = rung
    return t


def next_tier(n: int) -> Optional[Dict[str, Any]]:
    """The next rung above this size, or None at the top."""
    for rung in LADDER:
        if rung["n"] > n:
            return rung
    return None


def line_total(items: List[Dict[str, Any]]) -> Dict[str, float]:
    """Food and packing totals for one basket."""
    food = packing = 0.0
    for it in items:
        q = it.get("qty", 1)
        food += it["price"] * q
        packing += it.get("packing", 0) * q
    return {"food": r2(food), "packing": r2(packing)}


def allocate(total_paise: int, n: int) -> List[int]:
    """Split an exact number of paise into n shares that sum to it exactly.

    Dividing 4500 paise by 31 and rounding each share gives 31 x 145 =
    4495, so the pool under-recovers five paise and the student's own
    bill lines no longer sum to the total they are charged. Largest
    remainder allocation hands the leftover paise out one at a time, in
    a fixed order, so the sum is exact and the largest gap between any
    two students is one paisa. Property tests in tests/test_invariants.py
    exist because the naive version passed every example test.
    """
    base, rem = divmod(total_paise, n)
    return [base + (1 if i < rem else 0) for i in range(n)]


def split_for(members: List[Dict[str, Any]], delivery_pool: float = BASE_DELIVERY,
              platform_pool: float = PLATFORM_FEE) -> Dict[str, Any]:
    """Fair split. You pay your own food. You share only the trip."""
    n = max(1, len(members))
    tier = tier_for(n)
    cut = tier["kitchenCut"]
    d_shares = allocate(_half_up(delivery_pool * 100), n)
    p_shares = allocate(_half_up(platform_pool * 100), n)
    delivery_each = delivery_pool / n
    platform_each = platform_pool / n

    bills = []
    for idx, m in enumerate(members):
        d_each = d_shares[idx] / 100.0
        p_each = p_shares[idx] / 100.0
        lt = line_total(m.get("items", []))
        food_after = lt["food"] * (1 - cut)
        gst = food_after * GST_FOOD
        total = food_after + lt["packing"] + d_each + p_each + gst
        solo = (lt["food"] + lt["packing"] + BASE_DELIVERY + PLATFORM_FEE
                + lt["food"] * GST_FOOD)
        bills.append({
            "id": m.get("id"), "name": m.get("name"),
            "itemTotal": r2(lt["food"]), "kitchenCut": r2(lt["food"] - food_after),
            "packing": r2(lt["packing"]), "delivery": r2(d_each),
            "platform": r2(p_each), "gst": r2(gst),
            "total": r2(total), "totalRounded": rupee(total),
            "solo": r2(solo), "soloRounded": rupee(solo),
            "saved": r2(solo - total), "savedRounded": rupee(solo - total),
            "savedPct": r2(((solo - total) / solo) * 100) if solo else 0.0,
        })

    gmv = sum(b["itemTotal"] for b in bills)
    return {
        "n": n, "tier": tier, "kitchenCut": cut,
        "deliveryEach": r2(delivery_each), "platformEach": r2(platform_each),
        "bills": bills, "gmv": r2(gmv),
        "collected": r2(sum(b["total"] for b in bills)),
        "savedTotal": r2(sum(b["saved"] for b in bills)),
    }


def trip_cost(n: int) -> float:
    """True cost of one trip serving n handovers at a single node."""
    return 0 if n <= 0 else TRIP_COST + MARGINAL_DROP * (n - 1)


def unit_economics(n: int, gmv: float, take_rate: float = TAKE_RATE) -> Dict[str, Any]:
    """What the trip actually costs the platform, as opposed to what the
    student is charged. These are different numbers and conflating them
    is how delivery unit economics get misrepresented."""
    pooled = trip_cost(n)
    solo = TRIP_COST * n
    rev_pooled = gmv * take_rate + PLATFORM_FEE
    rev_solo = gmv * take_rate + PLATFORM_FEE * n
    cm_pooled = rev_pooled - pooled
    cm_solo = rev_solo - solo
    return {
        "n": n, "gmv": r2(gmv),
        "costPooled": r2(pooled), "costSolo": r2(solo),
        "costPerOrderPooled": r2(pooled / n) if n else 0,
        "costPerOrderSolo": r2(TRIP_COST),
        "cmPooled": r2(cm_pooled), "cmSolo": r2(cm_solo),
        "cmPerOrderPooled": r2(cm_pooled / n) if n else 0,
        "cmPerOrderSolo": r2(cm_solo / n) if n else 0,
        "cmPctPooled": r2(cm_pooled / gmv * 100) if gmv else 0,
        "cmPctSolo": r2(cm_solo / gmv * 100) if gmv else 0,
        "costSaved": r2(solo - pooled), "riderTripsSaved": max(0, n - 1),
    }


def frequency_lift(baseline: float, pools_per_month: float,
                   substitution: float = SUBSTITUTION) -> Dict[str, Any]:
    """Projected orders per user per month, with cannibalisation removed.

    The substitution haircut is applied in the open rather than hidden in
    a footnote: not every pooled order is incremental.
    """
    net = pools_per_month * (1 - substitution)
    return {"baseline": r2(baseline), "gross": r2(pools_per_month),
            "substitution": substitution, "net": r2(net),
            "projected": r2(baseline + net),
            "liftPct": r2(net / baseline * 100) if baseline else 0}
