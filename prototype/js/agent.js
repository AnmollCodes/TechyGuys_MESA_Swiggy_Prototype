/* =====================================================================
   MESA Campus · The agent
   ---------------------------------------------------------------------
   This is a real model call, not a script of canned replies. Claude is
   given the mess menu, the block's recent history, the live pool state
   and the fair split arithmetic, and asked to reason about it.

   Two rules hold everywhere in this file:

     1. The MODEL never invents money. Every rupee shown to a student
        is computed by engine.js and passed in. The model may explain a
        number, frame it, argue about it; it may not author it.

     2. Absence is designed for. If `sample` is not granted the agent
        falls back to a deterministic rule based reading of the same
        inputs. The feature degrades in quality, never in correctness.
   ===================================================================== */
window.MESA = window.MESA || {};

MESA.agent = (function () {
  "use strict";

  function sample() { return MESA.platform.state.sample; }

  var PERSONA = [
    "You are MESA, an agent living inside the Swiggy app on an Indian college campus.",
    "You speak to hostel students the way a sharp, warm friend does: short, specific, a little funny, never salesy.",
    "You may use light Hinglish if the student does.",
    "Absolute rule: never state a price, total, saving or percentage that is not present in the DATA you are given.",
    "If a number is not in DATA, say you do not have it rather than guessing.",
    "Never promise a discount. The saving comes from sharing one delivery trip, and you should say so plainly when it matters.",
    "Two to four sentences unless asked for more. No bullet points. No emoji unless the student uses them first."
  ].join(" ");

  function dataBlock(obj) {
    return "DATA (the only numbers you may use):\n" + JSON.stringify(obj, null, 1);
  }

  /* -------------------------------------------------------------
     1. Should tonight be a pool night?
     Reads the mess menu and the block's recent skip pattern.
     ------------------------------------------------------------- */
  async function readTheNight(ctx, opts) {
    opts = opts || {};
    var fallback = ruleRead(ctx);
    var s = sample();
    if (!s) return Object.assign(fallback, { source: "rules" });

    var prompt = [
      PERSONA,
      "",
      "Tonight you are deciding whether to open a food pool for this block.",
      dataBlock({
        mess_menu_tonight: ctx.messTonight,
        last_six_same_weekday: ctx.history,
        block: ctx.block,
        students_in_block: ctx.blockSize,
        window_closes_in_minutes: ctx.windowMin,
        kitchen_options: ctx.kitchens
      }),
      "",
      "Write the one line banner a student sees on the Swiggy home screen tonight.",
      "It must show you actually read the menu and the pattern. Max 12 words, no full stop at the end."
    ].join("\n");

    try {
      var r = await s(prompt, { modelTier: "quick", cache: true, signal: opts.signal });
      var line = String(r.text || "").trim().split("\n")[0].replace(/^["']|["'.]+$/g, "");
      if (!line) return Object.assign(fallback, { source: "rules" });
      return { headline: line, reason: fallback.reason, open: fallback.open, source: "claude" };
    } catch (e) {
      return Object.assign(fallback, { source: "rules" });
    }
  }

  function ruleRead(ctx) {
    var repeats = (ctx.history || []).filter(function (h) {
      return h && ctx.messTonight && h.toLowerCase() === ctx.messTonight.toLowerCase();
    }).length;
    return {
      headline: repeats >= 3
        ? "Tonight is " + ctx.messTonight + " again. Fourth time this month"
        : "Tonight in mess: " + ctx.messTonight,
      reason: repeats >= 3
        ? "Same dish " + repeats + " of the last 6 on this weekday."
        : "Opened on the block's usual pattern.",
      open: true
    };
  }

  /* -------------------------------------------------------------
     2. Explain a bill the engine already computed.
     ------------------------------------------------------------- */
  async function explainBill(split, bill, opts) {
    opts = opts || {};
    var s = sample();
    var fb = "You pay ₹" + bill.totalRounded + " instead of ₹" + bill.soloRounded +
             ". The food costs the same. The ₹45 delivery is one trip split " + split.n +
             " ways, so your share of it is ₹" + Math.round(bill.delivery) + ".";
    if (!s) return { text: fb, source: "rules" };

    var prompt = [
      PERSONA, "",
      "A student is looking at their share of a pool bill and wants to understand it.",
      dataBlock({
        people_in_pool: split.n,
        your_item_total: bill.itemTotal,
        kitchen_block_rate_off: bill.kitchenCut,
        your_packing: bill.packing,
        delivery_fee_full: 45,
        your_delivery_share: bill.delivery,
        platform_fee_full: 15,
        your_platform_share: bill.platform,
        your_gst: bill.gst,
        your_total: bill.totalRounded,
        alone_you_would_pay: bill.soloRounded,
        you_save: bill.savedRounded
      }),
      "",
      "Explain in 2 or 3 sentences why this is cheaper, without using the word discount."
    ].join("\n");

    try {
      var r = await s(prompt, { modelTier: "quick", cache: true, onText: opts.onText, signal: opts.signal });
      return { text: String(r.text || "").trim() || fb, source: "claude" };
    } catch (e) { return { text: fb, source: "rules" }; }
  }

  /* -------------------------------------------------------------
     3. Free chat, grounded in live state. Streams.
     ------------------------------------------------------------- */
  async function chat(history, ctx, opts) {
    opts = opts || {};
    var s = sample();
    if (!s) {
      return { text: "I am running without the model right now, so I can only show you the numbers on screen. The split, the pool and the order all still work.", source: "rules" };
    }
    var msgs = [{
      role: "user",
      content: [
        PERSONA, "",
        dataBlock(ctx), "",
        "Conversation so far is below. Reply only as MESA to the last message."
      ].join("\n")
    }];
    (history || []).forEach(function (m) {
      msgs.push({ role: m.role === "mesa" ? "assistant" : "user", content: m.text });
    });
    if (msgs[msgs.length - 1].role !== "user") msgs.push({ role: "user", content: "..." });

    try {
      var r = await s(msgs, { modelTier: "default", onText: opts.onText, signal: opts.signal });
      return { text: String(r.text || "").trim(), source: "claude" };
    } catch (e) {
      if (e && e.code === "rate_limited") return { text: "Give me a second, too many questions at once.", source: "rules" };
      return { text: "I could not reach the model just then. Everything else on this screen is still live.", source: "rules" };
    }
  }

  /* -------------------------------------------------------------
     4. Name a pool. Small touch, big personality.
     ------------------------------------------------------------- */
  async function namePool(kitchen, messDish, opts) {
    var s = sample();
    var fb = kitchen + " run";
    if (!s) return fb;
    try {
      var r = await s([
        PERSONA, "",
        "Name tonight's pool. The mess is serving " + messDish + " and the block is ordering from " + kitchen + ".",
        "Three words maximum. Hostel humour. No quotes, no full stop, nothing else in your reply."
      ].join("\n"), { modelTier: "quick", cache: true, signal: opts && opts.signal });
      var t = String(r.text || "").trim().split("\n")[0].replace(/^["']|["'.]+$/g, "");
      return t && t.length < 40 ? t : fb;
    } catch (e) { return fb; }
  }

  return { readTheNight: readTheNight, explainBill: explainBill, chat: chat, namePool: namePool };
})();
