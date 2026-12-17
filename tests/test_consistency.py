"""Hold every artefact to the single source of truth in mesa.facts.

The deck, the prototype, the business case and this codebase all quote the
same numbers. This asserts that each one prints the engine's figure, and that
none of them still prints a figure that an earlier version used.

A missing artefact is skipped rather than failed, so the suite runs from a
checkout that does not include the deck.
"""
import html
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mesa.facts import all_facts

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARTEFACTS = {
    "deck": os.environ.get("MESA_DECK", os.path.join(HERE, "MESA_Campus_Swiggy_FFT2.0.html")),
    "business case": os.environ.get("MESA_CASE", os.path.join(HERE, "docs/business-case.html")),
    "prototype": os.path.join(HERE, "prototype/js/ui.js"),
    "video script": os.environ.get("MESA_SCRIPT", os.path.join(HERE, "film", "script.json")),
}


def visible(path: str) -> str:
    """The text a reader sees, with markup, scripts and styles removed."""
    raw = open(path, encoding="utf-8", errors="replace").read()
    if not path.endswith((".html", ".htm")):
        return raw
    body = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", body)).split())


def raw(path: str) -> str:
    """The file as written, for figures that live inside markup."""
    return html.unescape(open(path, encoding="utf-8", errors="replace").read())


def main() -> int:
    """Check every artefact present and report each disagreement by name."""
    facts = all_facts()
    pool, im, evening = facts["pool"], facts["instamart"], facts["evening"]
    bad, checked = [], []

    present = {k: v for k, v in ARTEFACTS.items() if os.path.exists(v)}
    for name, path in ARTEFACTS.items():
        if name not in present:
            print("  skipped, not present: %s" % name)

    # Figures each artefact must print, where it is reasonable to expect it.
    required = {
        "deck": [
            ("pooled total", "₹%d" % pool["paysPooled"]),
            ("saving", "₹%d" % pool["saved"]),
            ("pool order value", "₹{:,}".format(pool["gmv"])),
            ("solo delivery cost", "₹{:,}".format(pool["deliveryCostSolo"])),
            ("instamart apart", "₹{:,}".format(im["apart"])),
            ("instamart pooled", "₹{:,}".format(im["pooled"])),
            ("instamart share", "₹%d" % im["share"]),
            ("evening total", "₹%d" % evening["total"]),
        ],
        "business case": [
            ("pooled total", "143.43"),
            ("solo total", "216.45"),
            ("contribution pooled", str(pool["cmPerOrderPooled"])),
            ("contribution solo", str(pool["cmPerOrderSolo"])),
            ("pooled delivery cost", str(pool["deliveryCostPooled"])),
            ("solo delivery cost", "{:,}".format(pool["deliveryCostSolo"])),
            ("swiggy contribution margin", str(facts["swiggy"]["contributionMarginPct"])),
            ("swiggy gov", "{:,}".format(facts["swiggy"]["foodDeliveryGovCr"])),
        ],
        "prototype": [
            # engine.js is proved equal to engine.py by test_parity, so only
            # the figures the interface hard codes need checking here.
            ("solo delivery fee", "45"),
            ("solo platform fee", "15"),
        ],
        "video script": [
            ("pooled total", str(pool["paysPooled"])),
            ("solo total", str(pool["paysSolo"])),
            ("contribution pooled", str(pool["cmPerOrderPooled"])),
            ("trips saved", str(pool["tripsSaved"])),
        ],
    }

    for name, needles in required.items():
        if name not in present:
            continue
        text = raw(present[name])
        checked.append(name)
        for label, needle in needles:
            if needle not in text:
                bad.append("%s is missing the engine's %s (%s)" % (name, label, needle))

    # No artefact may still carry a figure a previous version used.
    for name, path in present.items():
        text = visible(path)
        for stale in facts["superseded"]:
            # A bare number must stand alone to count, so a year or an id
            # that happens to contain it is not reported.
            pattern = (r"₹\s?" + re.escape(stale) + r"\b") if stale[0].isdigit() \
                else re.escape(stale)
            if re.search(pattern, text):
                bad.append("%s still contains the superseded figure %r" % (name, stale))

    # The engine's own internal consistency, so a bad engine cannot make
    # every artefact agree on a wrong number.
    if pool["paysSolo"] - pool["paysPooled"] != pool["saved"]:
        bad.append("engine: solo minus pooled does not equal the stated saving")
    if sum(evening["lines"].values()) != evening["total"]:
        bad.append("engine: the evening recap does not sum")
    if im["baskets"] * im["alloneEach"] != im["apart"]:
        bad.append("engine: the instamart apart figure does not multiply out")

    for line in bad:
        print("  MISMATCH " + line)
    print("CONSISTENCY: %s (checked: %s)"
          % ("OK, every artefact agrees" if not bad else "FAILED", ", ".join(checked)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
