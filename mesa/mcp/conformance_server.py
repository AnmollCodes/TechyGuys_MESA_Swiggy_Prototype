"""A real MCP server, used to prove the client works over the wire.

Swiggy's production servers are not reachable without partner
credentials, and their manifest states that third party app development
is paused during security review. Testing the client against an in
process stub would prove nothing about the transport, so this module
implements the protocol properly instead: JSON-RPC 2.0 over HTTP, with
``initialize``, ``tools/list`` and ``tools/call``, and the same error
envelope a real server returns.

The client under test makes real HTTP requests to this server. When
Swiggy credentials arrive, the only thing that changes is the base URL.

Run it standalone with:

    python -m mesa.mcp.conformance_server --port 8900
"""
from __future__ import annotations

import argparse
import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable, Dict, List

from .protocol import (
    INTERNAL_ERROR,
    INVALID_PARAMS,
    JSONRPC_VERSION,
    METHOD_NOT_FOUND,
    PARSE_ERROR,
)

logger = logging.getLogger(__name__)

#: Tool surfaces mirroring the shape Swiggy publishes. Names are this
#: server's own; the client discovers them rather than assuming them,
#: which is the behaviour under test.
TOOL_SURFACES: Dict[str, List[str]] = {
    "food": ["search_restaurants", "get_menu", "add_to_cart", "place_order", "track_order"],
    "im": ["search_products", "add_to_basket", "place_order"],
    "dineout": ["search_venues", "get_slots", "create_booking"],
    "scenes": ["list_events", "book_tickets"],
}

#: Tools that mutate state. The server rejects them without the terms the
#: platform documents, so the client's guard is verified against a server
#: that genuinely enforces the rule rather than one that merely accepts.
WRITE_TOOLS = {"place_order", "create_booking", "book_tickets"}
REQUIRED_TERMS = {
    "place_order": ("cod_only", "not_cancellable"),
    "create_booking": ("free_bookings_only",),
    "book_tickets": (),
}

TERMS_NOT_ACKNOWLEDGED = -32001


class _Handler(BaseHTTPRequestHandler):
    """Serves one MCP surface per path, for example ``/food``."""

    server_version = "MesaConformanceMCP/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        """Route the base class's access log into our logger."""
        logger.debug("conformance server: " + fmt, *args)

    def _send(self, status: int, body: Dict[str, Any]) -> None:
        payload = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _error(self, request_id: Any, code: int, message: str) -> None:
        self._send(200, {"jsonrpc": JSONRPC_VERSION, "id": request_id,
                         "error": {"code": code, "message": message}})

    def _result(self, request_id: Any, result: Dict[str, Any]) -> None:
        self._send(200, {"jsonrpc": JSONRPC_VERSION, "id": request_id, "result": result})

    def do_POST(self) -> None:  # noqa: N802  name fixed by http.server
        """Handle one JSON-RPC request for the surface named in the path."""
        surface = self.path.strip("/").split("/")[0]
        if surface not in TOOL_SURFACES:
            self._error(None, METHOD_NOT_FOUND, f"no surface named {surface!r}")
            return

        length = int(self.headers.get("Content-Length") or 0)
        try:
            request = json.loads(self.rfile.read(length) or b"{}")
        except ValueError as exc:
            self._error(None, PARSE_ERROR, f"invalid JSON: {exc}")
            return

        request_id = request.get("id")
        method = request.get("method")
        params = request.get("params") or {}

        if method == "initialize":
            self._result(request_id, {
                "protocolVersion": "2025-06-18",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": f"mesa-conformance-{surface}", "version": "1.0"},
            })
            return

        if method == "tools/list":
            self._result(request_id, {
                "tools": [{"name": n, "description": f"{n} on {surface}"}
                          for n in TOOL_SURFACES[surface]]
            })
            return

        if method == "tools/call":
            self._handle_tool_call(request_id, surface, params)
            return

        self._error(request_id, METHOD_NOT_FOUND, f"unknown method {method!r}")

    def _handle_tool_call(self, request_id: Any, surface: str, params: Dict[str, Any]) -> None:
        name = params.get("name")
        arguments = params.get("arguments") or {}

        if name not in TOOL_SURFACES[surface]:
            self._error(request_id, METHOD_NOT_FOUND,
                        f"{surface} has no tool named {name!r}")
            return

        if name in WRITE_TOOLS:
            missing = [t for t in REQUIRED_TERMS.get(name, ())
                       if t not in set(arguments.get("acknowledge") or ())]
            if missing:
                self._error(request_id, TERMS_NOT_ACKNOWLEDGED,
                            "terms not acknowledged: " + ", ".join(missing))
                return

        self._result(request_id, {
            "ok": True,
            "surface": surface,
            "tool": name,
            "echo": arguments,
        })


class ConformanceServer:
    """Starts the server on a background thread for use inside tests."""

    def __init__(self, port: int = 0) -> None:
        self._httpd = ThreadingHTTPServer(("127.0.0.1", port), _Handler)
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)

    @property
    def base_url(self) -> str:
        """Base URL the client should point at, port included."""
        host, port = self._httpd.server_address[:2]
        return f"http://{host}:{port}"

    def __enter__(self) -> "ConformanceServer":
        self._thread.start()
        logger.info("conformance MCP server listening on %s", self.base_url)
        return self

    def __exit__(self, *exc: Any) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()


def main() -> None:
    """Run the server in the foreground, for manual exploration."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8900)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    with ConformanceServer(args.port) as server:
        print(f"MCP conformance server on {server.base_url}")
        print("surfaces: " + ", ".join("/" + s for s in TOOL_SURFACES))
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
