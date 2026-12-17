/* =====================================================================
   MESA Campus · Interface
   ---------------------------------------------------------------------
   Rendering and routing for the in app surface and the systems panel.

   SECURITY NOTE
   Anything that came from the model, the database, a connector or
   another viewer is untrusted. It reaches the DOM through esc() or
   textContent and never through a raw template string. The one place
   this matters most is the agent's own output, which is interpolated
   into the banner and the chat.
   ===================================================================== */
window.MESA = window.MESA || {};

MESA.ui = (function () {
  "use strict";
  var E = MESAEngine;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function rs(n) { return "₹" + n; }
  function hue(h, l) { return "hsl(" + h + " 62% " + (l || 46) + "%)"; }
  function icon(id, cls) {
    return '<svg viewBox="0 0 24 24"' + (cls ? ' class="' + cls + '"' : '') +
           ' aria-hidden="true"><use href="#' + id + '"/></svg>';
  }

  var AV = [
    { i: "R", h: 268 }, { i: "A", h: 192 }, { i: "S", h: 330 }, { i: "D", h: 150 },
    { i: "K", h: 24 }, { i: "M", h: 210 }, { i: "P", h: 290 }, { i: "N", h: 96 }
  ];
  function avatarFor(seed) {
    var h = 0, s = String(seed || "x");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AV[h % AV.length];
  }

  /* ---------------- toast + confetti ---------------- */
  var toastT = null;
  function toast(msg) {
    var t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove("on"); }, 2300);
  }

  /* ---------------- router ---------------- */
  var TAB_OF = { home: "home", pool: "home", cart: "home", track: "home", chat: "home",
                 food: "food", menu: "food", im: "im", dine: "dine", scn: "scn" };
  var DARK_HEAD = { home: 1, food: 1, im: 1, dine: 1, scn: 1 };
  var hist = ["home"];

  function show(name, back) {
    $$(".view").forEach(function (v) {
      var on = v.id === "v-" + name;
      v.classList.toggle("on", on);
      v.classList.toggle("back", on && !!back);
      if (on) v.scrollTop = 0;
    });
    var sb = $("#statusbar");
    if (sb) sb.classList.toggle("inv", !!DARK_HEAD[name]);
    var tab = TAB_OF[name] || "home";
    $$(".tab").forEach(function (t) {
      t.setAttribute("aria-selected", t.dataset.tab === tab ? "true" : "false");
    });
    MESA.app.onView(name);
  }
  function go(name) { if (hist[hist.length - 1] !== name) hist.push(name); show(name, false); }
  function back() { if (hist.length > 1) hist.pop(); show(hist[hist.length - 1], true); }

  /* ---------------- home ---------------- */
  function renderHome(st) {
    var p = st.pool, k = st.kitchen, lp = E.ladderProgress(st.memberCount);
    var el = $("#home-pool"); if (!el) return;

    el.innerHTML =
      '<div class="pool-top">' +
        '<div class="st"><i></i>POOL FILLING</div>' +
        '<div class="cd">closes in <b id="cd">' + esc(E.mmss(st.secondsLeft)) + '</b></div>' +
      '</div>' +
      '<div class="pool-body">' +
        '<div class="kit">' +
          '<div class="logo" style="background:' + hue(k.hue, 46) + '">' + esc(k.initials) + '</div>' +
          '<div style="flex:1;min-width:0">' +
            '<h4>' + esc(k.name) + '</h4>' +
            '<div class="meta"><span class="rate">' + esc(k.rating) + ' ★</span>' +
              '<span>' + esc((k.cuisines || []).join(", ")) + '</span><span>·</span><span>' + esc(k.km) + ' km</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="bar"><i id="poolbar" style="width:' + Math.round(lp.pct * 100) + '%"></i></div>' +
        '<div class="bar-l"><span><b id="pooln">' + st.memberCount + '</b> joined</span>' +
          '<span id="poolnext">' + esc(lp.next ? (lp.need + " more unlocks " + lp.next.label.toLowerCase()) : "all rates unlocked") + '</span></div>' +
        '<div class="faces" id="faces"></div>' +
        '<button class="btn" id="btn-join">' + (st.joined ? "View your pool" : "Join this pool") + ' →</button>' +
        (st.joined ? '' : '<button class="btn ghost sm" id="btn-ask">Ask MESA why tonight</button>') +
      '</div>';

    renderFaces(st);
    $("#btn-join").onclick = function () { go("pool"); };
    var ask = $("#btn-ask"); if (ask) ask.onclick = function () { go("chat"); };
  }

  function renderFaces(st) {
    var f = $("#faces"); if (!f) return;
    var names = st.memberNames.slice(0, 5);
    var html = names.map(function (n, i) {
      var a = avatarFor(n);
      return '<div class="face" style="background:' + hue(a.h) + ';animation-delay:' + (i * 50) + 'ms">' + esc(n.charAt(0).toUpperCase()) + '</div>';
    }).join("");
    var rest = st.memberCount - names.length;
    html += '<div class="more">' + esc(names.slice(0, 2).join(", ")) + (rest > 0 ? " and " + rest + " more" : "") + '</div>';
    f.innerHTML = html;
  }

  function setBanner(headline, why) {
    var h = $("#banner-h"); if (h) h.textContent = headline;
    var w = $("#banner-w"); if (w) w.textContent = why;
  }

  /* ---------------- menu ---------------- */
  function renderMenu(k, cart, onAdd) {
    var el = $("#pool-menu"); if (!el) return;
    el.innerHTML = (k.menu || []).map(function (sec) {
      return '<div class="sec-t" style="padding:16px 16px 0">' + esc(sec.title) + '</div>' +
        sec.items.map(function (it) {
          var inCart = cart.some(function (c) { return c.id === it.id; });
          return '<div class="item">' +
            '<div class="info">' +
              '<div class="veg' + (it.veg ? '' : ' nv') + '"></div>' +
              (it.bestseller ? '<span class="bs">★ Bestseller</span>' : '') +
              '<h5>' + esc(it.name) + '</h5>' +
              '<div class="pr">' + rs(it.price) + '</div>' +
              (it.desc ? '<div class="ds">' + esc(it.desc) + '</div>' : '') +
            '</div>' +
            '<div class="act">' +
              '<div class="thumb" style="background:hsl(' + k.hue + ' 54% 95%);color:hsl(' + k.hue + ' 42% 42%)">' +
                icon(it.veg ? "i-bowl" : "i-leg") + '</div>' +
              '<button class="add' + (inCart ? ' in' : '') + '" data-id="' + esc(it.id) + '">' + (inCart ? "ADDED" : "ADD") + '</button>' +
              '<div class="pk">+' + rs(it.packing || 0) + ' packing</div>' +
            '</div>' +
          '</div>';
        }).join("");
    }).join("");
    $$(".add", el).forEach(function (b) { b.onclick = function () { onAdd(b.dataset.id); }; });
  }

  /* ---------------- cart ---------------- */
  function renderCart(split, mine, st) {
    var el = $("#cart-body"); if (!el) return;
    if (!mine || !mine.itemTotal) {
      el.innerHTML = '<div class="empty"><div class="ic">\u{1F6D2}</div><h4>Nothing added yet</h4>' +
        '<p>Pick something from the pool menu and your share appears here.</p></div>';
      return;
    }
    var n = split.n;
    el.innerHTML =
      '<div class="bill">' +
        '<div class="bill-h">Your share<span>' + n + ' student' + (n === 1 ? '' : 's') + ', one order</span></div>' +
        '<div class="row"><span>Item total</span><b>' + rs(E.rupee(mine.itemTotal)) + '</b></div>' +
        (mine.kitchenCut > 0 ? '<div class="row split"><span>Block rate (' + Math.round(split.kitchenCut * 100) + '% off food)</span><b>−' + rs(E.rupee(mine.kitchenCut)) + '</b></div>' : '') +
        '<div class="row"><span>Packing charges</span><b>' + rs(E.rupee(mine.packing)) + '</b></div>' +
        (n > 1
          ? '<div class="row split"><span>Delivery fee, split ' + n + ' ways</span>' +
              '<b><s>' + rs(45) + '</s>' + rs(Math.round(mine.delivery)) + '</b></div>' +
            '<div class="row split"><span>Platform fee, split ' + n + ' ways</span>' +
              '<b><s>' + rs(15) + '</s>' + rs(Math.max(1, Math.round(mine.platform))) + '</b></div>'
          : '<div class="row"><span>Delivery fee</span><b>' + rs(45) + '</b></div>' +
            '<div class="row"><span>Platform fee</span><b>' + rs(15) + '</b></div>') +
        '<div class="row"><span>GST and other charges</span><b>' + rs(E.rupee(mine.gst)) + '</b></div>' +
        '<div class="row tot"><span>To pay</span><b>' + rs(mine.totalRounded) + '</b></div>' +
        (n > 1
          ? '<div class="saved">✓ You save ' + rs(mine.savedRounded) + ' against ordering this alone (' + Math.round(mine.savedPct) + '%)</div>'
          : '') +
        '<div class="note">' + (n > 1
          ? 'Nothing here is a Swiggy funded coupon. One rider makes one trip to ' + esc(st.gate) +
            ', so the delivery fee and the platform fee divide across everyone in the pool, and the kitchen quotes a block rate because it is cooking a known number of covers at once.'
          : 'You are the only one here so far. The delivery fee and the platform fee are yours alone until the pool fills.') + '</div>' +
      '</div>' +
      '<div class="terms">Cash on delivery, and a placed order cannot be cancelled. ' +
        'Both are Swiggy platform rules, not ours.</div>' +
      '<div style="padding:0 16px"><button class="btn" id="btn-pay">Pay ' + rs(mine.totalRounded) + ' and lock my share</button>' +
      '<button class="btn ghost sm" id="btn-why">Why is this cheaper?</button></div>';

    $("#btn-pay").onclick = function () { MESA.app.pay(); };
    $("#btn-why").onclick = function () { MESA.app.explain(); };
  }

  /* ---------------- track ---------------- */
  function renderTrack(order, st) {
    var el = $("#track-body"); if (!el) return;
    var steps = [
      { k: "Order placed", d: "One ticket for " + order.n + " student" + (order.n === 1 ? "" : "s"), on: true },
      { k: "Kitchen cooking", d: esc(order.kitchen) + " is batching the whole block", on: true },
      { k: "Rider assigned", d: "Single pickup, single drop", on: true },
      { k: "At " + esc(st.gate), d: "Collect from the pool point", on: false }
    ];
    el.innerHTML =
      '<div class="track-map">' +
        '<svg viewBox="0 0 400 168" style="width:100%;height:100%">' +
          '<path d="M24 142 C 110 142, 96 70, 190 70 S 300 34, 376 30" fill="none" stroke="#C3DBCB" stroke-width="7" stroke-linecap="round"/>' +
          '<path d="M24 142 C 110 142, 96 70, 190 70 S 300 34, 376 30" fill="none" stroke="#1BA672" stroke-width="4" stroke-linecap="round" stroke-dasharray="420" stroke-dashoffset="420" style="animation:mesa-route 3.2s var(--ease-out) forwards"/>' +
          '<circle cx="24" cy="142" r="7" fill="#fff" stroke="#1BA672" stroke-width="3"/>' +
          '<circle cx="376" cy="30" r="7" fill="#1BA672"/>' +
          '<g><circle cx="190" cy="70" r="12" fill="#FC8019"/>' +
          '<path d="M185 70h4l2-4h4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<circle cx="186" cy="73" r="2.2" fill="none" stroke="#fff" stroke-width="1.4"/>' +
          '<circle cx="194" cy="73" r="2.2" fill="none" stroke="#fff" stroke-width="1.4"/></g>' +
        '</svg>' +
      '</div>' +
      '<div style="padding:15px 16px 4px"><div style="font-size:19px;font-weight:800;color:var(--sw-ink);letter-spacing:-.02em">Arriving in ' + order.eta + ' min</div>' +
      '<div style="font-size:11.5px;color:var(--sw-muted);margin-top:3px">Order ' + esc(order.id) + ' · ' + order.n + ' student' + (order.n === 1 ? '' : 's') + ' · one trip</div></div>' +
      steps.map(function (s) {
        return '<div class="step ' + (s.on ? "on" : "off") + '"><div class="dot"></div>' +
          '<div><h5>' + s.k + '</h5><p>' + s.d + '</p></div></div>';
      }).join("") +
      '<div style="padding:12px 16px"><div class="note" style="border-radius:var(--r-m)">The 22 trips that did not happen tonight are the entire point. That is where the margin came from, and it is why nobody needed a coupon.</div></div>';
  }

  /* ---------------- chat ---------------- */
  function pushMsg(role, text) {
    var c = $("#chat-log"); if (!c) return null;
    var d = document.createElement("div");
    d.className = "cm " + (role === "u" ? "u" : "m");
    d.textContent = text;
    c.appendChild(d);
    c.parentElement.scrollTop = c.parentElement.scrollHeight;
    return d;
  }


  /* ---------------- Instamart, Block Rack ----------------
     The floor pools one basket instead of forty. Your share is your own
     items plus an equal cut of the single delivery, computed by the same
     engine the food pool uses. ---------------- */
  function renderRack(cat, rack, poolN, onToggle, onApprove, query) {
    var el = $("#im-list"); if (!el) return;
    var q = (query || "").toLowerCase();
    var list = cat.instamart.filter(function (p) {
      return !q || p.name.toLowerCase().indexOf(q) !== -1 ||
             (p.cat || "").toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) {
      el.innerHTML = '<div class="empty" style="grid-column:1/-1"><h4>Nothing matches that</h4>' +
        '<p>Try a shorter word.</p></div>';
      return;
    }
    el.innerHTML = list.map(function (p) {
      var inB = rack.indexOf(p.id) !== -1;
      return '<div class="card"><div class="top">' + icon("i-box") + '</div><div class="bd">' +
        (p.low ? '<span class="lowb">LOW</span>' : '') +
        '<h5 style="margin-top:' + (p.low ? '5px' : '0') + '">' + esc(p.name) + '</h5>' +
        '<p>' + esc(p.pack) + '</p><p class="pz">' + rs(p.price) + '</p>' +
        '<button class="add rack' + (inB ? ' in' : '') + '" data-rid="' + esc(p.id) + '">' +
        (inB ? "ADDED" : "ADD") + '</button></div></div>';
    }).join("");
    $$(".add.rack", el).forEach(function (b) { b.onclick = function () { onToggle(b.dataset.rid); }; });

    var bar = $("#rack-bar");
    if (!bar) return;
    if (!rack.length) { bar.className = "rackbar"; bar.innerHTML = ""; return; }
    var sum = 0;
    cat.instamart.forEach(function (p) { if (rack.indexOf(p.id) !== -1) sum += p.price; });
    var share = sum + Math.round(E.C.BASE_DELIVERY / Math.max(1, poolN));
    bar.className = "rackbar on";
    bar.innerHTML =
      '<div class="rb-l"><b>' + rack.length + '</b> item' + (rack.length === 1 ? '' : 's') +
        ' in the floor basket</div>' +
      '<div class="rb-r">' + rs(share) + ' your share' +
        '<span>' + rs(sum) + ' of goods, delivery split ' + poolN + ' ways</span></div>' +
      '<button class="btn sm" id="rack-go" style="margin:0;width:auto;padding:0 16px">Approve restock</button>';
    var go = $("#rack-go"); if (go) go.onclick = onApprove;
  }

  /* ---------------- Dineout ---------------- */
  function renderDine(cat, state, onSlot, onBook, query) {
    var el = $("#dine-list"); if (!el) return;
    var q = (query || "").toLowerCase();
    var vs = cat.venues.filter(function (v) {
      return !q || v.name.toLowerCase().indexOf(q) !== -1 ||
             v.cuisines.join(" ").toLowerCase().indexOf(q) !== -1;
    });
    if (state.booking && state.booking.confirmed) {
      el.innerHTML =
        '<div class="done-card"><div class="done-k">Table booked</div>' +
        '<h4>' + esc(state.booking.venue) + '</h4>' +
        '<p>' + esc(state.booking.slot) + ' for six, booking ' + esc(state.booking.id) + '</p>' +
        '<p class="done-n">Free booking, which is the only kind Swiggy Dineout takes. ' +
        'The adapter refused this call until that was acknowledged.</p>' +
        '<button class="btn ghost sm" id="dine-again">Book another</button></div>';
      var again = $("#dine-again");
      if (again) again.onclick = function () { state.booking = null; onSlot(null); };
      return;
    }
    el.innerHTML = vs.map(function (v) {
      return '<div class="card" style="margin-bottom:10px"><div class="top" style="height:70px">' +
        icon("i-table") + '</div><div class="bd"><h5>' + esc(v.name) + '</h5>' +
        '<p>' + esc(v.cuisines.join(", ")) + ', ' + esc(v.area) + '</p>' +
        '<p class="pz" style="color:var(--sw-green-ink)">' + esc(v.off) + '</p></div></div>';
    }).join("") +
    '<div class="sec-t" style="padding-left:0">Pick a slot, table for six</div><div id="slotwrap">' +
      cat.slots.map(function (s) {
        return '<button class="slot" data-slot="' + esc(s) + '" aria-pressed="' +
          (state.slot === s ? 'true' : 'false') + '">' + esc(s) + '</button>';
      }).join("") + '</div>' +
    '<button class="btn" id="dine-book"' + (state.slot ? '' : ' disabled') + '>' +
      (state.slot ? 'Book ' + esc(state.slot) + ' for six' : 'Pick a slot first') + '</button>';
    $$("[data-slot]", el).forEach(function (b) { b.onclick = function () { onSlot(b.dataset.slot); }; });
    var bk = $("#dine-book"); if (bk && state.slot) bk.onclick = onBook;
  }

  /* ---------------- Scenes ---------------- */
  function renderScenes(cat, state, onJoin, onBook, query) {
    var el = $("#scn-list"); if (!el) return;
    var q = (query || "").toLowerCase();
    var evs = cat.events.filter(function (e) {
      return !q || e.name.toLowerCase().indexOf(q) !== -1 ||
             e.venue.toLowerCase().indexOf(q) !== -1;
    });
    el.innerHTML = evs.map(function (ev) {
      var st = state.scenes[ev.id] || { going: ev.id === "e1" ? 12 : 4, joined: false, ticket: null };
      var need = Math.max(0, 6 - st.going);
      var unlocked = st.going >= 6;
      return '<div class="card" style="margin-bottom:11px"><div class="top" style="height:70px">' +
        icon("i-mic") + '</div><div class="bd">' +
        '<h5>' + esc(ev.name) + '</h5>' +
        '<p>' + esc(ev.venue) + ', ' + esc(ev.when) + '</p>' +
        '<p class="pz">' + rs(unlocked ? Math.round(ev.price * 0.85) : ev.price) +
          (unlocked ? ' <s style="color:var(--sw-faint);font-weight:400">' + rs(ev.price) + '</s>' : '') + '</p>' +
        '<div class="bar" style="margin-top:9px"><i style="width:' +
          Math.min(100, Math.round(st.going / 6 * 100)) + '%"></i></div>' +
        '<p style="font-size:10.5px;color:var(--sw-muted);margin-top:5px">' +
          st.going + ' from your block going' +
          (unlocked ? ', group rate unlocked' : ', ' + need + ' more unlocks 15% off') + '</p>' +
        (st.ticket
          ? '<p class="pz" style="color:var(--sw-green-ink);margin-top:7px">Booked, ticket ' + esc(st.ticket) + '</p>'
          : '<button class="btn sm" data-ev="' + esc(ev.id) + '">' +
            (st.joined ? 'Book my ticket' : "I am going") + '</button>') +
        '</div></div>';
    }).join("");
    $$("[data-ev]", el).forEach(function (b) {
      b.onclick = function () {
        var id = b.dataset.ev;
        var st = state.scenes[id];
        if (st && st.joined) onBook(id); else onJoin(id);
      };
    });
  }

  /* ---------------- systems panel ---------------- */
  /* A table, not a grid of tiles. Every row is the same question asked
     of two worlds, so the eye needs to travel down one column and
     across one row. Tiles made that comparison impossible. */
  function renderFigs(split, ue, st) {
    var el = $("#figs"); if (!el) return;
    var mine = split.bills[0] || {};
    var rows = [
      ["Students in the pool", "1", String(st.memberCount), 0],
      [st.joined ? "You pay" : "Each student pays", rs(mine.soloRounded || 0), rs(mine.totalRounded || 0), 1],
      ["Delivery, per head", rs(45), rs(Math.round(mine.delivery || 45)), 0],
      ["Rider trips tonight", String(ue.n), "1", 0],
      ["Swiggy's delivery cost, per order", rs(ue.costPerOrderSolo), rs(ue.costPerOrderPooled), 0],
      ["Contribution margin", ue.cmPctSolo + "%", ue.cmPctPooled + "%", 1]
    ];
    el.innerHTML =
      '<thead><tr><th>&nbsp;</th><th class="n">Alone</th><th class="n">Pooled</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr' + (r[3] ? ' class="big"' : '') + '>' +
          '<td class="k">' + esc(r[0]) + '</td>' +
          '<td class="n was">' + esc(r[1]) + '</td>' +
          '<td class="n now m-count">' + esc(r[2]) + '</td></tr>';
      }).join("") + '</tbody>';
  }

  function renderLadder(n) {
    var el = $("#ladder"); if (!el) return;
    el.innerHTML = E.C.LADDER.map(function (t) {
      return '<div class="rung' + (n >= t.n ? " hit" : "") + '">' +
        '<div class="n">' + t.n + '+</div>' +
        '<div class="l">' + esc(t.label) + '</div>' +
        '<div class="g">' + (t.kitchenCut > 0 ? Math.round(t.kitchenCut * 100) + "% off food" : "no change") + '</div>' +
        '</div>';
    }).join("");
  }

  function renderLog(log) {
    var el = $("#log"); if (!el) return;
    el.innerHTML = log.slice(0, 26).map(function (e) {
      var t = new Date(e.at), hh = String(t.getHours()).padStart(2, "0"),
          mm = String(t.getMinutes()).padStart(2, "0"), ss = String(t.getSeconds()).padStart(2, "0");
      var msg, v;
      if (e.kind === "connect") { msg = "<i>mcp</i> " + esc(e.note || ""); v = "simulated"; }
      else if (e.kind === "discover") { msg = "<i>listTools</i> " + esc(e.server) + (e.ok ? " → " + e.tools + " tools" : " ✗ " + esc(e.note || "")); v = e.ok ? "live" : "err"; }
      else if (e.kind === "engine") { msg = "<i>engine</i> " + esc(e.note); v = "live"; }
      else if (e.kind === "db") {
        msg = "<i>db</i> " + esc(e.note);
        v = e.ok === false ? "err" : (/local only|unavailable/.test(e.note) ? "local" : "live");
      }
      else if (e.kind === "ai") {
        // The agent can answer from the model or from rules. Saying
        // "live" when the model was never reached would be a lie told
        // by the honesty panel itself.
        msg = "<i>sample</i> " + esc(e.note);
        v = e.ok === false ? "err" : (/rules/.test(e.note) ? "rules" : "live");
      }
      else if (e.kind === "guard") { msg = "<i>guard</i> " + esc(e.intent) + " refused"; v = "refused"; }
      else { msg = "<i>" + esc(e.tool || e.intent) + "</i>" + (e.fallback ? " → fallback" : ""); v = e.ok === false ? "err" : (e.via || "simulated"); }
      return '<div class="logline"><span class="t">' + hh + ":" + mm + ":" + ss + '</span>' +
        '<span class="m">' + msg + '</span><span class="v ' + v + '">' + v + '</span></div>';
    }).join("");
  }

  /* Each surface shows its own state and its own fix. The platform's
     contract calls a single generic failure banner the anti-pattern,
     because it hides the one action that would resolve the page. */
  var STATE_LABEL = {
    connected:    "connected",
    pending:      "awaiting approval",
    needs_reauth: "reconnect",
    absent:       "not added"
  };

  function renderServers(status) {
    var el = $("#servers"); if (!el) return;
    var detail = status.detail || {};
    var names = status.connectorNames || {};
    el.innerHTML = "<tbody>" + status.servers.map(function (s) {
      var d = detail[s.id] || {};
      var state = d.status || "absent";
      var connector = names[s.id] || s.label;
      var right = state === "connected"
        ? esc(d.routed || 0) + " routed"
        : esc(STATE_LABEL[state] || state);
      var row = '<tr><td class="nm">' + esc(connector) + '</td>' +
        '<td class="ep">' + esc(s.endpoint) + '</td>' +
        '<td class="rt">' + esc(s.tools) + ' tools</td>' +
        '<td class="rt' + (state === "connected" ? " ok" : "") + '">' + right + '</td></tr>';
      if (d.hint) row += '<tr><td colspan="4" class="hintrow">' + esc(d.hint) + '</td></tr>';
      // The real tool names this connector reports. The page's manifest
      // has to name these exactly, so they are shown rather than hidden.
      if (d.names && d.names.length) {
        row += '<tr><td colspan="4" class="toolrow">' +
          d.names.map(function (n) { return '<code>' + esc(n) + '</code>'; }).join(" ") +
          '</td></tr>';
      }
      return row;
    }).join("") + "</tbody>";

    var live = Object.keys(detail).filter(function (k) {
      return detail[k].status === "connected";
    }).length;
    var head = $("#mcp-state");
    if (head) {
      head.textContent = live
        ? live + " of 4 connected, live calls going out under your Swiggy sign in"
        : "No Swiggy connector on this account yet, so the engine runs on its simulator";
      head.className = "mcp-state" + (live ? " live" : "");
    }

    // One button that puts every discovered name on the clipboard, so the
    // manifest can be pinned to what the platform actually exposes.
    var copy = $("#copy-tools");
    if (copy) {
      var all = [];
      Object.keys(detail).forEach(function (k) {
        var d = detail[k];
        if (d.names && d.names.length) all.push(d.name + ": " + d.names.join(", "));
      });
      copy.style.display = all.length ? "" : "none";
      copy.onclick = function () {
        var text = all.join("\n");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            toast("Tool names copied. Paste them back into the chat.");
          }, function () { toast("Could not copy. The names are listed above."); });
        } else {
          toast("Copy is unavailable here. The names are listed above.");
        }
      };
    }
  }

  function renderPresence(peers, meName) {
    var el = $("#presence"); if (!el) return;
    if (!peers.length) {
      el.innerHTML = '<div class="p you"><b></b>' + esc(meName || "You") + '</div>' +
        '<span class="hint">Open this link in another tab, or send it to someone. They appear here and the pool count moves.</span>';
      return;
    }
    el.innerHTML = peers.slice(0, 16).map(function (p) {
      var nm = (p && (p.name || (p.state && p.state.name))) || "Someone";
      var you = p && p.self;
      return '<div class="p' + (you ? " you" : "") + '"><b></b>' + esc(you ? nm + ", you" : nm) + '</div>';
    }).join("");
  }

  return {
    esc: esc, $: $, $$: $$, rs: rs, hue: hue, avatarFor: avatarFor,
    toast: toast, icon: icon,
    show: show, go: go, back: back,
    renderHome: renderHome, renderFaces: renderFaces, setBanner: setBanner,
    renderMenu: renderMenu, renderCart: renderCart, renderTrack: renderTrack,
    renderRack: renderRack, renderDine: renderDine, renderScenes: renderScenes,
    pushMsg: pushMsg,
    renderFigs: renderFigs, renderLadder: renderLadder, renderLog: renderLog,
    renderServers: renderServers, renderPresence: renderPresence
  };
})();
