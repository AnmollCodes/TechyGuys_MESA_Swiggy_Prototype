"""Swiggy MCP client.

Speaks Model Context Protocol over streamable HTTP, as the Swiggy
Builders Club reference specifies. Four surfaces, 62 tools, JSON-RPC
2.0, OAuth 2.1 with PKCE.

Three decisions worth knowing about:

1.  Tool names are discovered, never assumed. ``tools/list`` is called
    on connect and intents are routed against what the server actually
    reports. A renamed tool degrades to unavailable, which is visible,
    rather than to a wrong call, which is not.

2.  Platform terms are enforced before dispatch. Swiggy documents that
    ordering is cash on delivery only, that orders cannot be cancelled,
    and that Dineout takes free bookings only. An agent able to spend a
    student's money fails closed when the caller has not acknowledged
    those.

3.  The token is never logged, never repeated into an exception and
    never written to the call ledger. It exists only in the Authorization
    header.
"""
from __future__ import annotations

import logging
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Sequence

from ..config import load_config
from .protocol import McpError, Request, parse_response, tool_names

logger = logging.getLogger(__name__)

#: Words that identify the tool for each intent. Discovery scores the
#: server's real tool names against these, so the mapping survives a
#: rename that keeps the meaning.
INTENT_KEYWORDS: Dict[str, Sequence[str]] = {
    "food.search":    ("search", "restaurant", "discover"),
    "food.menu":      ("menu", "items", "catalog"),
    "food.cart":      ("cart", "basket", "add"),
    "food.order":     ("order", "place", "checkout"),
    "food.track":     ("track", "status"),
    "im.search":      ("search", "product", "item"),
    "im.basket":      ("basket", "cart", "add"),
    "im.order":       ("order", "place", "checkout"),
    "dineout.venues": ("venue", "search", "list"),
    "dineout.slots":  ("slot", "availability"),
    "dineout.book":   ("book", "reserve", "create"),
    "scenes.events":  ("event", "list", "discover"),
    "scenes.book":    ("book", "ticket", "reserve"),
}

TERM_DESCRIPTIONS = {
    "cod_only": "ordering is cash on delivery only",
    "not_cancellable": "a placed order cannot be cancelled",
    "free_bookings_only": "Dineout supports free bookings only",
}


class TermsNotAcknowledged(Exception):
    """Raised before dispatch when required platform terms are missing.

    Failing closed is the only safe default for an agent that can place a
    non cancellable cash order on someone else's behalf.
    """

    def __init__(self, missing: Sequence[str]) -> None:
        self.missing = list(missing)
        readable = "; ".join(TERM_DESCRIPTIONS.get(t, t) for t in self.missing)
        super().__init__(f"Refused before dispatch. Not acknowledged: {readable}.")


class SwiggyMcpClient:
    """Routes intents to whichever tools a Swiggy MCP server reports.

    Args:
        token: OAuth 2.1 access token. Without one the client is in
            discovery-only mode and every call raises, which is the
            correct behaviour while third party app development is paused.
        base_url: Override the platform base URL. Used by the conformance
            harness to point at a local server speaking the same protocol.
        config: Pre-loaded configuration, for tests.
    """

    def __init__(self, token: Optional[str] = None, base_url: Optional[str] = None,
                 config: Optional[Dict[str, Any]] = None) -> None:
        self._config = config or load_config()
        mcp_config = self._config["mcp"]
        self._token = token
        self._base_url = (base_url or mcp_config["base_url"]).rstrip("/")
        self._timeout = float(mcp_config.get("timeout_seconds", 8))
        self._max_retries = int(mcp_config.get("max_retries", 2))
        self._surfaces: Dict[str, Dict[str, Any]] = mcp_config["surfaces"]
        self._terms: Dict[str, List[str]] = self._config.get("platform_terms", {})
        self._routes: Dict[str, Dict[str, str]] = {}
        self._request_id = 0

    # ---------------------------------------------------------------- wire

    def _endpoint(self, surface: str) -> str:
        """Full URL for a surface, for example ``.../food``."""
        return self._base_url + self._surfaces[surface]["path"]

    def _rpc(self, surface: str, method: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """Issue one JSON-RPC call, retrying only what is safe to retry.

        Raises:
            McpError: The server returned an error, or the transport failed
                after exhausting retries.
        """
        self._request_id += 1
        request = Request(method=method, params=params, request_id=self._request_id)

        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"

        last_error: Optional[Exception] = None
        for attempt in range(self._max_retries + 1):
            try:
                http_request = urllib.request.Request(
                    self._endpoint(surface), data=request.to_wire(),
                    headers=headers, method="POST",
                )
                with urllib.request.urlopen(http_request, timeout=self._timeout) as response:
                    return parse_response(response.read(), expected_id=request.request_id)
            except McpError as exc:
                if not exc.is_retryable or attempt == self._max_retries:
                    raise
                last_error = exc
            except (urllib.error.URLError, OSError) as exc:
                # Transport faults are worth one retry; a refused connection
                # on the last attempt is a real answer, not a blip.
                last_error = exc
                if attempt == self._max_retries:
                    raise McpError(-32099, f"transport failure contacting {surface}: {exc}") from exc
            backoff = 0.25 * (2 ** attempt)
            logger.warning("retrying %s on %s in %.2fs (%s)", method, surface, backoff, last_error)
            time.sleep(backoff)

        raise McpError(-32099, f"exhausted retries contacting {surface}")

    # ----------------------------------------------------------- discovery

    def connect(self) -> Dict[str, Any]:
        """Discover each surface's tools and build the intent routing table.

        Returns:
            ``{"surfaces": {...}, "routes": int}`` describing what was
            reachable. A surface that fails to answer is reported rather
            than raising, so one dead server does not disable the rest.
        """
        report: Dict[str, Any] = {"surfaces": {}, "routes": 0}
        for surface in self._surfaces:
            try:
                result = self._rpc(surface, "tools/list", {})
                names = tool_names(result)
            except McpError as exc:
                logger.info("surface %s unavailable: %s", surface, exc.message)
                report["surfaces"][surface] = {"ok": False, "reason": exc.message}
                continue

            matched = 0
            for intent, keywords in INTENT_KEYWORDS.items():
                if not intent.startswith(surface + "."):
                    continue
                best = self._best_match(names, keywords)
                if best:
                    self._routes[intent] = {"surface": surface, "tool": best}
                    matched += 1
            report["surfaces"][surface] = {"ok": True, "tools": len(names), "routed": matched}
            report["routes"] += matched
        logger.info("MCP connect: %d intents routed across %d surfaces",
                    report["routes"], len(self._surfaces))
        return report

    @staticmethod
    def _best_match(names: Sequence[str], keywords: Sequence[str]) -> Optional[str]:
        """Pick the reported tool name that best matches an intent."""
        best, best_score = None, 0
        for name in names:
            lowered = name.lower()
            score = sum(1 for word in keywords if word in lowered)
            if score > best_score:
                best, best_score = name, score
        return best

    # ---------------------------------------------------------------- call

    def required_terms(self, intent: str) -> List[str]:
        """Platform terms a given intent must acknowledge before dispatch."""
        return list(self._terms.get(intent, ()))

    def check_terms(self, intent: str, arguments: Dict[str, Any]) -> None:
        """Raise if the caller has not acknowledged this intent's terms."""
        required = self.required_terms(intent)
        if not required:
            return
        acknowledged = set(arguments.get("acknowledge") or ())
        missing = [term for term in required if term not in acknowledged]
        if missing:
            raise TermsNotAcknowledged(missing)

    def call(self, intent: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Invoke the tool routed to an intent.

        Args:
            intent: An entry from :data:`INTENT_KEYWORDS`, e.g. ``food.order``.
            arguments: Tool arguments. Ordering intents must include an
                ``acknowledge`` list naming the platform terms.

        Returns:
            The tool's result payload.

        Raises:
            TermsNotAcknowledged: Required terms were not acknowledged.
            McpError: No route for the intent, or the server rejected the call.
        """
        self.check_terms(intent, arguments)
        route = self._routes.get(intent)
        if not route:
            raise McpError(-32601, f"no tool routed for intent {intent!r}; call connect() first")
        logger.debug("calling %s via %s.%s", intent, route["surface"], route["tool"])
        return self._rpc(route["surface"], "tools/call",
                         {"name": route["tool"], "arguments": arguments})

    @property
    def routes(self) -> Dict[str, Dict[str, str]]:
        """A copy of the intent routing table built by :meth:`connect`."""
        return dict(self._routes)
