/* AI Deal Map for Investors: the reader's result in plain facts (window.InvestorsBrief).

   The scorecard (investors-exposure.js) gives every holding a band; this file turns the same figures into what a
   reader can use: how much of their money sits in the flagged companies, the one name behind most of their
   holdings, what a payment cut by that name would take from a company they hold (WhatIf.compute, whatif.js), a short
   watch list (news-quoted CDS levels, the largest deal no party has confirmed, companies to follow) and the two
   largest payers of the whole map with their yearly bill, and the next steps (nextSteps: what to open, watch or
   check, each from the reader's own result). Facts and arithmetic on the map's deals, no forecast, no
   probability, no advice.

   Pure functions, no DOM: tests/test_brief.py runs them under node. investors.js draws the result. */
(function (root) {
  "use strict";
  var MAX_NAMES = 4, MAX_VIA = 3, MAX_PAYERS_TRIED = 4, MAX_CDS = 3, MAX_FOLLOW = 5, MAX_FOLLOW_PAYERS = 2;
  var MIN_SHARE = 0.01;   // a holding below 1% of the money does not pick the watch list's deal or the follow list
  var CUT = 0.5;

  function has(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === "number" && isFinite(v); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function counted(e) {
    return e && e.status !== "cancelled" && !e.superseded_by && e.kind !== "guarantee" && num(e.amount_usd) && e.amount_usd > 0;
  }

  /* share of the money by map entity, funds already looked through (portfolio().holdings) */
  function weights(p) {
    var W = {};
    ((p && p.holdings) || []).forEach(function (h) { if (h && h.entity && num(h.w) && h.w > 0) W[h.entity] = (has(W, h.entity) ? W[h.entity] : 0) + h.w; });
    return W;
  }
  function byWeight(W, ids) { return ids.sort(function (a, b) { return W[b] - W[a] || cmp(a, b); }); }

  /* p: InvestorsExposure.portfolio(); comps: InvestorsExposure.companies(); opts: {whatIf, termYears, cut} */
  function brief(p, comps, graph, ref, opts) {
    opts = opts || {}; comps = comps || {}; graph = graph || {};
    var W = weights(p), held = Object.keys(W);
    var deps = ((p && p.depends_on) || []).filter(function (d) { return d && d.id && d.w > 0; });
    var cut = num(opts.cut) ? opts.cut : CUT;

    /* 1. the money in companies with two or more High flags */
    var hi = byWeight(W, held.filter(function (i) { return has(comps, i) && comps[i].status === "rated" && comps[i].band === "high"; }));
    var hw = 0, ew = 0;
    hi.forEach(function (i) { hw += W[i]; });
    held.forEach(function (i) { if (has(comps, i) && comps[i].status === "rated" && comps[i].band === "elevated") ew += W[i]; });
    var flagged = { w: hw, n: hi.length, ids: hi.slice(0, MAX_NAMES), elevated_w: ew };

    /* 2. the name behind most of it, and the holdings it stands behind */
    var payer = null;
    if (deps.length) {
      var via = {};
      ((p && p.holdings) || []).forEach(function (h) {
        var c = h && h.entity && has(comps, h.entity) ? comps[h.entity] : null;
        ((c && c.sources) || []).forEach(function (s) {
          if (s.id === deps[0].id && h.w * s.share > 0) via[h.ticker] = (has(via, h.ticker) ? via[h.ticker] : 0) + h.w * s.share;
        });
      });
      payer = { id: deps[0].id, w: deps[0].w,
                via: Object.keys(via).sort(function (a, b) { return via[b] - via[a] || cmp(a, b); }).slice(0, MAX_VIA) };
    }

    /* 3. a payment cut by the first of those names that pays a company the reader holds */
    var whatif = null;
    if (typeof opts.whatIf === "function") {
      deps.slice(0, MAX_PAYERS_TRIED).some(function (d) {
        var r = opts.whatIf(graph, ref, d.id, cut, opts.termYears);
        var rows = ((r && r.rows) || []).filter(function (x) { return has(W, x.id) && x.shortfall_per_year_usd > 0; });
        if (!rows.length) return false;
        rows.sort(function (a, b) {
          var sa = num(a.share_of_revenue) ? a.share_of_revenue : -1, sb = num(b.share_of_revenue) ? b.share_of_revenue : -1;
          return sb - sa || b.shortfall_per_year_usd - a.shortfall_per_year_usd || cmp(a.id, b.id);
        });
        whatif = { payer: d.id, cut: cut, to: rows[0].id, per_year_usd: rows[0].shortfall_per_year_usd,
                   share_of_revenue: num(rows[0].share_of_revenue) ? rows[0].share_of_revenue : null, n_held: rows.length };
        return true;
      });
    }

    /* the watch list: credit-market quotes of the holdings and of the names behind them */
    var rank = {};
    held.forEach(function (i) { rank[i] = W[i]; });
    deps.slice(0, MAX_VIA).forEach(function (d) { if (!has(rank, d.id) || d.w > rank[d.id]) rank[d.id] = d.w; });
    var stats = graph.stats && typeof graph.stats === "object" ? graph.stats : {};
    var latest = stats.cds && typeof stats.cds === "object" && stats.cds.latest && typeof stats.cds.latest === "object" ? stats.cds.latest : {};
    var cds = Object.keys(rank).filter(function (i) { return has(latest, i) && latest[i] && num(latest[i].bp) && typeof latest[i].as_of === "string"; })
      .sort(function (a, b) { return rank[b] - rank[a] || latest[b].bp - latest[a].bp || cmp(a, b); }).slice(0, MAX_CDS)
      .map(function (i) {
        var q = latest[i], moved = num(q.first_bp) && typeof q.first_as_of === "string" && q.first_as_of !== q.as_of;
        return { id: i, bp: q.bp, as_of: q.as_of, first_bp: moved ? q.first_bp : null, first_as_of: moved ? q.first_as_of : null, held: has(W, i) };
      });

    /* the largest counted deal bringing money in to a holding that no party has confirmed */
    var best = null, small = null;
    (graph.edges || []).forEach(function (e) {
      if (!counted(e) || e.confidence !== "reported" || !has(W, e.to) || typeof e.id !== "string") return;
      var slot = W[e.to] >= MIN_SHARE ? "best" : "small", cur = slot === "best" ? best : small;
      if (!cur || e.amount_usd > cur.amount_usd || (e.amount_usd === cur.amount_usd && cmp(e.id, cur.id) < 0)) {
        if (slot === "best") best = e; else small = e;
      }
    });
    var u = best || small;
    var unconfirmed = u ? { id: u.id, from: u.from, to: u.to, amount_usd: u.amount_usd, last_checked: typeof u.last_checked === "string" ? u.last_checked : null } : null;

    /* companies to follow: the largest holdings on the map, then the names behind them */
    var follow = byWeight(W, held.filter(function (i) { return W[i] >= MIN_SHARE; })).slice(0, MAX_FOLLOW);
    deps.slice(0, MAX_FOLLOW_PAYERS).forEach(function (d) { if (follow.indexOf(d.id) < 0) follow.push(d.id); });

    return { flagged: flagged, payer: payer, whatif: whatif, watch: { cds: cds, unconfirmed: unconfirmed, follow: follow } };
  }

  /* the two largest payers of the map: what they have signed in orders and leases, a year, and what they raised.
     metrics: InvestorsCalc.liveMetrics() (inflow_usd, customer_inflow_usd per company) */
  function picture(comps, metrics) {
    comps = comps || {};
    var total = 0, ids = [];
    Object.keys(comps).forEach(function (i) {
      var v = comps[i] && comps[i].placed ? comps[i].placed.usd : 0;
      if (v > 0) { total += v; ids.push(i); }
    });
    ids.sort(function (a, b) { return comps[b].placed.usd - comps[a].placed.usd || cmp(a, b); });
    var mc = (metrics && metrics.companies) || {}, usd = 0;
    var payers = ids.slice(0, 2).map(function (i) {
      var m = has(mc, i) ? mc[i] : null;
      usd += comps[i].placed.usd;
      return { id: i, usd: comps[i].placed.usd, per_year_usd: comps[i].placed.per_year,
               raised_usd: m ? Math.max(0, (m.inflow_usd || 0) - (m.customer_inflow_usd || 0)) : 0,
               no_accounts: comps[i].status === "no_data" };
    });
    return { payers: payers, usd: usd, total_usd: total, share: total ? usd / total : null };
  }

  /* "What you can do with this": three to five things to open, watch or check, taken from the reader's own result
     (b = brief(), p = the portfolio it was made from). Descriptive actions only, never what to do with the money.
     An empty portfolio gives no step; one with nothing on the map gives the single step "none_on_map". */
  var MAX_STEPS = 5;
  function nextSteps(b, p) {
    var hs = ((p && p.holdings) || []).filter(function (h) { return h && num(h.w) && h.w > 0; });
    if (!b || !hs.length) return [];
    var W = weights(p), steps = [];
    if (b.payer) steps.push({ kind: "open_payer", id: b.payer.id });
    if (b.whatif) steps.push({ kind: "whatif", payer: b.whatif.payer, to: b.whatif.to, cut: b.whatif.cut });
    if (b.flagged && b.flagged.n) {
      var id = b.flagged.ids[0], tk = null, best = 0;
      hs.forEach(function (h) { if (h.entity === id && h.ticker && (tk === null || h.w > best)) { tk = h.ticker; best = h.w; } });
      if (tk) steps.push({ kind: "why_flagged", id: id, ticker: tk });
    }
    var u = b.watch && b.watch.unconfirmed;
    if (u) steps.push({ kind: "unconfirmed", edge: u.id, to: u.to, amount_usd: u.amount_usd });
    var follow = (b.watch && b.watch.follow) || [];
    if (follow.length) steps.push({ kind: "watch", ids: follow.slice(), n: follow.length });
    if (!steps.length || !Object.keys(W).length) return [{ kind: "none_on_map" }];
    return steps.slice(0, MAX_STEPS);
  }

  root.InvestorsBrief = { brief: brief, picture: picture, nextSteps: nextSteps, CUT: CUT };
})(typeof window !== "undefined" ? window : globalThis);
