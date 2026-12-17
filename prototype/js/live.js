/* =====================================================================
   MESA Campus · Presence
   ---------------------------------------------------------------------
   Demand pooling is a real time product. Whoever has this page open
   right now is, for the length of the window, genuinely in the same
   pool. This layer carries that: who is here, who just joined, and the
   little human signals that make a pool feel like a pool.

   Nothing here is load bearing. Presence is a courtesy, never an
   authority: the member list that counts is the one in the database.
   ===================================================================== */
window.MESA = window.MESA || {};

MESA.live = (function () {
  "use strict";

  var room = null, peers = [], handlers = {};
  var me = { name: null, block: null, emoji: null, at: 0 };


  function on(topic, fn) { (handlers[topic] = handlers[topic] || []).push(fn); }
  function fire(topic, data) { (handlers[topic] || []).forEach(function (f) { try { f(data); } catch (e) {} }); }

  function attach(r) {
    room = r;
    if (!room) { fire("status", { live: false }); return; }
    try {
      room.onPeers(function (list) {
        peers = Array.isArray(list) ? list : [];
        fire("peers", peers);
      });
      room.on("joined", function (msg) { fire("joined", (msg && msg.data) || msg); });
      room.on("reaction", function (msg) { fire("reaction", (msg && msg.data) || msg); });
      fire("status", { live: true });
    } catch (e) { fire("status", { live: false }); }
  }

  function setMe(patch) {
    me = Object.assign(me, patch || {}, { at: Date.now() });
    if (!room) return;
    try { room.presence(me); } catch (e) {}
  }

  function announceJoin(poolId, name) {
    if (!room) return;
    try { room.emit("joined", { poolId: poolId, name: name, at: Date.now() }); } catch (e) {}
  }

  function react(poolId, emoji) {
    if (!room) return;
    try { room.emit("reaction", { poolId: poolId, emoji: emoji, at: Date.now() }); } catch (e) {}
  }

  function count() { return peers.length; }

  return { attach: attach, on: on, setMe: setMe, announceJoin: announceJoin,
           react: react, count: count, peers: function () { return peers; } };
})();
