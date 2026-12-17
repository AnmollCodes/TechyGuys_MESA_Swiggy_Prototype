"""JSON-RPC 2.0 envelopes for Model Context Protocol.

Swiggy's Builders Club platform speaks MCP over streamable HTTP. This
module owns the wire format alone: building requests, parsing responses,
and classifying errors. It performs no IO, so it can be unit tested
without a network and reused by both the client and the conformance
server.

Reference: Model Context Protocol, JSON-RPC 2.0 transport.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

JSONRPC_VERSION = "2.0"

# JSON-RPC reserved range. A server may define its own codes above -32000.
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603

#: Codes the caller may safely retry. Anything else is a caller-side fault
#: and retrying it only produces the same failure more expensively.
RETRYABLE_CODES = frozenset({INTERNAL_ERROR})


class McpError(Exception):
    """A JSON-RPC error returned by an MCP server.

    Carries the numeric code so callers can branch on *why* a call failed
    rather than on the text of a message, which servers are free to change.
    """

    def __init__(self, code: int, message: str, data: Any = None) -> None:
        super().__init__(f"[{code}] {message}")
        self.code = code
        self.message = message
        self.data = data

    @property
    def is_retryable(self) -> bool:
        """Whether retrying this call could plausibly succeed."""
        return self.code in RETRYABLE_CODES


@dataclass
class Request:
    """An outbound JSON-RPC request."""

    method: str
    params: Dict[str, Any] = field(default_factory=dict)
    request_id: int = 1

    def to_wire(self) -> bytes:
        """Serialise to the bytes that go on the wire."""
        return json.dumps(
            {
                "jsonrpc": JSONRPC_VERSION,
                "id": self.request_id,
                "method": self.method,
                "params": self.params,
            }
        ).encode("utf-8")


def parse_response(raw: bytes, expected_id: Optional[int] = None) -> Dict[str, Any]:
    """Parse a JSON-RPC response body and return its ``result``.

    Args:
        raw: The raw response body.
        expected_id: If given, the id the response must carry. A mismatch
            means responses have been interleaved, which would otherwise
            surface as one call silently receiving another call's data.

    Returns:
        The ``result`` object.

    Raises:
        McpError: The server returned an ``error`` member, the body was not
            valid JSON, or the id did not match.
    """
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise McpError(PARSE_ERROR, f"response was not valid JSON: {exc}") from exc

    if not isinstance(payload, dict):
        raise McpError(INVALID_REQUEST, "response envelope was not an object")

    if "error" in payload:
        err = payload["error"] or {}
        raise McpError(
            int(err.get("code", INTERNAL_ERROR)),
            str(err.get("message", "unspecified server error")),
            err.get("data"),
        )

    if expected_id is not None and payload.get("id") != expected_id:
        # Not pedantry: a mismatched id means this response belongs to a
        # different call, and returning it would corrupt the caller's data.
        raise McpError(
            INVALID_REQUEST,
            f"response id {payload.get('id')!r} did not match request id {expected_id!r}",
        )

    return payload.get("result", {})


def tool_names(list_tools_result: Dict[str, Any]) -> list:
    """Extract tool names from a ``tools/list`` result.

    Servers return ``{"tools": [{"name": ..., ...}]}``. Older or partial
    implementations sometimes return a bare list of strings, so both shapes
    are accepted rather than letting discovery fail on a cosmetic
    difference.
    """
    tools = list_tools_result.get("tools", list_tools_result)
    if not isinstance(tools, list):
        logger.warning("tools/list returned %s, expected a list", type(tools).__name__)
        return []
    names = []
    for entry in tools:
        if isinstance(entry, dict) and "name" in entry:
            names.append(str(entry["name"]))
        elif isinstance(entry, str):
            names.append(entry)
    return names
