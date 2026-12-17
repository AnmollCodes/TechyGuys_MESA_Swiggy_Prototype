/* =====================================================================
   MESA Campus explainer · the scenes
   ---------------------------------------------------------------------
   One function per narration cue. Each receives the canvas context and
   `u`, the cue's own progress from 0 to 1, so a scene never needs to
   know where it sits in the film. Every figure comes from FACTS, which
   is generated from the engine, so the film cannot contradict the deck.
   ===================================================================== */
"use strict";

var W = 1920, H = 1080;
var SCENES = {};

/* ---------- scene 1, the block at eight ---------- */
SCENES.open = function (g, u) {
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);
  // a slow drift so the frame is never completely static
  var drift = Math.sin(u * Math.PI) * 10;

  var lit = easeInOut(span(u, 0.18, 0.82));
  building(g, W / 2 - 300, 150 - drift, 600, 560, lit, 3.1);

  // ground line
  g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(150, 712 - drift); g.lineTo(W - 150, 712 - drift); g.stroke();

  text(g, "8:00 PM", 180, 250, {
    size: 40, weight: 600, color: C.orange, alpha: easeOut(span(u, 0.05, 0.3))
  });
  headline(g, "Twenty three students get hungry at once.",
    180, 340, 520, span(u, 0.15, 1), { size: 60, color: "#FFF4EC" });
  text(g, "The mess closed at 7:30.", 180, 620, {
    size: 32, weight: 400, color: "rgba(255,255,255,.55)",
    alpha: easeOut(span(u, 0.45, 0.72))
  });
};

/* ---------- scene 2, twenty three riders ---------- */
SCENES.riders = function (g, u) {
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);
  var gate = [W / 2, 742];

  building(g, W / 2 - 300, 140, 600, 544, 0.85, 3.1);
  // the road the riders arrive on, drawn under them
  g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 742); g.lineTo(W, 742); g.stroke();
  g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, 744, W, 132);

  var n = FACTS.pool.n, arrived = 0;
  for (var i = 0; i < n; i++) {
    var dir = i % 2 === 0 ? -1 : 1;                 // half from each side
    var lane = 748 + (i % 5) * 25;                  // five lanes, so they read as traffic
    var startX = gate[0] + dir * (1180 + rnd(i * 5.2) * 520);
    var path = [[startX, lane], [gate[0] + dir * 230, lane], [gate[0] + dir * 40, gate[1] + 10]];

    var startAt = 0.06 + rnd(i * 9.1) * 0.46;
    var p = easeInOut(span(u, startAt, startAt + 0.34));
    if (p >= 1) { arrived++; continue; }
    if (p <= 0) continue;
    trail(g, path, p, "rgba(255,82,0,.42)", 3, 1);
    var pos = along(path, p);
    scooter(g, pos[0], pos[1], 24, 0.96, dir > 0);
  }

  text(g, String(arrived), 170, 300, { size: 156, weight: 700, color: C.orange });
  text(g, arrived === 1 ? "rider trip" : "rider trips", 170, 356,
    { size: 34, weight: 500, color: "rgba(255,255,255,.62)" });
  text(g, "to the same gate, inside forty minutes", 170, 412,
    { size: 28, weight: 400, color: "rgba(255,255,255,.40)",
      alpha: easeOut(span(u, 0.5, 0.75)) });
};

/* ---------- scene 3, the fee wall ---------- */
SCENES.wall = function (g, u) {
  g.fillStyle = C.cream; g.fillRect(0, 0, W, H);
  var f = FACTS.pool;

  headline(g, "The fee is not a line item. It is the decision.",
    180, 240, 740, span(u, 0.02, 1), { size: 64 });

  // a bill assembling line by line on the right
  var bx = 1050, by = 250, bw = 690;
  var appear = easeOut(span(u, 0.14, 0.34));
  g.save(); g.globalAlpha = appear;
  g.shadowColor = "rgba(18,14,10,.10)"; g.shadowBlur = 40; g.shadowOffsetY = 14;
  roundRect(g, bx, by, bw, 420, 22); g.fillStyle = C.paper; g.fill();
  g.restore();

  var rows = [
    ["Veg Dum Biryani", "₹" + f.itemPrice, false],
    ["Delivery fee", "₹" + f.deliverySolo, true],
    ["Platform fee", "₹" + f.platformSolo, false],
    ["GST and charges", "₹7", false]
  ];
  for (var i = 0; i < rows.length; i++) {
    var p = easeOut(span(u, 0.22 + i * 0.07, 0.42 + i * 0.07));
    if (p <= 0) continue;
    var y = by + 78 + i * 68;
    var hot = rows[i][2];
    g.save(); g.globalAlpha = p;
    if (hot) {
      var pulse = 0.5 + 0.5 * Math.sin(u * 14);
      roundRect(g, bx + 24, y - 44, bw - 48, 60, 10);
      g.fillStyle = "rgba(255,82,0," + (0.08 + 0.07 * pulse) + ")"; g.fill();
    }
    text(g, rows[i][0], bx + 44, y, { size: 32, weight: 400, color: hot ? C.orange : C.ink70 });
    text(g, rows[i][1], bx + bw - 44, y,
      { size: 34, weight: hot ? 700 : 600, color: hot ? C.orange : C.ink, align: "right" });
    g.restore();
  }
  var tp = easeOut(span(u, 0.52, 0.66));
  if (tp > 0) {
    g.save(); g.globalAlpha = tp;
    g.strokeStyle = C.ink18; g.lineWidth = 2;
    g.beginPath(); g.moveTo(bx + 44, by + 352); g.lineTo(bx + bw - 44, by + 352); g.stroke();
    text(g, "You pay", bx + 44, by + 400, { size: 34, weight: 600 });
    text(g, "₹" + f.paysSolo, bx + bw - 44, by + 400,
      { size: 44, weight: 700, align: "right" });
    g.restore();
  }

  // the consequence
  var cp = easeOut(span(u, 0.70, 0.88));
  if (cp > 0) {
    g.save(); g.globalAlpha = cp;
    text(g, "₹" + f.deliverySolo + " of delivery", 180, 560, { size: 54, weight: 700, color: C.orange });
    text(g, "on a ₹" + f.itemPrice + " meal.", 180, 630, { size: 54, weight: 700 });
    text(g, "Most nights, the order is never placed.", 180, 720,
      { size: 34, weight: 400, color: C.ink70, alpha: easeOut(span(u, 0.80, 0.95)) });
    g.restore();
  }
};

/* ---------- scene 4, Swiggy's side ---------- */
SCENES.swiggy = function (g, u) {
  g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
  var f = FACTS.pool;
  headline(g, "Swiggy's side is worse.", 180, 250, 900,
    span(u, 0.02, 1), { size: 70, color: "#FFF4EC" });

  var items = [
    [f.n + " rider trips", 0, f.deliveryCostSolo, "₹", "", 0.16],
    ["Contribution per order", 0, f.cmPerOrderSolo, "₹", "", 0.40],
    ["Contribution margin", 0, f.cmPctSolo, "", "%", 0.62]
  ];
  for (var i = 0; i < items.length; i++) {
    var it = items[i], x = 180 + i * 570, y = 640;
    var p = span(u, it[5], it[5] + 0.26);
    if (p <= 0) continue;
    counter(g, it[1], it[2], p, x, y, {
      pre: it[3], suf: it[4], size: 108, color: i === 0 ? "#FFF4EC" : C.orange,
      dec: i === 0 ? 0 : (i === 1 ? 2 : 1)
    });
    text(g, it[0], x, y + 58, {
      size: 28, weight: 500, color: "rgba(255,255,255,.52)",
      alpha: easeOut(span(u, it[5] + 0.1, it[5] + 0.3))
    });
  }
  text(g, "Two point four percent, on food the platform already sold.", 180, 880, {
    size: 32, weight: 400, color: "rgba(255,255,255,.42)",
    alpha: easeOut(span(u, 0.80, 0.95))
  });
};

/* ---------- scene 5, the insight ---------- */
SCENES.insight = function (g, u) {
  g.fillStyle = C.cream; g.fillRect(0, 0, W, H);
  headline(g, "Swiggy pays to create density. A campus gives it away.",
    180, 230, 800, span(u, 0.02, 1), { size: 62 });

  // city on the left, campus on the right, same number of customers
  var cx = 1140, cy = 560, p = easeOut(span(u, 0.22, 0.6));
  g.save(); g.globalAlpha = p;
  text(g, "In a city", cx, 330, { size: 28, weight: 600, color: C.ink45 });
  for (var i = 0; i < 12; i++) {
    var a = rnd(i * 4.1), b = rnd(i * 7.7);
    person(g, cx + 30 + a * 300, 420 + b * 190, 16, C.ink18, 1);
  }
  g.restore();

  var q = easeOut(span(u, 0.46, 0.84));
  g.save(); g.globalAlpha = q;
  text(g, "On a campus", cx, 690, { size: 28, weight: 600, color: C.orange });
  for (var k = 0; k < 12; k++) {
    var col = k % 6, row = Math.floor(k / 6);
    person(g, cx + 40 + col * 56, 790 + row * 72, 16, C.orange, 1);
  }
  roundRect(g, cx + 14, 726, 360, 160, 14);
  g.strokeStyle = "rgba(255,82,0,.35)"; g.lineWidth = 2; g.setLineDash([6, 7]); g.stroke();
  g.setLineDash([]);
  g.restore();

  text(g, "Same customers. One address, one gate, one window.", 180, 700, {
    size: 34, weight: 400, color: C.ink70, alpha: easeOut(span(u, 0.62, 0.84))
  });
  text(g, "Free, and permanent, every night of term.", 180, 756, {
    size: 34, weight: 600, color: C.orange, alpha: easeOut(span(u, 0.74, 0.92))
  });
};

/* ---------- scene 6, the product ---------- */
SCENES.product = function (g, u) {
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  var f = FACTS.pool;
  headline(g, "One more tab inside Swiggy.", 180, 250, 700,
    span(u, 0.02, 1), { size: 64 });
  text(g, "A pool opens for your block. You add what you want.\nYou see your share before anything is placed.",
    180, 400, { size: 0 });  // placed as two lines below for control
  var lines = ["A pool opens for your block.", "You add what you want.",
               "You see your own share before anything is placed.",
               "You pay only your share."];
  for (var i = 0; i < lines.length; i++) {
    var p = easeOut(span(u, 0.18 + i * 0.09, 0.42 + i * 0.09));
    if (p <= 0) continue;
    g.save(); g.globalAlpha = p;
    g.fillStyle = C.orange;
    g.beginPath(); g.arc(192, 414 + i * 66 - 10, 5, 0, 6.2832); g.fill();
    text(g, lines[i], 222, 414 + i * 66, { size: 32, weight: 400, color: C.ink70 });
    g.restore();
  }

  // the phone, with the pool filling
  var ph = phone(g, 1230, 170, 470, 760, easeOut(span(u, 0.10, 0.34)));
  var joined = Math.round(lerp(1, f.n, easeInOut(span(u, 0.30, 0.86))));
  g.save();
  g.beginPath(); roundRect(g, ph.x, ph.y, ph.w, ph.h, 32); g.clip();

  g.fillStyle = C.cream; g.fillRect(ph.x, ph.y, ph.w, ph.h);
  g.fillStyle = C.orange; g.fillRect(ph.x, ph.y, ph.w, 96);
  text(g, "C Block pool", ph.x + 30, ph.y + 58, { size: 30, weight: 700, color: "#fff" });

  text(g, "Tandoor Tales", ph.x + 30, ph.y + 170, { size: 32, weight: 700 });
  text(g, "closes in 11:42", ph.x + 30, ph.y + 212, { size: 24, weight: 400, color: C.ink45 });

  counter(g, 1, joined, 1, ph.x + 30, ph.y + 330, { size: 92, weight: 700, color: C.orange });
  text(g, "joined", ph.x + 30, ph.y + 374, { size: 26, weight: 500, color: C.ink45 });

  // avatars filling a grid as people join
  for (var k = 0; k < f.n; k++) {
    var col = k % 7, row = Math.floor(k / 7);
    var on = k < joined;
    g.globalAlpha = on ? 1 : 0.14;
    g.fillStyle = on ? C.orange : C.ink;
    g.beginPath();
    g.arc(ph.x + 46 + col * 56, ph.y + 450 + row * 56, 19, 0, 6.2832);
    g.fill();
  }
  g.globalAlpha = 1;
  roundRect(g, ph.x + 30, ph.y + 630, ph.w - 60, 72, 14);
  g.fillStyle = C.orange; g.fill();
  text(g, "Join this pool", ph.x + ph.w / 2, ph.y + 676,
    { size: 28, weight: 700, color: "#fff", align: "center" });
  g.restore();
};

/* ---------- scene 7, fair split ---------- */
SCENES.split = function (g, u) {
  g.fillStyle = C.cream; g.fillRect(0, 0, W, H);
  var f = FACTS.pool;
  headline(g, "The fee splits. The food does not.", 180, 230, 760,
    span(u, 0.02, 1), { size: 64 });

  var bx = 980, by = 210, bw = 760;
  var ap = easeOut(span(u, 0.10, 0.28));
  g.save(); g.globalAlpha = ap;
  g.shadowColor = "rgba(18,14,10,.10)"; g.shadowBlur = 40; g.shadowOffsetY = 14;
  roundRect(g, bx, by, bw, 560, 22); g.fillStyle = C.paper; g.fill();
  g.restore();

  // each row shows the solo figure striking through into the pooled one
  var rows = [
    ["Food", null, "₹" + f.itemPrice, 0.18],
    ["Block rate, " + f.blockRatePct + "% off food", null, "−₹" + f.blockRate, 0.26],
    ["Delivery fee, split " + f.n + " ways", "₹" + f.deliverySolo, "₹" + f.deliveryPooled, 0.34],
    ["Platform fee, split " + f.n + " ways", "₹" + f.platformSolo, "₹" + f.platformPooled, 0.46],
    ["GST and charges", null, "₹" + f.gstPooled, 0.56]
  ];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], p = easeOut(span(u, r[3], r[3] + 0.14));
    if (p <= 0) continue;
    var y = by + 80 + i * 72;
    g.save(); g.globalAlpha = p;
    text(g, r[0], bx + 44, y, { size: 30, weight: 400, color: C.ink70 });
    var rx = bx + bw - 44;
    if (r[1]) {
      var sw = g.measureText(r[1]).width;
      text(g, r[2], rx, y, { size: 34, weight: 700, color: C.orange, align: "right" });
      g.save();
      g.font = face(500, 30); g.fillStyle = C.ink45; g.textAlign = "right";
      var oldX = rx - 86;
      g.fillText(r[1], oldX, y);
      var m = g.measureText(r[1]).width;
      g.strokeStyle = C.ink45; g.lineWidth = 2;
      g.beginPath(); g.moveTo(oldX - m, y - 9); g.lineTo(oldX + 4, y - 9); g.stroke();
      g.restore();
    } else {
      text(g, r[2], rx, y, { size: 34, weight: 600, align: "right" });
    }
    g.restore();
  }
  var tp = easeOut(span(u, 0.66, 0.80));
  if (tp > 0) {
    g.save(); g.globalAlpha = tp;
    g.strokeStyle = C.ink18; g.lineWidth = 2;
    g.beginPath(); g.moveTo(bx + 44, by + 460); g.lineTo(bx + bw - 44, by + 460); g.stroke();
    text(g, "You pay", bx + 44, by + 516, { size: 36, weight: 700 });
    text(g, "₹" + f.paysPooled, bx + bw - 44, by + 516,
      { size: 50, weight: 700, color: C.orange, align: "right" });
    g.restore();
  }

  var cp = easeOut(span(u, 0.76, 0.92));
  if (cp > 0) {
    g.save(); g.globalAlpha = cp;
    text(g, "₹" + f.paysSolo + " alone.", 180, 540, { size: 52, weight: 400, color: C.ink45 });
    text(g, "₹" + f.paysPooled + " pooled.", 180, 614, { size: 60, weight: 700, color: C.orange });
    text(g, "Not one rupee of that is a discount.", 180, 700,
      { size: 32, weight: 400, color: C.ink70 });
    g.restore();
  }
};

/* ---------- scene 8, one trip ---------- */
SCENES.onetrip = function (g, u) {
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);
  var f = FACTS.pool, gate = [W / 2, 876];

  building(g, W / 2 - 300, 140, 600, 544, 0.9, 3.1);
  g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 742); g.lineTo(W, 742); g.stroke();
  g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, 744, W, 132);

  // the twenty three riders of scene two, fading as they merge into one
  var collapse = easeInOut(span(u, 0.06, 0.46));
  for (var i = 0; i < f.n; i++) {
    var dir = i % 2 === 0 ? -1 : 1;
    var lane = 748 + (i % 5) * 25;
    var from = [gate[0] + dir * (520 + rnd(i * 5.2) * 420), lane];
    var single = [gate[0] - 980, 770];
    var x = lerp(from[0], single[0], collapse);
    var y = lerp(from[1], single[1], collapse);
    var alpha = (1 - collapse) * 0.75;
    if (alpha > 0.03) scooter(g, x, y, 22, alpha, dir > 0);
  }

  var ride = easeInOut(span(u, 0.48, 0.84));
  var path = [[gate[0] - 980, 770], [gate[0] - 300, 770], [gate[0] - 30, gate[1] + 14]];
  trail(g, path, ride, "rgba(255,82,0,.8)", 5, 1);
  var pos = along(path, ride);
  scooter(g, pos[0], pos[1], 34, 1, false);

  text(g, "1", 170, 316, { size: 170, weight: 700, color: C.orange,
    alpha: easeOut(span(u, 0.42, 0.62)) });
  text(g, "rider trip", 170, 374, { size: 34, weight: 500,
    color: "rgba(255,255,255,.62)", alpha: easeOut(span(u, 0.48, 0.68)) });
  text(g, f.tripsSaved + " trips released, not cut.", 170, 452, {
    size: 30, weight: 400, color: "rgba(255,255,255,.45)",
    alpha: easeOut(span(u, 0.64, 0.84))
  });
};

/* ---------- scene 9, the economics ---------- */
SCENES.economics = function (g, u) {
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  var f = FACTS.pool;
  headline(g, "What that does to Swiggy.", 180, 220, 900, span(u, 0.02, 1), { size: 64 });

  var rows = [
    ["Delivery cost, " + f.n + " meals", f.deliveryCostSolo, f.deliveryCostPooled, "₹", 0, 0.14],
    ["Cost per order", f.costPerOrderSolo, f.costPerOrderPooled, "₹", 2, 0.30],
    ["Contribution per order", f.cmPerOrderSolo, f.cmPerOrderPooled, "₹", 2, 0.46],
    ["Contribution margin", f.cmPctSolo, f.cmPctPooled, "", 1, 0.62]
  ];
  var maxV = f.deliveryCostSolo;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], y = 360 + i * 150;
    var p = span(u, r[5], r[5] + 0.22);
    if (p <= 0) continue;
    g.save(); g.globalAlpha = easeOut(span(u, r[5], r[5] + 0.12));
    text(g, r[0], 180, y - 14, { size: 28, weight: 600, color: C.ink45 });
    g.restore();
    // two bars on a shared scale within the row
    var hi = Math.max(r[1], r[2]);
    bar(g, 180, y + 10, 620, r[1] / hi, p, "rgba(18,14,10,.16)",
        r[3] + grouped(r[1], r[4]) + (r[3] ? "" : "%"), C.ink45);
    bar(g, 180, y + 58, 620, r[2] / hi, span(u, r[5] + 0.08, r[5] + 0.30), C.orange,
        r[3] + grouped(r[2], r[4]) + (r[3] ? "" : "%"), C.orange);
  }

  var q = easeOut(span(u, 0.72, 0.9));
  if (q > 0) {
    g.save(); g.globalAlpha = q;
    roundRect(g, 1180, 360, 560, 420, 20);
    g.fillStyle = C.cream; g.fill();
    var ql = wrap(g, "Swiggy attributes its own margin gains to higher order density and shorter delivery distances.",
      480, face(500, 34));
    for (var k = 0; k < ql.length; k++) {
      text(g, ql[k], 1220, 440 + k * 48, { size: 34, weight: 500, color: C.ink });
    }
    text(g, "Swiggy " + FACTS.swiggy.quarter + " shareholder letter", 1220, 700,
      { size: 24, weight: 500, color: C.ink45 });
    text(g, "A campus pool is a machine for both.", 1220, 744,
      { size: 26, weight: 700, color: C.orange });
    g.restore();
  }
};

/* ---------- scene 10, four servers ---------- */
SCENES.servers = function (g, u) {
  g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
  headline(g, "It runs on what Swiggy already opened.", 180, 230, 760,
    span(u, 0.02, 1), { size: 60, color: "#FFF4EC" });

  var cx = 1390, cy = 580, R = 258;
  var names = ["Food", "Instamart", "Dineout", "Scenes"];
  var core = easeOutBack(span(u, 0.14, 0.44));
  g.save();
  g.globalAlpha = clamp(core, 0, 1);
  var grd = g.createRadialGradient(cx, cy, 10, cx, cy, 110 * clamp(core, 0.01, 1));
  grd.addColorStop(0, "#FF7A33"); grd.addColorStop(1, C.orange);
  g.fillStyle = grd;
  g.beginPath(); g.arc(cx, cy, 104 * clamp(core, 0.01, 1), 0, 6.2832); g.fill();
  text(g, "MESA", cx, cy + 6, { size: 36, weight: 700, color: "#fff", align: "center" });
  text(g, "campus agent", cx, cy + 40, {
    size: 20, weight: 500, color: "rgba(255,255,255,.75)", align: "center" });
  g.restore();

  for (var i = 0; i < 4; i++) {
    var a = -Math.PI / 2 + i * Math.PI / 2;
    var p = easeOutBack(span(u, 0.34 + i * 0.09, 0.64 + i * 0.09));
    if (p <= 0) continue;
    var r = R * clamp(p, 0, 1);
    var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    g.save(); g.globalAlpha = clamp(p, 0, 1);
    g.strokeStyle = "rgba(255,82,0,.32)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
    g.fillStyle = C.nightUp; g.strokeStyle = "rgba(255,122,51,.55)";
    g.beginPath(); g.arc(x, y, 62, 0, 6.2832); g.fill(); g.stroke();
    text(g, names[i], x, y + 8, { size: 24, weight: 600, color: "#FFE9DC", align: "center" });
    g.restore();
  }

  var lines = ["Four servers.", "One protocol.", "One identity.", "One agent."];
  for (var k = 0; k < lines.length; k++) {
    var q = easeOut(span(u, 0.42 + k * 0.08, 0.66 + k * 0.08));
    if (q <= 0) continue;
    text(g, lines[k], 180, 440 + k * 64, {
      size: 38, weight: 600, color: k === 3 ? C.orange : "rgba(255,255,255,.78)", alpha: q });
  }
  text(g, "Developer access approved. The prototype calls all four live.", 180, 780, {
    size: 26, weight: 400, color: "rgba(255,255,255,.42)",
    alpha: easeOut(span(u, 0.76, 0.94)) });
};

/* ---------- scene 11, close ---------- */
SCENES.close = function (g, u) {
  g.fillStyle = C.night; g.fillRect(0, 0, W, H);
  var words = ["One block.", "One window.", "One rider.", "One trip."];
  for (var i = 0; i < words.length; i++) {
    var p = easeOut(span(u, 0.04 + i * 0.07, 0.26 + i * 0.07));
    if (p <= 0) continue;
    text(g, words[i], W / 2, 330 + i * 86, {
      size: 64, weight: 700, color: "#FFF4EC", align: "center", alpha: p });
  }
  var q = easeOut(span(u, 0.40, 0.62));
  if (q > 0) {
    text(g, FACTS.pool.n + " dinners.", W / 2, 700, {
      size: 72, weight: 700, color: C.orange, align: "center", alpha: q });
  }
  var r = easeOut(span(u, 0.58, 0.82));
  if (r > 0) {
    g.save(); g.globalAlpha = r;
    g.fillStyle = C.orange;
    g.fillRect(W / 2 - 90, 800, 180, 4);
    text(g, "MESA Campus", W / 2, 890, {
      size: 44, weight: 700, color: "#FFF4EC", align: "center" });
    text(g, "Swiggy Food for Thought Challenge 2.0", W / 2, 940, {
      size: 24, weight: 400, color: "rgba(255,255,255,.45)", align: "center" });
    g.restore();
  }
};
