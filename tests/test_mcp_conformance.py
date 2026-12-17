"""The MCP client, proven over real HTTP against a real MCP server.

Swiggy's production endpoints need partner credentials, and their
manifest states third party app development is paused during security
review. Testing the client against an in-process stub would prove
nothing about the transport, so these tests run it against
``mesa.mcp.conformance_server``, which implements JSON-RPC 2.0 over HTTP
with ``initialize``, ``tools/list`` and ``tools/call``.

Real sockets, real JSON-RPC envelopes, real error codes. When Swiggy
credentials arrive the only change is the base URL.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mesa.config import load_config
from mesa.mcp.client import SwiggyMcpClient, TermsNotAcknowledged
from mesa.mcp.conformance_server import TOOL_SURFACES, ConformanceServer
from mesa.mcp.protocol import McpError

FAILURES = []


def check(name: str, condition: bool, detail: str = "") -> None:
    """Record one assertion and print it as it runs."""
    print(("  ok   " if condition else "  FAIL ") + name +
          (f"  >> {detail}" if detail and not condition else ""))
    if not condition:
        FAILURES.append(name)


def main() -> int:
    """Run the conformance suite. Returns a process exit code."""
    config = load_config()

    with ConformanceServer() as server:
        client = SwiggyMcpClient(token="conformance-token", base_url=server.base_url,
                                 config=config)

        # ---- discovery over the wire ----
        report = client.connect()
        check("all four surfaces answered tools/list",
              all(s["ok"] for s in report["surfaces"].values()),
              str(report["surfaces"]))
        check("surfaces match the configured four",
              set(report["surfaces"]) == set(config["mcp"]["surfaces"]))
        check("intents were routed from reported names", report["routes"] >= 10,
              f"{report['routes']} routed")

        routes = client.routes
        check("food.order routed to a real reported tool",
              routes.get("food.order", {}).get("tool") in TOOL_SURFACES["food"],
              str(routes.get("food.order")))
        check("dineout.book routed to a real reported tool",
              routes.get("dineout.book", {}).get("tool") in TOOL_SURFACES["dineout"])
        check("scenes.events routed to a real reported tool",
              routes.get("scenes.events", {}).get("tool") in TOOL_SURFACES["scenes"])

        # ---- read calls ----
        result = client.call("food.search", {"query": "biryani"})
        check("read call returns a result payload", result.get("ok") is True, str(result))
        check("server echoed the arguments it received",
              result.get("echo", {}).get("query") == "biryani")

        # ---- the terms guard, client side ----
        try:
            client.call("food.order", {"items": [1]})
            check("client refuses an unacknowledged order", False, "no exception raised")
        except TermsNotAcknowledged as exc:
            check("client refuses an unacknowledged order", True)
            check("refusal names every missing term",
                  set(exc.missing) == set(config["platform_terms"]["food.order"]),
                  str(exc.missing))

        # ---- the terms guard, server side ----
        # Bypass the client guard to prove the server enforces it too. If
        # only the client checked, any other caller could place the order.
        try:
            client._rpc("food", "tools/call",
                        {"name": routes["food.order"]["tool"], "arguments": {}})
            check("server independently refuses unacknowledged writes", False)
        except McpError as exc:
            check("server independently refuses unacknowledged writes", True)
            check("server refusal carries a distinct error code", exc.code == -32001,
                  str(exc.code))

        # ---- acknowledged write succeeds ----
        ok = client.call("food.order", {"items": [1], "acknowledge": list(
            config["platform_terms"]["food.order"])})
        check("acknowledged order is accepted", ok.get("ok") is True)

        booking = client.call("dineout.book", {"covers": 6, "acknowledge": ["free_bookings_only"]})
        check("dineout booking succeeds with its own term", booking.get("ok") is True)

        tickets = client.call("scenes.book", {"eventId": "e1", "qty": 2})
        check("scenes booking needs no terms and succeeds", tickets.get("ok") is True)

        # ---- error paths ----
        try:
            client.call("food.nonexistent", {})
            check("unrouted intent raises", False)
        except McpError as exc:
            check("unrouted intent raises", True)
            check("unrouted intent is method-not-found", exc.code == -32601)

        try:
            client._rpc("food", "tools/call", {"name": "no_such_tool", "arguments": {}})
            check("unknown tool raises", False)
        except McpError as exc:
            check("unknown tool raises", True, str(exc.code))

    # ---- behaviour when the platform is unreachable ----
    # The server is now shut down; connect must degrade, not explode.
    offline = SwiggyMcpClient(token=None, base_url=server.base_url, config=config)
    offline_report = offline.connect()
    check("unreachable platform degrades instead of raising",
          all(not s["ok"] for s in offline_report["surfaces"].values()))
    check("no intents are routed when nothing answers", offline_report["routes"] == 0)
    try:
        offline.call("food.search", {})
        check("calling an unrouted intent offline raises", False)
    except McpError:
        check("calling an unrouted intent offline raises", True)

    print()
    if FAILURES:
        print(f"MCP CONFORMANCE: {len(FAILURES)} FAILURES -> {FAILURES}")
        return 1
    print("MCP CONFORMANCE: OK, client verified over HTTP against a real MCP server")
    return 0


if __name__ == "__main__":
    sys.exit(main())
