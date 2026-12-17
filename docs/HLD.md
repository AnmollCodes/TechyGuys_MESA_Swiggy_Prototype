# MESA Campus — High Level Design

## The problem, stated precisely

A hostel block of ~320 students orders dinner on the same nights, from
the same few kitchens, to the same gate, within the same two hours. Today
Swiggy serves that as 23 independent transactions: 23 carts, 23 delivery
fees, 23 rider trips to one address.

That is not a student problem. It is a **logistics problem that looks
like a student problem**, and it is why the economics are thin:

| | 23 solo orders | one pool |
| --- | --- | --- |
| student pays                | ₹216           | **₹143** |
| Swiggy's delivery cost | ₹1,035 | **₹133** |
| contribution margin per order | ₹3.53 (2.4%) | **₹28.39 (19.1%)** |
| rider trips | 23 | **1** |

No platform-funded discount is assumed. At the worked-example threshold,
the model applies a 10% kitchen block rate and allocates delivery and platform
fees across the pool. Consolidating 23 orders into one rider trip is the central
logistics change; the kitchen-rate assumption is listed separately in `config.yaml`.

## Non-goals

Naming these early prevents scope creep later.

- **Not a new app.** MESA is a tab inside Swiggy, not a destination.
- **Not a discount engine.** If the saving ever requires Swiggy to fund
  it, the idea has failed and should be killed.
- **Not a social network.** The block already exists as a social unit.
- **Not a payments company.** Collection rides on Swiggy's existing rails.

## System shape

```
          students (browser / Swiggy app)
                      |
         ┌────────────┴────────────┐
         │      presentation       │   Swiggy design system, 5 tabs
         └────────────┬────────────┘
                      |
         ┌────────────┴────────────┐
         │     pooling engine      │   pure, deterministic, no IO
         │  split · ladder · unit  │   mirrored in JS and Python
         │       economics         │
         └────────────┬────────────┘
                      |
    ┌─────────────────┼─────────────────┐
    │                 │                 │
┌───┴────┐     ┌──────┴──────┐   ┌──────┴──────┐
│  store │     │  MCP client │   │   agent     │
│ SQLite │     │ JSON-RPC2.0 │   │  Claude     │
└────────┘     └──────┬──────┘   └─────────────┘
                      │
         ┌────────────┴────────────┐
         │  Swiggy Builders Club   │
         │ food · im · dineout ·   │   62 tools
         │        scenes           │   OAuth 2.1 + PKCE
         └─────────────────────────┘
```

## The five decisions that matter

### 1. Membership is rows, never a counter

`pool_member` has a composite primary key `(pool_id, user_id)` and
joining is an upsert. Two students tapping Join in the same millisecond
are both recorded.

A counter under contention loses one of them — and the one it loses is a
student who paid. Pool size is a fold over the rows, which is correct
under any concurrency and needs no transaction.

### 2. Student price and platform cost are different questions

`split_for` answers *what a student is charged*. That is a pricing
decision.
`unit_economics` answers *what the trip costs Swiggy*. That is physics.

They are separate functions and are never combined. Conflating them is
the standard way delivery unit economics get misrepresented, and the
engine is built so it cannot happen by accident.

### 3. The engine exists twice, and is proved identical

The browser must show a bill before any round trip; the server must
charge one. Two implementations is the honest answer, and the risk it
creates — drift — is handled by `tests/test_parity.py`, which compares
268 member bills across 13 pool shapes on every CI run.

### 4. Platform terms are enforced, not documented

Swiggy publishes three hard rules: cash on delivery only, orders cannot
be cancelled, Dineout takes free bookings only.

An agent that can place a non-cancellable cash order on a student's
behalf must **fail closed**. `SwiggyMcpClient.check_terms` refuses before
a socket is opened; the API returns 409 naming what is missing; the UI
states the terms above the pay button.

### 5. Swiggy is treated as an unreliable dependency

Because it currently is. Discovery runs on a background thread, so the
service boots in 11ms whether or not `mcp.swiggy.com` answers. An order
placed while the platform is unreachable is **recorded locally with the
reason attached** rather than silently lost.

## Failure paths, designed first

| failure | behaviour | why |
| --- | --- | --- |
| platform unreachable | boot normally, record orders locally with reason | a third party being down is not an outage of ours |
| a tool was renamed | that intent reports unavailable | discovery routes by intent; a wrong call is worse than no call |
| terms not acknowledged | refuse before dispatch, 409 | the action is irreversible |
| two students join at once | both recorded | rows, not counters |
| pool closes under minimum | expires, nobody is charged | the ladder's first rung is a floor |
| rounding leaves a spare paisa | largest-remainder allocation | shares must sum to the exact total |
| browser and server disagree | CI fails before merge | parity suite |
| model unavailable | agent falls back to rules | degrades in quality, never in correctness |

## Scale path

One block → one campus → the 3,500 campuses already inside Swiggy
Student Rewards. Each phase has one number that must be true before the
next is funded; see the execution plan in the submission deck.

The architecture does not change shape at any of those steps, because
pooling is per-block and blocks are independent. Scaling is adding rows.
