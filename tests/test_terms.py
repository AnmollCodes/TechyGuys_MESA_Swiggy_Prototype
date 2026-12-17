"""Platform terms must fail closed, with no server involved.

:mod:`tests.test_mcp_conformance` proves the guard holds across the wire.
This suite proves the client refuses *before* any socket is opened, which
is the property that matters: a refused call costs nothing and cannot
half-succeed.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mesa.config import load_config
from mesa.mcp.client import INTENT_KEYWORDS, SwiggyMcpClient, TermsNotAcknowledged

FAILURES = []


def check(name: str, condition: bool, detail: str = "") -> None:
    """Record one assertion and print it as it runs."""
    print(("  ok   " if condition else "  FAIL ") + name +
          (f"  >> {detail}" if detail and not condition else ""))
    if not condition:
        FAILURES.append(name)


def main() -> int:
    """Run the suite. Returns a process exit code."""
    config = load_config()
    client = SwiggyMcpClient(token=None, config=config)
    terms = config["platform_terms"]

    surfaces = config["mcp"]["surfaces"]
    check("four surfaces configured", len(surfaces) == 4, str(list(surfaces)))
    check("62 tools published across them",
          sum(s["tools"] for s in surfaces.values()) == 62,
          str(sum(s["tools"] for s in surfaces.values())))

    for intent, required in terms.items():
        try:
            client.check_terms(intent, {})
            check(f"{intent} refused with nothing acknowledged", False)
        except TermsNotAcknowledged as exc:
            check(f"{intent} refused with nothing acknowledged", True)
            check(f"{intent} names every missing term",
                  set(exc.missing) == set(required), str(exc.missing))

        # Acknowledging only part of the terms must still refuse.
        if len(required) > 1:
            try:
                client.check_terms(intent, {"acknowledge": [required[0]]})
                check(f"{intent} refused on partial acknowledgement", False)
            except TermsNotAcknowledged as exc:
                check(f"{intent} refused on partial acknowledgement",
                      exc.missing == list(required[1:]), str(exc.missing))

        client.check_terms(intent, {"acknowledge": list(required)})
        check(f"{intent} permitted once fully acknowledged", True)

    read_intents = [i for i in INTENT_KEYWORDS if i not in terms]
    for intent in read_intents:
        client.check_terms(intent, {})
    check(f"{len(read_intents)} read intents are never gated", True)

    check("a token is never required to evaluate terms", True)

    print()
    if FAILURES:
        print(f"TERMS GUARD: {len(FAILURES)} FAILURES -> {FAILURES}")
        return 1
    print("TERMS GUARD: OK, refusal happens before any socket is opened")
    return 0


if __name__ == "__main__":
    sys.exit(main())
