/* =====================================================================
   MESA Campus · Platform bootstrap
   ---------------------------------------------------------------------
   Resolves every runtime capability without ever blocking first paint.
   The app renders fully with ZERO capabilities and lights features up
   as promises land. Nothing here is awaited before the UI exists.
   ===================================================================== */
window.MESA = window.MESA || {};

MESA.platform = (function () {
  "use strict";

  var state = {
    db: null, room: null, sample: null, user: null, mcp: null,
    userId: null, userName: null,
    ready: { db: false, room: false, sample: false, user: false, mcp: false },
    offline: true
  };

  var subs = [];
  function notify(what) {
    for (var i = 0; i < subs.length; i++) { try { subs[i](what, state); } catch (e) {} }
  }
  function onChange(fn) { subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; }

  function use(name) {
    try {
      if (!window.claude || typeof window.claude.use !== "function") return Promise.resolve(null);
      return Promise.resolve(window.claude.use(name)).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /* Resolve each capability independently. One missing never stalls
     another, and a capability that takes 60s to answer null does not
     hold the interface hostage. */
  function boot() {
    use("user").then(async function (u) {
      state.user = u; state.ready.user = true;
      if (u) {
        try { state.userId = await u.id(); } catch (e) {}
        try {
          var me = typeof u.current === "function" ? await u.current() : null;
          state.userName = (me && (me.name || me.displayName)) || null;
        } catch (e) {}
      }
      if (!state.userId) state.userId = localGuestId();
      notify("user");
    });

    use("db").then(function (d) {
      state.db = d; state.ready.db = true; state.offline = !d; notify("db");
    });

    use("room").then(function (r) {
      state.room = r; state.ready.room = true; notify("room");
    });

    use("sample").then(function (s) {
      state.sample = s; state.ready.sample = true; notify("sample");
    });

    use("mcp").then(function (m) {
      state.mcp = m; state.ready.mcp = true; notify("mcp");
    });
  }

  /* A stable local id so a signed out viewer still gets a seat at the
     table, their own cart and their own place in a pool. */
  function localGuestId() {
    var k = "mesa.guest.id", v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) {
      v = "g_" + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    return v;
  }

  return { state: state, boot: boot, onChange: onChange, use: use };
})();
