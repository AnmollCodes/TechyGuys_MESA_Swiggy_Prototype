"""Point every prototype link in the deck at a new address.

The deck ships with the link pointing at the Claude artifact, which is the
only place the live Swiggy integration works. Once a domain is set up with a
redirect, this rewrites the deck to use it. Refuses to write anything if it
finds no links, so a silent miss cannot happen.

Usage:
    python3 scripts/set_prototype_link.py https://yourdomain/app
"""
import os
import re
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DECK = os.environ.get(
    "MESA_DECK", os.path.join(REPO_ROOT, "MESA_Campus_Swiggy_FFT2.0.html"))

# Any href pointing at a claude.ai artifact is a prototype link. Matching on
# the host rather than on one known slug means a republished artifact with a
# new id is still found.
LINK = re.compile(r'href="https://claude\.ai/artifact/[A-Za-z0-9]+"')


def set_link(deck_path: str, target: str) -> int:
    """Rewrite the deck in place and return how many links changed."""
    with open(deck_path, encoding="utf-8") as handle:
        source = handle.read()

    found = len(LINK.findall(source))
    if not found:
        raise SystemExit(
            "no prototype links found in %s, nothing written" % deck_path)

    updated = LINK.sub('href="%s"' % target, source)
    with open(deck_path, "w", encoding="utf-8") as handle:
        handle.write(updated)
    return found


def main() -> int:
    """Read the target from the command line and report what changed."""
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    target = sys.argv[1]
    if not target.startswith("http"):
        raise SystemExit("target must be an absolute URL, got: " + target)

    deck = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_DECK
    changed = set_link(deck, target)
    print("rewrote %d prototype link%s to %s"
          % (changed, "" if changed == 1 else "s", target))
    return 0


if __name__ == "__main__":
    sys.exit(main())
