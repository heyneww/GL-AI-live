/* AI Orders & Debt dashboard: the important deals in one view, in English and 中文.

   One renderer, two hosts:
   - dashboard.html ("page"): masthead, language switch and a deal drawer. It reads data/v1/dashboard.json (or
     ../_dashboard/dashboard.json when the repo is served locally and `python -m monitor dashboard` has run) and
     reads it again every 5 minutes, so it follows the map without a reload.
   - the map's Dashboard tab ("map", site/app.js): no masthead, timeline or drawer (the map has its own); the map
     passes its language and a click on a deal, a company or a loop opens the map's own panel.

   Every figure is computed once, in Python (monitor/dashboard.py, published as data/v1/dashboard.json with the map),
   so the page, the tab and the API always agree; this file only draws it. Exposes window.AODDash. */
(function () {
  "use strict";

  var DATA_PATHS = ["data/v1/dashboard.json", "../_dashboard/dashboard.json"];
  var REFRESH_MS = 5 * 60 * 1000;
  var MAP_URL = "./";
  var PAGE_URL = "dashboard.html";
  var LS_LANG = "aod.lang", LS_TL = "aod.dash.tl";
  var KINDS = ["order", "investment", "debt", "lease", "vendor_financing", "guarantee"];
  var STATUSES = ["reported", "announced", "signed", "in_progress", "completed", "cancelled"];
  var BINDING = { signed: 1, in_progress: 1, completed: 1 };
  var CLASS = { order: "order", investment: "investment", debt: "debt", lease: "other", vendor_financing: "other", guarantee: "other" };
  var STACK = ["order", "investment", "debt", "other"];

  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  };

  var STR = {
    en: {
      eyebrow: "Live data · AI capital flows", title: "Key AI Deals at a Glance", alt: "AI 重点交易",
      sub: "What the AI giants have promised to pay each other, what they have borrowed, and what changed lately. In plain words, from the curated map.",
      asof: "Data as of {t}", ago_min: "{n} min ago", ago_h: "{n} h ago", ago_d: "{n} days ago", ago_now: "just now",
      live: "Open the map →", lang: "Language", nav: "Pages", nav_map: "Deal Map", nav_dash: "Key Deals", nav_inv: "Investor Guide",
      intro: "The important deals at a glance, chosen from every deal on the map: the filters above do not apply here. Data as of {t}.",
      open_page: "Open as a full page ↗",
      loading: "Loading the dashboard…",
      k_total: "Money committed between AI companies", k_conf: "Confirmed by the companies", k_rep: "Press reports only",
      k_explain: "Only money a company is [[counted|bound to pay or has paid]]. A further {h} has been [[headline|announced but is not binding]] and {g} is [[guarantee|guaranteed]]; adding both gives the [[broad|broad view]] of {b}.",
      k_rule_q: "Why is this lower than in mid-November?",
      k_rule: "Since {d} only binding amounts are counted. {n} deals were restated then, and {v} moved out of the total into “announced, not binding”. No deal was cancelled; the way of counting became stricter.",
      k_take: "{p}% of the total is [[confirmed|confirmed by the companies themselves]]; the rest rests on [[reported|press reports]].",
      k_cont: "Guarantees", k_cont_tag: "Not in the total", k_cont_note: "Promises to pay if someone else cannot. Nothing is owed unless that happens.",
      k_new7: "Added to the map, last 7 days", k_new30: "Added to the map, last 30 days",
      k_new30_note: "{n} deals added. By announcement date, as the map counts it: {m} deals, {v}",
      k_ann30: "Announced in the last 30 days", k_deals_n: "{n} deals",
      take: "What to take from this", watch: "What to watch", gloss_h: "Plain-words glossary", gloss_sub: "The finance terms this page uses, each in a sentence.", gloss_what: "What does “{t}” mean?",
      b_h: "What matters now", b_sub: "What the data says today, in plain words. Each point links to where you can see it for yourself.",
      b_pay: "Two buyers carry most of it. {a} and {b} have promised {p}% of all the money in orders and leases on the map ({v} of {t}).",
      b_pay_go: "See who is hit if {a} pays less",
      b_firm_down: "Fewer of the new orders are firm. Of the orders announced in {h}, {p}% ({v}) is money a buyer is [[counted|bound to pay]]; the other {u} is [[headline|announced but not binding]]. In {h0} it was {p0}%.",
      b_firm_up: "More of the new orders are firm. Of the orders announced in {h}, {p}% ({v}) is money a buyer is [[counted|bound to pay]]; the other {u} is [[headline|announced but not binding]]. In {h0} it was {p0}%.",
      b_firm_one: "Of the orders announced in {h}, {p}% ({v}) is money a buyer is [[counted|bound to pay]]; the other {u} is [[headline|announced but not binding]].",
      b_firm_go: "See every order in the map's table",
      b_mix_fin: "New money is now mostly borrowing and leases, not orders. In {q}{sofar}, bonds, loans and leases are {f}% of the new money and orders {o}%; in {q0} orders were {o0}%.",
      b_mix_ord: "Orders still lead the new money. In {q}{sofar}, orders are {o}% of the new money and bonds, loans and leases {f}%; in {q0} orders were {o0}%.",
      b_mix_one: "In {q}{sofar}, orders are {o}% of the new money and bonds, loans and leases {f}%.",
      b_sofar: " so far", b_mix_go: "See it month by month",
      b_move_new: "Largest change of the last 30 days: a new deal, {t} ({v}).",
      b_move_up: "Largest change of the last 30 days: {t} now counts {v} more.",
      b_move_down: "Largest change of the last 30 days: {t} now counts {v} less.",
      b_move_cancelled: "Largest change of the last 30 days: {t} was cancelled, taking {v} off the total.",
      b_move_go: "Open this deal",
      b_cds_up: "Lenders charge most to insure {c}'s debt: {v} a year for every $10,000 of it, up from {v0} on {d0}. A rising price means lenders see more risk of not being repaid.",
      b_cds_down: "Lenders charge most to insure {c}'s debt: {v} a year for every $10,000 of it, down from {v0} on {d0}.",
      b_cds_one: "Lenders charge most to insure {c}'s debt: {v} a year for every $10,000 of it (one news quote, {d}).",
      b_cds_go: "See {c}'s deals and what it owes",
      b_note: "Facts to look at and check, not advice to buy or sell anything.",
      half_1: "the first half of {y}", half_2: "the second half of {y}", quarter: "Q{q} {y}", usd_plain: "${v}",
      k_new_note: "{n} deals new to the map, not older deals filled in later",
      k_deals: "Deals tracked", k_deals_note: "{a} with a disclosed amount · {c} companies",
      new_h: "What's new", new_sub: "Deals that appeared in the last 14 days, largest first. Tap one for the details.", new_empty: "No deals were added in the last 14 days.",
      new_take: "{n} new deals in two weeks, {v} in all; most of that money is {k}.", new_take_0: "{n} new deals in two weeks, none with a firm amount yet.",
      added: "added {d}", more: "Show {n} more", less: "Show fewer",
      chg_h: "What changed", chg_sub: "Changes in the last 14 days to deals already on the map. The ones that move money come first.", chg_empty: "No deal on the map changed in a way that matters in the last 14 days.",
      chg_none: "No change moved money in the last 14 days.",
      m_cancelled: "Cancelled: {v} comes off the total", m_cancelled_0: "Cancelled", m_removed: "Removed from the map",
      m_replaced: "[[replaced|Replaced by a newer deal]], which now carries the amount",
      m_amount: "Counted amount: {a} → {b}", m_counted: "Now firm: {b} is counted (before, it was only announced)", m_uncounted: "No longer counted: {a} is now treated as announced, not binding",
      m_firm: "Became firm: {a} → {b}", m_party: "A party changed: {a} → {b}", m_kind: "Type changed: {a} → {b}", m_confidence: "Source changed: {a} → {b}",
      m_headline: "Announced figure: {a} → {b} (not counted)", m_status: "Status: {a} → {b}",
      m_routine: "{n} deals settled as planned (signed → completed), {b} of them bond sales. No money changed.", m_routine_0: "{n} deals moved on as planned. No money changed.",
      chg_take_net: "The changes add {v} to the total, net.", chg_take_net_down: "The changes take {v} off the total, net.", chg_take_quiet: "Nothing in the last two weeks changed how much money is on the map; the rest is paperwork catching up.",
      f_amount_usd: "Amount", f_status: "Status", f_confidence: "Confidence", f_from: "From", f_to: "To", f_kind: "Type",
      deals_h: "Biggest deals", deals_sub: "{n} deals worth knowing: the largest, the newest, the ones that changed and the ones in [[loop|circular loops]]. Tap a row for details.",
      deals_take: "The {n} largest deals alone are {p}% of all the money counted ({v}). A few contracts carry the picture.",
      all: "All", search: "Search companies or deals", co_chip: "Company: {c}", clear: "Clear filters",
      col_date: "Announced", col_from: "From (pays / funds)", col_to: "To (receives)", col_deal: "Deal", col_kind: "Type", col_status: "Status", col_amount: "Amount",
      showing: "Showing {a} of {b} deals", show_all: "Show all {n}", show_less: "Show the first {n}", none: "No deals match these filters.",
      undisclosed: "Undisclosed", nofirm: "No firm amount", contingent: "guarantee, not counted", headline: "announced: {v}",
      tl_h: "Deals by month", tl_sub: "How much new money was announced each month over the last 24 months (firm amounts only, no guarantees).",
      tl_take: "The busiest month was {m} ({v}).", tl_take_fin: " In {q}, {f}% of the new money is borrowing and leases and {o}% is orders.",
      tl_kind: "By type", tl_total: "Total", tl_table: "Show the numbers as a table", tl_month: "Month", tl_count: "Deals", tl_usd: "Counted", tl_deals: "{n} deals",
      kc_order: "Orders", kc_investment: "Investments", kc_debt: "Debt", kc_other: "Leases & vendor financing",
      co_h: "Who pays, who is paid", co_sub: "Dark bar: money the company has promised to others. Blue bar: money promised to it. Tap a company to list its deals.",
      co_sub_map: "Dark bar: money the company has promised to others. Blue bar: money promised to it. Tap a company to list its deals and open its panel on the map.",
      co_name: "Company", co_out: "Pays / funds", co_in: "Receives", co_bor: "Borrowed", co_cds: "[[cds|CDS]] ([[bp|bp]])", co_cds_short: "CDS",
      co_take: "{a} and {b} have promised the most; {r} is due to receive the most ({v}).", co_watch: "whether the biggest payers earn enough to pay. Each company has a page with its deals next to its own sales and cash.", co_go: "Company pages",
      debt_h: "Borrowed money", debt_sub: "Bonds and loans raised to pay for the build-out, and credit from suppliers.",
      debt_counted: "Bonds and loans", debt_vf: "[[vf|Supplier credit]]", debt_90: "Borrowed in the last 90 days", debt_spv: "Borrowed by [[spv|special-purpose companies]]",
      debt_take: "The three largest borrowers owe {p}% of the debt on the map; {s}% was borrowed by [[spv|special-purpose companies]], which keeps it off the balance sheet of the company that uses the equipment.",
      debt_take_0: "The three largest borrowers owe {p}% of the debt on the map.",
      tb_h: "Largest borrowers", n_deals: "{n} deals",
      cds_h: "What it costs to insure their debt", cds_sub: "A [[cds|credit default swap (CDS)]] is insurance against a company not repaying its debt. The figure is the yearly price of insuring $10,000 of it, as quoted in the news (100 [[bp|basis points]] = 1% = $100). A high or rising price means lenders see more risk. Largest rise first.",
      bp: "{v} bp", cds_per: "{v} a year", cds_up: "up {c} since {d}", cds_down: "down {c} since {d}", cds_flat: "unchanged since {d}", cds_one: "one quote, {d}", cds_spark: "{n} news quotes from {a} to {b}",
      cds_take: "{m}'s price has risen the most (up {c}, to {v} a year per $10,000); {t}'s is the highest ({tv}).", cds_take_top: "{t}'s price is the highest: {tv} a year per $10,000 of debt.",
      cds_watch: "the date of each quote. These are levels printed in news articles, not live prices.",
      loops_h: "Money that goes round in a circle", loops_sub: "In a [[loop|circular deal]] A pays B while B pays or invests in A. The same dollars can show up as one company's sales and another's investment, so growth can look bigger than it is. A loop is only as strong as its smallest step.",
      loop_2: "Two-way loop", loop_3: "Three-way loop", loop_n: "{n}-way loop", loop_min: "smallest step {v}", loop_map: "Show on the map",
      loops_all: "Show the {n} largest loops", loops_less: "Show the first {n}",
      loops_take: "The map holds {n} loops. In the largest, {c}, the biggest step is {x} but only {v} can travel the whole circle.", loops_take_0: "The map holds {n} loops; the largest is {c}.", loops_go: "All loops on the map",
      notes_h: "How the totals are counted",
      disc: "Descriptive only, not investment advice. 仅作描述，不构成投资建议。",
      licence: "Data CC BY 4.0 · code MIT. Cite as", built: "Figures built {t} from the map's graph.json and change log.",
      nodata_h: "No dashboard data here yet", nodata_p: "The figures come from data/v1/dashboard.json, which is rebuilt with the map at every publish. Try again in a moment, or open the map.",
      nodata_local: "Serving the repository locally? Run python -m monitor dashboard first; it writes _dashboard/dashboard.json, which this page reads.",
      retry: "Try again",
      d_what: { order: "An order: {a} agrees to pay {b} for goods or services, such as chips or computing power.", investment: "An investment: {a} puts money into {b}, usually for a share of the company.",
        debt: "A debt: {a} lends money to {b}, which must pay it back with interest.", lease: "A lease: {a} pays rent to {b} for data-centre space or equipment.",
        vendor_financing: "Supplier credit: {a} lends to its own customer {b}, so that the customer can buy.", guarantee: "A guarantee: {a} promises to pay {b} if the party that owes the money cannot." },
      gl: { counted: ["Counted (committed) amount", "Money a company is legally bound to pay, or has already paid. Only this is in the totals."],
        headline: ["Announced, not binding", "A figure from a press release, such as “up to $100B” or a plan. Nobody is yet obliged to pay it, so it is left out of the totals."],
        broad: ["Broad view", "The total plus guarantees and announced-but-not-binding figures. It shows ambitions, not money owed."],
        guarantee: ["Guarantee", "A promise to pay if someone else cannot. Nothing is owed unless that happens (a “contingent” amount), so it is never in a total."],
        confirmed: ["Confirmed", "Stated in a company filing with a regulator or in an official release."],
        reported: ["Press report", "Reported by a major news outlet with named sources, but not confirmed by the companies."],
        replaced: ["Replaced (superseded)", "A newer deal, such as a refinancing or an expansion, took this one's place. Only the newer one is counted, so the money is not counted twice."],
        loop: ["Circular deal (loop)", "Money that goes round: A pays B, and B pays or invests in A. The same dollars can count as sales for one and investment for the other."],
        cds: ["Credit default swap (CDS)", "Insurance that a lender buys against a company not repaying its debt. The price is quoted per year; the higher it is, the more risk lenders see."],
        bp: ["Basis point (bp)", "One hundredth of one percent. A CDS price of 100 bp means paying 1% a year: $100 for every $10,000 of debt insured."],
        spv: ["Special-purpose company (SPV)", "A separate company set up for one project, for example to own chips or a data centre and borrow against them. Its debt does not sit on the books of the company that uses the equipment."],
        vf: ["Supplier credit (vendor financing)", "A supplier lends its customer the money to buy the supplier's own products." ] },
      close: "Close", d_amount: "[[counted|Counted amount]]", d_stated: "As stated", d_status: "Status", d_conf: "Confidence", d_ann: "Announced", d_added: "Added to the map", d_src: "Source", d_id: "Deal id",
      d_headline: "Announced figure {v}: [[headline|not binding]], so it is not in the totals.", d_cont: "A [[guarantee|guarantee]] of up to {v}: owed only if the other party fails to pay, so it is not in the totals.",
      d_map: "See it on the map, with every source →", d_party: "See {c} on the map",
      roles: { order: ["Buyer (pays)", "Seller (receives)"], investment: ["Investor (funds)", "Investee (receives)"], debt: ["Lender (funds)", "Borrower (receives)"],
        lease: ["Lessee (pays rent)", "Lessor (receives)"], vendor_financing: ["Financier (funds)", "Beneficiary (receives)"], guarantee: ["Guarantor", "Protected party"] },
      tags: { "new": "New", top: "Top 20", changed: "Changed", circular: "In a loop", big: "$10B+", recent: "Recent, $1B+" },
      kinds_plain: { order: "orders", investment: "investments", debt: "bonds and loans", lease: "leases", vendor_financing: "supplier credit", guarantee: "guarantees" },
      kind: { order: "Order", investment: "Investment", debt: "Debt", lease: "Lease", vendor_financing: "Vendor financing", guarantee: "Guarantee" },
      status: { announced: "Announced", signed: "Signed", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled", reported: "Reported, not announced" },
      conf: { confirmed: "Confirmed (filing / official)", reported: "Press report", unverified: "Unverified" },
      group: { hyperscaler: "Cloud giant", model_lab: "AI lab", chip: "Chips", neocloud: "AI cloud provider", datacenter: "Data center", energy: "Energy", financier: "Financier", spv: "Project company (SPV / JV)", other: "Other" },
      mon: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    },
    zh: {
      eyebrow: "实时数据 · AI 资金流向", title: "AI 重点交易速览", alt: "Key AI Deals",
      sub: "AI 巨头之间承诺支付了多少、借了多少、近期有什么变化。用平实的话说明，数据取自人工核实的关系图。",
      asof: "数据截至 {t}", ago_min: "{n} 分钟前", ago_h: "{n} 小时前", ago_d: "{n} 天前", ago_now: "刚刚",
      live: "打开关系图 →", lang: "语言", nav: "页面", nav_map: "关系图", nav_dash: "重点交易", nav_inv: "投资者指南",
      intro: "重点交易一览，从关系图的全部交易中选出：上方的筛选条件不适用于此页。数据截至 {t}。",
      open_page: "在单独页面打开 ↗",
      loading: "正在加载看板…",
      k_total: "AI 公司之间已承诺的金额", k_conf: "公司已确认", k_rep: "仅有媒体报道",
      k_explain: "只计入公司[[counted|有义务支付或已经支付]]的金额。另有 {h} [[headline|已公布但不具约束力]]，{g} 属于[[guarantee|担保]]；三者相加即[[broad|广义口径]] {b}。",
      k_rule_q: "为什么低于 11 月中旬的数字？",
      k_rule: "自 {d} 起只计入有约束力的金额。当时有 {n} 笔交易被重新核定，{v} 由合计转入“已公布但不具约束力”。并没有交易取消，只是统计口径更严格了。",
      k_take: "合计中有 {p}% [[confirmed|由公司自己确认]]，其余来自[[reported|媒体报道]]。",
      k_cont: "担保", k_cont_tag: "不计入合计", k_cont_note: "承诺在他人无力付款时代为支付；只有发生这种情况才需要付款。",
      take: "要点", watch: "值得关注", gloss_h: "名词解释", gloss_sub: "本页用到的金融术语，每个用一句话说明。", gloss_what: "“{t}”是什么意思？",
      b_h: "当前要点", b_sub: "用平实的话说明今天的数据。每一条都附有链接，可以自己查看。",
      b_pay: "两家买方承担了大部分金额。在关系图的全部订单与租赁中，{a} 和 {b} 承诺支付的金额占 {p}%（{t} 中的 {v}）。",
      b_pay_go: "查看如果 {a} 少付，谁会受影响",
      b_firm_down: "新订单中确定的部分变少了。{h} 公布的订单里，买方[[counted|有义务支付]]的金额占 {p}%（{v}），其余 {u} [[headline|已公布但不具约束力]]；{h0} 这一比例为 {p0}%。",
      b_firm_up: "新订单中确定的部分变多了。{h} 公布的订单里，买方[[counted|有义务支付]]的金额占 {p}%（{v}），其余 {u} [[headline|已公布但不具约束力]]；{h0} 这一比例为 {p0}%。",
      b_firm_one: "{h} 公布的订单里，买方[[counted|有义务支付]]的金额占 {p}%（{v}），其余 {u} [[headline|已公布但不具约束力]]。",
      b_firm_go: "在关系图的表格中查看全部订单",
      b_mix_fin: "新增资金现在以借款和租赁为主，而不是订单。{q}{sofar}，债券、贷款与租赁占新增资金的 {f}%，订单占 {o}%；{q0} 订单占 {o0}%。",
      b_mix_ord: "新增资金仍以订单为主。{q}{sofar}，订单占新增资金的 {o}%，债券、贷款与租赁占 {f}%；{q0} 订单占 {o0}%。",
      b_mix_one: "{q}{sofar}，订单占新增资金的 {o}%，债券、贷款与租赁占 {f}%。",
      b_sofar: "至今", b_mix_go: "按月查看",
      b_move_new: "近 30 天最大的变动：新增一笔交易，{t}（{v}）。",
      b_move_up: "近 30 天最大的变动：{t} 的计入金额增加 {v}。",
      b_move_down: "近 30 天最大的变动：{t} 的计入金额减少 {v}。",
      b_move_cancelled: "近 30 天最大的变动：{t} 已取消，合计因此减少 {v}。",
      b_move_go: "打开这笔交易",
      b_cds_up: "为 {c} 的债务投保，费用最高：每 1 万美元债务每年 {v}，高于 {d0} 的 {v0}。价格上升，说明贷款方认为收不回钱的风险在加大。",
      b_cds_down: "为 {c} 的债务投保，费用最高：每 1 万美元债务每年 {v}，低于 {d0} 的 {v0}。",
      b_cds_one: "为 {c} 的债务投保，费用最高：每 1 万美元债务每年 {v}（仅一次媒体报价，{d}）。",
      b_cds_go: "查看 {c} 的交易与负债",
      b_note: "这些是可供查看和核对的事实，不是买卖任何资产的建议。",
      half_1: "{y} 年上半年", half_2: "{y} 年下半年", quarter: "{y} 年第 {q} 季度", usd_plain: "{v} 美元",
      k_new7: "近 7 天新收录", k_new30: "近 30 天新收录",
      k_new30_note: "新收录 {n} 笔。按公布日期计（与关系图一致）：{m} 笔，{v}",
      k_ann30: "近 30 天公布", k_deals_n: "{n} 笔交易",
      k_new_note: "{n} 笔新收录的交易，不含后来补录的旧交易",
      k_deals: "收录交易", k_deals_note: "{a} 笔披露金额 · {c} 家公司",
      new_h: "最新收录", new_sub: "近 14 天新出现的交易，按金额从大到小。点击可查看详情。", new_empty: "近 14 天没有新增交易。",
      new_take: "两周内新增 {n} 笔交易，合计 {v}；其中金额最多的是 {k}。", new_take_0: "两周内新增 {n} 笔交易，目前都没有确定的金额。",
      added: "{d} 收录", more: "再显示 {n} 条", less: "收起",
      chg_h: "有何变动", chg_sub: "关系图上已有交易在近 14 天的变动，涉及金额的排在前面。", chg_empty: "近 14 天，关系图上的交易没有值得注意的变动。",
      chg_none: "近 14 天没有涉及金额的变动。",
      m_cancelled: "已取消：合计因此减少 {v}", m_cancelled_0: "已取消", m_removed: "已从关系图中移除",
      m_replaced: "[[replaced|已被更新的交易取代]]，金额由新交易承载",
      m_amount: "计入金额：{a} → {b}", m_counted: "现已确定：{b} 计入合计（此前仅为公布的规模）", m_uncounted: "不再计入：{a} 现视为已公布但不具约束力",
      m_firm: "已经落实：{a} → {b}", m_party: "交易方变更：{a} → {b}", m_kind: "类型变更：{a} → {b}", m_confidence: "信息来源变更：{a} → {b}",
      m_headline: "公布规模：{a} → {b}（不计入合计）", m_status: "状态：{a} → {b}",
      m_routine: "{n} 笔交易按计划完成交割（已签署 → 已完成），其中 {b} 笔为债券发行。金额没有变化。", m_routine_0: "{n} 笔交易按计划推进。金额没有变化。",
      chg_take_net: "这些变动使合计净增 {v}。", chg_take_net_down: "这些变动使合计净减 {v}。", chg_take_quiet: "近两周没有任何变动改变关系图上的金额，其余只是手续陆续办结。",
      f_amount_usd: "金额", f_status: "状态", f_confidence: "可信度", f_from: "支付方", f_to: "收款方", f_kind: "类型",
      deals_h: "最大交易", deals_sub: "共 {n} 笔值得了解的交易：金额最大的、最新的、有变动的，以及处于[[loop|循环交易]]中的。点击一行查看详情。",
      deals_take: "仅最大的 {n} 笔交易就占全部计入金额的 {p}%（{v}）。少数几份合同决定了全局。",
      all: "全部", search: "搜索公司或交易", co_chip: "公司：{c}", clear: "清除筛选",
      col_date: "公布日期", col_from: "支付方（付款 / 出资）", col_to: "收款方", col_deal: "交易", col_kind: "类型", col_status: "状态", col_amount: "金额",
      showing: "显示 {a} / {b} 笔交易", show_all: "显示全部 {n} 笔", show_less: "只显示前 {n} 笔", none: "没有符合筛选条件的交易。",
      undisclosed: "未披露", nofirm: "无确定金额", contingent: "担保，不计入", headline: "公布规模 {v}",
      tl_h: "按月交易额", tl_sub: "最近 24 个月每月新公布的金额（只含确定的金额，不含担保）。",
      tl_take: "金额最高的月份是 {m}（{v}）。", tl_take_fin: "{q}，新增资金中 {f}% 是借款与租赁，{o}% 是订单。",
      tl_kind: "按类型", tl_total: "合计", tl_table: "以表格查看数字", tl_month: "月份", tl_count: "笔数", tl_usd: "计入金额", tl_deals: "{n} 笔交易",
      kc_order: "订单", kc_investment: "投资", kc_debt: "债务", kc_other: "租赁与供应商融资",
      co_h: "谁付款，谁收款", co_sub: "深色条：该公司承诺付给别人的金额；蓝色条：别人承诺付给它的金额。点击公司可列出它的交易。",
      co_sub_map: "深色条：该公司承诺付给别人的金额；蓝色条：别人承诺付给它的金额。点击公司可列出它的交易，并在关系图上打开该公司的详情。",
      co_name: "公司", co_out: "支付 / 出资", co_in: "收入", co_bor: "借款", co_cds: "[[cds|CDS]]（[[bp|基点]]）", co_cds_short: "CDS",
      co_take: "{a} 和 {b} 承诺支付的金额最多；{r} 应收的金额最多（{v}）。", co_watch: "付款最多的公司是否赚得到足够的钱来付款。每家公司都有单独页面，把它的交易与自身的收入和现金放在一起。", co_go: "公司页面",
      debt_h: "借来的钱", debt_sub: "为建设算力而发行的债券、取得的贷款，以及供应商提供的融资。",
      debt_counted: "债券与贷款", debt_vf: "[[vf|供应商融资]]", debt_90: "近 90 天新增借款", debt_spv: "[[spv|特殊目的实体]]借款",
      debt_take: "最大的三家借款方占关系图上全部债务的 {p}%；{s}% 由[[spv|特殊目的实体]]借入，这类债务不计入实际使用设备的公司的资产负债表。",
      debt_take_0: "最大的三家借款方占关系图上全部债务的 {p}%。",
      tb_h: "最大借款方", n_deals: "{n} 笔",
      cds_h: "为它们的债务投保要花多少钱", cds_sub: "[[cds|信用违约互换（CDS）]]是防范公司不还债的保险。下列数字是为 1 万美元债务投保一年的价格，据媒体报道（100 个[[bp|基点]] = 1% = 100 美元）。价格高或者上升，说明贷款方认为风险更大。按涨幅从大到小。",
      bp: "{v} 个基点", cds_per: "每年 {v}", cds_up: "自 {d} 起上升 {c}", cds_down: "自 {d} 起下降 {c}", cds_flat: "自 {d} 起未变", cds_one: "仅一次报价（{d}）", cds_spark: "{a} 至 {b} 的 {n} 次媒体报价",
      cds_take: "{m} 的价格涨幅最大（上升 {c}，至每 1 万美元每年 {v}）；{t} 的价格最高（{tv}）。", cds_take_top: "{t} 的价格最高：每 1 万美元债务每年 {tv}。",
      cds_watch: "每个报价的日期。这些是新闻报道中刊出的水平，并非实时价格。",
      loops_h: "绕圈流动的资金", loops_sub: "[[loop|循环交易]]指 A 付款给 B，同时 B 又付款给 A 或投资 A。同一笔钱可能既算作一家公司的收入，又算作另一家的投资，增长因此可能显得比实际更大。循环的强度取决于金额最小的一段。",
      loop_2: "双向循环", loop_3: "三方循环", loop_n: "{n} 方循环", loop_min: "最小一段 {v}", loop_map: "在关系图中显示",
      loops_all: "显示最大的 {n} 个循环", loops_less: "只显示前 {n} 个",
      loops_take: "关系图上共有 {n} 个循环。最大的一个是 {c}，其中最大一段为 {x}，但能走完整个循环的只有 {v}。", loops_take_0: "关系图上共有 {n} 个循环，最大的一个是 {c}。", loops_go: "关系图上的全部循环",
      notes_h: "合计的统计口径",
      disc: "仅作描述，不构成投资建议。Descriptive only, not investment advice.",
      licence: "数据 CC BY 4.0 · 代码 MIT。引用格式", built: "数据于 {t} 依据关系图的 graph.json 与变动记录生成。",
      nodata_h: "暂无看板数据", nodata_p: "数据来自 data/v1/dashboard.json，每次发布时与关系图一同重建。请稍后再试，或打开关系图。",
      nodata_local: "在本地运行代码库？请先运行 python -m monitor dashboard，它会写出本页读取的 _dashboard/dashboard.json。",
      retry: "重试",
      d_what: { order: "订单：{a} 同意向 {b} 付款，购买芯片、算力等商品或服务。", investment: "投资：{a} 向 {b} 出资，通常换取该公司的股权。",
        debt: "债务：{a} 把钱借给 {b}，{b} 须还本付息。", lease: "租赁：{a} 向 {b} 支付租金，租用数据中心场地或设备。",
        vendor_financing: "供应商融资：{a} 借钱给自己的客户 {b}，让客户有钱采购。", guarantee: "担保：{a} 承诺，如果欠款的一方付不出钱，就由它付给 {b}。" },
      gl: { counted: ["计入金额（已承诺金额）", "公司在法律上有义务支付或已经支付的钱。合计只包含这一部分。"],
        headline: ["已公布但不具约束力", "新闻稿中的数字，例如“最高 1000 亿美元”或某项计划。目前没有人有义务支付，因此不计入合计。"],
        broad: ["广义口径", "合计加上担保和已公布但不具约束力的数字。它反映的是意向，不是欠款。"],
        guarantee: ["担保", "承诺在他人无力付款时代为支付。只有发生这种情况才需要付款（属于“或有”金额），因此从不计入合计。"],
        confirmed: ["公司已确认", "载于公司向监管机构提交的文件或官方公告。"],
        reported: ["媒体报道", "由主要媒体援引具名消息来源报道，但未获公司确认。"],
        replaced: ["已被取代", "一笔更新的交易（如再融资或扩容）取代了这一笔。只计入新的那一笔，同一笔钱不会算两次。"],
        loop: ["循环交易", "资金绕一圈：A 付款给 B，B 又付款给 A 或投资 A。同一笔钱可能既算作一方的收入，又算作另一方的投资。"],
        cds: ["信用违约互换（CDS）", "贷款方为防范公司不还债而购买的保险。价格按年报价；价格越高，说明贷款方认为风险越大。"],
        bp: ["基点", "万分之一，即 0.01%。CDS 价格为 100 个基点，意味着每年支付 1%：每为 1 万美元债务投保，一年需付 100 美元。"],
        spv: ["特殊目的实体（SPV）", "为某一个项目单独设立的公司，例如用来持有芯片或数据中心并以其作抵押借款。它的债务不计入实际使用设备的公司的账目。"],
        vf: ["供应商融资", "供应商把钱借给客户，让客户购买供应商自己的产品。"] },
      close: "关闭", d_amount: "[[counted|计入金额]]", d_stated: "金额说明（英文原文）", d_status: "状态", d_conf: "可信度", d_ann: "公布日期", d_added: "收录日期", d_src: "来源", d_id: "交易编号",
      d_headline: "公布规模 {v}：[[headline|不具约束力]]，因此不计入合计。", d_cont: "[[guarantee|担保]]金额最高 {v}：只有对方付不出钱时才需要支付，因此不计入合计。",
      d_map: "在关系图中查看（含全部来源）→", d_party: "在关系图中查看{c}",
      roles: { order: ["买方（付款）", "卖方（收款）"], investment: ["投资方（出资）", "被投资方（收款）"], debt: ["贷款方（出资）", "借款方（收款）"],
        lease: ["承租方（付租金）", "出租方（收款）"], vendor_financing: ["融资提供方", "受益方（收款）"], guarantee: ["担保方", "被担保方"] },
      tags: { "new": "新增", top: "前 20 位", changed: "有变动", circular: "循环交易", big: "100 亿美元以上", recent: "近期 10 亿美元以上" },
      kinds_plain: { order: "订单", investment: "投资", debt: "债券与贷款", lease: "租赁", vendor_financing: "供应商融资", guarantee: "担保" },
      kind: { order: "订单", investment: "投资", debt: "债务", lease: "租赁", vendor_financing: "供应商融资", guarantee: "担保" },
      status: { announced: "已公布", signed: "已签署", in_progress: "进行中", completed: "已完成", cancelled: "已取消", reported: "仅有报道" },
      conf: { confirmed: "公司已确认（文件或公告）", reported: "媒体报道", unverified: "未核实" },
      group: { hyperscaler: "云巨头", model_lab: "大模型公司", chip: "芯片", neocloud: "新兴算力云", datacenter: "数据中心", energy: "能源", financier: "金融机构", spv: "项目公司（SPV 与合资公司）", other: "其他" }
    }
  };

  /* ---------------------------------------------------------------- state */
  function initialLang() {
    /* ?lang=zh (the links of the Chinese pages and of search results) wins and is remembered */
    var ql = /[?&]lang=(en|zh)(?:&|$)/.exec(location.search);
    if (ql) { store.set(LS_LANG, ql[1]); return ql[1]; }
    var s = store.get(LS_LANG);
    if (s === "en" || s === "zh") return s;
    var nl = "en";
    try { nl = (navigator.languages && navigator.languages[0]) || navigator.language || "en"; } catch (e) { /* ignore */ }
    return /^zh/i.test(nl) ? "zh" : "en";
  }
  var D = null, ROOT = null, HOST = "page", OPTS = {};
  var state = { lang: "en", status: "loading", kind: "all", q: "", company: null, sort: { key: "amount", dir: -1 }, all: false,
    tl: store.get(LS_TL) === "total" ? "total" : "kind", newMore: false, chgMore: false, coMore: false, loopsAll: false, cdsMore: false, debtMore: false, drawer: null, lastFocus: null };

  function T(key, vars) {
    var s = STR[state.lang][key];
    if (s == null) s = STR.en[key];
    if (s == null) return key;
    if (vars && typeof s === "string") s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
    if (vars && String(vars.n) === "1" && state.lang === "en") s = s.replace(/\bdeals\b/, "deal");
    /* Chinese: a space only between Chinese and Latin text or digits, so a filled-in Chinese name loses the template's space */
    if (vars && state.lang === "zh" && typeof s === "string") s = s.replace(/([\u3000-\u303f\u3400-\u9fff\uff00-\uffef“”]) +(?=[\u3000-\u303f\u3400-\u9fff\uff00-\uffef“”])/g, "$1");
    return s;
  }
  function colon() { return state.lang === "zh" ? "：" : ": "; }
  function L(map, key) { var m = STR[state.lang][map] || {}; return m[key] || STR.en[map][key] || (key ? String(key).replace(/_/g, " ") : "—"); }
  function isMap() { return HOST === "map"; }

  /* ---------------------------------------------------------------- helpers */
  /* every element id is prefixed with "dash-": the map page has its own ids (timeline, changes, …) */
  function $(id) { return document.getElementById("dash-" + id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { var c = arguments[i]; if (c != null) parent.appendChild(typeof c === "string" ? document.createTextNode(c) : c); } return parent; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  var SVGNS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs) { var n = document.createElementNS(SVGNS, tag); for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]); return n; }
  function isNum(n) { return typeof n === "number" && isFinite(n); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function safeUrl(u) { return typeof u === "string" && /^https?:\/\//i.test(u) ? u : null; }
  function trimNum(x, d) { var s = x.toFixed(d); if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, ""); return s; }
  /* links into the map: #n-<entity>, #e-<edge>, #l-<a|b(|c)> (site/app.js readHash) */
  function mapHref(type, id) { return MAP_URL + "#" + type + "-" + encodeURIComponent(id); }
  function loopKey(l) { return arr(l.entities).join("|"); }
  /* keyboard activation of a button reports detail 0: the map then moves focus into its panel */
  function viaKeyboard(ev) { return !!ev && (ev.detail === 0 || ev.type === "keydown"); }

  /* USD -> ["$1.24", "T"] or ["1.24", "万亿美元"]; same rounding as site/i18n.js usdCore and monitor/zh.py fmt_amount_zh */
  function usdParts(n) {
    if (!isNum(n)) return null;
    var a = Math.abs(n);
    if (state.lang === "zh") {
      if (a >= 1e12) return [trimNum(n / 1e12, a >= 1e13 ? 1 : 2), " 万亿美元"];
      if (a >= 1e8) { var yi = n / 1e8; return [Math.abs(yi) >= 100 ? String(Math.round(yi)) : trimNum(yi, 1), " 亿美元"]; }
      if (a >= 1e4) return [trimNum(n / 1e4, 0), " 万美元"];
      return [String(Math.round(n)), " 美元"];
    }
    if (a >= 1e12) return ["$" + trimNum(n / 1e12, a >= 1e13 ? 1 : 2), "T"];
    if (a >= 1e9) return ["$" + trimNum(n / 1e9, a >= 1e11 ? 0 : 1), "B"];
    if (a >= 1e6) return ["$" + trimNum(n / 1e6, 0), "M"];
    if (a === 0) return ["$0", ""];
    return ["$" + Math.round(n).toLocaleString("en-US"), ""];
  }
  function usd(n) { var p = usdParts(n); return p ? p[0] + p[1] : "—"; }
  /* two amounts that round to the same figure: three more digits */
  function usdFine(n) {
    if (!isNum(n) || Math.abs(n) < 1e8) return usd(n);
    if (state.lang === "zh") return Math.abs(n) >= 1e12 ? trimNum(n / 1e12, 4) + " 万亿美元" : trimNum(n / 1e8, 2) + " 亿美元";
    return Math.abs(n) >= 1e12 ? "$" + trimNum(n / 1e12, 4) + "T" : "$" + trimNum(n / 1e9, 3) + "B";
  }
  function usdOr(n) { return isNum(n) ? usd(n) : T("undisclosed"); }
  function bigNum(n) {
    var w = el("span"), p = usdParts(n);
    if (!p) { w.textContent = "—"; return w; }
    add(w, p[0], el("span", "unit", p[1].trim()));
    return w;
  }
  function fmtInt(n) { return isNum(n) ? Math.round(n).toLocaleString("en-US") : "—"; }
  function parseDay(s) { var m = typeof s === "string" && s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/); return m ? { y: +m[1], m: +m[2], d: m[3] ? +m[3] : null } : null; }
  function fmtDate(s) {
    var p = parseDay(s); if (!p) return "—";
    if (state.lang === "zh") return p.y + " 年 " + p.m + " 月" + (p.d ? " " + p.d + " 日" : "");
    return (p.d ? p.d + " " : "") + STR.en.mon[p.m - 1] + " " + p.y;
  }
  function fmtMonth(s, short) {
    var p = parseDay(s); if (!p) return "—";
    if (state.lang === "zh") return (short ? String(p.y).slice(2) : p.y) + " 年 " + p.m + " 月";
    return STR.en.mon[p.m - 1] + (short ? " ’" + String(p.y).slice(2) : " " + p.y);
  }
  function parseTs(s) { if (typeof s !== "string") return null; var d = new Date(s); return isNaN(d.getTime()) ? null : d; }
  function fmtTs(s) {
    var d = parseTs(s); if (!d) return "—";
    var hh = ("0" + d.getUTCHours()).slice(-2) + ":" + ("0" + d.getUTCMinutes()).slice(-2);
    var day = d.getUTCFullYear() + "-" + ("0" + (d.getUTCMonth() + 1)).slice(-2) + "-" + ("0" + d.getUTCDate()).slice(-2);
    return state.lang === "zh" ? fmtDate(day) + " " + hh + "（UTC）" : fmtDate(day) + ", " + hh + " UTC";
  }
  function ago(s) {
    var d = parseTs(s); if (!d) return "";
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return T("ago_now");
    if (mins < 60) return T("ago_min", { n: mins });
    var h = Math.round(mins / 60);
    if (h < 48) return T("ago_h", { n: h });
    return T("ago_d", { n: Math.round(h / 24) });
  }
  function ent(id) { return (D && D.entities && D.entities[id]) || null; }
  function name(id) { var e = ent(id); if (!e) return id ? String(id) : "—"; return (state.lang === "zh" ? e.name_zh || e.name : e.name || e.name_zh) || String(id); }
  function title(o) { if (!o) return "—"; return (state.lang === "zh" ? o.title_zh || o.title_en : o.title_en || o.title_zh) || o.id || "—"; }
  function kdot(kind) {
    var d = el("span", "kdot" + (kind === "guarantee" ? " kdot--guarantee" : ""));
    var c = "var(--k-" + (CLASS[kind] || "other") + ")";
    if (kind === "guarantee") d.style.borderColor = c; else d.style.background = c;
    d.setAttribute("aria-hidden", "true");
    return d;
  }
  function dealAmount(d) {
    if (!d) return null;
    if (d.kind === "guarantee") return isNum(d.contingent_usd) && d.contingent_usd ? d.contingent_usd : (isNum(d.amount_usd) ? d.amount_usd : null);
    return isNum(d.counted_usd) && d.counted_usd ? d.counted_usd : (isNum(d.amount_usd) ? d.amount_usd : null);
  }
  function section(id, h, sub) {
    var c = el("section", "card"); c.id = "dash-" + id; c.setAttribute("aria-labelledby", c.id + "-h");
    var head = el("div", "card__head"), box = el("div");
    var h2 = el("h2", null, h); h2.id = c.id + "-h";
    add(box, h2, sub ? rich(el("p", "card__sub"), sub) : null);
    add(head, box); add(c, head);
    return c;
  }
  function narrow() { return ((ROOT && ROOT.clientWidth) || window.innerWidth) < 760; }
  /* shares arrive as fractions (0.7738): formatting only */
  function pct(x) { if (!isNum(x)) return "—"; var v = x * 100; return v > 0 && v < 10 ? trimNum(v, v < 1 ? 1 : 0) : String(Math.round(v)); }
  function usdPlain(n) { return isNum(n) ? T("usd_plain", { v: fmtInt(n) }) : "—"; }
  function signedUsd(n) { return isNum(n) && n ? (n > 0 ? "+" : "−") + usd(Math.abs(n)) : ""; }
  function halfName(h) { var m = /^(\d{4})-H([12])$/.exec(h || ""); return m ? T("half_" + m[2], { y: m[1] }) : String(h || "—"); }
  function quarterName(q) { var m = /^(\d{4})-Q([1-4])$/.exec(q || ""); return m ? T("quarter", { y: m[1], q: m[2] }) : String(q || "—"); }
  function companyHref(id) { return (state.lang === "zh" ? "zh/" : "") + "company/" + encodeURIComponent(id) + ".html"; }
  function go(text, href) { var a = el("a", "dgo", text + " →"); a.href = href; return a; }
  /* a link to a section of this page: the address is written from location.pathname (zh/dashboard.html has <base href="../">) */
  function jump(id, text) {
    var a = el("a", "dgo", text + " ↓"); a.href = location.pathname + location.search + "#dash-" + id;
    a.addEventListener("click", function (ev) {
      var t = $(id); if (!t) return;
      ev.preventDefault(); t.scrollIntoView({ block: "start" });
      var h = t.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    });
    return a;
  }

  /* ---------------------------------------------------------------- plain-words explainers
     A string may mark a finance term as [[key|words shown]]: the words become a button that opens the term's
     one-sentence explanation (STR.gl) next to it, by tap, click, Enter or Space; Escape or a tap elsewhere closes it. */
  var gloss = { btn: null };
  function glossEntry(key) { var g = STR[state.lang].gl || {}; return g[key] || STR.en.gl[key] || null; }
  function rich(parent, text) {
    var re = /\[\[(\w+)\|([^\]]+)\]\]/g, last = 0, m;
    text = String(text == null ? "" : text);
    while ((m = re.exec(text))) {
      if (m.index > last) add(parent, text.slice(last, m.index));
      add(parent, glossEntry(m[1]) ? termBtn(m[1], m[2]) : m[2]);
      last = m.index + m[0].length;
    }
    if (last < text.length) add(parent, text.slice(last));
    return parent;
  }
  function termBtn(key, label) {
    var b = el("button", "dterm", label); b.type = "button";
    b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-controls", "dash-gloss"); b.title = T("gloss_what", { t: label });
    b.addEventListener("click", function (ev) { ev.stopPropagation(); if (gloss.btn === b) closeGloss(true); else openGloss(key, b); });
    return b;
  }
  function placeGloss() {
    var box = $("gloss"), b = gloss.btn; if (!box || !b) return;
    var r = b.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var w = Math.min(340, vw - 24); box.style.width = w + "px";
    var left = Math.max(12, Math.min(r.left, vw - w - 12)), h = box.offsetHeight;
    var top = r.bottom + 6; if (top + h > vh - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    box.style.left = left + "px"; box.style.top = top + "px";
  }
  function openGloss(key, b) {
    var g = glossEntry(key), box = $("gloss"); if (!g || !box) return;
    closeGloss(false);
    clear(box); add(box, el("strong", null, g[0]), el("span", null, g[1]));
    gloss.btn = b; b.setAttribute("aria-expanded", "true");
    box.hidden = false; placeGloss();
  }
  function closeGloss(refocus) {
    var box = $("gloss"), b = gloss.btn;
    if (box) box.hidden = true;
    gloss.btn = null;
    if (b) { b.setAttribute("aria-expanded", "false"); if (refocus && document.body.contains(b)) b.focus(); }
  }
  function buildGloss() {
    var box = el("div", "dgloss"); box.id = "dash-gloss"; box.hidden = true; box.setAttribute("role", "note"); box.setAttribute("aria-live", "polite");
    add(ROOT, box);
    document.addEventListener("click", function (ev) { if (gloss.btn && !box.contains(ev.target)) closeGloss(false); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && gloss.btn) { ev.stopPropagation(); closeGloss(true); } }, true);
    window.addEventListener("scroll", function () { if (gloss.btn) placeGloss(); }, true);
    window.addEventListener("resize", function () { if (gloss.btn) closeGloss(false); });
  }
  /* the sentence a panel ends with, and where it helps what to keep an eye on (with a link to it) */
  function takeaway(card, text, watch, link) {
    if (!text && !watch && !link) return;
    var box = el("div", "dtake");
    if (text) add(box, rich(add(el("p"), el("b", null, T("take") + colon())), text));
    if (watch) { var w = rich(add(el("p", "dtake__w"), el("b", null, T("watch") + colon())), watch); if (link) add(w, " ", link); add(box, w); }
    else if (link) add(box, add(el("p", "dtake__w"), link));
    add(card, box);
  }

  var DEALS = [], BYID = {};
  function prep() {
    DEALS = arr(D && D.deals).filter(function (d) { return d && typeof d === "object" && d.id; });
    BYID = {};
    DEALS.forEach(function (d) { BYID[d.id] = d; });
  }
  function valid(d) { return !!d && typeof d === "object" && Array.isArray(d.deals); }

  /* a deal, company or loop was picked: the page opens its drawer, the map its own panel */
  function openDeal(id, from, ev) {
    if (!BYID[id]) return;
    if (isMap()) { if (OPTS.onDeal) OPTS.onDeal(id, viaKeyboard(ev)); return; }
    openDrawer(id, from);
  }

  /* ---------------------------------------------------------------- data */
  function fetchData(paths) {
    var list = (paths || DATA_PATHS).slice(), i = 0;
    function next() {
      if (i >= list.length) return Promise.reject(new Error("no dashboard data"));
      var url = list[i++];
      return fetch(url + (url.indexOf("?") >= 0 ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error(url + " " + r.status);
        return r.json();
      }).then(function (j) {
        if (!valid(j)) throw new Error(url + " is not dashboard data");
        return j;
      }).then(null, next);
    }
    return next();
  }

  /* ---------------------------------------------------------------- header (page) */
  function buildPage() {
    var head = el("header", "mast"), inner = el("div", "wrap mast__in"), id = el("div", "mast__id"), tools = el("div", "mast__tools");
    var eb = el("p", "eyebrow"); eb.id = "dash-eyebrow";
    var h1 = el("h1"), ht = el("span"), ha = el("span", "alt"); ht.id = "dash-h-title"; ha.id = "dash-h-alt";
    var sub = el("p", "sub"); sub.id = "dash-h-sub";
    add(id, eb, add(h1, ht, ha), sub);
    var asof = el("div", "asof"); asof.id = "dash-asof";
    var g = el("div", "dseg"); g.id = "dash-lang-group"; g.setAttribute("role", "group");
    [["en", "EN", "en"], ["zh", "中文", "zh-CN"]].forEach(function (l) {
      var b = el("button", null, l[1]); b.type = "button"; b.id = "dash-lang-" + l[0]; b.lang = l[2];
      b.addEventListener("click", function () { setLangFromPage(l[0]); });
      add(g, b);
    });
    /* the site's three pages as tabs (nav.css), the same row as on the map and the investor guide */
    var nav = el("nav", "sitenav"); nav.id = "dash-nav";
    [["map", MAP_URL], ["dash", PAGE_URL], ["inv", "investors.html"]].forEach(function (p) {
      var a = el("a", "sitenav__tab"); a.id = "dash-nav-" + p[0]; a.href = p[1];
      if (p[0] === "dash") a.setAttribute("aria-current", "page");
      add(nav, a);
    });
    add(tools, asof, g);
    add(head, add(el("div", "wrap"), nav), add(inner, id, tools));
    var main = el("main", "wrap dash__main"); main.id = "dash-main";
    var foot = el("footer", "wrap foot"); foot.id = "dash-foot";
    var scrim = el("div", "scrim"); scrim.id = "dash-scrim"; scrim.hidden = true;
    scrim.addEventListener("click", closeDrawer);
    var dr = el("aside", "drawer"); dr.id = "dash-drawer"; dr.hidden = true;
    dr.setAttribute("role", "dialog"); dr.setAttribute("aria-modal", "true"); dr.setAttribute("aria-labelledby", "dash-d-title");
    add(ROOT, head, main, foot, scrim, dr);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.drawer) closeDrawer();
      if (e.key === "Tab" && state.drawer) {
        var f = $("drawer").querySelectorAll("a[href], button");
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    var rt = null, lastW = 0;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { var b = $("tl-chart"); if (b && b.clientWidth !== lastW) { lastW = b.clientWidth; drawTimeline(); } }, 120);
    });
  }
  function renderHeader() {
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
    document.title = T("title") + " · " + T("alt");
    $("eyebrow").textContent = T("eyebrow");
    $("h-title").textContent = T("title");
    var alt = $("h-alt"); alt.textContent = T("alt"); alt.lang = state.lang === "zh" ? "en" : "zh-CN";
    $("h-sub").textContent = T("sub");
    var a = clear($("asof"));
    if (D && D.generated_at) {
      var age = parseTs(D.generated_at), stale = age && (Date.now() - age.getTime()) > 26 * 3600e3;  /* the map's STALE_MS: stale after a day with no refresh */
      add(a, el("span", "adot" + (stale ? " stale" : "")), el("span", null, T("asof", { t: fmtTs(D.generated_at) }) + " · " + ago(D.generated_at)));
    }
    $("lang-group").setAttribute("aria-label", T("lang"));
    $("lang-en").setAttribute("aria-pressed", state.lang === "en" ? "true" : "false");
    $("lang-zh").setAttribute("aria-pressed", state.lang === "zh" ? "true" : "false");
    $("nav").setAttribute("aria-label", T("nav"));
    ["map", "dash", "inv"].forEach(function (k) { $("nav-" + k).textContent = T("nav_" + k); });
  }

  /* ---------------------------------------------------------------- header (map tab) */
  function buildEmbed() {
    var intro = el("div", "intro"); intro.id = "dash-intro";
    var main = el("div", "dash__main"); main.id = "dash-main";
    var foot = el("div", "foot foot--embed"); foot.id = "dash-foot";
    add(ROOT, intro, main, foot);
  }
  function renderIntro() {
    var box = clear($("intro"));
    if (!D) return;
    add(box, el("p", null, T("intro", { t: fmtTs(D.generated_at) })));
    var a = el("a", null, T("open_page")); a.href = PAGE_URL; a.target = "_blank"; a.rel = "noopener";
    add(box, a);
  }

  /* ---------------------------------------------------------------- what matters now
     Three to five sentences from D.insights (monitor/dashboard.py computes every fact), each with a place to look. */
  function renderBrief(main) {
    var ins = D.insights; if (!ins || typeof ins !== "object") return;
    var items = [], page = !isMap();
    var pay = ins.payers;
    if (pay && arr(pay.top).length === 2 && isNum(pay.share)) {
      items.push([T("b_pay", { a: name(pay.top[0].id), b: name(pay.top[1].id), p: pct(pay.share), v: usd(pay.usd), t: usd(pay.base_usd) }),
        page ? go(T("b_pay_go", { a: name(pay.top[0].id) }), "investors.html#whatif") : null]);
    }
    var of = ins.orders_firm || {}, h1 = of.latest, h0 = of.previous;
    if (h1 && isNum(h1.firm_share)) {
      var hv = { h: halfName(h1.half), p: pct(h1.firm_share), v: usd(h1.firm_usd), u: usd(h1.announced_usd) };
      if (h0 && isNum(h0.firm_share)) { hv.h0 = halfName(h0.half); hv.p0 = pct(h0.firm_share); }
      items.push([T(hv.h0 ? (h1.firm_share < h0.firm_share ? "b_firm_down" : "b_firm_up") : "b_firm_one", hv), page ? go(T("b_firm_go"), MAP_URL + "?view=table") : null]);
    }
    var mix = ins.mix || {}, q1 = mix.latest, q0 = mix.compare;
    if (q1 && isNum(q1.order_share) && isNum(q1.financing_share)) {
      var qv = { q: quarterName(q1.quarter), sofar: mix.partial ? T("b_sofar") : "", f: pct(q1.financing_share), o: pct(q1.order_share) };
      if (q0 && isNum(q0.order_share)) { qv.q0 = quarterName(q0.quarter); qv.o0 = pct(q0.order_share); }
      items.push([T(qv.q0 ? (q1.financing_share > q1.order_share ? "b_mix_fin" : "b_mix_ord") : "b_mix_one", qv), page ? jump("timeline", T("b_mix_go")) : null]);
    }
    var mv = ins.largest_move;
    if (mv && mv.id && isNum(mv.impact_usd) && mv.impact_usd) {
      var mk = mv.type === "new" ? "b_move_new" : mv.type === "cancelled" ? "b_move_cancelled" : mv.impact_usd > 0 ? "b_move_up" : "b_move_down", act = null;
      if (BYID[mv.id]) { act = el("button", "dgo", T("b_move_go") + " →"); act.type = "button"; act.addEventListener("click", function (ev) { openDeal(mv.id, act, ev); }); }
      items.push([T(mk, { t: title(mv), v: usd(Math.abs(mv.impact_usd)) }), act]);
    }
    var ct = (ins.cds || {}).top;
    if (ct && ct.id && isNum(ct.per_10k_usd)) {
      var cv = { c: name(ct.id), v: usdPlain(ct.per_10k_usd), d: fmtDate(ct.as_of) }, ck = "b_cds_one";
      if (isNum(ct.change_bp) && ct.change_bp) { ck = ct.change_bp > 0 ? "b_cds_up" : "b_cds_down"; cv.v0 = usdPlain(ct.first_bp); cv.d0 = fmtDate(ct.first_as_of); }
      items.push([T(ck, cv), page ? go(T("b_cds_go", { c: name(ct.id) }), companyHref(ct.id)) : null]);
    }
    if (!items.length) return;
    var c = section("brief", T("b_h"), T("b_sub")), ol = el("ol", "dbrief");
    c.className += " card--brief";
    items.forEach(function (it) {
      var li = el("li"), p = rich(el("p"), it[0]);
      add(li, p, it[1] ? add(el("p", "dbrief__go"), it[1]) : null); add(ol, li);
    });
    add(c, ol, el("p", "dbrief__note", T("b_note")));
    add(main, c);
  }

  /* ---------------------------------------------------------------- KPIs */
  function kpiTile(label, value, note) {
    var t = el("div", "kpi"), tv = el("div", "kpi__value"); add(tv, bigNum(value));
    add(t, el("div", "kpi__label", label), tv, note ? el("div", "kpi__note", note) : null);
    return t;
  }
  function renderKpis(main) {
    var k = (D && D.kpis) || {};
    if (isMap()) {
      /* the map's tiles above already show the totals, the split and the guarantees: only what is new here */
      var r3 = el("section", "kpis kpis--3"); r3.setAttribute("aria-label", T("k_new7"));
      add(r3, kpiTile(T("k_new7"), (k.new_7d || {}).usd, T("k_new_note", { n: fmtInt((k.new_7d || {}).count) })),
        kpiTile(T("k_new30"), (k.new_30d || {}).usd, T("k_new_note", { n: fmtInt((k.new_30d || {}).count) })),
        kpiTile(T("k_ann30"), (k.announced_30d || {}).usd, T("k_deals_n", { n: fmtInt((k.announced_30d || {}).count) })));
      return add(main, r3);
    }
    var row = el("section", "kpis"); row.setAttribute("aria-label", T("k_total"));
    var hero = el("div", "kpi kpi--hero"), ins = D.insights || {};
    var v = el("div", "kpi__value"); add(v, bigNum(k.total_usd));
    add(hero, el("div", "kpi__label", T("k_total")), v);
    if (isNum(k.broad_usd)) add(hero, rich(el("p", "kpi__explain"), T("k_explain", { h: usd(k.headline_usd), g: usd(k.contingent_usd), b: usd(k.broad_usd) })));
    var c = isNum(k.confirmed_usd) ? k.confirmed_usd : 0, r = isNum(k.reported_usd) ? k.reported_usd : 0, s = c + r;
    if (s > 0) {
      var split = el("div", "split"); split.setAttribute("role", "img");
      var pc = Math.round(c / s * 100);
      split.setAttribute("aria-label", T("k_conf") + " " + usd(c) + " (" + pc + "%), " + T("k_rep") + " " + usd(r) + " (" + (100 - pc) + "%)");
      var sa = el("span", "a"), sb = el("span", "b"); sa.style.flex = String(c); sb.style.flex = String(r);
      add(split, sa, sb);
      var lg = el("div", "dlegend");
      var i1 = el("i"); i1.style.background = "var(--ink)"; var i2 = el("i"); i2.style.background = "var(--line-strong)";
      add(lg, add(el("span"), i1, T("k_conf") + " " + usd(c) + " · " + pc + "%"), add(el("span"), i2, T("k_rep") + " " + usd(r) + " · " + (100 - pc) + "%"));
      add(hero, split, lg);
    }
    if (isNum(ins.confirmed_share)) takeaway(hero, T("k_take", { p: pct(ins.confirmed_share) }));
    var rule = ins.rule;
    if (rule && rule.restated && rule.cut_usd) {
      var why = el("details", "kpi__rule");
      add(hero, add(why, el("summary", null, T("k_rule_q")), el("p", null, T("k_rule", { d: fmtDate(rule.date), n: fmtInt(rule.restated), v: usd(rule.cut_usd) }))));
    }
    add(row, hero);

    var cont = el("div", "kpi kpi--cont"), cv = el("div", "kpi__value"); add(cv, bigNum(k.contingent_usd));
    add(cont, add(el("div", "kpi__label"), termBtn("guarantee", T("k_cont"))), cv, el("span", "tagline", T("k_cont_tag")), el("div", "kpi__note", T("k_cont_note")));
    add(row, cont);
    add(row, kpiTile(T("k_new7"), (k.new_7d || {}).usd, T("k_deals_n", { n: fmtInt((k.new_7d || {}).count) })),
      /* the map's "last 30 days" card counts by announcement date; say both here so the two pages agree */
      kpiTile(T("k_new30"), (k.new_30d || {}).usd, isNum((k.announced_30d || {}).usd)
        ? T("k_new30_note", { n: fmtInt((k.new_30d || {}).count), m: fmtInt(k.announced_30d.count), v: usd(k.announced_30d.usd) })
        : T("k_deals_n", { n: fmtInt((k.new_30d || {}).count) })));
    var dt = el("div", "kpi"), dv = el("div", "kpi__value", fmtInt(k.deals));
    add(dt, el("div", "kpi__label", T("k_deals")), dv, el("div", "kpi__note", T("k_deals_note", { a: fmtInt(k.deals_with_amount), c: fmtInt(k.companies) })));
    add(row, dt);
    add(main, row);
  }

  /* ---------------------------------------------------------------- what's new + changes */
  function feedItem(d, amountText, metaNodes) {
    var li = el("li"), b = el("button", "dfeed__btn"); b.type = "button";
    add(b, kdot(d ? d.kind : null), el("span", "dfeed__title", title(d)), el("span", "dfeed__amt dnum", amountText));
    var meta = el("span", "dfeed__meta"); metaNodes.forEach(function (m) { add(meta, m); });
    add(b, meta);
    if (d && BYID[d.id]) b.addEventListener("click", function (ev) { openDeal(d.id, b, ev); });
    else b.disabled = true;
    return add(li, b);
  }
  function renderNew(parent) {
    var c = section("new", T("new_h"), T("new_sub"));
    var ids = arr(D.new_ids).filter(function (id) { return BYID[id]; });
    if (!ids.length) { add(c, el("p", "dempty", T("new_empty"))); return add(parent, c); }
    var page = narrow() ? 4 : 6, lim = state.newMore ? ids.length : page, ul = el("ul", "dfeed");
    ids.slice(0, lim).forEach(function (id) {
      var d = BYID[id], amt = dealAmount(d);
      add(ul, feedItem(d, isNum(amt) ? usd(amt) : T("undisclosed"), [name(d.from) + " → " + name(d.to) + " · " + L("kind", d.kind) + (d.added ? " · " + T("added", { d: fmtDate(d.added) }) : "")]));
    });
    add(c, ul);
    if (ids.length > page) {
      var m = el("button", "more", state.newMore ? T("less") : T("more", { n: ids.length - page })); m.type = "button";
      m.addEventListener("click", function () { state.newMore = !state.newMore; render(); });
      add(c, m);
    }
    var nw = (D.insights || {}).new;
    if (nw && nw.count) takeaway(c, nw.usd && nw.top_kind ? T("new_take", { n: fmtInt(nw.count), v: usd(nw.usd), k: L("kinds_plain", nw.top_kind) }) : T("new_take_0", { n: fmtInt(nw.count) }));
    add(parent, c);
  }
  function fieldVal(f, v) {
    if (v == null || v === "") return f === "amount_usd" ? T("undisclosed") : "—";
    if (f === "amount_usd") return usdOr(v);
    if (f === "status") return L("status", v);
    if (f === "confidence") return L("conf", v);
    if (f === "kind") return L("kind", v);
    if (f === "from" || f === "to") return name(v);
    return String(v);
  }
  /* what happened to a deal, in words (D.moves: monitor/dashboard.py names the type and the money it moves) */
  function moveText(m) {
    var f = m.fields || {}, st = f.status || {}, am = f.amount_usd || {};
    function ab(field, o) { return { a: fieldVal(field, o.from), b: fieldVal(field, o.to) }; }
    switch (m.type) {
      case "cancelled": return isNum(m.impact_usd) && m.impact_usd ? T("m_cancelled", { v: usd(Math.abs(m.impact_usd)) }) : T("m_cancelled_0");
      case "removed": return T("m_removed");
      case "replaced": return T("m_replaced");
      case "amount":
        var v = ab("amount_usd", am);
        if (v.a === v.b && isNum(am.from) && isNum(am.to)) v = { a: usdFine(am.from), b: usdFine(am.to) };   /* $4.3B → $4.347B */
        return T(am.from == null ? "m_counted" : am.to == null ? "m_uncounted" : "m_amount", v);
      case "firm": return T("m_firm", ab("status", st));
      case "party": return T("m_party", f.from ? ab("from", f.from) : ab("to", f.to || {}));
      case "kind": return T("m_kind", ab("kind", f.kind || {}));
      case "confidence": return T("m_confidence", ab("confidence", f.confidence || {}));
      case "headline": return T("m_headline", ab("amount_usd", f.headline_usd || {}));
      default: return T("m_status", ab("status", st));
    }
  }
  function renderChanges(parent) {
    var c = section("changes", T("chg_h"), T("chg_sub")), mv = D.moves && typeof D.moves === "object" ? D.moves : {};
    var list = arr(mv.items).filter(function (x) { return x && x.id && x.type; }), rt = mv.routine || {}, quiet = arr(rt.items);
    if (!list.length && !rt.count) { add(c, el("p", "dempty", T("chg_empty"))); return add(parent, c); }
    if (!list.length) add(c, el("p", "dempty", T("chg_none")));
    else {
      var page = narrow() ? 4 : 6, lim = state.chgMore ? list.length : page, ul = el("ul", "dfeed");
      list.slice(0, lim).forEach(function (x) {
        var d = BYID[x.id];
        var li = feedItem(d || { id: x.id, title_en: x.title_en, title_zh: x.title_zh, kind: x.kind }, signedUsd(x.impact_usd),
          [rich(el("span", "diff"), moveText(x)), el("span", "small", fmtDate(x.date))]);
        li.querySelector(".dfeed__title").textContent = title(x.title_en || x.title_zh ? x : d);
        add(ul, li);
      });
      add(c, ul);
      if (list.length > page) {
        var m = el("button", "more", state.chgMore ? T("less") : T("more", { n: list.length - page })); m.type = "button";
        m.addEventListener("click", function () { state.chgMore = !state.chgMore; render(); });
        add(c, m);
      }
    }
    if (rt.count) {
      /* the settlements, one line: open it for the list */
      var det = el("details", "dfold"), ql = el("ul", "dfold__list");
      add(det, el("summary", null, rt.settled ? T("m_routine", { n: fmtInt(rt.settled), b: fmtInt(rt.bond_sales) }) : T("m_routine_0", { n: fmtInt(rt.count) })));
      quiet.forEach(function (x) {
        var li = el("li"), b = el("button", "dfold__btn", title(BYID[x.id] || x)); b.type = "button";
        if (BYID[x.id]) b.addEventListener("click", function (ev) { openDeal(x.id, b, ev); }); else b.disabled = true;
        add(ql, add(li, b, el("span", "small", fmtDate(x.date))));
      });
      add(c, add(det, ql));
    }
    takeaway(c, !mv.money_count || !mv.net_usd ? T("chg_take_quiet") : T(mv.net_usd > 0 ? "chg_take_net" : "chg_take_net_down", { v: usd(Math.abs(mv.net_usd)) }));
    add(parent, c);
  }

  /* ---------------------------------------------------------------- deals table */
  function matches(d, q) {
    if (!q) return true;
    var hay = [d.title_en, d.title_zh, d.subkind, d.subkind_zh, d.id];
    [d.from, d.to].forEach(function (id) { var e = ent(id); hay.push(id); if (e) hay.push(e.name, e.name_zh, e.ticker); });
    return hay.join(" ").toLowerCase().indexOf(q) >= 0;
  }
  function filtered(ignoreKind) {
    var q = state.q.trim().toLowerCase();
    return DEALS.filter(function (d) {
      if (!ignoreKind && state.kind !== "all" && d.kind !== state.kind) return false;
      if (state.company && d.from !== state.company && d.to !== state.company) return false;
      return matches(d, q);
    });
  }
  function sortDeals(list) {
    var k = state.sort.key, dir = state.sort.dir;
    function val(d) {
      if (k === "amount") return dealAmount(d);
      if (k === "date") return d.announced || null;
      if (k === "kind") return KINDS.indexOf(d.kind);
      if (k === "status") return STATUSES.indexOf(d.status);
      return null;
    }
    return list.slice().sort(function (a, b) {
      var x = val(a), y = val(b);
      if (x == null && y == null) return (b.announced || "") < (a.announced || "") ? -1 : 1;
      if (x == null) return 1;
      if (y == null) return -1;
      if (x < y) return -dir;
      if (x > y) return dir;
      var ax = dealAmount(a) || 0, bx = dealAmount(b) || 0;
      return bx - ax;
    });
  }
  function renderDeals(main) {
    var c = section("deals", T("deals_h"), T("deals_sub", { n: DEALS.length }));
    var bar = el("div", "toolbar"), chips = el("div", "dchips");
    chips.setAttribute("role", "group"); chips.setAttribute("aria-label", T("col_kind"));
    var base = filtered(true), counts = {};
    base.forEach(function (d) { counts[d.kind] = (counts[d.kind] || 0) + 1; });
    ["all"].concat(KINDS).forEach(function (k) {
      var n = k === "all" ? base.length : counts[k] || 0;
      if (k !== "all" && !n && state.kind !== k) return;
      var b = el("button", "dchip"); b.type = "button";
      b.setAttribute("aria-pressed", state.kind === k ? "true" : "false");
      if (k !== "all") add(b, kdot(k));
      add(b, k === "all" ? T("all") : L("kind", k), el("span", "n", n));
      b.addEventListener("click", function () { state.kind = k; state.all = false; render(); focusEl($("deals-chip-" + k)); });
      b.id = "dash-deals-chip-" + k;
      add(chips, b);
    });
    add(bar, chips);
    var sw = el("label", "search"), inp = el("input");
    inp.type = "search"; inp.id = "dash-deal-search"; inp.placeholder = T("search"); inp.value = state.q; inp.setAttribute("aria-label", T("search"));
    inp.autocomplete = "off";
    inp.addEventListener("input", function () { state.q = inp.value; state.all = false; renderTableOnly(); });
    add(sw, inp); add(bar, sw);
    var coBox = el("span"); coBox.id = "dash-co-filter"; add(bar, coBox);
    add(c, bar);
    var holder = el("div"); holder.id = "dash-deal-table"; add(c, holder);
    var dl = (D.insights || {}).deals;
    if (dl && dl.top_n && isNum(dl.share)) takeaway(c, T("deals_take", { n: fmtInt(dl.top_n), p: pct(dl.share), v: usd(dl.top_usd) }));
    add(main, c);
    fillTable();
  }
  function renderTableOnly() {
    /* keep the search box (and its focus) while the rows change */
    fillTable();
    var chips = ROOT.querySelectorAll("#dash-deals .dchip .n"), base = filtered(true), counts = {};
    base.forEach(function (d) { counts[d.kind] = (counts[d.kind] || 0) + 1; });
    Array.prototype.forEach.call(chips, function (n) {
      var k = n.parentNode.id.replace("dash-deals-chip-", "");
      n.textContent = k === "all" ? base.length : counts[k] || 0;
    });
  }
  function fillTable() {
    var holder = $("deal-table"); if (!holder) return;
    clear(holder);
    var co = $("co-filter");
    if (co) {
      clear(co);
      if (state.company) {
        var cb = el("button", "dchip dchip--co", T("co_chip", { c: name(state.company) }) + "  ×"); cb.type = "button";
        cb.setAttribute("aria-label", T("clear") + ": " + name(state.company));
        cb.addEventListener("click", function () { state.company = null; render(); });
        add(co, cb);
      }
    }
    var list = sortDeals(filtered(false));
    if (!list.length) {
      var e = el("p", "dempty", T("none") + " ");
      var cl = el("button", "more", T("clear")); cl.type = "button";
      cl.addEventListener("click", function () { state.kind = "all"; state.q = ""; state.company = null; render(); });
      add(holder, add(e, cl));
      return;
    }
    var page = narrow() ? 6 : 25, shown = state.all ? list : list.slice(0, page);
    var wrap = el("div", "tablewrap"), tbl = el("table"), thead = el("thead"), hr = el("tr");
    var cols = [["date", "c-date", "col_date"], [null, "c-party", "col_from"], [null, "c-party", "col_to"], [null, "c-deal", "col_deal"],
      ["kind", "c-kind", "col_kind"], ["status", "c-status", "col_status"], ["amount", "c-amt", "col_amount"]];
    cols.forEach(function (col) {
      var th = el("th", col[1]); th.scope = "col";
      if (col[0]) {
        var b = el("button"); b.type = "button";
        var on = state.sort.key === col[0];
        add(b, T(col[2]), el("span", "sarr", on ? (state.sort.dir < 0 ? "▼" : "▲") : ""));
        if (on) th.setAttribute("aria-sort", state.sort.dir < 0 ? "descending" : "ascending");
        b.addEventListener("click", function () {
          if (state.sort.key === col[0]) state.sort.dir = -state.sort.dir;
          else state.sort = { key: col[0], dir: col[0] === "kind" || col[0] === "status" ? 1 : -1 };
          fillTable(); focusEl(ROOT.querySelector("#dash-deal-table th." + col[1] + " button"));
        });
        add(th, b);
      } else th.textContent = T(col[2]);
      add(hr, th);
    });
    add(tbl, add(thead, hr));
    var tb = el("tbody");
    shown.forEach(function (d) {
      var tr = el("tr"); tr.tabIndex = 0; tr.dataset.id = d.id;
      if (state.drawer === d.id) tr.className = "sel";
      var amt = dealAmount(d), ac = el("td", "c-amt");
      if (isNum(amt)) { add(ac, usd(amt)); if (d.kind === "guarantee") add(ac, el("span", "small", T("contingent"))); }
      else { add(ac, el("span", "undis", T(isNum(d.headline_usd) ? "nofirm" : "undisclosed"))); if (isNum(d.headline_usd)) add(ac, el("span", "small", T("headline", { v: usd(d.headline_usd) }))); }
      var dc = el("td", "c-deal");
      add(dc, el("div", "t", title(d)), el("div", "p", name(d.from) + " → " + name(d.to)));
      var m = el("div", "m"); add(m, add(el("span", "kindcell"), kdot(d.kind), L("kind", d.kind)), " · " + L("status", d.status) + " · " + fmtDate(d.announced)); add(dc, m);
      add(tr, el("td", "c-date", fmtDate(d.announced)), el("td", "c-party", name(d.from)), el("td", "c-party", name(d.to)), dc,
        add(el("td", "c-kind"), add(el("span", "kindcell"), kdot(d.kind), L("kind", d.kind))),
        add(el("td", "c-status"), el("span", "pill" + (BINDING[d.status] ? " bind" : ""), L("status", d.status))), ac);
      tr.addEventListener("click", function (ev) { openDeal(d.id, tr, ev); });
      tr.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openDeal(d.id, tr, ev); } });
      add(tb, tr);
    });
    add(tbl, tb); add(wrap, tbl); add(holder, wrap);
    var foot = el("div", "tblfoot");
    add(foot, el("span", null, T("showing", { a: shown.length, b: list.length })));
    if (list.length > page) {
      var mb = el("button", "dbtn", state.all ? T("show_less", { n: page }) : T("show_all", { n: list.length })); mb.type = "button";
      mb.addEventListener("click", function () { state.all = !state.all; fillTable(); });
      add(foot, mb);
    }
    add(holder, foot);
  }
  function focusEl(n) { if (n) n.focus(); }

  /* ---------------------------------------------------------------- timeline (page only: the map has its own) */
  function niceStep(max, n) {
    var raw = max / n, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function stackOf(t) {
    var bk = t.by_kind || {}, o = { order: 0, investment: 0, debt: 0, other: 0 };
    KINDS.forEach(function (k) { if (k !== "guarantee" && isNum(bk[k])) o[CLASS[k]] += bk[k]; });
    return o;
  }
  function topPath(x, y, w, h, r) {
    r = Math.min(r, h, w / 2);
    return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z";
  }
  function renderTimeline(main) {
    var c = section("timeline", T("tl_h"), T("tl_sub"));
    var head = c.querySelector(".card__head"), seg = el("div", "dseg");
    seg.setAttribute("role", "group"); seg.setAttribute("aria-label", T("tl_h"));
    [["kind", "tl_kind"], ["total", "tl_total"]].forEach(function (m) {
      var b = el("button", null, T(m[1])); b.type = "button"; b.id = "dash-tl-" + m[0];
      b.setAttribute("aria-pressed", state.tl === m[0] ? "true" : "false");
      b.addEventListener("click", function () { state.tl = m[0]; store.set(LS_TL, m[0]); render(); focusEl($("tl-" + m[0])); });
      add(seg, b);
    });
    add(head, seg);
    if (state.tl === "kind") {
      var lg = el("div", "dlegend"); lg.style.marginBottom = "8px";
      STACK.forEach(function (k) { var i = el("i"); i.style.background = "var(--k-" + k + ")"; add(lg, add(el("span"), i, T("kc_" + k))); });
      add(c, lg);
    }
    var box = el("div", "chart"); box.id = "dash-tl-chart"; add(c, box);
    var rows = arr(D.timeline).filter(function (t) { return t && t.month; });
    if (rows.length) {
      var det = el("details"), sum = el("summary", null, T("tl_table")), tbl = el("table", "mini"), tr0 = el("tr");
      [T("tl_month"), T("tl_count")].concat(STACK.map(function (k) { return T("kc_" + k); }), [T("tl_usd")]).forEach(function (h) { add(tr0, el("th", null, h)); });
      add(tbl, add(el("thead"), tr0));
      var tb = el("tbody");
      rows.slice().reverse().forEach(function (t) {
        var s = stackOf(t), r = el("tr");
        add(r, el("td", null, fmtMonth(t.month)), el("td", "dnum", fmtInt(t.count)));
        STACK.forEach(function (k) { add(r, el("td", "dnum", s[k] ? usd(s[k]) : "—")); });
        add(r, el("td", "dnum", usd(t.usd)));
        add(tb, r);
      });
      add(tbl, tb);
      var tw = el("div", "tablewrap"); add(tw, tbl);
      add(det, sum, tw); add(c, det);
    }
    var ins = D.insights || {}, pk = ins.peak_month, q1 = (ins.mix || {}).latest;
    if (pk && pk.month) takeaway(c, T("tl_take", { m: fmtMonth(pk.month), v: usd(pk.usd) }) +
      (q1 && isNum(q1.financing_share) && isNum(q1.order_share) ? T("tl_take_fin", { q: quarterName(q1.quarter), f: pct(q1.financing_share), o: pct(q1.order_share) }) : ""));
    add(main, c);
    drawTimeline();
  }
  function drawTimeline() {
    var box = $("tl-chart"); if (!box) return;
    clear(box);
    var rows = arr(D.timeline).filter(function (t) { return t && t.month; });
    if (!rows.length) { add(box, el("p", "dempty", "—")); return; }
    var W = Math.max(280, box.clientWidth || 600), H = W < 520 ? 210 : 250;
    var ml = state.lang === "zh" ? 64 : 44, mr = 4, mt = 10, mb = 26, iw = W - ml - mr, ih = H - mt - mb;
    var totals = rows.map(function (t) { var s = stackOf(t); return isNum(t.usd) ? t.usd : s.order + s.investment + s.debt + s.other; });
    var max = Math.max.apply(null, totals.concat([1])), step = niceStep(max, 4), top = Math.ceil(max / step) * step;
    var y = function (v) { return mt + ih - (v / top) * ih; };
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": T("tl_h") + ". " + T("tl_sub") });
    for (var v = 0; v <= top + 1; v += step) {
      add(svg, sv("line", { x1: ml, x2: W - mr, y1: y(v), y2: y(v), stroke: v === 0 ? "var(--line-strong)" : "var(--grid)", "stroke-width": 1, "shape-rendering": "crispEdges" }));
      var tx = sv("text", { x: ml - 6, y: y(v) + 4, "text-anchor": "end" }); tx.textContent = v === 0 ? "0" : usd(v); add(svg, tx);
    }
    var band = iw / rows.length, bw = Math.min(24, band * 0.68);
    var every = band < 22 ? 6 : 3;
    var hover = sv("rect", { y: mt, height: ih, width: band, fill: "var(--surface-2)", opacity: 0 }); add(svg, hover);
    var tip = el("div", "tip"); tip.hidden = true;
    rows.forEach(function (t, i) {
      var cx = ml + band * i + band / 2, x = cx - bw / 2, s = stackOf(t), cum = 0;
      var segs = state.tl === "kind" ? STACK.filter(function (k) { return s[k] > 0; }).map(function (k) { return [k, s[k]]; }) : (totals[i] > 0 ? [["total", totals[i]]] : []);
      segs.forEach(function (p, j) {
        var y0 = y(cum), y1 = y(cum + p[1]), h = y0 - y1 - (j > 0 ? 2 : 0);
        cum += p[1];
        if (h <= 0.5) return;
        var fill = p[0] === "total" ? "var(--accent)" : "var(--k-" + p[0] + ")";
        if (j === segs.length - 1) add(svg, sv("path", { d: topPath(x, y1, bw, h, 4), fill: fill }));
        else add(svg, sv("rect", { x: x, y: y1, width: bw, height: h, fill: fill }));
      });
      if (i % every === (rows.length - 1) % every) {
        var lx = sv("text", { x: cx, y: H - 8, "text-anchor": "middle" }); lx.textContent = fmtMonth(t.month, true); add(svg, lx);
      }
      var hit = sv("rect", { x: ml + band * i, y: mt, width: band, height: ih + mb, fill: "transparent", tabindex: 0, role: "img",
        "aria-label": fmtMonth(t.month) + ": " + usd(totals[i]) + ", " + T("tl_deals", { n: fmtInt(t.count) }) });
      function show() {
        hover.setAttribute("x", ml + band * i); hover.setAttribute("opacity", 1);
        clear(tip); add(tip, el("b", null, fmtMonth(t.month)));
        var r0 = el("div", "row"); add(r0, el("span", null, T("tl_deals", { n: fmtInt(t.count) })), el("strong", "dnum", usd(totals[i]))); add(tip, r0);
        STACK.forEach(function (k) {
          if (!s[k]) return;
          var r = el("div", "row"), sw = el("i"); sw.style.background = "var(--k-" + k + ")";
          add(r, add(el("span"), sw, T("kc_" + k)), el("span", "dnum", usd(s[k]))); add(tip, r);
        });
        tip.hidden = false;
        var bx = box.clientWidth, tw = tip.offsetWidth, left = (cx / W) * bx + 14;
        if (left + tw > bx) left = (cx / W) * bx - tw - 14;
        tip.style.left = Math.max(0, left) + "px"; tip.style.top = "8px";
      }
      function hide() { hover.setAttribute("opacity", 0); tip.hidden = true; }
      hit.addEventListener("mouseenter", show); hit.addEventListener("focus", show);
      hit.addEventListener("mouseleave", hide); hit.addEventListener("blur", hide);
      hit.addEventListener("touchstart", show, { passive: true });
      add(svg, hit);
    });
    add(box, svg, tip);
  }

  /* ---------------------------------------------------------------- companies */
  function cdsCell(cd) {
    var w = el("span");
    if (!cd || !isNum(cd.bp)) { w.textContent = "—"; return w; }
    add(w, fmtInt(cd.bp));
    if (isNum(cd.first_bp) && cd.first_as_of && cd.first_as_of !== cd.as_of) {
      var ch = Math.round(cd.bp - cd.first_bp);
      if (ch) add(w, " ", el("span", ch > 0 ? "up" : "down", (ch > 0 ? "▲ +" : "▼ ") + ch));
    }
    return w;
  }
  function renderCompanies(parent) {
    var c = section("companies", T("co_h"), T(isMap() ? "co_sub_map" : "co_sub"));
    var list = arr(D.companies).filter(function (x) { return x && x.id; });
    if (!list.length) { add(c, el("p", "dempty", "—")); return add(parent, c); }
    var max = 1;
    list.forEach(function (x) { max = Math.max(max, x.out_usd || 0, x.in_usd || 0); });
    var g = el("div", "co"), h = el("div", "co__head");
    add(h, el("span", null, T("co_name")), el("span", "r", T("co_out") + " ◀"), el("span", null, "▶ " + T("co_in")), el("span", "r", T("co_bor")), rich(el("span", "r"), T("co_cds")));
    add(g, h);
    var page = narrow() ? 6 : 12, lim = state.coMore ? list.length : page;
    list.slice(0, lim).forEach(function (x) {
      var b = el("button", "co__row"); b.type = "button"; b.id = "dash-co-" + x.id;
      b.setAttribute("aria-pressed", state.company === x.id ? "true" : "false");
      var nm = el("span", "co__name", name(x.id)); add(nm, el("span", "g", L("group", x.group || (ent(x.id) || {}).group)));
      function bar(cls, v, lbl) {
        var s = el("span", "bar " + cls), tk = el("span", "tk"), f = el("span", "f"); f.style.width = Math.max(isNum(v) && v > 0 ? 2 : 0, (isNum(v) ? v : 0) / max * 100) + "%";
        add(s, add(tk, f), el("span", "v", isNum(v) && v > 0 ? usd(v) : "—")); s.setAttribute("aria-label", lbl + " " + usd(v));
        return s;
      }
      var bo = el("span", "r co__bor dnum", isNum(x.borrowed_usd) && x.borrowed_usd > 0 ? usd(x.borrowed_usd) : "—"); bo.setAttribute("data-l", T("co_bor"));
      var cd = el("span", "co__cds"); add(cd, cdsCell(x.cds)); cd.setAttribute("data-l", T("co_cds_short"));
      add(b, nm, bar("bar--out", x.out_usd, T("co_out")), bar("bar--in", x.in_usd, T("co_in")), bo, cd);
      b.addEventListener("click", function (ev) {
        var on = state.company !== x.id;
        state.company = on ? x.id : null; state.all = false; state.kind = "all";
        render();
        if (isMap()) {
          /* the map's own panel shows the company; focus stays on the row unless a keyboard opened it */
          if (on && OPTS.onCompany) OPTS.onCompany(x.id, viaKeyboard(ev));
          if (!on || !viaKeyboard(ev)) focusEl($("co-" + x.id));
          return;
        }
        var t = $("deals"); if (t && state.company) t.scrollIntoView({ block: "start" });
        if (!state.company) focusEl($("co-" + x.id));
      });
      add(g, b);
    });
    add(c, g);
    if (list.length > page) {
      var m = el("button", "more", state.coMore ? T("less") : T("more", { n: list.length - page })); m.type = "button";
      m.addEventListener("click", function () { state.coMore = !state.coMore; render(); });
      add(c, m);
    }
    var ins = D.insights || {}, pay = ins.payers, rc = ins.receiver;
    if (pay && arr(pay.top).length === 2 && rc && rc.id) takeaway(c, T("co_take", { a: name(pay.top[0].id), b: name(pay.top[1].id), r: name(rc.id), v: usd(rc.usd) }),
      isMap() ? null : T("co_watch"), isMap() ? null : go(T("co_go"), (state.lang === "zh" ? "zh/" : "") + "company/"));
    add(parent, c);
  }

  /* ---------------------------------------------------------------- debt + cds */
  function hbars(rows, cls, max) {
    var w = el("div", "hbars");
    rows.forEach(function (r) {
      var row = el("div", "hbar " + cls), nm = el("span", "nm", r.name);
      if (r.sub) add(nm, el("span", "sub", r.sub));
      var tr = el("span", "tr"), f = el("span", "f"); f.style.width = Math.max(1, (r.v || 0) / (max || 1) * 60) + "%";
      add(tr, f, el("span", "v", r.label));
      add(w, add(row, nm, tr));
    });
    return w;
  }
  function moreBtn(id, open, n, flip) {
    var m = el("button", "more", open ? T("less") : T("more", { n: n })); m.type = "button"; m.id = "dash-" + id;
    m.addEventListener("click", function () { flip(); render(); focusEl($(id)); });
    return m;
  }
  function renderDebt(parent) {
    var c = section("debt", T("debt_h"), T("debt_sub")), dbt = D.debt || {};
    var bk = {}; arr(D.by_kind).forEach(function (k) { if (k && k.kind) bk[k.kind] = k; });
    var figs = el("div", "figs");
    function fig(v, l, n) { var f = el("div"), fv = el("div", "fig__v"); add(fv, bigNum(v)); add(f, fv, add(rich(el("div", "fig__l"), l), n != null ? " · " + T("n_deals", { n: fmtInt(n) }) : null)); return f; }
    add(figs, fig((bk.debt || {}).usd, T("debt_counted"), (bk.debt || {}).count), fig((bk.vendor_financing || {}).usd, T("debt_vf"), (bk.vendor_financing || {}).count),
      fig((dbt.recent_90d || {}).usd, T("debt_90"), (dbt.recent_90d || {}).count), fig(dbt.spv_usd, T("debt_spv"), null));
    add(c, figs);
    var tb = arr(dbt.top_borrowers).filter(function (x) { return x && x.id; });
    if (tb.length) {
      add(c, el("h3", null, T("tb_h")));
      var mx = Math.max.apply(null, tb.map(function (x) { return x.usd || 0; }).concat([1])), few = narrow() ? 5 : tb.length;
      add(c, hbars((state.debtMore ? tb : tb.slice(0, few)).map(function (x) { return { name: name(x.id), v: x.usd, label: usd(x.usd) + " · " + T("n_deals", { n: fmtInt(x.count) }) }; }), "hbar--debt", mx));
      if (tb.length > few) add(c, moreBtn("debt-more", state.debtMore, tb.length - few, function () { state.debtMore = !state.debtMore; }));
    }
    var di = (D.insights || {}).debt;
    if (di && isNum(di.top3_share)) takeaway(c, isNum(di.spv_share) && di.spv_share > 0 ? T("debt_take", { p: pct(di.top3_share), s: pct(di.spv_share) }) : T("debt_take_0", { p: pct(di.top3_share) }));
    add(parent, c);
  }
  /* a company's quotes as a small line: where the price started, where it is now (the points are news quotes) */
  function spark(series, label) {
    var W = 84, H = 26, pad = 3, pts = arr(series).filter(function (q) { return q && isNum(q.bp) && parseTs(q.as_of); });
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": label, "class": "dspark" });
    if (!pts.length) return svg;
    var xs = pts.map(function (q) { return parseTs(q.as_of).getTime(); }), ys = pts.map(function (q) { return q.bp; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    function px(t) { return x1 > x0 ? pad + (t - x0) / (x1 - x0) * (W - 2 * pad) : W - pad; }
    function py(v) { return y1 > y0 ? H - pad - (v - y0) / (y1 - y0) * (H - 2 * pad) : H / 2; }
    if (pts.length > 1) add(svg, sv("polyline", { points: pts.map(function (q, i) { return px(xs[i]).toFixed(1) + "," + py(q.bp).toFixed(1); }).join(" "), fill: "none", stroke: "var(--cds)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    add(svg, sv("circle", { cx: px(xs[xs.length - 1]).toFixed(1), cy: py(ys[ys.length - 1]).toFixed(1), r: 3, fill: "var(--cds)" }));
    return svg;
  }
  function renderCds(parent) {
    var byId = {}, rows = [];
    arr(D.cds).forEach(function (x) { if (x && x.id && isNum(x.bp)) byId[x.id] = x; });
    var ci = (D.insights || {}).cds || {};
    arr(ci.order_by_change).forEach(function (id) { if (byId[id]) { rows.push(byId[id]); delete byId[id]; } });
    arr(D.cds).forEach(function (x) { if (x && byId[x.id]) rows.push(x); });
    if (!rows.length) return;
    var c = section("cds", T("cds_h"), T("cds_sub")), w = el("div", "dcds");
    var few = narrow() ? 5 : rows.length;
    (state.cdsMore ? rows : rows.slice(0, few)).forEach(function (x) {
      var row = el("div", "dcds__row"), nm = el("div", "dcds__n"), sub = el("span", "sub"), ch = x.change_bp;
      var per = isNum(x.per_10k_usd) ? x.per_10k_usd : Math.round(x.bp);
      if (isMap()) add(nm, el("span", "dcds__c", name(x.id)));
      else { var a = el("a", "dcds__c", name(x.id)); a.href = companyHref(x.id); add(nm, a); }
      if (isNum(ch) && ch) add(sub, el("span", ch > 0 ? "up" : "down", ch > 0 ? "▲ " : "▼ "), T(ch > 0 ? "cds_up" : "cds_down", { c: usdPlain(Math.abs(Math.round(ch))), d: fmtDate(x.first_as_of) }));
      else if (isNum(ch)) add(sub, T("cds_flat", { d: fmtDate(x.first_as_of) }));
      else add(sub, T("cds_one", { d: fmtDate(x.as_of) }));
      add(nm, sub);
      var ser = arr(x.series), val = el("div", "dcds__v");
      add(val, el("b", "dnum", T("cds_per", { v: usdPlain(per) })), el("span", "small", T("bp", { v: fmtInt(x.bp) }) + (x.tenor ? " · " + x.tenor : "")), el("span", "small", fmtDate(x.as_of)));
      add(w, add(row, nm, spark(ser, T("cds_spark", { n: fmtInt(ser.length), a: fmtDate(x.first_as_of || x.as_of), b: fmtDate(x.as_of) })), val));
    });
    add(c, w);
    if (rows.length > few) add(c, moreBtn("cds-more", state.cdsMore, rows.length - few, function () { state.cdsMore = !state.cdsMore; }));
    var top = ci.top, mv = ci.mover;
    if (top && top.id) takeaway(c, mv && mv.id && isNum(mv.change_bp) && mv.change_bp > 0
      ? T("cds_take", { m: name(mv.id), c: usdPlain(Math.round(mv.change_bp)), v: usdPlain(mv.per_10k_usd), t: name(top.id), tv: usdPlain(top.per_10k_usd) })
      : T("cds_take_top", { t: name(top.id), tv: usdPlain(top.per_10k_usd) }), T("cds_watch"));
    add(parent, c);
  }

  /* ---------------------------------------------------------------- circular */
  function renderLoops(main) {
    var loops = arr(D.circular).filter(function (l) { return l && arr(l.legs).length; });
    if (!loops.length) return;
    var c = section("loops", T("loops_h"), T("loops_sub")), g = el("div", "dloops"), first = 3;
    (state.loopsAll ? loops : loops.slice(0, first)).forEach(function (l) {
      var n = arr(l.entities).length || arr(l.legs).length;
      var card = el("div", "loop"), h = el("div", "loop__h");
      add(h, el("span", null, n === 2 ? T("loop_2") : n === 3 ? T("loop_3") : T("loop_n", { n: n })), el("span", null, T("loop_min", { v: usdOr(l.legs.some(function (g) { return !isNum(g.usd) || !(g.usd > 0); }) ? null : l.min_usd) })));
      var ch = el("div"), path = [];
      l.legs.forEach(function (leg, i) {
        if (i === 0) path.push(name(leg.from));
        path.push(name(leg.to));
        var b = el("button", "dleg"); b.type = "button";
        var kinds = arr(leg.kinds).filter(function (k, j, a) { return a.indexOf(k) === j; }).map(function (k) { return L("kind", k); }).join(" + ");
        add(b, el("span", null, name(leg.from) + " → " + name(leg.to)), el("span", "lamt", usdOr(leg.usd)), el("span", "k", kinds || "—"));
        var target = arr(leg.edge_ids).filter(function (id) { return BYID[id]; })[0];
        if (target) { b.addEventListener("click", function (ev) { openDeal(target, b, ev); }); b.setAttribute("aria-label", name(leg.from) + " → " + name(leg.to) + ": " + usdOr(leg.usd) + " " + kinds); }
        else b.disabled = true;
        add(ch, b);
      });
      var go;
      if (isMap()) {
        go = el("button", "loop__go", T("loop_map")); go.type = "button";
        go.addEventListener("click", function (ev) { if (OPTS.onLoop) OPTS.onLoop(loopKey(l), viaKeyboard(ev)); });
      } else {
        go = el("a", "loop__go", T("loop_map") + " →"); go.href = mapHref("l", loopKey(l));
      }
      add(card, h, el("p", "loop__chain", path.join(" → ")), ch, go); add(g, card);
    });
    add(c, g);
    if (loops.length > first) {
      var mb = el("button", "dbtn dloops__more", state.loopsAll ? T("loops_less", { n: first }) : T("loops_all", { n: loops.length })); mb.type = "button"; mb.id = "dash-loops-more";
      mb.addEventListener("click", function () { state.loopsAll = !state.loopsAll; render(); focusEl($("loops-more")); });
      add(c, mb);
    }
    var li = (D.insights || {}).loops, big = li && li.largest;
    if (li && li.count && big && arr(big.entities).length) {
      var chain = big.entities.map(name).concat([name(big.entities[0])]).join(" → ");
      takeaway(c, isNum(big.min_usd) && big.min_usd > 0 && isNum(big.max_usd) ? T("loops_take", { n: fmtInt(li.count), c: chain, x: usd(big.max_usd), v: usd(big.min_usd) }) : T("loops_take_0", { n: fmtInt(li.count), c: chain }),
        null, isMap() ? null : go(T("loops_go"), MAP_URL + "?view=loops"));
    }
    add(main, c);
  }
  function renderGlossary(main) {
    var g = STR[state.lang].gl || STR.en.gl, det = el("details", "card dglossary"), dl = el("dl"); det.id = "dash-glossary";
    add(det, el("summary", null, T("gloss_h")), el("p", "card__sub", T("gloss_sub")));
    Object.keys(STR.en.gl).forEach(function (k) { var e = g[k] || STR.en.gl[k]; add(dl, el("dt", null, e[0]), el("dd", null, e[1])); });
    add(main, add(det, dl));
  }

  /* ---------------------------------------------------------------- footer */
  function renderFoot() {
    var f = clear($("foot"));
    var notes = D && D.notes ? (state.lang === "zh" ? D.notes.zh || D.notes.en : D.notes.en || D.notes.zh) : null;
    if (notes) {
      var det = el("details"); add(det, el("summary", null, T("notes_h")), el("p", null, notes)); add(f, det);
    }
    if (!isMap()) {
      add(f, el("p", "disc", T("disc")));
      var day = (D && typeof D.generated_at === "string" ? D.generated_at.slice(0, 10) : "") || new Date().toISOString().slice(0, 10);
      var live = safeUrl(D && D.live_url) || "https://heyneww.github.io/GL-AI-live/";
      var p = el("p"); add(p, T("licence") + colon(), el("span", "cite", "AI Orders & Debt Map, heyneww, " + day + ", " + live)); add(f, p);
    }
    if (D && D.built_at) add(f, el("p", "muted", T("built", { t: fmtTs(D.built_at) })));
  }

  /* ---------------------------------------------------------------- drawer (page only) */
  function openDrawer(id, from) {
    var d = BYID[id]; if (!d) return;
    if (!state.drawer) state.lastFocus = from || document.activeElement;
    state.drawer = id;
    var dr = clear($("drawer"));
    var x = el("button", "drawer__close", "×"); x.type = "button"; x.setAttribute("aria-label", T("close"));
    x.addEventListener("click", closeDrawer);
    var kicker = el("p", "eyebrow");
    var sk = state.lang === "zh" ? d.subkind_zh || d.subkind : d.subkind;
    add(kicker, L("kind", d.kind) + (sk ? " · " + sk : ""));
    var h = el("h2", null, title(d)); h.id = "dash-d-title";
    var roles = (STR[state.lang].roles[d.kind]) || ["From", "To"];
    function party(role, id2) {
      var p = el("div", "party"), n = el("a", "n", name(id2));
      n.href = mapHref("n", id2); n.title = T("d_party", { c: name(id2) });
      return add(p, el("span", "r", role), n);
    }
    var pt = el("div", "parties");
    add(pt, party(roles[0], d.from), el("span", "ar", "→"), party(roles[1], d.to));
    add(dr, x, kicker, h, pt);
    var what = (STR[state.lang].d_what || STR.en.d_what)[d.kind];
    if (what) add(dr, el("p", "d-what", what.replace(/\{a\}/g, name(d.from)).replace(/\{b\}/g, name(d.to))));
    var amt = dealAmount(d);
    add(dr, rich(el("div", "kpi__label"), T("d_amount")), el("div", "d-amt", d.kind === "guarantee" ? (isNum(amt) ? usd(amt) : T("undisclosed")) : isNum(d.counted_usd) && d.counted_usd ? usd(d.counted_usd) : (isNum(d.amount_usd) ? usd(d.amount_usd) : T("undisclosed"))));
    if (d.kind === "guarantee") add(dr, rich(el("p", "d-note"), T("d_cont", { v: usdOr(amt) })));
    if (isNum(d.headline_usd)) add(dr, rich(el("p", "d-note"), T("d_headline", { v: usd(d.headline_usd) })));
    if (d.amount_text) { var at = el("div", "d-text"); add(at, el("span", "small", T("d_stated")), el("span", null, d.amount_text)); at.lang = "en"; add(dr, at); }
    var sum = state.lang === "zh" ? d.summary_zh || d.summary_en : d.summary_en || d.summary_zh;
    if (sum) add(dr, el("p", "d-sum", sum));
    var dl = el("dl", "dl");
    function row(k, v) { add(dl, el("dt", null, k)); var dd = el("dd"); add(dd, v); add(dl, dd); }
    row(T("d_status"), el("span", "pill" + (BINDING[d.status] ? " bind" : ""), L("status", d.status)));
    row(T("d_conf"), el("span", "badge badge--" + (d.confidence === "confirmed" ? "confirmed" : "reported"), (d.confidence === "confirmed" ? "✓ " : "") + L("conf", d.confidence)));
    row(T("d_ann"), fmtDate(d.announced));
    if (d.added) row(T("d_added"), fmtDate(d.added));
    var s = d.source;
    if (s && typeof s === "object") {
      var u = safeUrl(s.url), lbl = (s.publisher || "—") + (s.date ? " · " + fmtDate(s.date) : "");
      if (u) { var a = el("a", null, lbl + " ↗"); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; row(T("d_src"), a); }
      else row(T("d_src"), lbl);
    }
    row(T("d_id"), el("span", "cite", d.id));
    add(dr, dl);
    var tags = arr(d.tags);
    if (tags.length) {
      var tg = el("div", "tags");
      tags.forEach(function (t) { add(tg, el("span", "dtag" + (t === "new" ? " dtag--new" : ""), (STR[state.lang].tags[t]) || t)); });
      add(dr, tg);
    }
    var lm = el("a", null, T("d_map")); lm.href = mapHref("e", d.id); lm.id = "dash-d-map";
    var lp = el("p"); lp.style.marginTop = "18px"; add(lp, lm); add(dr, lp);
    dr.hidden = false; $("scrim").hidden = false;
    Array.prototype.forEach.call(ROOT.querySelectorAll("#dash-deal-table tbody tr"), function (r) { r.className = r.dataset.id === id ? "sel" : ""; });
    x.focus();
  }
  function closeDrawer() {
    closeGloss(false);
    state.drawer = null;
    var dr = $("drawer"); if (!dr) return;
    dr.hidden = true; $("scrim").hidden = true;
    Array.prototype.forEach.call(ROOT.querySelectorAll("#dash-deal-table tbody tr.sel"), function (r) { r.className = ""; });
    var f = state.lastFocus; state.lastFocus = null;
    if (f && document.body.contains(f)) f.focus();
  }

  /* ---------------------------------------------------------------- page */
  function renderNoData(main) {
    var c = el("section", "card nodata");
    if (state.status === "loading") { add(c, el("p", null, T("loading"))); return add(main, c); }
    add(c, el("h2", null, T("nodata_h")), el("p", null, T("nodata_p")));
    if (/\/site\/(dashboard\.html)?$/.test(location.pathname)) add(c, el("p", "small", T("nodata_local")));
    var acts = el("div", "nodata__acts");
    var rb = el("button", "dbtn", T("retry")); rb.type = "button"; rb.addEventListener("click", function () { if (OPTS.reload) OPTS.reload(); });
    var a = el("a", "btn-link", T("live")); a.href = MAP_URL;
    add(acts, OPTS.reload ? rb : null, isMap() ? null : a);
    add(main, add(c, acts));
  }
  function render() {
    if (!ROOT) return;
    if (isMap()) renderIntro(); else renderHeader();
    closeGloss(false);
    var main = clear($("main"));
    try {
      if (!valid(D)) renderNoData(main);
      else {
        renderBrief(main);
        renderKpis(main);
        var g = el("div", "grid2"); renderNew(g); renderChanges(g); add(main, g);
        renderDeals(main);
        if (!isMap()) renderTimeline(main);
        var g2 = el("div", "grid75"), col = el("div", "dcol"); renderCompanies(g2); renderDebt(col); renderCds(col); add(main, add(g2, col));
        renderLoops(main);
        renderGlossary(main);
      }
    } catch (err) {
      if (window.console) console.error(err);
      clear(main); renderNoData(main);
    }
    renderFoot();
    if (!isMap()) { if (state.drawer && BYID[state.drawer]) openDrawer(state.drawer); else if (state.drawer) closeDrawer(); }
  }
  function setLangFromPage(l) { if (l === state.lang) return; state.lang = l; store.set(LS_LANG, l); render(); focusEl($("lang-" + l)); }

  /* ---------------------------------------------------------------- public */
  /* mount(root, {host: "page"|"map", lang, data, onDeal(id, kbd), onCompany(id, kbd), onLoop(key, kbd), reload()}) */
  function mount(root, opts) {
    ROOT = root; OPTS = opts || {}; HOST = OPTS.host === "map" ? "map" : "page";
    state.lang = OPTS.lang === "zh" || OPTS.lang === "en" ? OPTS.lang : initialLang();
    ROOT.classList.add("dash", isMap() ? "dash--embed" : "dash--page");
    clear(ROOT);
    if (isMap()) buildEmbed(); else buildPage();
    buildGloss();
    if (OPTS.data) setData(OPTS.data); else render();
  }
  function setData(d) {
    if (!valid(d)) { state.status = "failed"; if (!valid(D)) render(); return; }
    D = d; state.status = "ok";
    prep();
    if (state.company && !arr(D.companies).some(function (c) { return c.id === state.company; }) && !DEALS.some(function (x) { return x.from === state.company || x.to === state.company; })) state.company = null;
    if (state.drawer && !BYID[state.drawer]) state.drawer = null;
    render();
  }
  function setFailed() { state.status = "failed"; if (!valid(D)) render(); }
  function setLang(l) { if ((l === "en" || l === "zh") && l !== state.lang) { state.lang = l; render(); } }

  window.AODDash = { mount: mount, setData: setData, setFailed: setFailed, setLang: setLang, fetchData: fetchData, paths: DATA_PATHS.slice() };

  /* dashboard.html: <body class="dash dash--page"> */
  function bootPage() {
    var busy = false;
    function pull() {
      if (busy) return;
      busy = true;
      fetchData().then(function (d) {
        if (!D || d.generated_at !== D.generated_at || d.built_at !== D.built_at) setData(d);
        else renderHeader();   /* same data: only the "… ago" line moves (a full render would steal focus) */
      }, function () { setFailed(); }).then(function () { busy = false; });
    }
    mount(document.body, { host: "page", reload: pull });
    pull();
    setInterval(function () { if (!document.hidden) pull(); }, REFRESH_MS);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && D) pull(); });
  }
  if (document.body && document.body.classList.contains("dash--page")) bootPage();
})();
