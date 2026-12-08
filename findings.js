/* AI Orders & Debt Map: what the whole map says, as a handful of facts (window.MapFindings).

   The map page used to open on totals and controls and leave the conclusions to the reader. compute(graph) works
   them out from the published graph.json, unfiltered: who signs the orders and leases, who is due to receive them,
   who borrows and from whom, how much sits inside circular loops, the highest news-quoted CDS level, what was
   announced in the last 30 days, and how firm the total is. flows(edges, n) ranks the payer -> recipient
   relationships for the "Largest flows" view. Shares and amounts only: no forecast, no rating, no advice.

   Pure functions, no DOM: tests/test_findings.py runs them under node. app.js draws them. */
(function (root) {
  "use strict";
  var POOL = ["bond-investors", "private-investors", "bank-lenders", "public-equity-investors"];
  var PAY = { order: 1, lease: 1 }, RAISE = { investment: 1, debt: 1, vendor_financing: 1 };
  var DAY = 86400000, MONTH_DAYS = 30, CDS_MAX_AGE_DAYS = 90, N_SUPPLIERS = 5;

  function has(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === "number" && isFinite(v); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function isPool(id) { return POOL.indexOf(id) >= 0; }
  function shown(e) { return e && typeof e === "object" && e.id && e.from && e.to && e.from !== e.to && e.origin !== "candidate" && e.confidence !== "unverified"; }
  function live(e) { return e.status !== "cancelled" && !e.superseded_by; }
  /* the counting rule of build.py and app.js: live, not a guarantee, with an amount */
  function counted(e) { return shown(e) && live(e) && e.kind !== "guarantee" && num(e.amount_usd) && e.amount_usd > 0 ? e.amount_usd : 0; }
  function add(o, k, v) { o[k] = (has(o, k) ? o[k] : 0) + v; }
  function ranked(o) {
    return Object.keys(o).map(function (k) { return { id: k, usd: o[k] }; }).sort(function (a, b) { return b.usd - a.usd || cmp(a.id, b.id); });
  }
  function dayMs(s) { var m = typeof s === "string" ? Date.parse(s.slice(0, 10) + "T00:00:00Z") : NaN; return isNaN(m) ? null : m; }

  function compute(graph) {
    graph = graph || {};
    var edges = (graph.edges || []).filter(shown), group = {};
    (graph.entities || []).forEach(function (x) { if (x && x.id) group[x.id] = x.group || "other"; });
    var stats = graph.stats && typeof graph.stats === "object" ? graph.stats : {};
    var asof = dayMs(graph.generated_at);

    var total = 0, confirmed = 0, nCounted = 0, largest = null;
    var payOut = {}, payIn = {}, payTotal = 0, raised = {};
    var debt = 0, debtPooled = 0, debtByGroup = {};
    var byId = {};
    edges.forEach(function (e) {
      byId[e.id] = e;
      var a = counted(e);
      if (!a) return;
      total += a; nCounted += 1;
      if (e.confidence === "confirmed") confirmed += a;
      if (!largest || a > largest.usd || (a === largest.usd && cmp(e.id, largest.id) < 0)) largest = { id: e.id, usd: a, confidence: e.confidence || null };
      if (PAY[e.kind]) { add(payOut, e.from, a); add(payIn, e.to, a); payTotal += a; }
      if (RAISE[e.kind]) add(raised, e.to, a);
      if (e.kind === "debt") {
        debt += a;
        if (isPool(e.from)) debtPooled += a;
        add(debtByGroup, has(group, e.to) ? group[e.to] : "other", a);
      }
    });

    /* who signs the orders and leases: the two largest payers (pooled counterparties never pay) */
    var p = ranked(payOut).filter(function (x) { return !isPool(x.id); }).slice(0, 2);
    var pUsd = 0, pRaised = 0;
    p.forEach(function (x) { pUsd += x.usd; pRaised += has(raised, x.id) ? raised[x.id] : 0; });
    var payers = p.length === 2 ? { list: p, usd: pUsd, share: payTotal ? pUsd / payTotal : null, base_usd: payTotal, raised_usd: pRaised } : null;

    /* who is due to receive them */
    var s = ranked(payIn).slice(0, N_SUPPLIERS), sUsd = 0;
    s.forEach(function (x) { sUsd += x.usd; });
    var suppliers = s.length ? { list: s, usd: sUsd, share: payTotal ? sUsd / payTotal : null } : null;

    /* who borrows, and from whom */
    var g = ranked(debtByGroup);
    var lenders = debt ? { usd: debt, pooled_share: debtPooled / debt, top_group: g[0].id, top_group_share: g[0].usd / debt,
                           labs_share: (has(debtByGroup, "model_lab") ? debtByGroup.model_lab : 0) / debt } : null;

    /* circular loops: every counted deal on a leg of a loop, once */
    var inLoop = {}, nLoops = 0;
    (Array.isArray(stats.circular) ? stats.circular : []).forEach(function (c) {
      if (!c || !Array.isArray(c.legs)) return;
      nLoops += 1;
      c.legs.forEach(function (leg) { ((leg && leg.edge_ids) || []).forEach(function (id) { if (has(byId, id) && counted(byId[id])) inLoop[id] = 1; }); });
    });
    var loopUsd = 0, loopDeals = Object.keys(inLoop);
    loopDeals.forEach(function (id) { loopUsd += counted(byId[id]); });
    var loops = nLoops ? { n: nLoops, deals: loopDeals.length, usd: loopUsd, share: total ? loopUsd / total : null } : null;

    /* the highest news-quoted 5-year CDS level that is still recent */
    var latest = stats.cds && typeof stats.cds === "object" && stats.cds.latest && typeof stats.cds.latest === "object" ? stats.cds.latest : {};
    var credit = null;
    Object.keys(latest).sort(cmp).forEach(function (id) {
      var q = latest[id], d = q ? dayMs(q.as_of) : null;
      if (!q || !num(q.bp) || d === null) return;
      if (asof !== null && asof - d > CDS_MAX_AGE_DAYS * DAY) return;
      if (credit && q.bp <= credit.bp) return;
      var moved = num(q.first_bp) && typeof q.first_as_of === "string" && q.first_as_of !== q.as_of;
      credit = { id: id, bp: q.bp, as_of: q.as_of.slice(0, 10), first_bp: moved ? q.first_bp : null, first_as_of: moved ? q.first_as_of.slice(0, 10) : null };
    });

    /* announced in the last 30 days: live deals by their announcement date, not the day they reached the map */
    var month = null;
    if (asof !== null) {
      var n = 0, mUsd = 0, top = null;
      edges.forEach(function (e) {
        var d = dayMs(e.announced);
        if (d === null || !live(e) || d > asof || asof - d > MONTH_DAYS * DAY) return;
        n += 1;
        var a = counted(e);
        mUsd += a;
        if (a && (!top || a > top.usd || (a === top.usd && cmp(e.id, top.id) < 0))) top = { id: e.id, usd: a };
      });
      month = { days: MONTH_DAYS, n: n, usd: mUsd, largest: top };
    }

    return { asof: typeof graph.generated_at === "string" ? graph.generated_at : null, total_usd: total, n_deals: edges.length, n_counted: nCounted,
             confirmed_share: total ? confirmed / total : null, largest: largest,
             payers: payers, suppliers: suppliers, lenders: lenders, loops: loops, credit: credit, month: month };
  }

  /* the largest payer -> recipient relationships among `edges` (one per from, to and kind, as the graph bundles
     them), with the share of the counted money the first n carry */
  function flows(edges, n) {
    var by = {}, total = 0;
    (edges || []).forEach(function (e) {
      var a = counted(e);
      if (!a) return;
      var k = e.from + "|" + e.to + "|" + e.kind;
      if (!has(by, k)) by[k] = { key: k, from: e.from, to: e.to, kind: e.kind, usd: 0, deals: 0, top: e.id, top_usd: 0 };
      by[k].usd += a; by[k].deals += 1; total += a;
      if (a > by[k].top_usd) { by[k].top_usd = a; by[k].top = e.id; }
    });
    var all = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.usd - a.usd || cmp(a.key, b.key); });
    var list = all.slice(0, n || 25), usd = 0;
    list.forEach(function (f) { usd += f.usd; delete f.top_usd; });
    return { list: list, usd: usd, total_usd: total, share: total ? usd / total : null, n_all: all.length };
  }

  root.MapFindings = { compute: compute, flows: flows, POOL: POOL };
})(typeof window !== "undefined" ? window : globalThis);
