/* OpenCard DB site: live meta, client-side card search, copy buttons.
 * Search reads the jsDelivr catalog in the browser: instant, and it never
 * touches the API's per-IP rate limit while someone types.
 */
(function () {
  "use strict";

  var REPO = "thedavidweng/opencard-db";
  var API = "https://opencard-db.davidweng.workers.dev";
  var CARDS_URL = "https://cdn.jsdelivr.net/gh/" + REPO + "@main/exports/cards-all.json";
  var VERSION_URL = "https://data.jsdelivr.com/v1/packages/gh/" + REPO + "/resolved?specifier=latest";
  var PAGE = 20;
  var Search = window.OpenCardSearch;
  var NETWORKS = Search.NETWORKS, TIERS = Search.TIERS, COUNTRIES = Search.COUNTRIES, STATUS = Search.STATUS;
  var money = Search.money, fee = Search.fee, isNum = Search.isNum, text = Search.text, pct = Search.pct;
  var longDate = Search.longDate, period = Search.period, rate = Search.rate, linkText = Search.linkText, bonusAmount = Search.bonusAmount;
  var aprRange = Search.aprRange, amountPeriod = Search.amountPeriod, listCountries = Search.listCountries, tierName = Search.tierName;
  var COUNTRY_SHORT = { us: "US", ca: "Canada", cn: "China" };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls; if (text != null) n.textContent = text;
    return n;
  }
  function getJSON(url) {
    return fetch(url, { headers: { Accept: "application/json" } }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  /* ---------- Live meta ---------- */
  var meta = { count: null, countries: null, version: null, built: null };
  function renderMeta() {
    if (meta.version) {
      $all('[data-live="tag"]').forEach(function (n) { n.textContent = "v" + meta.version; });
      $all('[data-live="version"]').forEach(function (n) {
        n.textContent = "v" + meta.version;
        n.setAttribute("aria-label", "Latest release, v" + meta.version); n.hidden = false;
      });
    }
    if (meta.count != null) {
      var facts = meta.count.toLocaleString("en-US") + " cards" +
        (meta.countries && meta.countries.length ? " from " + listCountries(meta.countries) : "");
      $all('[data-live="facts"]').forEach(function (n) {
        n.textContent = (meta.version ? "The latest release is v" + meta.version + ". " : "") + "The catalog holds " + facts + "."; n.hidden = false;
      });
    }
    if (meta.built) {
      var d = new Date(meta.built);
      if (!isNaN(d)) {
        $all('[data-live="built"]').forEach(function (n) { n.textContent = "Catalog built " + d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) + "."; });
      }
    }
    if (meta.count != null && input) {
      var narrow = window.matchMedia && window.matchMedia("(max-width: 560px)").matches;
      input.placeholder = "Search " + meta.count.toLocaleString("en-US") + " cards" + (narrow ? "" : " by name, issuer, network or country");
    }
  }

  function loadMeta() {
    getJSON(API + "/v1/meta").then(function (m) {
      if (typeof m.card_count === "number") meta.count = m.card_count;
      if (Array.isArray(m.countries)) meta.countries = m.countries;
      meta.built = m.generated_at || null;
      renderMeta();
    }).catch(function () { /* keep the static fallback text */ });
    getJSON(VERSION_URL).then(function (v) {
      if (v && typeof v.version === "string" && /^\d+\.\d+\.\d+/.test(v.version)) {
        meta.version = v.version;
        renderMeta();
      }
    }).catch(function () {});
  }

  /* ---------- Search ---------- */
  var input = $("#q");
  var list = $("#results");
  var more = $("#results-more");
  var status = $("#search-status");
  var examples = $("#examples");

  var engine = null;     // OpenCardSearch.createIndex result
  var cards = null;      // engine.entries
  var loading = null;    // Promise
  var loadError = false;
  var lastQuery = "";
  var shown = PAGE;
  var timer = 0;

  function loadCards() {
    if (cards) return Promise.resolve(cards);
    if (loading) return loading;
    loadError = false;
    loading = getJSON(CARDS_URL).then(function (data) {
      if (!Array.isArray(data)) throw new Error("Unexpected catalog format");
      engine = Search.createIndex(data);
      cards = engine.entries;
      return cards;
    }).catch(function (e) {
      loadError = true;
      throw e;
    }).finally(function () { loading = null; });
    return loading;
  }

  function jsonURL(id) { return API + "/v1/cards/" + encodeURIComponent(id); }
  function cardURL(id) {
    var u = new URL(location.href);
    if (id) u.searchParams.set("card", id); else u.searchParams.delete("card");
    u.hash = "";
    return u.pathname + u.search;
  }
  function sourcePath(card) {
    var slug = card.id.indexOf(card.country + "-") === 0 ? card.id.slice(card.country.length + 1) : card.id;
    return "https://github.com/" + REPO + "/blob/main/data/" + card.country + "/" + slug + ".json";
  }

  function renderCardArt(card, opts) {
    var modal = !!(opts && opts.modal);
    var box = el("div", modal ? "cm-art" : "art"), url = card.image && typeof card.image.url === "string" ? card.image.url : "", ph = el("div", modal ? "cm-ph" : "ph");
    var network = card.network && card.network !== "other" ? NETWORKS[card.network] || "" : "";
    if (!modal || network) ph.appendChild(el("span", null, network));
    // The API substitutes a generic placeholder for missing art; the static export leaves url null.
    if (url && !/\/v1\/assets\/default-card\./.test(url)) {
      var img = new Image();
      img.alt = modal ? card.name + " card art" : "";
      if (!modal) img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.width = modal ? 304 : 152; img.height = modal ? 192 : 96;
      img.onload = function () { img.className = "loaded"; };
      img.onerror = function () { img.remove(); };
      img.src = url;
      box.appendChild(img);
    }
    box.appendChild(ph);
    return box;
  }

  function row(card) {
    var li = el("li", "result"), main = el("div", "r-main"), name = el("a", "r-name", card.name);
    li.appendChild(renderCardArt(card));
    name.href = cardURL(card.id);
    name.setAttribute("aria-describedby", "m-" + card.id);
    name.setAttribute("aria-haspopup", "dialog");
    name.addEventListener("click", function (e) {
      // Modified clicks keep their browser meaning (new tab, new window).
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openCard(card, true);
    });
    main.appendChild(name);
    var m = el("div", "r-meta");
    m.id = "m-" + card.id;
    var tier = tierName(card);
    m.appendChild(el("span", null, [card.issuer, COUNTRY_SHORT[card.country] || card.country.toUpperCase()].join(" · ")));
    m.appendChild(el("span", null, [NETWORKS[card.network] || card.network, tier].filter(Boolean).join(" ")));
    m.appendChild(el("span", null, fee(card)));
    // Status only when it's notable; "Active" on every row is noise.
    if (card.status !== "active") m.appendChild(el("span", "status", STATUS[card.status] || card.status));
    main.appendChild(m);
    li.appendChild(main);
    var links = el("div", "r-links"), a1 = el("a", null, "JSON"), a2 = el("a", null, "Source");
    a1.href = jsonURL(card.id); a1.target = "_blank"; a1.rel = "noopener";
    a1.setAttribute("aria-label", "API JSON for " + card.name);
    a2.href = sourcePath(card); a2.target = "_blank"; a2.rel = "noopener";
    a2.setAttribute("aria-label", "Source file for " + card.name + " on GitHub");
    links.appendChild(a1);
    links.appendChild(a2);
    li.appendChild(links);
    return li;
  }

  function setStatus(text, srOnly) {
    status.textContent = text || "";
    status.classList.toggle("sr-only", !!srOnly);
  }

  function showSkeleton() {
    list.textContent = "";
    for (var i = 0; i < 3; i++) {
      var li = el("li", "result skeleton");
      li.setAttribute("aria-hidden", "true");
      li.appendChild(el("div", "art"));
      var m = el("div", "r-main");
      m.appendChild(el("span", "bar"));
      m.appendChild(el("span", "bar"));
      li.appendChild(m);
      list.appendChild(li);
    }
    list.hidden = false;
    more.hidden = true;
  }
  function showMessage(html) {
    list.textContent = "";
    var li = el("li", "empty");
    li.appendChild(html);
    list.appendChild(li);
    list.hidden = false;
    more.hidden = true;
  }

  function noResults(q) {
    var f = document.createDocumentFragment();
    var p1 = el("p");
    p1.appendChild(document.createTextNode("Nothing matched "));
    p1.appendChild(el("strong", null, "\u201c" + q + "\u201d"));
    p1.appendChild(document.createTextNode("."));
    var p2 = el("p");
    p2.appendChild(document.createTextNode("Try searching by issuer or network instead. If the card is missing, you can "));
    var a = el("a", null, "request it");
    a.href = "https://github.com/" + REPO + "/issues/new?template=add-card.yml";
    p2.appendChild(a);
    p2.appendChild(document.createTextNode("."));
    f.appendChild(p1); f.appendChild(p2);
    showMessage(f);
  }
  function errorState() {
    var f = document.createDocumentFragment();
    f.appendChild(el("p", null, "The catalog couldn\u2019t be loaded. Check your connection and try again."));
    var b = el("button", "btn", "Retry");
    b.type = "button";
    b.addEventListener("click", function () { run(true); input.focus(); });
    f.appendChild(b);
    showMessage(f);
    setStatus("");
  }

  function render(q) {
    var res = engine.search(q);
    if (!res.length) {
      noResults(q.trim());
      setStatus("0 cards", true);
      return;
    }
    list.textContent = "";
    var n = Math.min(shown, res.length);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) frag.appendChild(row(res[i]));
    list.appendChild(frag);
    list.hidden = false;
    setStatus(res.length === 1 ? "1 card" : res.length.toLocaleString("en-US") + " cards" + (n < res.length ? ", showing " + n : ""));
    if (n < res.length) {
      more.textContent = "";
      var b = el("button", null, "Show all " + res.length.toLocaleString("en-US"));
      b.type = "button";
      b.addEventListener("click", function () {
        shown = Infinity;
        var keep = n;
        render(input.value);
        var next = list.children[keep];
        var link = next && next.querySelector(".r-name");
        if (link) link.focus();
      });
      more.appendChild(b);
      more.hidden = false;
    } else more.hidden = true;
  }
  function syncURL(q) {
    try {
      var u = new URL(location.href);
      if (q) u.searchParams.set("q", q); else u.searchParams.delete("q");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) {}
  }

  function run(force) {
    var q = input.value;
    if (!force && q === lastQuery) return;
    lastQuery = q;
    shown = PAGE;
    syncURL(q.trim());
    if (!q.trim()) {
      list.hidden = true; list.textContent = "";
      more.hidden = true;
      examples.hidden = false;
      setStatus("");
      return;
    }
    examples.hidden = true;
    if (cards) { render(q); return; }
    showSkeleton();
    setStatus("Loading catalog\u2026");
    loadCards().then(function () {
      if (input.value === q) render(q);
    }).catch(function () { if (input.value === q) errorState(); });
  }

  function schedule() {
    clearTimeout(timer);
    // Already-loaded data searches in well under a millisecond; the short
    // debounce only coalesces bursts of keystrokes.
    timer = setTimeout(run, cards ? 60 : 120);
  }
  function rowLinks() { return $all(".result:not(.skeleton) .r-name", list); }
  function focusRow(i) {
    var links = rowLinks();
    if (!links.length) return;
    if (i < 0) { input.focus(); return; }
    links[Math.min(i, links.length - 1)].focus();
  }

  if (input) {
    input.addEventListener("input", schedule);
    // On small screens, bring the field to the top so results have room.
    input.addEventListener("input", function () {
      if (window.matchMedia && window.matchMedia("(max-width: 720px)").matches && input.getBoundingClientRect().top > 120) {
        input.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    }, { once: true });
    input.addEventListener("focus", function () { loadCards().catch(function () {}); }, { once: true });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); run(); focusRow(0); }
      else if (e.key === "Enter") {
        e.preventDefault();
        clearTimeout(timer); run();
        var first = rowLinks()[0];
        if (first && cards) first.click();
      } else if (e.key === "Escape") {
        if (input.value) { input.value = ""; run(); } else { input.blur(); }
      }
    });
    list.addEventListener("keydown", function (e) {
      var links = rowLinks();
      var i = links.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); if (i < links.length - 1) focusRow(i + 1); else if (!more.hidden) more.querySelector("button").focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusRow(i - 1); }
      else if (e.key === "Home") { e.preventDefault(); focusRow(0); }
      else if (e.key === "End") { e.preventDefault(); focusRow(links.length - 1); }
      else if (e.key === "Escape") { e.preventDefault(); input.focus(); input.select(); }
      else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        // Typing from a result goes back to the input.
        input.focus();
      }
    });
    more.addEventListener("keydown", function (e) {
      if (e.key === "ArrowUp") { e.preventDefault(); focusRow(rowLinks().length - 1); }
    });
    $all("a[data-q]", examples).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        input.value = b.getAttribute("data-q");
        input.focus();
        run();
      });
    });
    document.addEventListener("keydown", function (e) {
      var t = e.target;
      var typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (modal && modal.open) return;
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
    var initial = "";
    try { initial = new URLSearchParams(location.search).get("q") || ""; } catch (e) {}
    if (initial) { input.value = initial; run(); }
    else {
      // Warm the catalog once the page is idle so the first keystroke is instant.
      var warm = function () { loadCards().catch(function () {}); };
      if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 4000 });
      else setTimeout(warm, 2500);
    }
  }

  /* ---------- Card details ---------- */
  var modal = $("#card-modal");
  var modalBody = modal && $(".cm-body", modal);
  var opener = null;
  var baseTitle = document.title;
  var pressedBackdrop = false;
  var CREDIT = { excellent: "Excellent", good_to_excellent: "Good to excellent", good: "Good", fair: "Fair", limited: "Limited or no credit history" };

  function extLink(url, label) {
    if (!/^https?:\/\//i.test(url || "")) return null;
    var a = el("a", null, label || linkText(url));
    a.href = url; a.target = "_blank"; a.rel = "noopener";
    return a;
  }
  function note(s) { return text(s) ? el("p", "cm-note", text(s)) : null; }

  function details(card) {
    var frag = document.createDocumentFragment(), head = el("header", "cm-head"), titles = el("div", "cm-titles");
    head.appendChild(renderCardArt(card, { modal: true }));
    var h = el("h2", null, card.name);
    h.id = "cm-title"; h.tabIndex = -1; titles.appendChild(h);
    var names = card.localized_names || {};
    Object.keys(names).forEach(function (lang) {
      var n = text(names[lang]);
      if (n && n !== card.name) { var p = el("p", "cm-alt", n); p.lang = lang; titles.appendChild(p); }
    });
    var tier = tierName(card);
    var network = [NETWORKS[card.network] || card.network, tier].filter(Boolean).join(" ");
    var sub = [card.issuer, network === card.issuer ? "" : network, COUNTRIES[card.country] || (card.country || "").toUpperCase()].filter(Boolean);
    var subLine = el("p", "cm-sub");
    sub.forEach(function (s, i) {
      if (i) subLine.appendChild(document.createTextNode(" \u00b7 "));
      subLine.appendChild(el("span", null, s));
    });
    titles.appendChild(subLine);
    head.appendChild(titles);
    frag.appendChild(head);

    var dl = el("dl", "cm-fields");
    function add(label, parts) {
      parts = parts.filter(Boolean);
      if (!parts.length) return;
      var row = el("div"), dd = el("dd");
      row.appendChild(el("dt", null, label));
      parts.forEach(function (p) { dd.appendChild(typeof p === "string" ? el("p", null, p) : p); });
      row.appendChild(dd); dl.appendChild(row);
    }

    if (card.status && card.status !== "active") {
      var st = [STATUS[card.status] || card.status];
      if (text(card.discontinued_date)) st.push(note("Discontinued " + longDate(card.discontinued_date) + "."));
      if (text(card.replaced_by)) {
        var next = engine && engine.cardsById.get(card.replaced_by);
        var p = el("p", "cm-note", "Replaced by ");
        var a = el("a", null, next ? next.name : card.replaced_by);
        a.href = cardURL(card.replaced_by);
        if (next) a.addEventListener("click", function (e) { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); openCard(next, true); } });
        p.appendChild(a); p.appendChild(document.createTextNode("."));
        st.push(p);
      }
      add("Status", st);
    }
    var f = card.annual_fee;
    if (f && isNum(f.amount)) {
      var cur = f.currency || "USD";
      var feeParts = [f.amount === 0 ? "None" : money(f.amount, cur) + " a year"];
      if (isNum(f.first_year) && f.first_year !== f.amount) feeParts.push(note((f.first_year === 0 ? "Waived" : money(f.first_year, cur)) + " in the first year."));
      feeParts.push(note(f.waiver_conditions));
      add("Annual fee", feeParts);
    }

    var apr = card.apr || {};
    var buy = aprRange(apr.purchase), cash = aprRange(apr.cash_advance);
    if (buy) add("Purchase APR", [buy, cash ? null : note(apr.notes)]);
    if (cash) add("Cash advance APR", [cash, note(apr.notes)]);
    var fx = card.fx_fee;
    if (fx && isNum(fx.percent)) add("Foreign transaction fee", [fx.percent === 0 ? "None" : pct(fx.percent), fx.percent === 0 ? null : note(fx.notes)]);
    var r = card.rewards;
    if (r) {
      var cats = Array.isArray(r.categories) ? r.categories.filter(function (c) { return c && text(c.label); }) : [];
      var base = r.base_rate && rate(r.base_rate.points_per_dollar, r);
      if (cats.length || base) {
        var ul = el("ul", "cm-rates");
        var item = function (rt, label, cap) {
          var li = el("li"), t = el("span", null, label);
          li.appendChild(el("span", "cm-rate", rt || ""));
          if (cap) t.appendChild(el("span", "cm-cap", cap));
          li.appendChild(t); ul.appendChild(li);
        };
        cats.forEach(function (c) {
          var cap = c.cap && isNum(c.cap.amount) ? amountPeriod(c.cap.amount, c.cap.currency || (card.annual_fee && card.annual_fee.currency), c.cap.period) : "";
          item(rate(c.points_per_dollar, r), c.label, cap);
        });
        if (base) item(base, cats.length ? "Everything else" : "All purchases", "");
        var earn = text(r.currency_label) && r.currency !== "none" ? el("p", null, r.currency_label) : null;
        add("Rewards", [earn, ul]);
      }
      add("Redemption", [text(r.redemption_notes)]);
    }

    var b = card.signup_bonus;
    if (b) {
      var amt = bonusAmount(b);
      var desc = text(b.description);
      var spend = !desc && isNum(b.spend_required) ? note("After " + money(b.spend_required, b.spend_currency) + " in purchases" + (isNum(b.months) ? " within " + b.months + " months." : ".")) : null;
      if (amt || desc) add("Signup bonus", [amt, amt ? note(desc) : desc, spend, text(b.as_of) ? note("As of " + longDate(b.as_of) + ".") : null]);
    }
    var list = function (items) {
      if (!items.length) return null;
      var ul = el("ul", "cm-list");
      items.forEach(function (it) {
        var li = el("li");
        li.appendChild(el("p", null, it[0]));
        if (it[1]) li.appendChild(note(it[1]));
        ul.appendChild(li);
      });
      return ul;
    };
    var bens = (Array.isArray(card.benefits) ? card.benefits : []).filter(function (x) { return x && text(x.title); }).map(function (x) { return [x.title, text(x.description)]; });
    add("Benefits", [list(bens)]);

    var tp = card.travel_perks || {};
    var perks = [];
    var credit = function (c) { return c && isNum(c.amount) ? amountPeriod(c.amount, c.currency, c.period) : ""; };
    if (tp.lounge_access && (text(tp.lounge_access.program) || text(tp.lounge_access.notes))) {
      var visits = isNum(tp.lounge_access.visits_per_year) ? tp.lounge_access.visits_per_year + " visits a year" : "";
      perks.push(["Lounge access", [text(tp.lounge_access.program), visits, text(tp.lounge_access.notes)].filter(Boolean).join(". ").replace(/\.\./g, ".")]);
    }
    if (credit(tp.tsa_precheck_credit)) perks.push(["TSA PreCheck credit", credit(tp.tsa_precheck_credit)]);
    if (credit(tp.global_entry_credit)) perks.push(["Global Entry credit", credit(tp.global_entry_credit)]);
    if (text(tp.free_checked_bags)) perks.push(["Free checked bags", tp.free_checked_bags]);
    if (text(tp.hotel_status)) perks.push(["Hotel status", tp.hotel_status]);
    (Array.isArray(tp.other) ? tp.other : []).forEach(function (o) {
      // The fee row already covers this one.
      if (text(o) && !(fx && fx.percent === 0 && /^no foreign transaction fees?\.?$/i.test(o.trim()))) perks.push([o.trim(), ""]);
    });
    add("Travel", [list(perks)]);
    var cr = card.credit_required;
    if (cr && (CREDIT[cr.score_band] || text(cr.notes))) add("Credit required", [CREDIT[cr.score_band] || null, CREDIT[cr.score_band] ? note(cr.notes) : text(cr.notes)]);
    add("Notes", [text(card.notes)]);
    var src = (Array.isArray(card.sources) ? card.sources : []).map(function (u) { return extLink(u); }).filter(Boolean);
    if (src.length) {
      var sl = el("ul", "cm-links");
      src.forEach(function (a) { var li = el("li"); li.appendChild(a); sl.appendChild(li); });
      add("Sources", [sl]);
    }
    add("Official page", [extLink(card.official_url)]);
    add("Last verified", [longDate(card.last_verified)]);
    frag.appendChild(dl);

    var foot = el("footer", "cm-foot");
    var j = el("a", null, "View JSON");
    j.href = jsonURL(card.id); j.target = "_blank"; j.rel = "noopener";
    foot.appendChild(j);
    frag.appendChild(foot);
    return frag;
  }

  function depth() { return (history.state && history.state.cardDepth) || 0; }
  function openCard(card, push) {
    if (!modal || typeof modal.showModal !== "function") { location.href = jsonURL(card.id); return; }
    modalBody.textContent = "";
    modalBody.appendChild(details(card));
    if (push) history.pushState({ cardDepth: depth() + 1 }, "", cardURL(card.id));
    document.title = card.name + " \u00b7 OpenCard DB";
    if (!modal.open) {
      opener = document.activeElement;
      document.documentElement.classList.add("modal-open");
      modal.showModal();
    }
    modal.scrollTop = 0;
    $(".cm-sheet", modal).scrollTop = 0;
    $("#cm-title", modal).focus({ preventScroll: true });
  }

  function cardFromURL() {
    try { return new URLSearchParams(location.search).get("card") || ""; } catch (e) { return ""; }
  }
  function findCard(id) {
    return engine && engine.cardsById.get(id) ? engine.cardsById.get(id) : null;
  }

  if (modal) {
    $(".cm-close", modal).addEventListener("click", function () { modal.close(); });
    modal.addEventListener("mousedown", function (e) { pressedBackdrop = e.target === modal; });
    modal.addEventListener("click", function (e) {
      if (e.target === modal && pressedBackdrop) modal.close();
      pressedBackdrop = false;
    });
    modal.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var f = $all("a[href], button:not([disabled])", modal);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === $("#cm-title", modal))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    modal.addEventListener("close", function () {
      document.documentElement.classList.remove("modal-open");
      document.title = baseTitle;
      if (cardFromURL()) {
        // Closed by the user rather than by Back: unwind the entries the modal added.
        var d = depth();
        if (d > 0) history.go(-d);
        else history.replaceState(null, "", cardURL(null));
      }
      var back = opener && document.contains(opener) ? opener : input;
      opener = null;
      if (back) back.focus({ preventScroll: true });
    });
    window.addEventListener("popstate", function () {
      var id = cardFromURL();
      var card = id && findCard(id);
      if (card) openCard(card, false);
      else if (modal.open) modal.close();
    });
    var deep = cardFromURL();
    if (deep) {
      loadCards().then(function () {
        var card = findCard(deep);
        // Keep the page itself underneath, so Back closes the card and stays here.
        history.replaceState(null, "", cardURL(null));
        if (card) {
          history.pushState({ cardDepth: 1 }, "", cardURL(card.id));
          openCard(card, false);
        }
      }).catch(function () { history.replaceState(null, "", cardURL(null)); });
    }
  }

  /* ---------- Copy buttons ---------- */
  $all("[data-copy]").forEach(function (box) {
    var btn = $(".copy", box);
    if (!btn) return;
    btn.setAttribute("aria-label", "Copy to clipboard");
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-copy-text") || $("pre", box).textContent.trim();
      var done = function () {
        btn.textContent = "Copied";
        btn.setAttribute("data-state", "done");
        setTimeout(function () { btn.textContent = "Copy"; btn.removeAttribute("data-state"); }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    });
  });

  loadMeta();
})();
