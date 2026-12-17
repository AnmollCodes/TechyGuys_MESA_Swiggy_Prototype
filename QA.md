# QA

Five suites. All run in CI on every push, and all must pass before the
pipeline reaches the money stage.

| suite | what it proves | assertions |
| --- | --- | --- |
| `prototype/test/engine.test.js` | the pooling engine behaves as specified | 59 |
| `prototype/test/parse.test.js` | Swiggy's real response shapes, pinned | 37 |
| `tests/test_deck_parity.py` | deck and business case agree with the engine | 13 |
| `tests/test_api.py` | every endpoint's contract, against a real database | 27 |
| `tests/test_terms.py` | Swiggy's platform rules fail closed | 17 |
| `tests/test_parity.py` | browser and server agree on every bill | 268 bills |
| `tests/test_invariants.py` | money properties hold for any pool | 400 random pools + 120 sizes |

## Why the invariant suite exists

The example tests all passed while the engine was quietly wrong.

Splitting 4500 paise across 31 students and rounding each share gives
31 x 145 = 4495. The pool under-recovered five paise, and a student's
own bill lines stopped summing to the total they were charged. No
hand-written example caught it, because nobody picks 31.

The invariant suite asserts properties rather than examples:

1. pooling never costs a student more than ordering alone
2. the food you are charged for depends only on your own basket
3. shared costs differ between students by at most one paisa
4. the shared costs recovered equal the shared costs incurred, exactly
5. every bill reconciles to the sum of its own lines
6. no negative totals, no invented savings
7. an identical basket never gets dearer as the pool grows
8. above one person, the platform always does better pooled than solo

It generates 400 random pools from a fixed seed, so a failing build is
reproducible rather than flaky.

The fix was largest remainder allocation, applied identically in
`mesa/engine.py` and `prototype/js/engine.js`, which `test_parity.py`
then re-proves across 268 member bills.

## Platform terms are enforced, not documented

Swiggy's published reference states that ordering is cash on delivery
only, that a placed order cannot be cancelled, and that Dineout takes
free bookings only.

An agent that can place a non cancellable cash order on a student's
behalf should fail closed, so those are guards:

- `SwiggyMCP.guard` refuses an ordering intent whose caller has not
  acknowledged the relevant terms, before anything is dispatched
- `POST /api/pools/<id>/order` returns **409** with the missing terms
  named, rather than letting a client discover it as a failed order
- the prototype states the terms on the cart screen, above the pay
  button, and passes the acknowledgement through
- every refusal is written to the call log and is visible in the UI

Read paths are never gated. `test_terms.py` checks both halves.


## Why the parser suite exists

Swiggy's MCP tools do not answer in one shape, and nothing in their
documentation says so. Found by calling every tool and reading what came
back:

| tool | answers with |
| --- | --- |
| `search_restaurants` | JSON |
| `search_products` | JSON, **in the second content block** |
| `search_restaurants_dineout` | formatted text |
| `discover_events` | formatted text |
| `get_restaurant_menu` | markdown |
| `get_addresses` | formatted text |

Two consequences the first implementation got wrong:

1. `result.payload` is defined as the **first** text block parsed as
   JSON. Instamart puts guidance first and data second, so `payload`
   returned the guidance and the products were silently missed.
   `SwiggyParse.best` walks every block.

2. Three surfaces return prose. Code written against an imagined JSON
   array found nothing, failed quietly, and rendered an empty tab. They
   are parsed now, against fixtures captured from live responses on
   11 December 2026, and every parser **fails closed**: a line that does
   not match is skipped, so a format change shows up as missing rows and
   never as a wrong price.

`search_products`, `get_restaurant_menu` and `get_addresses` also
require a saved `addressId`; coordinates are refused. That is why the
address step exists, and why it is opt in rather than asked of every
visitor.


## Why the deck parity test exists

The deck and the business case are separate artefacts from the engine, and they
drifted. The Fair Split screen showed a bill of 175, a summary card inside the
same phone showed 169, and the engine computed 143. The deck also claimed no
discount was applied while the engine applies a block rate at fifteen covers,
and it described platform frequency as falling for four straight quarters when
Swiggy's most recent letter shows it recovered.

A judge reading the deck and then opening the prototype would have found all of
this. `tests/test_deck_parity.py` now recomputes the headline figures from the
engine, asserts the deck prints them, and bars the superseded totals outright.
It found two further stale figures on its first run, in the pay button and the
weekly recap, which the manual pass had missed.
