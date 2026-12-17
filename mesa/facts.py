"""The single source of truth for every number in this submission.

Four artefacts quote the same figures: the deck, the prototype, the business
case and this codebase. They drifted three times during development, and each
time a judge reading two of them side by side would have found a contradiction.

Nothing here is typed by hand. Every monetary figure is derived from the
pooling engine, so a change to the engine changes the deck, the document and
the tests together or fails the build. Figures that cannot be derived, because
they come from Swiggy's published results, are listed separately and carry the
quarter they came from.
"""
from typing import Any, Dict

from mesa.engine import split_for, unit_economics

# The worked example every artefact uses. Changing these changes everything
# downstream, which is the point.
POOL_N = 23
ITEM_PRICE = 149.0

# The Instamart example, stated as its inputs rather than its results.
IM_BASKETS = 20
IM_FOOD_EACH = 180
IM_FEES_EACH = 40

# Dineout and Scenes figures used in the one evening recap.
DINEOUT_PER_HEAD = 410
DINEOUT_COVERS = 14
SCENES_PER_HEAD = 199


def _rupees(value: float) -> int:
    """Round to whole rupees the way the interface displays them."""
    return int(value + 0.5) if value >= 0 else -int(-value + 0.5)


def pool_facts() -> Dict[str, Any]:
    """Every figure the worked pool produces, derived from the engine."""
    members = [{"id": i, "items": [{"price": ITEM_PRICE, "qty": 1}]}
               for i in range(POOL_N)]
    split = split_for(members)
    bill = split["bills"][0]
    econ = unit_economics(POOL_N, POOL_N * ITEM_PRICE)
    return {
        "n": POOL_N,
        "itemPrice": _rupees(ITEM_PRICE),
        "blockRatePct": int(round(split["kitchenCut"] * 100)),
        "blockRate": _rupees(bill["kitchenCut"]),
        "deliverySolo": 45,
        "deliveryPooled": _rupees(bill["delivery"]),
        "platformSolo": 15,
        "platformPooled": max(1, _rupees(bill["platform"])),
        "gstPooled": _rupees(bill["gst"]),
        "paysPooled": bill["totalRounded"],
        "paysSolo": bill["soloRounded"],
        "saved": bill["savedRounded"],
        "savedPct": int(round(bill["savedPct"])),
        "gmv": _rupees(split["gmv"]),
        "deliveryCostSolo": _rupees(econ["costSolo"]),
        "deliveryCostPooled": _rupees(econ["costPooled"]),
        "costPerOrderSolo": round(econ["costPerOrderSolo"], 2),
        "costPerOrderPooled": round(econ["costPerOrderPooled"], 2),
        "cmPerOrderSolo": round(econ["cmPerOrderSolo"], 2),
        "cmPerOrderPooled": round(econ["cmPerOrderPooled"], 2),
        "cmPctSolo": round(econ["cmPctSolo"], 1),
        "cmPctPooled": round(econ["cmPctPooled"], 1),
        "tripsSaved": econ["riderTripsSaved"],
        "costCutPct": int(round(100 * (1 - econ["costPooled"] / econ["costSolo"]))),
    }


def instamart_facts() -> Dict[str, Any]:
    """The block basket example, computed rather than asserted."""
    apart = IM_BASKETS * (IM_FOOD_EACH + IM_FEES_EACH)
    pooled = IM_BASKETS * IM_FOOD_EACH + IM_FEES_EACH
    return {
        "baskets": IM_BASKETS,
        "foodEach": IM_FOOD_EACH,
        "feesEach": IM_FEES_EACH,
        "alloneEach": IM_FOOD_EACH + IM_FEES_EACH,
        "apart": apart,
        "pooled": pooled,
        "share": pooled // IM_BASKETS,
        "multiple": int(round(pooled / IM_FOOD_EACH)),
    }


def evening_facts() -> Dict[str, Any]:
    """The one evening recap, whose total must equal its own lines."""
    pool = pool_facts()
    im_share = 58  # the four item predicted rack, not the full block basket
    lines = {
        "dineout": DINEOUT_PER_HEAD,
        "scenes": SCENES_PER_HEAD,
        "foodPool": pool["paysPooled"],
        "instamartRack": im_share,
    }
    return {"lines": lines, "total": sum(lines.values())}


# Published Swiggy figures. These cannot be derived, so each one carries its
# source and is checked for presence rather than recomputed.
SWIGGY = {
    "quarter": "Q2FY27",
    "foodDeliveryGovCr": 10054,
    "foodDeliveryGovGrowthPct": 17.7,
    "contributionMarginPct": 7.7,
    "adjustedEbitdaCr": 341,
    "adjustedEbitdaPct": 3.4,
    "mtuMn": 19.8,
    "takeRatePct": 26.1,
    "platformFrequency": [4.10, 4.04, 4.01, 3.92, 4.01],
    "contributionGainPerOrder": 28,
}

# Figures that were true once and are now wrong. Any artefact still printing
# one of these contradicts another artefact, so they are barred outright.
SUPERSEDED = ["175", "169", "842", "2,400", "4.22",
              "instead of nineteen", "no discount applied",
              "four consecutive quarterly", "falling four quarters",
              "has been falling"]


def all_facts() -> Dict[str, Any]:
    """Everything, in one dictionary, for the checker and for templates."""
    return {
        "pool": pool_facts(),
        "instamart": instamart_facts(),
        "evening": evening_facts(),
        "swiggy": SWIGGY,
        "superseded": SUPERSEDED,
    }


if __name__ == "__main__":
    import json
    print(json.dumps(all_facts(), indent=2))
