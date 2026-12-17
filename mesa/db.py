"""
MESA Campus · storage

SQLite, with the schema that matters for pooling. The important design
decision is the same one the client makes: pool membership is rows, not
a counter. Two students tapping Join in the same millisecond must both
be recorded, and a counter under contention loses one of them.
"""
import sqlite3, json, time, os
from typing import List, Dict, Any, Optional

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS campus(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT, students INTEGER);

CREATE TABLE IF NOT EXISTS block(
  id TEXT PRIMARY KEY, campus_id TEXT NOT NULL REFERENCES campus(id),
  name TEXT NOT NULL, students INTEGER, gate TEXT);

CREATE TABLE IF NOT EXISTS kitchen(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, cuisines TEXT,
  rating REAL, km REAL, block_rate REAL DEFAULT 0.10);

CREATE TABLE IF NOT EXISTS menu_item(
  id TEXT PRIMARY KEY, kitchen_id TEXT NOT NULL REFERENCES kitchen(id),
  section TEXT, name TEXT NOT NULL, descr TEXT,
  price INTEGER NOT NULL, packing INTEGER DEFAULT 0,
  veg INTEGER DEFAULT 1, bestseller INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS pool(
  id TEXT PRIMARY KEY, block_id TEXT NOT NULL REFERENCES block(id),
  kitchen_id TEXT NOT NULL REFERENCES kitchen(id),
  opened_at INTEGER NOT NULL, closes_at INTEGER NOT NULL,
  minimum INTEGER DEFAULT 8, state TEXT DEFAULT 'open',
  mess_tonight TEXT, reason TEXT);

-- one row per member. never a count on the pool.
CREATE TABLE IF NOT EXISTS pool_member(
  pool_id TEXT NOT NULL REFERENCES pool(id),
  user_id TEXT NOT NULL, name TEXT, items TEXT NOT NULL DEFAULT '[]',
  joined_at INTEGER NOT NULL, paid INTEGER DEFAULT 0,
  PRIMARY KEY(pool_id, user_id));

CREATE TABLE IF NOT EXISTS pool_order(
  id TEXT PRIMARY KEY, pool_id TEXT NOT NULL REFERENCES pool(id),
  members INTEGER NOT NULL, gmv REAL, collected REAL,
  cost REAL, cm REAL, placed_at INTEGER NOT NULL, state TEXT DEFAULT 'confirmed');

-- every MCP call, both arms, for audit and for the transparency panel
CREATE TABLE IF NOT EXISTS mcp_call(
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
  intent TEXT, server TEXT, tool TEXT, via TEXT, ok INTEGER, note TEXT);

CREATE INDEX IF NOT EXISTS ix_member_pool ON pool_member(pool_id);
CREATE INDEX IF NOT EXISTS ix_pool_block ON pool(block_id, state);
CREATE INDEX IF NOT EXISTS ix_call_at ON mcp_call(at DESC);
"""


class Store:
    """SQLite-backed storage for pools, members and orders."""

    def __init__(self, path: str = "mesa.db"):
        self.path = path
        self.cx = sqlite3.connect(path, check_same_thread=False)
        self.cx.row_factory = sqlite3.Row
        self.cx.executescript(SCHEMA)
        self.cx.commit()

    def q(self, sql: str, *a) -> List[sqlite3.Row]:
        """Run a query and return every row."""
        return self.cx.execute(sql, a).fetchall()

    def one(self, sql: str, *a) -> Optional[sqlite3.Row]:
        """Run a query and return the first row, or None."""
        return self.cx.execute(sql, a).fetchone()

    def w(self, sql: str, *a):
        """Run a write and commit it. Returns the cursor."""
        cur = self.cx.execute(sql, a)
        self.cx.commit()
        return cur

    # ---- pools ----
    def open_pools(self, block_id: str = None) -> List[Dict[str, Any]]:
        """Pools still accepting members, optionally filtered to one block."""
        now = int(time.time() * 1000)
        sql = ("SELECT p.*, k.name AS kitchen_name, b.name AS block_name, b.gate "
               "FROM pool p JOIN kitchen k ON k.id=p.kitchen_id "
               "JOIN block b ON b.id=p.block_id WHERE p.state='open' AND p.closes_at > ?")
        args = [now]
        if block_id:
            sql += " AND p.block_id = ?"
            args.append(block_id)
        return [dict(r) for r in self.q(sql, *args)]

    def members(self, pool_id: str) -> List[Dict[str, Any]]:
        """Every member of a pool, oldest join first."""
        rows = self.q("SELECT * FROM pool_member WHERE pool_id=? ORDER BY joined_at", pool_id)
        out = []
        for r in rows:
            d = dict(r)
            d["items"] = json.loads(d["items"] or "[]")
            out.append({"id": d["user_id"], "name": d["name"], "items": d["items"],
                        "paid": bool(d["paid"]), "joinedAt": d["joined_at"]})
        return out

    def join(self, pool_id: str, user_id: str, name: str, items: List[Dict]) -> Dict[str, Any]:
        """Idempotent. Rejoining updates the basket, never duplicates the member."""
        self.w("INSERT INTO pool_member(pool_id,user_id,name,items,joined_at) VALUES(?,?,?,?,?) "
               "ON CONFLICT(pool_id,user_id) DO UPDATE SET items=excluded.items, name=excluded.name",
               pool_id, user_id, name, json.dumps(items), int(time.time() * 1000))
        return {"ok": True, "poolId": pool_id, "userId": user_id}

    def leave(self, pool_id: str, user_id: str):
        """Remove a member. Idempotent: leaving twice is not an error."""
        self.w("DELETE FROM pool_member WHERE pool_id=? AND user_id=?", pool_id, user_id)

    def log_call(self, intent, server, tool, via, ok, note=""):
        """Append one entry to the MCP call ledger."""
        self.w("INSERT INTO mcp_call(at,intent,server,tool,via,ok,note) VALUES(?,?,?,?,?,?,?)",
               int(time.time() * 1000), intent, server, tool, via, 1 if ok else 0, note)

    def calls(self, limit: int = 40) -> List[Dict[str, Any]]:
        """The most recent ledger entries, newest first."""
        return [dict(r) for r in self.q("SELECT * FROM mcp_call ORDER BY at DESC LIMIT ?", limit)]
