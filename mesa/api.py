"""HTTP API for MESA Campus.

Every money figure in every response comes from :mod:`mesa.engine`. No
route computes a bill inline, because the moment two places compute a
bill they begin to disagree.

The Swiggy platform is treated as an unreliable dependency, which it
currently is: discovery happens lazily and in the background, so the
service starts immediately whether or not ``mcp.swiggy.com`` answers,
and an order is still recorded when dispatch fails.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import uuid
from typing import Any, Dict, Optional

from flask import Flask, jsonify, request

from . import engine
from .config import configure_logging, load_config
from .db import Store
from .mcp.client import SwiggyMcpClient, TermsNotAcknowledged
from .mcp.protocol import McpError

logger = logging.getLogger(__name__)


def create_app(db_path: Optional[str] = None,
               catalog_path: Optional[str] = None,
               mcp_base_url: Optional[str] = None) -> Flask:
    """Build the Flask application.

    Args:
        db_path: SQLite file. Defaults to the configured path.
        catalog_path: Seed catalogue, served at ``/api/catalog``.
        mcp_base_url: Override the Swiggy base URL, used by tests to point
            at the conformance server.

    Returns:
        A configured Flask app. Creating it never blocks on the network.
    """
    configure_logging()
    config = load_config()
    app = Flask(__name__)

    store = Store(db_path or config["app"]["database_path"])
    catalog: Dict[str, Any] = {}
    if catalog_path and os.path.exists(catalog_path):
        catalog = json.load(open(catalog_path, encoding="utf-8"))

    mcp = SwiggyMcpClient(token=os.environ.get("SWIGGY_MCP_TOKEN"),
                          base_url=mcp_base_url, config=config)
    # Discovery runs off the request path. A third party being unreachable
    # must not delay the service starting or slow the first request.
    discovery: Dict[str, Any] = {"state": "pending", "routes": 0, "surfaces": {}}

    def _discover() -> None:
        try:
            report = mcp.connect()
            discovery.update(state="done", **report)
        except Exception as exc:                      # noqa: BLE001
            logger.warning("MCP discovery failed: %s", exc)
            discovery.update(state="failed", reason=str(exc))

    threading.Thread(target=_discover, daemon=True).start()

    def current_user() -> str:
        """Identify the caller. A header keeps the demo multi-user."""
        return request.headers.get("X-User-Id") or request.args.get("user") or "anon"

    # ------------------------------------------------------------- health

    @app.get("/api/health")
    def health():
        """Liveness plus what the service currently knows about Swiggy."""
        return jsonify({
            "ok": True,
            "mcp": discovery,
            "engineTiers": [rung["label"] for rung in engine.LADDER],
            "pricing": {"platformFee": engine.PLATFORM_FEE,
                        "baseDelivery": engine.BASE_DELIVERY,
                        "takeRate": engine.TAKE_RATE},
        })

    # -------------------------------------------------------------- pools

    @app.get("/api/pools")
    def list_pools():
        """Open pools, with live member counts and the tier each has reached."""
        out = []
        for pool in store.open_pools(request.args.get("block")):
            members = store.members(pool["id"])
            out.append({
                "id": pool["id"], "block": pool["block_name"],
                "kitchen": pool["kitchen_name"], "gate": pool["gate"],
                "closesAt": pool["closes_at"], "minimum": pool["minimum"],
                "messTonight": pool["mess_tonight"], "reason": pool["reason"],
                "memberCount": len(members),
                "tier": engine.tier_for(len(members))["label"],
                "nextTier": engine.next_tier(len(members)),
                "secondsLeft": max(0, (pool["closes_at"] - int(time.time() * 1000)) // 1000),
            })
        return jsonify({"pools": out, "count": len(out)})

    @app.get("/api/pools/<pool_id>")
    def get_pool(pool_id: str):
        """One pool: its members, the full split, and the platform economics."""
        members = store.members(pool_id)
        if not members:
            return jsonify({"id": pool_id, "memberCount": 0, "members": [],
                            "split": None, "economics": None})
        split = engine.split_for(members)
        return jsonify({
            "id": pool_id, "memberCount": split["n"],
            "members": [{"id": m["id"], "name": m["name"]} for m in members],
            "split": split,
            "economics": engine.unit_economics(split["n"], split["gmv"]),
        })

    @app.post("/api/pools/<pool_id>/join")
    def join_pool(pool_id: str):
        """Join a pool, or update the basket of a member already in it."""
        body = request.get_json(silent=True) or {}
        user_id = current_user()
        store.join(pool_id, user_id, body.get("name", "Student"), body.get("items", []))
        split = engine.split_for(store.members(pool_id))
        mine = next((b for b in split["bills"] if b["id"] == user_id), None)
        logger.info("pool %s now has %d members", pool_id, split["n"])
        return jsonify({"ok": True, "memberCount": split["n"],
                        "tier": split["tier"]["label"], "yourBill": mine})

    @app.delete("/api/pools/<pool_id>/join")
    def leave_pool(pool_id: str):
        """Leave a pool. Idempotent: leaving twice is not an error."""
        store.leave(pool_id, current_user())
        return jsonify({"ok": True, "memberCount": len(store.members(pool_id))})

    # --------------------------------------------------------- the money

    @app.get("/api/pools/<pool_id>/split")
    def pool_split(pool_id: str):
        """Every member's bill, line by line."""
        members = store.members(pool_id)
        if not members:
            return jsonify({"error": "empty_pool"}), 404
        return jsonify(engine.split_for(members))

    @app.get("/api/pools/<pool_id>/economics")
    def pool_economics(pool_id: str):
        """What the trip costs the platform, as distinct from what a student pays."""
        members = store.members(pool_id)
        split = engine.split_for(members) if members else {"n": 0, "gmv": 0}
        return jsonify(engine.unit_economics(max(1, split["n"]), split["gmv"]))

    @app.post("/api/pools/<pool_id>/order")
    def place_order(pool_id: str):
        """Place the pooled order.

        Returns 409 when the caller has not acknowledged the platform's
        terms, because the action is irreversible under them. When Swiggy
        is unreachable the pool is still recorded, with the reason
        attached, rather than the order silently vanishing.
        """
        members = store.members(pool_id)
        if not members:
            return jsonify({"error": "empty_pool"}), 400

        acknowledge = (request.get_json(silent=True) or {}).get("acknowledge") or []
        try:
            mcp.check_terms("food.order", {"acknowledge": acknowledge})
        except TermsNotAcknowledged as exc:
            return jsonify({"code": "terms_not_acknowledged",
                            "missing": exc.missing, "message": str(exc)}), 409

        split = engine.split_for(members)
        economics = engine.unit_economics(split["n"], split["gmv"])

        dispatch, reason = "recorded_locally", None
        order_id = "MESA" + uuid.uuid4().hex[:5].upper()
        try:
            result = mcp.call("food.order", {"poolId": pool_id, "members": split["n"],
                                             "acknowledge": acknowledge})
            dispatch = "dispatched"
            order_id = str(result.get("orderId") or result.get("id") or order_id)
        except McpError as exc:
            reason = exc.message
            logger.info("order %s recorded locally, platform unreachable: %s",
                        order_id, exc.message)

        store.w("INSERT OR REPLACE INTO pool_order"
                "(id,pool_id,members,gmv,collected,cost,cm,placed_at,state)"
                " VALUES(?,?,?,?,?,?,?,?,?)",
                order_id, pool_id, split["n"], split["gmv"], split["collected"],
                economics["costPooled"], economics["cmPooled"],
                int(time.time() * 1000), dispatch)
        store.w("UPDATE pool SET state='locked' WHERE id=?", pool_id)

        return jsonify({"ok": True, "orderId": order_id, "dispatch": dispatch,
                        "platformReason": reason, "members": split["n"],
                        "collected": split["collected"],
                        "platformCost": economics["costPooled"],
                        "contributionMargin": economics["cmPooled"],
                        "riderTripsSaved": economics["riderTripsSaved"]})

    # ---------------------------------------------------------- modelling

    @app.get("/api/model/frequency")
    def model_frequency():
        """Frequency lift, with the substitution haircut applied in the open."""
        return jsonify(engine.frequency_lift(
            float(request.args.get("baseline", 4.01)),
            float(request.args.get("pools", 6)),
            float(request.args.get("substitution", engine.SUBSTITUTION))))

    @app.get("/api/model/curve")
    def model_curve():
        """The whole commercial argument, computed: what changes as n grows."""
        rows = []
        for n in (1, 4, 8, 15, 23, 30, 45):
            members = [{"id": i, "items": [{"price": 149, "qty": 1, "packing": 10}]}
                       for i in range(n)]
            split = engine.split_for(members)
            economics = engine.unit_economics(n, split["gmv"])
            rows.append({"n": n, "tier": split["tier"]["label"],
                         "studentPays": split["bills"][0]["totalRounded"],
                         "studentSaves": split["bills"][0]["savedRounded"],
                         "costPerOrder": economics["costPerOrderPooled"],
                         "cmPerOrder": economics["cmPerOrderPooled"],
                         "cmPct": economics["cmPctPooled"]})
        return jsonify({"curve": rows})

    # -------------------------------------------------------------- misc

    @app.get("/api/mcp/routes")
    def mcp_routes():
        """What the client discovered, and what it routed each intent to."""
        return jsonify({"discovery": discovery, "routes": mcp.routes})

    @app.get("/api/catalog")
    def get_catalog():
        """The seed catalogue the prototype renders."""
        return jsonify(catalog)

    return app
