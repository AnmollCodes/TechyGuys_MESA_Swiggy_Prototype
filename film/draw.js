/* =====================================================================
   MESA Campus explainer · drawing primitives
   ---------------------------------------------------------------------
   Everything is a pure function of time. Nothing reads a wall clock and
   nothing uses a CSS animation, because the film is captured by setting
   the clock to an exact value and asking for one frame. A primitive that
   drifted by a millisecond would show up as a stutter in the encode.
   ===================================================================== */
"use strict";

var C = {
  orange: "#FF5200",
  orangeSoft: "#FF7A33",
  ink: "#120E0A",
  ink70: "rgba(18,14,10,.70)",
  ink45: "rgba(18,14,10,.45)",
  ink18: "rgba(18,14,10,.18)",
  cream: "#FFF7F2",
  paper: "#FFFFFF",
  night: "#0E0B08",
  nightUp: "#1C1611",
  green: "#17803D",
  lit: "#FFC78A"
};

/* ---------- easing ---------- */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
/** Normalised progress of t inside [a,b], clamped at both ends. */
function span(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutBack(t) {
  var c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
/** Deterministic pseudo random, so every run of the film is identical. */
function rnd(seed) { var x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }

/* ---------- text ---------- */
function face(weight, size) {
  return weight + " " + size + "px 'Fira Sans', 'DejaVu Sans', sans-serif";
}

/** Draw text, optionally revealing it word by word over `reveal` (0 to 1). */
function text(g, str, x, y, opt) {
  opt = opt || {};
  g.save();
  g.font = face(opt.weight || 600, opt.size || 48);
  g.fillStyle = opt.color || C.ink;
  g.textAlign = opt.align || "left";
  g.textBaseline = opt.baseline || "alphabetic";
  if (opt.alpha !== undefined) g.globalAlpha = opt.alpha;
  if (opt.letter) g.letterSpacing = opt.letter;
  g.fillText(str, x, y);
  g.restore();
}

/** Wrap a string to a width and return the lines, without drawing. */
function wrap(g, str, width, font) {
  g.save(); g.font = font;
  var words = str.split(" "), lines = [], line = "";
  for (var i = 0; i < words.length; i++) {
    var test = line ? line + " " + words[i] : words[i];
    if (g.measureText(test).width > width && line) { lines.push(line); line = words[i]; }
    else { line = test; }
  }
  if (line) lines.push(line);
  g.restore();
  return lines;
}

/** A headline that rises and fades in, one line at a time. */
function headline(g, str, x, y, width, t, opt) {
  opt = opt || {};
  var size = opt.size || 76, lh = opt.lh || size * 1.12;
  var font = face(opt.weight || 700, size);
  var lines = wrap(g, str, width, font);
  for (var i = 0; i < lines.length; i++) {
    var p = easeOut(span(t, i * 0.09, i * 0.09 + 0.55));
    g.save();
    g.globalAlpha = p;
    g.font = font;
    g.fillStyle = opt.color || C.ink;
    g.textAlign = opt.align || "left";
    g.fillText(lines[i], x, y + i * lh + (1 - p) * 26);
    g.restore();
  }
  return y + lines.length * lh;
}

/* ---------- shapes ---------- */
function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** A hostel block. `lit` is how many of its windows are on, 0 to 1. */
function building(g, x, y, w, h, lit, seed) {
  g.save();
  roundRect(g, x, y, w, h, 10);
  g.fillStyle = C.nightUp; g.fill();
  g.strokeStyle = "rgba(255,255,255,.10)"; g.lineWidth = 2; g.stroke();

  var cols = 5, rows = Math.max(3, Math.round(h / 96));
  var pad = 30, ww = Math.min(54, (w - pad * 2) / cols - 16), wh = 50;
  var gapY = (h - pad * 2 - wh) / (rows - 1);
  var n = cols * rows, on = Math.round(n * lit);
  for (var i = 0; i < n; i++) {
    var c = i % cols, r = Math.floor(i / cols);
    var order = rnd(seed + i * 7.7);
    var isOn = order < lit;
    g.fillStyle = isOn ? C.lit : "rgba(255,255,255,.07)";
    g.globalAlpha = isOn ? 0.55 + 0.45 * rnd(seed + i) : 1;
    var slot = (w - pad * 2) / cols;
    roundRect(g, x + pad + c * slot + (slot - ww) / 2, y + pad + r * gapY, ww, wh, 4);
    g.fill();
  }
  g.globalAlpha = 1;
  // a gate at the foot of the block, which is where every trip ends
  g.fillStyle = "rgba(255,255,255,.14)";
  roundRect(g, x + w / 2 - 34, y + h - 54, 68, 54, 6); g.fill();
  g.restore();
}

/** A flat standing figure. Uses one accent so a crowd still reads as a crowd. */
function person(g, x, y, s, accent, alpha) {
  g.save();
  g.globalAlpha = alpha === undefined ? 1 : alpha;
  g.fillStyle = accent || C.orange;
  g.beginPath(); g.arc(x, y - s * 1.55, s * 0.46, 0, 6.2832); g.fill();
  g.beginPath();
  g.moveTo(x - s * 0.58, y);
  g.lineTo(x - s * 0.46, y - s * 0.96);
  g.quadraticCurveTo(x, y - s * 1.32, x + s * 0.46, y - s * 0.96);
  g.lineTo(x + s * 0.58, y);
  g.closePath(); g.fill();
  g.restore();
}

/** A side view scooter with a delivery box, facing right by default. */
function scooter(g, x, y, s, alpha, flip) {
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  g.globalAlpha = alpha === undefined ? 1 : alpha;
  g.fillStyle = C.orange;
  roundRect(g, -s * 1.15, -s * 0.72, s * 1.5, s * 0.52, s * 0.12); g.fill();   // deck
  roundRect(g, -s * 1.22, -s * 1.5, s * 0.72, s * 0.86, s * 0.1); g.fill();    // box
  g.beginPath(); g.moveTo(s * 0.18, -s * 0.5);
  g.lineTo(s * 0.72, -s * 1.18); g.lineWidth = s * 0.17;
  g.strokeStyle = C.orange; g.lineCap = "round"; g.stroke();                   // column
  g.fillStyle = C.ink;
  g.beginPath(); g.arc(-s * 0.82, 0, s * 0.34, 0, 6.2832); g.fill();
  g.beginPath(); g.arc(s * 0.62, 0, s * 0.34, 0, 6.2832); g.fill();
  g.restore();
}

/** A phone frame. Returns the inner rect so a scene can draw a screen in it. */
function phone(g, x, y, w, h, alpha) {
  g.save();
  g.globalAlpha = alpha === undefined ? 1 : alpha;
  g.shadowColor = "rgba(18,14,10,.18)"; g.shadowBlur = 50; g.shadowOffsetY = 18;
  roundRect(g, x, y, w, h, 40); g.fillStyle = C.ink; g.fill();
  g.shadowColor = "transparent";
  roundRect(g, x + 9, y + 9, w - 18, h - 18, 32); g.fillStyle = C.paper; g.fill();
  g.restore();
  return { x: x + 9, y: y + 9, w: w - 18, h: h - 18 };
}

/** A number that counts up and lands, with optional prefix and suffix. */
function counter(g, from, to, t, x, y, opt) {
  opt = opt || {};
  var p = easeOut(clamp(t, 0, 1));
  var v = lerp(from, to, p);
  var dec = opt.dec === undefined ? 0 : opt.dec;
  var str = (opt.pre || "") + v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (opt.suf || "");
  text(g, str, x, y, {
    size: opt.size || 96, weight: opt.weight || 700,
    color: opt.color || C.ink, align: opt.align || "left", alpha: opt.alpha
  });
  return str;
}

/** A horizontal bar that grows, labelled at its end. */
/** Group a number the way every other figure in the film is written. */
function grouped(n, dec) {
  return n.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function bar(g, x, y, maxW, frac, grow, color, label, labelColor) {
  var w = maxW * frac * easeOut(clamp(grow, 0, 1));
  g.save();
  roundRect(g, x, y, Math.max(w, 4), 34, 17);
  g.fillStyle = color; g.fill();
  if (label && grow > 0.45) {
    text(g, label, x + w + 20, y + 25,
      { size: 30, weight: 600, color: labelColor || C.ink, alpha: span(grow, 0.45, 0.85) });
  }
  g.restore();
}

/** A dotted path, used for rider trips. `draw` is how much of it is drawn. */
function trail(g, pts, drawn, color, width, alpha) {
  if (pts.length < 2) return;
  g.save();
  g.globalAlpha = alpha === undefined ? 1 : alpha;
  g.strokeStyle = color; g.lineWidth = width || 3;
  g.setLineDash([2, 10]); g.lineCap = "round";
  var total = 0, segs = [];
  for (var i = 1; i < pts.length; i++) {
    var d = Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]);
    segs.push(d); total += d;
  }
  var want = total * clamp(drawn, 0, 1), acc = 0;
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (var j = 1; j < pts.length; j++) {
    if (acc + segs[j-1] <= want) { g.lineTo(pts[j][0], pts[j][1]); acc += segs[j-1]; }
    else {
      var f = (want - acc) / segs[j-1];
      g.lineTo(lerp(pts[j-1][0], pts[j][0], f), lerp(pts[j-1][1], pts[j][1], f));
      break;
    }
  }
  g.stroke();
  g.restore();
}

/** Position along a polyline at fraction f, for moving a scooter along it. */
function along(pts, f) {
  var segs = [], total = 0, i;
  for (i = 1; i < pts.length; i++) {
    var d = Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]);
    segs.push(d); total += d;
  }
  var want = total * clamp(f, 0, 1), acc = 0;
  for (i = 1; i < pts.length; i++) {
    if (acc + segs[i-1] >= want) {
      var k = (want - acc) / segs[i-1];
      return [lerp(pts[i-1][0], pts[i][0], k), lerp(pts[i-1][1], pts[i][1], k)];
    }
    acc += segs[i-1];
  }
  return pts[pts.length - 1];
}
