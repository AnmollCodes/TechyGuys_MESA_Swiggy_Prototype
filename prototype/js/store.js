/* =====================================================================
   MESA Campus · Persistence
   ---------------------------------------------------------------------
   Pool membership is modelled as one document per member, never a
   counter on the pool. Two students tapping Join in the same second
   must both be counted; a shared counter loses one of them. The pool
   size is a fold over the members collection, which is correct under
   any amount of concurrency and needs no transaction.

       pools/{poolId}                 definition, seeded, read only
       joins/{poolId}__{userId}       one row, owned by that student
       orders/{orderId}               a placed pool order

   Every method degrades to in memory when db is absent so the whole
   app is still clickable offline.
   ===================================================================== */
window.MESA = window.MESA || {};

MESA.store = (function () {
  "use strict";

  var mem = { joins: {}, orders: {}, pools: {} };
  var listeners = {};

  function db() { return MESA.platform.state.db; }
  function uid() { return MESA.platform.state.userId; }
  function joinId(poolId, u) { return poolId + "__" + (u || uid()); }

  async function listPools(seed) {
    var d = db();
    if (!d) return seed || [];
    try {
      var snap = await d.collection("pools").get();
      var out = [];
      snap.docs.forEach(function (s) { var v = s.data(); v.id = s.id; out.push(v); });
      return out.length ? out : (seed || []);
    } catch (e) { return seed || []; }
  }

  /** Live member list for a pool. Returns an unsubscribe. */
  function watchJoins(poolId, cb) {
    var d = db();
    if (!d) {
      listeners[poolId] = listeners[poolId] || [];
      listeners[poolId].push(cb);
      cb(memJoins(poolId));
      return function () { listeners[poolId] = (listeners[poolId] || []).filter(function (f) { return f !== cb; }); };
    }
    try {
      return d.collection("joins").where("poolId", "==", poolId).onSnapshot(function (snap) {
        var out = [];
        snap.docs.forEach(function (s) { var v = s.data(); v._id = s.id; out.push(v); });
        cb(out);
      }, function () { cb(memJoins(poolId)); });
    } catch (e) { cb(memJoins(poolId)); return function () {}; }
  }

  function memJoins(poolId) {
    return Object.keys(mem.joins)
      .map(function (k) { return mem.joins[k]; })
      .filter(function (j) { return j.poolId === poolId; });
  }

  function fireMem(poolId) {
    (listeners[poolId] || []).forEach(function (f) { try { f(memJoins(poolId)); } catch (e) {} });
  }

  async function join(poolId, payload) {
    var row = {
      poolId: poolId,
      userId: uid(),
      name: payload.name || MESA.platform.state.userName || "You",
      items: payload.items || [],
      joinedAt: Date.now(),
      avatar: payload.avatar || null
    };
    var id = joinId(poolId);
    mem.joins[id] = row; fireMem(poolId);
    var d = db();
    if (!d) return row;
    try {
      var ref = d.doc("joins/" + id);
      var cur = await ref.get();
      if (cur && cur.exists) await ref.set(row, { ifVersion: cur.version });
      else await ref.set(row);
    } catch (e) { /* local copy already applied */ }
    return row;
  }

  async function leave(poolId) {
    var id = joinId(poolId);
    delete mem.joins[id]; fireMem(poolId);
    var d = db();
    if (!d) return;
    try { await d.doc("joins/" + id).delete(); } catch (e) {}
  }

  async function placeOrder(order) {
    mem.orders[order.id] = order;
    var d = db();
    if (!d) return order;
    try { await d.doc("orders/" + order.id).set(order); } catch (e) {}
    return order;
  }

  async function myOrders() {
    var d = db();
    if (!d) return Object.keys(mem.orders).map(function (k) { return mem.orders[k]; });
    try {
      var snap = await d.collection("orders").where("userId", "==", uid()).get();
      var out = []; snap.docs.forEach(function (s) { var v = s.data(); v.id = s.id; out.push(v); });
      return out;
    } catch (e) { return []; }
  }

  return { listPools: listPools, watchJoins: watchJoins, join: join, leave: leave,
           placeOrder: placeOrder, myOrders: myOrders, joinId: joinId };
})();
