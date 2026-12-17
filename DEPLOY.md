# Deployment

Everything in this submission is static except the API, which is optional. There
is one fact that decides the whole approach, so it comes first.

## The one thing to understand before you deploy

The prototype calls Swiggy's four MCP servers through the viewer's own Claude
connectors. That bridge is `window.claude`, and it exists only when the page is
served as a Claude artifact.

On any ordinary static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages)
`window.claude` is absent. `js/platform.js` resolves every capability to null,
and the app runs correctly on seeded data. Nothing breaks and nothing errors.
But three things are gone:

| Capability | On the artifact | On your own domain |
| --- | --- | --- |
| Live Swiggy Food, Instamart, Dineout, Scenes | yes, viewer's own account | no, seeded data |
| Shared pool state across viewers | yes | no, local only |
| Live presence when two people open it | yes | no |

So a judge opening a plain static deployment sees a convincing prototype running
on fixed data. A judge opening the artifact sees their own Swiggy account.

**Recommendation: deploy the deck to your domain, and point the prototype link
at a redirect on your domain that lands on the artifact.** The visible URL is
yours and the judge still gets the live version.

## Step 1. Put the deck on your domain

The deck is one self-contained file and needs no build step. It is a separate
submission asset and is not included in this source archive. When you have that
HTML file, copy it into the deployment folder as `index.html`:

```
MESA_Campus_Swiggy_FFT2.0.html   ->   site/index.html
```

Cloudflare Pages is the shortest path and the free tier is enough.

1. Create a folder `site/` and copy the deck into it as `index.html`.
2. Go to Cloudflare Pages, choose "Upload assets", drag the `site/` folder in.
3. Add your custom domain under the project's Custom domains tab.
4. Cloudflare issues the certificate itself. Nothing else to configure.

Netlify Drop works the same way if you prefer it: drag the folder onto
app.netlify.com/drop, then set the domain under Domain management.

## Step 2. Add the redirect that keeps the live prototype

Create `site/_redirects` with one line. Cloudflare Pages and Netlify both read
this file.

```
/app   https://claude.ai/artifact/VBF2i3pYx7Ppdu9tHFBcZ1   302
```

Now `https://yourdomain/app` opens the live prototype. The deck links to your
domain, and the judge lands on the version with real Swiggy data.

Use 302 rather than 301. A permanent redirect is cached by browsers and you will
want to change this target later.

## Step 3. Swap the link in the deck

The deck currently points straight at the artifact. One command changes it, run
from the repository root:

```sh
python3 scripts/set_prototype_link.py https://yourdomain/app
```

It rewrites every prototype link in the deck, reports how many it changed, and
refuses to run if it finds none, so a silent miss is not possible.

## Step 4. Optional, deploy the prototype statically as well

Worth doing as a fallback in case a judge cannot sign in to Claude. Serve the
contents of `prototype/` at `/prototype` on the same domain.

```
prototype/index.html
prototype/css/...
prototype/js/...
prototype/data/catalog.json
```

No build step. It is plain HTML, CSS and JavaScript with no dependencies and no
bundler. Any static host serves it as is. Do not minify: the readable source is
part of what is being reviewed.

If you deploy this copy, label it. One line at the top of the page saying the
live version is at `/app` prevents a judge concluding the Swiggy integration is
fake because they happened to open the fallback.

## Step 5. Optional, the API

Only needed if a judge wants to run the engine server side rather than read the
tests. It is standard library Python with no dependencies.

```sh
python3 -m mesa.api          # listens on the port in config.yaml
```

To host it, any container platform works, since there is nothing to install:

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY . .
CMD ["python3", "-m", "mesa.api"]
```

Set `MESA_DB` to a writable path if the platform's filesystem is read only.
The server-side MCP client can read `SWIGGY_MCP_TOKEN` from the process
environment when authorised partner access is available. Keep that value in a
local environment or hosting-provider secret store; never commit it or place it
in frontend code. The static browser prototype does not need this token.

## Verify before you send the link

Run these in order. Each one has caught a real defect during development.

```sh
python3 tests/test_api.py              # routes and error paths
python3 tests/test_invariants.py       # money properties over random pools
python3 tests/test_parity.py           # browser engine equals server engine
python3 tests/test_mcp_conformance.py  # protocol client against a real server
python3 tests/test_deck_parity.py      # deck figures equal engine figures
node prototype/test/engine.test.js     # 59 unit tests
node prototype/test/parse.test.js      # Swiggy response shapes, pinned
python3 scripts/check_house_style.py   # naming, docstrings, logging
```

Then open the deployed deck and check three things by hand:

1. The prototype link goes to your domain and lands on the live artifact.
2. The deck opens with no console errors. It must work from `file://` too,
   because a judge may download it rather than open the link.
3. The artifact itself is shared. This is the one step that cannot be tested
   from here: open it, press Share, and confirm the link works in a private
   window where you are not signed in. Until that is done the link shows
   nothing to anyone but you.

## What is deliberately not deployed

Write operations. `place_food_order`, `checkout`, `book_table` and
`place_event_order` are reachable on Swiggy's servers and are excluded from the
manifest on purpose. A Swiggy order placed through the agent runs under cash on
delivery and cannot be cancelled. A judge tapping Pay on a shared link must not
create a real, uncancellable charge against their own account. The guard is
`SIMULATED_ONLY` in `prototype/js/mcp-swiggy.js`.

If you ever want to demonstrate a real order, do it on your own account, in
person, and not through a link you have shared.
