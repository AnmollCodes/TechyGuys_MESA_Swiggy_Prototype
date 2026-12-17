# MESA Campus — Low Level Design

Companion to `HLD.md`. This document is about types, schemas, signatures
and edge cases.

## Module map

Every module is kept to a few hundred lines; the largest is the API at
249.

```
config.yaml                 all tunables. nothing is hardcoded
mesa/config.py              loader, caching, logging setup
mesa/engine.py              pooling, split, unit economics. pure, no IO
mesa/db.py                  SQLite schema and queries
mesa/mcp/protocol.py        JSON-RPC 2.0 envelopes. no IO
mesa/mcp/client.py          Swiggy MCP client. discovery, terms, retry
mesa/mcp/conformance_server.py  a real MCP server, for proving the client
mesa/api.py                 HTTP routes
mesa/seed.py                catalogue to database
scripts/probe_swiggy_mcp.py run against the real platform, prints evidence
```

Naming follows the house style: `snake_case` for files and functions,
`PascalCase` for classes, docstrings mandatory, comments explain *why*.

## Data model

```sql
campus(id, name, city, students)
block(id, campus_id→campus, name, students, gate)
kitchen(id, name, cuisines, rating, km, block_rate)
menu_item(id, kitchen_id→kitchen, section, name, descr,
          price, packing, veg, bestseller)

pool(id, block_id→block, kitchen_id→kitchen,
     opened_at, closes_at, minimum, state, mess_tonight, reason)

-- one row per member. never a count on the pool.
pool_member(pool_id→pool, user_id, name, items, joined_at, paid,
            PRIMARY KEY(pool_id, user_id))

pool_order(id, pool_id→pool, members, gmv, collected,
           cost, cm, placed_at, state)
```

Indexes: `pool_member(pool_id)`, `pool(block_id, state)`.
`PRAGMA foreign_keys=ON`, `journal_mode=WAL` for concurrent readers.

`state` on `pool_order` records **how the order left**: `dispatched` when
Swiggy accepted it, `recorded_locally` when the platform was unreachable.
That distinction is auditable later; a single boolean would lose it.

## The split algorithm

```
for each member:
    food      = Σ(price × qty)                  charged to them alone
    kitchen   = food × tier.cut                 block rate, if unlocked
    packing   = Σ(packing × qty)                theirs
    delivery  = allocate(4500 paise, n)[i]      shared, exact
    platform  = allocate(1500 paise, n)[i]      shared, exact
    gst       = (food − kitchen) × 0.05
    total     = food − kitchen + packing + delivery + platform + gst
```

### Why `allocate` exists

4500 paise ÷ 31 students = 145.16 each. Rounding per share gives
31 × 145 = **4495**: the pool under-recovers five paise, and a student's
own bill lines stop summing to the total they are charged.

```python
def allocate(total_paise: int, n: int) -> list[int]:
    base, rem = divmod(total_paise, n)
    return [base + (1 if i < rem else 0) for i in range(n)]
```

Largest remainder. The sum is exact, and no two students differ by more
than one paisa. Implemented identically in `engine.js`.

This bug survived 59 example tests and was found by the property suite,
which is why that suite exists.

### Rounding

Python's `round()` is banker's rounding; JavaScript's `Math.round()`
rounds half up. On currency they disagree. `_half_up` makes Python match,
and `test_parity.py` keeps them honest.

## Unit economics

```
trip_cost(n)   = TRIP_COST + MARGINAL_DROP × (n − 1)
revenue_pooled = gmv × take_rate + platform_fee        one ticket
revenue_solo   = gmv × take_rate + platform_fee × n    n tickets
cm             = revenue − cost
```

The marginal drop cost is **not** zero. A rider handing over 23 bags at
one gate still spends time per bag. Setting it to zero would flatter the
model, so it is a named, configurable assumption.

## MCP client

```python
client = SwiggyMcpClient(token=..., base_url=...)
report = client.connect()            # tools/list on each surface
client.call("food.order", {"acknowledge": [...], ...})
```

**Discovery.** `connect()` calls `tools/list` and scores each reported
tool name against `INTENT_KEYWORDS`. A renamed tool still routes if the
meaning survives; a removed one reports unavailable rather than routing
to something wrong.

**Retry.** Only transport faults and `INTERNAL_ERROR` are retried, with
exponential backoff (0.25s, 0.5s). A `METHOD_NOT_FOUND` is a caller fault
and retrying it only fails more expensively.

**Response id checking.** `parse_response` rejects a response whose id
does not match the request. A mismatch means responses were interleaved,
and returning one would hand the caller another call's data.

**Secrets.** The token appears only in the `Authorization` header. It is
never logged, never put in an exception message, never persisted.

## Edge cases covered by tests

| case | suite |
| --- | --- |
| pool of one | engine |
| pool of 97 | parity |
| empty basket | engine, invariants |
| mixed baskets, no cross subsidy | invariants |
| 31 members, paise allocation | invariants |
| simultaneous joins | db upsert, api |
| leaving twice | api, idempotent |
| ordering unacknowledged | terms, conformance, api 409 |
| partial acknowledgement | terms |
| platform unreachable | conformance, api |
| tool renamed or missing | conformance |
| response id mismatch | protocol |
| reduced motion, 390px | browser sweep |

## Connecting the live platform

Two independent routes, with different prerequisites.

**Through the viewer's claude.ai connectors (available today).** Swiggy
allowlists `https://claude.ai/api/mcp/auth_callback`, so each surface can
be added as a custom connector. The hosted prototype declares an `mcp`
manifest naming four connectors; `listTools()` then returns the manifest
intersected with what that viewer actually added, including real tool
names and auth status, and calls go out under their Swiggy sign in. The
page never sees a token.

Connector names must match the manifest exactly:

| connector name | url |
| --- | --- |
| `Swiggy Food` | `https://mcp.swiggy.com/food` |
| `Swiggy Instamart` | `https://mcp.swiggy.com/im` |
| `Swiggy Dineout` | `https://mcp.swiggy.com/dineout` |
| `Swiggy Scenes` | `https://mcp.swiggy.com/scenes` |

### Tool names, as the platform actually reports them

Read from live connectors, not guessed. The page's manifest names these
exactly; an earlier manifest built on plausible names would have failed
with `not_in_manifest` on every call.

| intent | server | tool |
| --- | --- | --- |
| `food.search` | Swiggy Food | `search_restaurants` |
| `food.menu` | Swiggy Food | `get_restaurant_menu` |
| `food.dishes` | Swiggy Food | `search_menu` |
| `im.search` | Swiggy Instamart | `search_products` |
| `dineout.venues` | Swiggy Dineout | `search_restaurants_dineout` |
| `dineout.detail` | Swiggy Dineout | `get_restaurant_details` |
| `dineout.slots` | Swiggy Dineout | `get_available_slots` |
| `scenes.events` | Swiggy Scenes | `discover_events` |
| `scenes.search` | Swiggy Scenes | `search_events` |
| `scenes.detail` | Swiggy Scenes | `get_event_details` |

### Live reads, local writes. A deliberate limit.

The write tools exist and are reachable: `place_food_order`,
`checkout`, `book_table`, `place_event_order`. **None of them is in the
page's manifest.**

Swiggy's own README states that an order placed through MCP is cash on
delivery and **cannot be cancelled**. This page is shared with judges
and strangers. A visitor tapping Pay on a demo must not create a real,
uncancellable charge against the owner's Swiggy account.

So browsing is live and ordering is local, the UI says which is which,
and `SIMULATED_ONLY` in `prototype/js/mcp-swiggy.js` enforces it: a
write intent is never dispatched even when a route exists for it.

Removing that limit is a one-line change, and it should only be made
for a signed-in pilot user acting on their own account.

**Server to server (needs a partner token).** `scripts/probe_swiggy_mcp.py`
with `SWIGGY_MCP_TOKEN` set. Blocked while third party app development is
paused for security review.

Either way the adapter is unchanged: discovery by `tools/list`, routing
by intent, terms enforced before dispatch.

### Error handling

Every connector failure code has its own response and its own copy. A
single generic banner is the named anti-pattern, because it hides the
one action that would fix the page:

| code | what the page shows |
| --- | --- |
| `server_not_connected` | add it in Settings, Connectors |
| `needs_reauth` | sign in again |
| `selection_required` | choose which connector to use |
| `approval_required` | tap again and allow |
| `server_unavailable` | retryable, try shortly |
| `not_in_manifest` | this page may not call that tool |
| `blocked_by_policy` | unavailable for this account |

Only codes stamped `retryable` are retried, reads only, once.

## Known tech debt, documented deliberately

Undocumented debt is poor engineering; these are the open items.

1. **The deck's phone is a second implementation.** The submission deck
   must open from a file with no network, so its prototype scene is a
   hardcoded interface study rather than the live engine. Acceptable for
   a deck; it would not be acceptable in production.
2. **`config.py` parses a YAML subset** rather than depending on PyYAML,
   to keep the service installable with Flask alone. If the config grows
   beyond mappings, scalars and inline sequences, swap in PyYAML; the
   public surface will not change.
3. **The simulator in the browser build** serves the hosted prototype
   where no connector is present. It is labelled on every log line and
   is not used by the server.
4. **Survey figures are projections**, labelled as such on screen, until
   the campus survey is run.
