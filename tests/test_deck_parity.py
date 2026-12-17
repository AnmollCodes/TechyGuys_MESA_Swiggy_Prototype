"""Check the business case and, when supplied, the separate presentation deck."""
import html
import os
import re
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)

from mesa.engine import split_for, unit_economics

DECK = os.environ.get("MESA_DECK", os.path.join(HERE, "MESA_Campus_Swiggy_FFT2.0.html"))
CASE = os.environ.get("MESA_CASE", os.path.join(HERE, "docs", "business-case.html"))
POOL_N = 23
ITEM_PRICE = 149.0


def visible_html(path: str) -> str:
    """Return visible text from an HTML file, excluding scripts and styles."""
    raw = open(path, encoding="utf-8").read()
    body = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", body)).split())


def main() -> int:
    """Compare available presentation artefacts with the current engine."""
    members = [{"id": i, "items": [{"price": ITEM_PRICE, "qty": 1}]}
               for i in range(POOL_N)]
    pooled = split_for(members)
    bill = pooled["bills"][0]
    economics = unit_economics(POOL_N, POOL_N * ITEM_PRICE)
    failures = []
    checked = []

    if os.path.exists(DECK):
        deck_markup = html.unescape(open(DECK, encoding="utf-8").read())
        deck_text = visible_html(DECK)
        deck_checks = [
            ("pool size", str(POOL_N), deck_text),
            ("pooled total", "₹" + str(bill["totalRounded"]), deck_markup),
            ("saving", "₹" + str(bill["savedRounded"]), deck_markup),
            ("pool order value", "₹{:,}".format(int(pooled["gmv"])), deck_text),
            ("solo delivery cost", "₹{:,}".format(int(economics["costSolo"])), deck_text),
        ]
        for label, expected, actual in deck_checks:
            if expected not in actual:
                failures.append("deck is missing %s (%s)" % (label, expected))
        for stale in ("₹175", "₹169", "2,400", "instead of nineteen"):
            if stale in deck_markup or stale in deck_text:
                failures.append("deck contains a superseded figure or claim: %s" % stale)
        checked.append("deck")
    else:
        print("  skipped, separate presentation file not found: " + DECK)

    if os.path.exists(CASE):
        case = visible_html(CASE)
        for label, expected in [
            ("pooled total", "143.43"),
            ("solo total", "216.45"),
            ("pooled contribution per order", "28.39"),
            ("solo contribution per order", "3.53"),
            ("pooled delivery cost", "133"),
            ("solo delivery cost", "1,035"),
        ]:
            if expected not in case:
                failures.append("business case is missing %s (%s)" % (label, expected))
        checked.append("business case")
    else:
        print("  skipped, business case not found: " + CASE)

    for failure in failures:
        print("  MISMATCH " + failure)
    print("ARTEFACT PARITY: %s (checked: %s)" %
          ("OK" if not failures else "FAILED", ", ".join(checked) or "none"))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
