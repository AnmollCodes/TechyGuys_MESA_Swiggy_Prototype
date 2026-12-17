/* =====================================================================
   MESA Campus · Swiggy response parsers
   ---------------------------------------------------------------------
   Not every Swiggy MCP tool answers in JSON.

     search_restaurants          structured JSON
     search_restaurants_dineout  formatted text
     discover_events             formatted text

   A tool that returns prose for a human reader still has to be read by
   a program. These parsers take the exact shapes the live platform
   returns, verified against real responses, and fail closed: anything
   that does not match the expected line shape is skipped rather than
   guessed at, so a format change shows up as missing rows and never as
   wrong prices.

   Parser expectations were reviewed against responses observed on 11 December 2026.
   ===================================================================== */

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SwiggyParse = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function text(payload) {
    if (typeof payload === "string") return payload;
    if (payload && typeof payload.text === "string") return payload.text;
    return "";
  }

  /**
   * Dineout venues.
   * "1. North Gate Cafe - Coffee, Snacks | 4.5★ | ₹450 for two | North Campus (ID: 9000001)"
   */
  function dineoutVenues(payload) {
    if (payload && Array.isArray(payload.restaurants)) return payload.restaurants;
    var out = [];
    text(payload).split("\n").forEach(function (line) {
      var m = line.match(
        /^\s*\d+\.\s+(.+?)\s+-\s+(.+?)\s*\|\s*([\d.]+)★\s*\|\s*₹([\d,]+)\s*for two\s*\|\s*(.+?)\s*\(ID:\s*(\d+)\)\s*$/
      );
      if (!m) return;
      out.push({
        id: m[6],
        name: m[1].trim(),
        cuisines: m[2].split(",").map(function (c) { return c.trim(); }).filter(Boolean),
        rating: parseFloat(m[3]),
        costForTwo: parseInt(m[4].replace(/,/g, ""), 10),
        area: m[5].trim()
      });
    });
    return out;
  }

  /**
   * Scenes events.
   * "2. Open Mic Evening - Campus Comedy Showcase (eventId: 900000102)
   *     - Student Commons · Central Campus · Sun, 20 Dec · Starts at ₹125"
   */
  function scenesEvents(payload) {
    if (payload && Array.isArray(payload.events)) return payload.events;
    var out = [];
    text(payload).split("\n").forEach(function (line) {
      var m = line.match(
        /^\s*\d+\.\s+(.+?)\s*\(eventId:\s*(\d+)\)\s*-\s*(.+?)\s*$/
      );
      if (!m) return;
      var tail = m[3].split("·").map(function (p) { return p.trim(); });
      var price = null;
      for (var i = 0; i < tail.length; i++) {
        var pm = tail[i].match(/₹\s*([\d,]+)/);
        if (pm) { price = parseInt(pm[1].replace(/,/g, ""), 10); break; }
      }
      out.push({
        id: m[2],
        name: m[1].trim(),
        venue: tail[0] || "",
        area: tail.length > 2 ? tail[1] : "",
        when: tail.length > 2 ? tail[2] : (tail[1] || ""),
        price: price
      });
    });
    return out;
  }

  /** Food search already answers in JSON; normalised here for one call site. */
  function foodRestaurants(payload) {
    var list = (payload && payload.restaurants) || [];
    return list.map(function (x) {
      return {
        id: String(x.id),
        name: String(x.name || "").replace(/\s*\(Ad\)\s*$/, ""),
        cuisines: Array.isArray(x.cuisines) ? x.cuisines : [],
        rating: x.avgRating,
        km: x.distanceKm,
        mins: x.deliveryTimeMinutes,
        costForTwo: parseInt(String(x.costForTwo || "").replace(/[^0-9]/g, ""), 10) || null,
        open: x.availabilityStatus === "OPEN"
      };
    });
  }

  /**
   * Pick the useful part of a tool result.
   *
   * Swiggy often answers with two content blocks: guidance for a human
   * reader first, the data second. `payload` is defined as the first
   * text block parsed as JSON, so for those tools it yields the
   * guidance and the data is missed entirely. This walks every block
   * and returns the first that parses as JSON, falling back to the
   * joined text for the tools that genuinely answer in prose.
   */
  function best(result) {
    if (!result) return "";
    if (result.structuredContent) return result.structuredContent;
    var blocks = result.content;
    if (Array.isArray(blocks)) {
      for (var i = 0; i < blocks.length; i++) {
        var t = blocks[i] && blocks[i].text;
        if (typeof t !== "string") continue;
        var trimmed = t.trim();
        if (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[") {
          try { return JSON.parse(trimmed); } catch (e) { /* keep looking */ }
        }
      }
      return blocks.map(function (b) { return (b && b.text) || ""; }).join("\n");
    }
    if (result.payload !== undefined) return result.payload;
    return result;
  }

  /**
   * Saved delivery addresses.
   * "1. [home] A: Sample Road, Example City (ID: sample-home__002)"
   * followed by "Suggested/preselected address ID: abc__XYZ"
   *
   * Only ids and labels are read. The address lines themselves are not
   * retained: the page needs an id to call with, never the street.
   */
  function addresses(payload) {
    var body = text(payload), out = [], suggested = null;
    body.split("\n").forEach(function (line) {
      var m = line.match(/^\s*\d+\.\s*\[([^\]]*)\][^(]*\(ID:\s*([A-Za-z0-9_\-]+)\)\s*$/);
      if (m) { out.push({ id: m[2], label: m[1].trim() }); return; }
      var sm = line.match(/Suggested\/preselected address ID:\s*([A-Za-z0-9_\-]+)/);
      if (sm) suggested = sm[1];
    });
    return { addresses: out, defaultAddressId: suggested || (out[0] && out[0].id) || null };
  }

  /**
   * A restaurant menu, which arrives as markdown.
   * "## Recommended"
   * "  - Veg Dum Biryani Bowl - Rs129 | Veg, Bestseller, has variants (ID: 134566727)"
   */
  function restaurantMenu(payload) {
    var body = text(payload), sections = [], current = null;
    body.split("\n").forEach(function (line) {
      var head = line.match(/^##\s+(.+?)\s*$/);
      if (head) {
        current = { title: head[1], items: [] };
        sections.push(current);
        return;
      }
      if (!current) return;
      var m = line.match(/^\s*-\s+(.+?)\s+-\s+\u20B9([\d,]+)\s*\|\s*([^\[(]*)/);
      if (!m) return;
      var flags = m[3] || "";
      var id = (line.match(/\(ID:\s*(\d+)\)/) || [])[1];
      current.items.push({
        id: id || String(current.items.length),
        name: m[1].trim(),
        price: parseInt(m[2].replace(/,/g, ""), 10),
        veg: /\bVeg\b/.test(flags) && !/Non-veg/.test(flags),
        bestseller: /Bestseller/.test(flags)
      });
    });
    return sections.filter(function (s) { return s.items.length; });
  }

  /**
   * Instamart products. JSON, but the shape is products[].variations[],
   * with the money under variations[].price.offerPrice.
   */
  function instamartProducts(payload) {
    var list = (payload && payload.products) || [];
    var out = [];
    list.forEach(function (p) {
      var v = (p.variations || [])[0];
      if (!v) return;
      var price = v.price || {};
      var amount = price.offerPrice || price.mrp;
      if (!amount) return;
      out.push({
        id: v.skuId || v.spinId || p.productId,
        spinId: v.spinId,
        skuId: v.skuId,
        name: String(v.displayName || p.displayName || "Item"),
        brand: String(p.brand || v.brandName || ""),
        pack: String(v.quantityDescription || ""),
        price: Math.round(amount),
        mrp: price.mrp ? Math.round(price.mrp) : null,
        inStock: v.isInStockAndAvailable !== false
      });
    });
    return out;
  }

  return { best: best, dineoutVenues: dineoutVenues, scenesEvents: scenesEvents,
           foodRestaurants: foodRestaurants, addresses: addresses,
           restaurantMenu: restaurantMenu, instamartProducts: instamartProducts,
           _text: text };
});
