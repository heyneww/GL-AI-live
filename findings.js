/* AI Orders & Debt Map: what the whole map says, as a handful of facts (window.MapFindings).

   The map page used to open on totals and controls and leave the conclusions to the reader. compute(graph) works
   them out from the published graph.json, unfiltered: who signs the orders and leases, who is due to receive them,
   who borrows and from whom, how much sits inside circular loops, the highest news-quoted CDS level, what was
   announced in the last 30 days, and how firm the total is. flows(edges, n) ranks the payer -> recipient
   relationships for the "Largest flows" view. Shares and amounts only: no forecast, no rating, no advice.

   Each finding also carries the figure behind its "so what" sentence (payers.cover, suppliers.top_dep,
   lenders.share_of_total, credit.cost_per_100, month.confirmed_n / unpriced_n), and four more functions feed the
   "What to take from this" block of every view and the company panel's "What to watch": viewFacts(edges) over the
   deals a view shows, loopFacts(loops), changeFacts(changes, edges, days) and companyWatch(edges, id, cds).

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
    var payOut = {}, payIn = {}, payTotal = 0, raised = {}, payPair = {};
    var debt = 0, debtPooled = 0, debtByGroup = {};
    var byId = {};
    edges.forEach(function (e) {
      byId[e.id] = e;
      var a = counted(e);
      if (!a) return;
      total += a; nCounted += 1;
      if (e.confidence === "confirmed") confirmed += a;
      if (!largest || a > largest.usd || (a === largest.usd && cmp(e.id, largest.id) < 0)) largest = { id: e.id, usd: a, confidence: e.confidence || null };
      if (PAY[e.kind]) { add(payOut, e.from, a); add(payIn, e.to, a); payTotal += a; if (!has(payPair, e.to)) payPair[e.to] = {}; add(payPair[e.to], e.from, a); }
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
    var payers = p.length === 2 ? { list: p, usd: pUsd, share: payTotal ? pUsd / payTotal : null, base_usd: payTotal, raised_usd: pRaised,
                                      /* what the map shows them raising for each dollar they have promised to pay */
                                      cover: pUsd ? pRaised / pUsd : null } : null;

    /* who is due to receive them */
    var s = ranked(payIn).slice(0, N_SUPPLIERS), sUsd = 0;
    s.forEach(function (x) { sUsd += x.usd; });
    /* how much of the largest recipient's order and lease money comes from its one largest payer */
    var dep = null;
    if (s.length) { var dp = ranked(payPair[s[0].id])[0]; dep = { id: s[0].id, payer: dp.id, usd: dp.usd, share: dp.usd / s[0].usd }; }
    var suppliers = s.length ? { list: s, usd: sUsd, share: payTotal ? sUsd / payTotal : null, top_dep: dep } : null;

    /* who borrows, and from whom */
    var g = ranked(debtByGroup);
    var lenders = debt ? { usd: debt, share_of_total: debt / total, pooled_share: debtPooled / debt, top_group: g[0].id, top_group_share: g[0].usd / debt,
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
      /* 100 basis points = 1% a year: the yearly price of insuring 100 of debt, in the same currency */
      credit = { id: id, bp: q.bp, as_of: q.as_of.slice(0, 10), first_bp: moved ? q.first_bp : null, first_as_of: moved ? q.first_as_of.slice(0, 10) : null,
                 cost_per_100: q.bp / 100, first_cost_per_100: moved ? q.first_bp / 100 : null };
    });

    /* announced in the last 30 days: live deals by their announcement date, not the day they reached the map */
    var month = null;
    if (asof !== null) {
      var n = 0, mUsd = 0, top = null, nConf = 0, nUnpriced = 0;
      edges.forEach(function (e) {
        var d = dayMs(e.announced);
        if (d === null || !live(e) || d > asof || asof - d > MONTH_DAYS * DAY) return;
        n += 1;
        if (e.confidence === "confirmed") nConf += 1;
        if (!num(e.amount_usd)) nUnpriced += 1;
        var a = counted(e);
        mUsd += a;
        if (a && (!top || a > top.usd || (a === top.usd && cmp(e.id, top.id) < 0))) top = { id: e.id, usd: a };
      });
      month = { days: MONTH_DAYS, n: n, usd: mUsd, largest: top, confirmed_n: nConf, unpriced_n: nUnpriced };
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

  /* ---------- what to take from a view: facts over the deals it shows (the current filter) ---------- */
  /* top_payer: the company that has promised most in orders and leases; top_flow: the largest payer -> recipient
     pair of orders and leases and its share of everything the recipient is due; hub: the company dealing with most
     others; pooled: money from the unnamed pools; reported: counted money no company has confirmed; unpriced: live
     deals with no counted amount and the figures announced for them */
  function viewFacts(edges) {
    var total = 0, confirmed = 0, n = 0, payOut = {}, payTotal = 0, pair = {}, inAll = {}, partners = {}, pooled = 0;
    var rep = { n: 0, usd: 0, largest: null }, unp = { n: 0, headline_usd: 0, largest: null };
    (edges || []).filter(shown).forEach(function (e) {
      n += 1;
      if (live(e)) {
        [[e.from, e.to], [e.to, e.from]].forEach(function (p) { if (!has(partners, p[0])) partners[p[0]] = {}; partners[p[0]][p[1]] = 1; });
        if (e.kind !== "guarantee" && !num(e.amount_usd)) {
          unp.n += 1;
          var hd = num(e.headline_usd) && e.headline_usd > 0 ? e.headline_usd : 0;
          unp.headline_usd += hd;
          if (hd && (!unp.largest || hd > unp.largest.headline_usd || (hd === unp.largest.headline_usd && cmp(e.id, unp.largest.id) < 0))) unp.largest = { id: e.id, headline_usd: hd };
        }
      }
      var a = counted(e);
      if (!a) return;
      total += a;
      add(inAll, e.to, a);
      if (isPool(e.from)) pooled += a;
      if (e.confidence === "confirmed") confirmed += a;
      else {
        rep.n += 1; rep.usd += a;
        if (!rep.largest || a > rep.largest.usd || (a === rep.largest.usd && cmp(e.id, rep.largest.id) < 0)) rep.largest = { id: e.id, usd: a };
      }
      if (PAY[e.kind] && !isPool(e.from)) { add(payOut, e.from, a); payTotal += a; add(pair, e.from + "|" + e.to, a); }
    });
    var tp = ranked(payOut)[0] || null, tf = ranked(pair)[0] || null, hub = null;
    Object.keys(partners).sort(cmp).forEach(function (id) {
      var k = Object.keys(partners[id]).length;
      if (!isPool(id) && (!hub || k > hub.partners)) hub = { id: id, partners: k };
    });
    var flow = null;
    if (tf) { var ft = tf.id.split("|"); flow = { from: ft[0], to: ft[1], usd: tf.usd, to_share: tf.usd / inAll[ft[1]] }; }
    return { n: n, total_usd: total, confirmed_share: total ? confirmed / total : null,
             top_payer: tp ? { id: tp.id, usd: tp.usd, share: tp.usd / payTotal } : null, top_flow: flow, hub: hub,
             pooled: total ? { usd: pooled, share: pooled / total } : null,
             reported: rep.n ? rep : null, unpriced: unp.n ? unp : null };
  }

  /* loops as stats.circular gives them ({entities, legs, min_usd, max_usd}): how many have an amount on every leg,
     the company in most loops, and the fully priced loop with the largest leg (index `i` into `loops`) */
  function loopFacts(loops) {
    var n = 0, full = 0, member = {}, widest = null;
    (loops || []).forEach(function (lp, i) {
      if (!lp || !Array.isArray(lp.entities)) return;
      n += 1;
      lp.entities.forEach(function (id) { add(member, id, 1); });
      if (!(num(lp.min_usd) && lp.min_usd > 0 && num(lp.max_usd))) return;
      full += 1;
      if (!widest || lp.max_usd > widest.max_usd) widest = { i: i, min_usd: lp.min_usd, max_usd: lp.max_usd, ratio: lp.max_usd / lp.min_usd };
    });
    var m = ranked(member)[0] || null;
    return n ? { n: n, full: full, top_member: m ? { id: m.id, n: m.usd } : null, widest: widest } : null;
  }

  /* the change log's last `days` days (counted back from its newest entry): deals added and removed, amounts
     restated up or down, status changes, and the largest deal added (amounts from `edges`) */
  function changeFacts(changes, edges, days) {
    days = days || 7;
    var rows = (changes || []).filter(function (c) { return c && typeof c === "object" && dayMs(c.date) !== null; });
    if (!rows.length) return null;
    var last = Math.max.apply(null, rows.map(function (c) { return dayMs(c.date); })), amt = {};
    (edges || []).forEach(function (e) { if (shown(e)) amt[e.id] = counted(e); });
    var out = { days: days, to: new Date(last).toISOString().slice(0, 10), added: 0, removed: 0, restated: 0, up: 0, down: 0, status: 0, largest_added: null };
    rows.forEach(function (c) {
      if (last - dayMs(c.date) >= days * DAY) return;
      if (c.kind === "added") {
        out.added += 1;
        var a = has(amt, c.edge) ? amt[c.edge] : 0;
        if (has(amt, c.edge) && (!out.largest_added || a > out.largest_added.usd)) out.largest_added = { id: c.edge, usd: a };
      } else if (c.kind === "removed") out.removed += 1;
      else {
        var f = c.fields && typeof c.fields === "object" ? c.fields : {};
        if (has(f, "amount_usd")) {
          var a0 = f.amount_usd && num(f.amount_usd.from) ? f.amount_usd.from : 0, a1 = f.amount_usd && num(f.amount_usd.to) ? f.amount_usd.to : 0;
          out.restated += 1;
          if (a1 > a0) out.up += 1; else if (a1 < a0) out.down += 1;
        }
        if (has(f, "status")) out.status += 1;
      }
    });
    return out;
  }

  /* what to watch for one company, among `edges`: the one payer behind most of the orders and leases it is due
     (customer), else what it has promised to pay next to what the map shows it raising (promised); its largest
     counted deal no company has confirmed; its live deals with no counted amount; and its latest news-quoted
     5-year CDS level as a yearly cost per 100 of debt (cds: stats.cds.latest) */
  function companyWatch(edges, id, cds) {
    var payIn = {}, payInTotal = 0, payOut = 0, raisedIn = 0, unconf = null, unpriced = 0;
    (edges || []).filter(shown).forEach(function (e) {
      if (e.from !== id && e.to !== id) return;
      if (live(e) && e.kind !== "guarantee" && !num(e.amount_usd)) unpriced += 1;
      var a = counted(e);
      if (!a) return;
      if (PAY[e.kind]) { if (e.to === id) { add(payIn, e.from, a); payInTotal += a; } else payOut += a; }
      if (RAISE[e.kind] && e.to === id) raisedIn += a;
      if (e.confidence !== "confirmed" && (!unconf || a > unconf.usd || (a === unconf.usd && cmp(e.id, unconf.id) < 0))) unconf = { id: e.id, usd: a };
    });
    var c = ranked(payIn)[0] || null, q = cds && has(cds, id) ? cds[id] : null, credit = null;
    if (q && num(q.bp) && typeof q.as_of === "string") {
      var moved = num(q.first_bp) && typeof q.first_as_of === "string" && q.first_as_of !== q.as_of;
      credit = { bp: q.bp, as_of: q.as_of.slice(0, 10), cost_per_100: q.bp / 100,
                 first_cost_per_100: moved ? q.first_bp / 100 : null, first_as_of: moved ? q.first_as_of.slice(0, 10) : null };
    }
    return { customer: c ? { id: c.id, usd: c.usd, share: c.usd / payInTotal, n: Object.keys(payIn).length } : null,
             promised: payOut ? { usd: payOut, raised_usd: raisedIn } : null,
             unconfirmed: unconf, unpriced_n: unpriced, credit: credit };
  }

  root.MapFindings = { compute: compute, flows: flows, viewFacts: viewFacts, loopFacts: loopFacts, changeFacts: changeFacts,
                       companyWatch: companyWatch, POOL: POOL };
})(typeof window !== "undefined" ? window : globalThis);
