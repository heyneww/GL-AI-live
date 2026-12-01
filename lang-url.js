/* The Chinese pages (zh/index.html, zh/dashboard.html, zh/investors.html, written by monitor/pages.py) are the
   same three pages under their own URLs, so a search engine, a WeChat preview or a shared link gets Chinese.
   Each carries <html lang="zh-CN" data-lang="zh" data-page="…"> and <base href="../">, so scripts, styles and
   data load from the site root unchanged. This script, first on every page, does the three things that follow
   from that; on the English pages (no data-lang) it does nothing.
     1. The page's language is fixed by its URL: stored before the page scripts read it.
     2. With <base>, a bare "#section" link would leave the page: it is kept on the page.
     3. Links to the three pages stay on the Chinese pages, and the English button goes to the English URL. */
(function () {
  "use strict";
  var root = document.documentElement, lang = root.getAttribute("data-lang");
  if (lang !== "zh" && lang !== "en") return;
  var page = root.getAttribute("data-page") || "";
  var PAGES = { "": 1, "index.html": 1, "latest.html": 1, "dashboard.html": 1, "investors.html": 1 };
  try { window.localStorage.setItem("aod.lang", lang); } catch (e) { /* storage blocked: the page scripts fall back to the browser language */ }

  var base = new URL(document.baseURI);            // the site root
  function english(hash) { return base.pathname + page + "?lang=en" + (hash || ""); }

  document.addEventListener("click", function (ev) {
    if (ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var t = ev.target, a = t && t.closest ? t.closest("a[href]") : null;
    var btn = t && t.closest ? t.closest("#lang-en, #dash-lang-en") : null;
    if (btn && lang === "zh") {                     // 3: English lives at the English URL
      ev.preventDefault(); ev.stopImmediatePropagation();
      location.href = english(location.hash);
      return;
    }
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var raw = a.getAttribute("href") || "";
    if (raw.charAt(0) === "#") {                    // 2: stay on this page
      ev.preventDefault();
      if (location.hash === raw) { var el = document.getElementById(raw.slice(1)); if (el && el.scrollIntoView) el.scrollIntoView(); }
      else location.hash = raw;
      return;
    }
    var u;
    try { u = new URL(a.href); } catch (e) { return; }
    if (u.origin !== location.origin || u.pathname.indexOf(base.pathname) !== 0) return;
    var rest = u.pathname.slice(base.pathname.length);
    if (!(rest in PAGES) || /[?&]lang=/.test(u.search)) return;
    ev.preventDefault();                            // 3: the same page, in Chinese
    var file = rest === "index.html" || rest === "latest.html" ? "" : rest;
    var here = location.pathname === base.pathname + "zh/" + file || location.pathname === base.pathname + "zh/" + (file || "index.html");
    if (here && u.hash && u.search === location.search) { location.hash = u.hash; return; }
    location.href = base.pathname + "zh/" + file + u.search + u.hash;
  }, true);
})();
