# MESA Campus

**One block. One window. One rider.**

MESA Campus is a campus group-ordering prototype built around a simple idea: students in the same hostel block can pool their food demand into one delivery window instead of creating a separate trip for every order.

The project brings together a deterministic pooling and bill-splitting engine, a small Flask API, a browser prototype, and an integration layer for Swiggy's Model Context Protocol (MCP) surfaces.

> **Project status:** Experimental concept and working prototype. This is an independent project, not an official Swiggy product. Live platform access depends on authorised credentials and the environment in which the prototype is hosted.

## What it does

- **Pools campus demand** into time-bound groups and tracks each member independently.
- **Calculates individual bills** with shared delivery and platform fees, item-level charges, and configurable kitchen thresholds.
- **Models delivery economics** separately from what each student pays, so pricing and platform cost are not conflated.
- **Keeps browser and server logic aligned** with JavaScript and Python implementations of the pooling engine.
- **Exposes a Flask API** backed by SQLite for pools, membership, order state, and modelling endpoints.
- **Connects through an MCP client** configured for Food, Instamart, Dineout, and Scenes, with explicit checks around platform terms.
- **Runs without live platform access** using the included sample catalogue and local prototype data.

## Repository map

```text
.
├── mesa/                   # Python engine, API, SQLite store, and MCP client
├── prototype/              # Browser prototype and JavaScript engine
│   ├── css/
│   ├── js/
│   ├── data/               # Sample catalogue
│   └── test/                # Browser-side unit and parser tests
├── tests/                  # API, parity, invariant, and conformance tests
├── scripts/                # MCP probe and project checks
├── docs/                   # High- and low-level design, business case
├── film/                   # Explainer-film source and render scripts
├── config.yaml             # Runtime and modelling configuration
├── catalog.json            # Seed catalogue
├── requirements.txt
└── run.py                  # Local API entry point
```

## Run locally

Python 3.10+ and Node.js 20+ are recommended. The API uses Flask; the browser prototype has no bundler or npm install step.

### 1. Set up the Python environment

```bash
python -m venv .venv
```

Activate it, then install the dependency:

```bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.\.venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

### 2. Seed the local database and start the API

Run these commands from the repository root:

```bash
python -m mesa.seed catalog.json mesa.db
python run.py
```

The API listens on `http://localhost:8742`.

A few useful routes:

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Service and MCP discovery status |
| `GET /api/pools` | List open pools |
| `GET /api/pools/<pool_id>` | Pool members, split, and economics |
| `POST /api/pools/<pool_id>/join` | Join or update a member's basket |
| `GET /api/model/curve` | Worked unit-economics model |

### 3. Open the browser prototype

In a second terminal, from the repository root:

```bash
python -m http.server 8000
```

Open `http://localhost:8000/prototype/`. The standalone prototype uses its included sample data when the host integration is unavailable.

## Tests and checks

Install the Python dependency first, then run the checks from the repository root:

```bash
# JavaScript engine and response parsers
node prototype/test/engine.test.js
node prototype/test/parse.test.js

# Python and cross-implementation checks
python tests/test_api.py
python tests/test_terms.py
python tests/test_mcp_conformance.py
python tests/test_parity.py
python tests/test_invariants.py
python tests/test_deck_parity.py
python tests/test_consistency.py
python scripts/check_house_style.py
```

GitHub Actions runs the project checks on pushes and pull requests. The deck-parity check is designed to skip the separate presentation file when it is not present in the checkout.

## Swiggy MCP configuration

The server-side MCP client reads an optional `SWIGGY_MCP_TOKEN` environment variable. Keep credentials in your local environment or a secret manager; never commit tokens, `.env` files, or partner credentials.

```bash
# macOS / Linux
export SWIGGY_MCP_TOKEN="your-authorised-token"

# Windows PowerShell
$env:SWIGGY_MCP_TOKEN = "your-authorised-token"

python scripts/probe_swiggy_mcp.py
```

The probe is intended for authorised environments. It checks tool discovery and does not place an order. The browser prototype's live capabilities depend on its host integration; on a regular static host it falls back to sample data.

## Engineering notes

A few implementation choices are deliberate:

- Pool membership is stored per `(pool_id, user_id)` rather than maintained as a counter.
- Currency allocation uses integer paise and a largest-remainder split so shared fees add up exactly.
- The Python and JavaScript engines are compared by a cross-implementation test.
- Platform terms are checked before order-related dispatch paths proceed.
- External MCP discovery is kept off the API startup path so an unavailable dependency does not prevent the local service from booting.

For the architecture and implementation details, start with [HLD](docs/HLD.md), [LLD](docs/LLD.md), and [QA](QA.md). Deployment notes are in [DEPLOY.md](DEPLOY.md).

## Data and limitations

The sample campus catalogue is illustrative. The model's commercial inputs are configuration assumptions, not a claim about Swiggy's internal cost structure. Validate all assumptions before using the outputs for a business decision. Live order placement is not a production capability or a promise of partner access.

The parser fixtures are test snapshots. Any platform-provided or account-derived data should be reviewed for privacy and applicable terms before redistribution.
