/* "If one company pays less, who is hit?" on the investor guide (investors.html#whatif).

   Arithmetic on the reader's own input, nothing more: pick a payer and a cut, and the tool takes that share off
   the payer's counted orders and leases on the map and shows, for each company those payments go to, how much
   would not arrive, how much that is a year (each contract spread evenly over its term, as the guide's scorecard
   does) and what share of the recipient's last-year sales it is. It gives no probability and predicts nothing:
   contracts have minimums, penalties and renegotiations the map does not hold.

   WhatIf.compute(graph, reference, payer, cut) is pure (tests/test_whatif.py runs it under node); the rest of the
   file draws it. Text lives here, in both languages, so the guide's content file and its checks stay unchanged. */
(function (root) {
  "use strict";
  var PAY = { order: 1, lease: 1 }, BORROW = { debt: 1, vendor_financing: 1 };
  var POOLED = { "bond-investors": 1, "bank-lenders": 1, "private-investors": 1, "public-equity-investors": 1 };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function live(e) { return e.status !== "cancelled" && !e.superseded_by; }
  function counted(e) { return live(e) && e.kind !== "guarantee" && isNum(e.amount_usd) && e.amount_usd > 0 ? e.amount_usd : 0; }

  /* the payers worth offering: companies by their counted orders and leases to pay, largest first */
  function payers(graph, n) {
    var by = {};
    (graph.edges || []).forEach(function (e) { var a = counted(e); if (a && PAY[e.kind] && !POOLED[e.from]) by[e.from] = (by[e.from] || 0) + a; });
    return Object.keys(by).map(function (id) { return { id: id, usd: by[id] }; })
      .sort(function (a, b) { return (b.usd - a.usd) || (a.id < b.id ? -1 : 1); }).slice(0, n || 12);
  }

  /* termYears: the scorecard's reading of a deal's free-text term (InvestorsExposure.termYears), passed in so this
     file needs no copy of it; a deal whose term cannot be read is left out of the per-year figure, and counted */
  function compute(graph, reference, payer, cut, termYears) {
    cut = Math.max(0, Math.min(1, isNum(cut) ? cut : 0));
    var edges = graph.edges || [], rev = {}, rows = {}, out;
    ((reference && reference.tickers) || []).forEach(function (x) {
      if (x.entity && x.match !== "share_class" && isNum(x.ttm_revenue_usd) && !(x.entity in rev)) rev[x.entity] = x.ttm_revenue_usd;
    });
    edges.forEach(function (e) {
      var a = counted(e);
      if (!a || !PAY[e.kind] || e.from !== payer || e.to === payer) return;
      var r = rows[e.to] || (rows[e.to] = { id: e.to, mapped_usd: 0, per_year_usd: 0, unscheduled_usd: 0, deals: 0, edge_ids: [] });
      var y = termYears ? termYears(e) : null;
      r.mapped_usd += a; r.deals++; r.edge_ids.push(e.id);
      if (isNum(y) && y > 0) r.per_year_usd += a / y; else r.unscheduled_usd += a;
    });
    var list = Object.keys(rows).map(function (id) {
      var r = rows[id], lenders = {}, borrowed = 0;
      edges.forEach(function (e) {
        var a = counted(e);
        if (a && BORROW[e.kind] && e.to === id) { borrowed += a; lenders[e.from] = (lenders[e.from] || 0) + a; }
      });
      r.shortfall_usd = r.mapped_usd * cut;
      r.shortfall_per_year_usd = r.per_year_usd * cut;
      r.revenue_usd = isNum(rev[id]) ? rev[id] : null;
      r.share_of_revenue = r.revenue_usd && r.shortfall_per_year_usd ? r.shortfall_per_year_usd / r.revenue_usd : null;
      r.borrowed_usd = borrowed;
      r.lenders = Object.keys(lenders).map(function (k) { return { id: k, usd: lenders[k] }; })
        .sort(function (a, b) { return (b.usd - a.usd) || (a.id < b.id ? -1 : 1); }).slice(0, 3);
      return r;
    }).sort(function (a, b) { return (b.shortfall_usd - a.shortfall_usd) || (a.id < b.id ? -1 : 1); });
    out = { payer: payer, cut: cut, rows: list, mapped_usd: 0, shortfall_usd: 0, shortfall_per_year_usd: 0, unscheduled_usd: 0 };
    list.forEach(function (r) {
      out.mapped_usd += r.mapped_usd; out.shortfall_usd += r.shortfall_usd;
      out.shortfall_per_year_usd += r.shortfall_per_year_usd; out.unscheduled_usd += r.unscheduled_usd;
    });
    return out;
  }

  /* the result as plain sentences: `top` is the recipient that would miss the most money a year (or `focus`, the
     recipient the reader asked about, when the payer pays it), `hardest` the one
     that would miss the largest share of its last-year sales when that is another company; null when nothing is cut
     or no contract has a readable term */
  function headline(r, focus) {
    var rows = ((r && r.rows) || []).filter(function (x) { return x.shortfall_per_year_usd > 0; });
    if (!rows.length) return null;
    function pick(x) { return { id: x.id, per_year_usd: x.shortfall_per_year_usd, share_of_revenue: isNum(x.share_of_revenue) ? x.share_of_revenue : null }; }
    var top = rows.slice().sort(function (a, b) { return (b.shortfall_per_year_usd - a.shortfall_per_year_usd) || (a.id < b.id ? -1 : 1); })[0];
    var asked = focus ? rows.filter(function (x) { return x.id === focus; })[0] : null;   // the recipient the reader came for
    if (asked) top = asked;
    var hard = rows.filter(function (x) { return isNum(x.share_of_revenue); })
      .sort(function (a, b) { return (b.share_of_revenue - a.share_of_revenue) || (a.id < b.id ? -1 : 1); })[0];
    return { payer: r.payer, cut: r.cut, n: rows.length, top: pick(top), hardest: hard && hard.id !== top.id ? pick(hard) : null };
  }

  root.WhatIf = { compute: compute, payers: payers, headline: headline };
  if (typeof document === "undefined") return;

  /* ---------------------------------------------------------------- the section */
  var STR = {
    en: {
      h: "If one company pays less, who is hit?",
      take: "In one sentence: this shows whose income leans on one big customer. Pick the customer, pick how much less it pays, and read who would miss the money.",
      intro: "This is arithmetic on the deals the map holds, not a forecast: it says nothing about how likely a cut is, and real contracts have minimum payments, penalties and renegotiations the map does not hold.",
      gloss: "Orders and leases: contracts to buy computing power or chips, and to rent data centres. “On the map”: only the deals this site has recorded with a published amount.",
      payer: "1. The company that pays", cut: "2. It pays this much less",
      plain: "If {name} paid {p} less, {to} would receive about {y} less a year: about {r} of its sales over the last year.",
      plain_over: "If {name} paid {p} less, {to} would receive about {y} less a year: more than all of its sales over the last year ({r}), because the contract is large next to what it sells today.",
      plain_norev: "If {name} paid {p} less, {to} would receive about {y} less a year (we have no sales figure for it).",
      hardest: "Next to its own size, {to} would miss the most: about {y} a year, {r} of its sales over the last year.",
      hardest_over: "Next to its own size, {to} would miss the most: about {y} a year, more than all of its sales over the last year ({r}).",
      sum: "In all, {s} of the {m} that {name} has signed would not arrive over the life of the contracts, across {n} companies: about {y} a year.",
      sum_one: "In all, {s} of the {m} that {name} has signed would not arrive over the life of the contracts: about {y} a year.",
      zero: "Move the slider to choose how much less {name} pays.",
      table_h: "Every company it would reach",
      next_h: "What you could look at next",
      next_to: "Open {to} on the map: its other customers and what it has borrowed",
      next_payer: "Open {name} on the map: where its own money comes from",
      next_back: "Back to your own result",
      sum_none: "{name} has no orders or leases with a disclosed amount on the map.",
      c_who: "Paid to", c_mapped: "Mapped contracts", c_short: "Would not arrive", c_year: "A year", c_rev: "Share of its last-year sales", c_behind: "Its own borrowing on the map",
      no_rev: "no sales figure", none: "none", lenders: "{v} (largest: {names})", deals: "{n} deals",
      per_year_note: "A year = each contract total spread evenly over the years it runs.", per_year_un: "{u} of contracts state no term and are left out of the per-year figures.",
      caveat: "The last column is context, not a second calculation: money a recipient has borrowed on the map does not fall by the same share.",
      map: "Open on the map", loading: "Loading the map's data…", failed: "The map's data could not be loaded."
    },
    zh: {
      h: "如果某家公司少付款，谁会受影响？",
      take: "一句话：这里显示谁的收入依赖某一个大客户。选一家付款的公司，再选它少付多少，就能看到谁会少收到钱。",
      intro: "这只是对图上已收录交易所做的算术，并非预测：它不说明少付款的可能性有多大，实际合同还有最低付款、违约金和重新谈判等安排，图上并未收录。",
      gloss: "订单与租赁：购买算力或芯片的合同，以及租用数据中心的合同。“图上”：只包括本站已收录、且公布了金额的交易。",
      payer: "1. 付款的公司", cut: "2. 它少付的比例",
      plain: "如果{name}少付 {p}，{to}每年将少收约{y}，约相当于其最近一年销售额的 {r}。",
      plain_over: "如果{name}少付 {p}，{to}每年将少收约{y}，超过其最近一年的全部销售额（{r}），因为这份合同相对它目前的销售规模很大。",
      plain_norev: "如果{name}少付 {p}，{to}每年将少收约{y}（我们没有它的销售额数据）。",
      hardest: "相对自身规模，{to}受到的影响最大：每年少收约{y}，相当于其最近一年销售额的 {r}。",
      hardest_over: "相对自身规模，{to}受到的影响最大：每年少收约{y}，超过其最近一年的全部销售额（{r}）。",
      sum: "合计：在{name}已签订的{m}合同中，将有{s}在合同期内不会到账，涉及 {n} 家公司，约合每年{y}。",
      sum_one: "合计：在{name}已签订的{m}合同中，将有{s}在合同期内不会到账，约合每年{y}。",
      zero: "拖动滑块，选择{name}少付多少。",
      table_h: "所有会受影响的公司",
      next_h: "接下来可以看什么",
      next_to: "在关系图中打开{to}：看它还有哪些客户、借了多少钱",
      next_payer: "在关系图中打开{name}：看它自己的钱从哪里来",
      next_back: "回到你自己的结果",
      sum_none: "{name}在图上没有已披露金额的订单或租赁。",
      c_who: "收款方", c_mapped: "图上合同", c_short: "不会到账", c_year: "每年", c_rev: "占其上年销售额", c_behind: "其自身在图上的借款",
      no_rev: "无销售额数据", none: "无", lenders: "{v}（最大：{names}）", deals: "{n} 笔",
      per_year_note: "每年 = 各合同总额按合同年限平均分摊。", per_year_un: "有{u}的合同未说明期限，未计入每年的数字。",
      caveat: "最后一列仅供参考，并非进一步的计算：收款方在图上的借款不会按同一比例减少。",
      map: "在关系图中查看", loading: "正在载入关系图数据…", failed: "关系图数据未能载入。"
    }
  };
  var st = { lang: "en", graph: null, ref: null, payer: "openai", cut: 50, failed: false, focus: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] == null) return; if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function T(k, v) {
    var s = STR[st.lang][k] || STR.en[k] || k;
    if (v) s = s.replace(/\{(\w+)\}/g, function (m, x) { return v[x] != null ? v[x] : m; });
    /* Chinese sentences keep a space between Chinese text and a Latin name or a number, as the rest of the guide does */
    if (v && st.lang === "zh") s = s.replace(/([\u4e00-\u9fff])([A-Za-z0-9$])/g, "$1 $2").replace(/([A-Za-z0-9%])([\u4e00-\u9fff])/g, "$1 $2");
    return s;
  }
  function trim(x, d) { var s = x.toFixed(d); return s.indexOf(".") >= 0 ? s.replace(/0+$/, "").replace(/\.$/, "") : s; }
  /* the site's rounding (usdCore in i18n.js): $1.28T, $971B; 1.28万亿美元, 9710亿美元 */
  function usd(n) {
    if (!isNum(n)) return "–";
    var a = Math.abs(n);
    if (st.lang === "zh") {
      if (a >= 1e12) return trim(n / 1e12, a >= 1e13 ? 1 : 2) + "万亿美元";
      if (a >= 1e8) return (a / 1e8 >= 100 ? String(Math.round(n / 1e8)) : trim(n / 1e8, 1)) + "亿美元";
      return trim(n / 1e4, 0) + "万美元";
    }
    if (a >= 1e12) return "$" + trim(n / 1e12, a >= 1e13 ? 1 : 2) + "T";
    if (a >= 1e9) return "$" + trim(n / 1e9, a >= 1e11 ? 0 : 1) + "B";
    return "$" + trim(n / 1e6, 0) + "M";
  }
  function pct(x) { var p = x * 100; return (p > 0 && p < 1 ? "<1" : String(Math.round(p))) + "%"; }
  function name(id) {
    var e = (st.ents || {})[id];
    return e ? (st.lang === "zh" ? e.name_zh || e.name : e.name) || id : id;
  }
  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }

  function render() {
    var host = $("whatif-body"), h = $("whatif-h");
    if (!host) return;
    if (h) h.textContent = T("h");
    host.textContent = "";
    host.appendChild(el("p", { class: "inv-takeaway", text: T("take") }));
    host.appendChild(el("p", { class: "inv-hint", text: T("intro") }));
    host.appendChild(el("p", { class: "inv-hint", text: T("gloss") }));
    if (!st.graph) { host.appendChild(el("p", { class: "inv-empty", text: T(st.failed ? "failed" : "loading") })); return; }
    var opts = payers(st.graph, 12);
    if (!opts.some(function (o) { return o.id === st.payer; }) && opts.length) st.payer = opts[0].id;
    var sel = el("select", { id: "whatif-payer" }, opts.map(function (o) {
      var op = el("option", { value: o.id, text: name(o.id) + " · " + usd(o.usd) });
      if (o.id === st.payer) op.selected = true;
      return op;
    }));
    var range = el("input", { type: "range", id: "whatif-cut", min: "0", max: "100", step: "5", value: String(st.cut) });
    var outp = el("output", { for: "whatif-cut", text: st.cut + "%" });
    host.appendChild(el("div", { class: "wi-controls" }, [
      el("label", { class: "wi-field" }, [el("span", { text: T("payer") }), sel]),
      el("label", { class: "wi-field wi-field--cut" }, [el("span", { text: T("cut") }), el("span", { class: "wi-cut" }, [range, outp])])
    ]));
    var res = el("div", { id: "whatif-result", "aria-live": "polite" });
    host.appendChild(res);
    function draw() {
      var ty = root.InvestorsExposure && root.InvestorsExposure.termYears;
      var r = compute(st.graph, st.ref, st.payer, st.cut / 100, ty);
      res.textContent = "";
      outp.textContent = st.cut + "%";
      if (!r.rows.length) { res.appendChild(el("p", { class: "inv-empty", text: T("sum_none", { name: name(st.payer) }) })); return; }
      var hd = headline(r, st.focus), nm = name(st.payer), P = st.cut + "%";
      function mapLink(id, text) { return el("a", { href: "./?lang=" + st.lang + "#n-" + encodeURIComponent(id), text: text }); }
      function shareKey(k, x) { return x.share_of_revenue === null ? k + "_norev" : x.share_of_revenue > 1 ? k + "_over" : k; }
      if (!hd) res.appendChild(el("p", { class: "inv-sent", id: "whatif-plain", text: T("zero", { name: nm }) }));
      else {
        res.appendChild(el("p", { class: "inv-sent wi-plain", id: "whatif-plain", text: T(shareKey("plain", hd.top),
          { name: nm, p: P, to: name(hd.top.id), y: usd(hd.top.per_year_usd), r: hd.top.share_of_revenue === null ? "" : pct(hd.top.share_of_revenue) }) }));
        if (hd.hardest) res.appendChild(el("p", { class: "inv-sent", id: "whatif-hardest", text: T(shareKey("hardest", hd.hardest),
          { to: name(hd.hardest.id), y: usd(hd.hardest.per_year_usd), r: pct(hd.hardest.share_of_revenue) }) }));
        res.appendChild(el("p", { class: "inv-hint", text: T(r.rows.length > 1 ? "sum" : "sum_one",
          { name: nm, s: usd(r.shortfall_usd), m: usd(r.mapped_usd), y: usd(r.shortfall_per_year_usd), n: r.rows.length }) }));
        var focus = st.focus && hd.top.id === st.focus ? hd.top : hd.hardest || hd.top;
        res.appendChild(el("div", { class: "inv-next wi-next" }, [el("h4", { text: T("next_h") }), el("ul", null, [
          el("li", null, [mapLink(focus.id, T("next_to", { to: name(focus.id) }))]),
          el("li", null, [mapLink(st.payer, T("next_payer", { name: nm }))]),
          el("li", null, [el("a", { href: "#check", text: T("next_back") })])])]));
      }
      res.appendChild(el("h4", { class: "wi-table-h", text: T("table_h") }));
      var tb = el("tbody");
      r.rows.forEach(function (x) {
        var behind = x.borrowed_usd ? T("lenders", { v: usd(x.borrowed_usd), names: x.lenders.map(function (l) { return name(l.id); }).join(st.lang === "zh" ? "、" : ", ") }) : T("none");
        tb.appendChild(el("tr", null, [
          el("th", { scope: "row" }, [el("a", { href: "./?lang=" + st.lang + "#n-" + encodeURIComponent(x.id), title: T("map"), text: name(x.id) })]),
          el("td", { class: "n" }, [usd(x.mapped_usd), el("small", { text: T("deals", { n: x.deals }).replace(/^1 deals$/, "1 deal") })]),
          el("td", { class: "n wi-short", text: usd(x.shortfall_usd) }),
          el("td", { class: "n", text: x.shortfall_per_year_usd ? usd(x.shortfall_per_year_usd) : "–" }),
          el("td", { class: "n", text: x.share_of_revenue != null ? pct(x.share_of_revenue) : x.revenue_usd == null ? T("no_rev") : "–" }),
          el("td", { text: behind })
        ]));
      });
      res.appendChild(el("div", { class: "wi-scroll" }, [el("table", { class: "wi-table" }, [
        el("thead", null, [el("tr", null, ["c_who", "c_mapped", "c_short", "c_year", "c_rev", "c_behind"].map(function (k, i) {
          return el("th", { scope: "col", class: i > 0 && i < 5 ? "n" : null, text: T(k) });
        }))]), tb])]));
      res.appendChild(el("p", { class: "inv-hint", text: T("per_year_note") + " " + (r.unscheduled_usd > 0 ? T("per_year_un", { u: usd(r.unscheduled_usd) }) + " " : "") + T("caveat") }));
    }
    sel.addEventListener("change", function () { st.payer = sel.value; st.focus = null; draw(); });
    range.addEventListener("input", function () { st.cut = Number(range.value) || 0; draw(); });
    draw();
  }

  function lang() {
    var l = document.documentElement.lang || "en";
    return /^zh/i.test(l) ? "zh" : "en";
  }
  function boot() {
    if (!$("whatif-body")) return;
    st.lang = lang();
    render();
    /* investors.js owns the language switch and sets <html lang>: follow it */
    new MutationObserver(function () { var l = lang(); if (l !== st.lang) { st.lang = l; render(); } })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    getJSON("data/graph.json").catch(function () { return getJSON("../data/graph.json"); }).then(function (g) {
      st.graph = g; st.ents = {};
      (g.entities || []).forEach(function (e) { st.ents[e.id] = e; });
      return getJSON("investors-reference.json").catch(function () { return null; });
    }).then(function (ref) {
      st.ref = ref; render();
      if (location.hash === "#whatif") { var d = $("whatif"); if (d) { d.open = true; d.scrollIntoView(); } }
    }).catch(function () { st.failed = true; render(); });
  }
  /* the guide's own result opens the section on the payer behind the reader's holdings */
  root.WhatIf.show = function (payer, cut, to) {
    if (typeof payer === "string" && payer) st.payer = payer;
    st.focus = typeof to === "string" && to ? to : null;
    if (isNum(cut)) st.cut = Math.max(0, Math.min(100, Math.round(cut / 5) * 5));
    render();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})(typeof window !== "undefined" ? window : globalThis);
