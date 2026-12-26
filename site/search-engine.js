/* Pure search and formatting engine for the OpenCard DB static site. */
(function (root) {
  "use strict";

  var NETWORKS = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", unionpay: "UnionPay", other: "Other network" };
  var TIERS = { classic: "Classic", standard: "Standard", traditional: "Traditional", signature: "Signature", infinite: "Infinite", platinum: "Platinum", world: "World", world_elite: "World Elite", world_legend: "World Legend", diamond: "Diamond", infinite_privilege: "Infinite Privilege", gold: "Gold" };
  var ALIASES = {
    mastercard: { world_elite: ["wemc", "wem"], world: ["wmc"], world_legend: ["wlmc"] },
    visa: { infinite: ["vi"], infinite_privilege: ["vip"], signature: ["vs"] },
    amex: { "*": ["amex"] }
  };
  var TIER_ALIASES = { platinum: ["plat"] };
  var COUNTRIES = { us: "United States", ca: "Canada", cn: "China" };
  var STATUS = { active: "Active", discontinued: "Discontinued", invite_only: "Invite only", unknown: "Status unknown" };
  var NON_ASCII = /[^\x00-\x7f]/;

  function norm(s) {
    return String(s == null ? "" : s)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[®™©]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function aliases(card) {
    var byNetwork = ALIASES[card.network] || {};
    return [].concat(byNetwork["*"] || [], byNetwork[card.network_tier] || [], TIER_ALIASES[card.network_tier] || []);
  }

  function indexCard(card) {
    var tier = card.network_tier && card.network_tier !== "none" ? TIERS[card.network_tier] || card.network_tier : "";
    var fields = {
      name: norm(card.name),
      issuer: norm([card.issuer, card.issuer_id].join(" ")),
      other: norm([
        NETWORKS[card.network] || card.network, card.network, tier,
        card.country, COUNTRIES[card.country], card.country === "us" ? "usa" : "",
        card.id, STATUS[card.status], card.segment, card.type,
        card.rewards && card.rewards.currency_label,
        aliases(card).join(" "),
        card.localized_names ? Object.keys(card.localized_names).map(function (k) { return card.localized_names[k]; }).join(" ") : ""
      ].join(" "))
    };
    return {
      card: card,
      f: fields,
      padded: { name: " " + fields.name, issuer: " " + fields.issuer, other: " " + fields.other },
      words: " " + fields.name + " " + fields.issuer + " " + fields.other + " ",
      index: -1
    };
  }

  function hasWordPrefix(paddedText, token) {
    return paddedText.indexOf(" " + token) !== -1;
  }

  function scoreEntry(entry, tokens, phrase) {
    var total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (hasWordPrefix(entry.padded.name, t)) total += 10;
      else if (hasWordPrefix(entry.padded.issuer, t)) total += 6;
      else if (hasWordPrefix(entry.padded.other, t)) total += 3;
      else if ((t.length >= 3 || NON_ASCII.test(t)) && entry.words.indexOf(t) !== -1) total += NON_ASCII.test(t) ? 8 : 1;
      else return 0;
    }
    if (entry.f.name.indexOf(phrase) === 0) total += 12;
    else if (hasWordPrefix(entry.padded.name, phrase)) total += 6;
    if (entry.card.status === "active") total += 2;
    return total;
  }

  function isAscii(s) {
    for (var i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return false;
    return true;
  }

  function addPosting(map, key, cardIndex) {
    var posting = map.get(key);
    if (!posting) map.set(key, posting = []);
    posting.push(cardIndex);
  }

  function addWordIndexes(entry, cardIndex, wordPostings, trigramPostings) {
    var seenWords = new Set();
    var seenTrigrams = new Set();
    var fields = [entry.f.name, entry.f.issuer, entry.f.other];
    for (var f = 0; f < fields.length; f++) {
      var words = fields[f].split(" ");
      for (var i = 0; i < words.length; i++) {
        var word = words[i];
        if (!word || seenWords.has(word)) continue;
        seenWords.add(word);
        addPosting(wordPostings, word, cardIndex);
        if (word.length < 3) continue;
        for (var pos = 0; pos <= word.length - 3; pos++) {
          var trigram = word.slice(pos, pos + 3);
          if (seenTrigrams.has(trigram) || !isAscii(trigram)) continue;
          seenTrigrams.add(trigram);
          addPosting(trigramPostings, trigram, cardIndex);
        }
      }
    }
  }

  function lowerBound(words, target) {
    var lo = 0;
    var hi = words.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (words[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function prefixSuccessor(token) {
    return token.slice(0, -1) + String.fromCharCode(token.charCodeAt(token.length - 1) + 1);
  }

  function nextStamp(index) {
    if (index.stamp === 4294967295) {
      index.candidateStamps.fill(0);
      index.stamp = 0;
    }
    index.stamp += 1;
    return index.stamp;
  }

  function stampPostings(posting, index, stamp, out) {
    if (!posting) return;
    for (var i = 0; i < posting.length; i++) {
      var cardIndex = posting[i];
      if (index.candidateStamps[cardIndex] === stamp) continue;
      index.candidateStamps[cardIndex] = stamp;
      out.push(cardIndex);
    }
  }

  function asciiCandidates(index, token) {
    var stamp = nextStamp(index);
    var out = [];
    var start = lowerBound(index.sortedWords, token);
    var end = lowerBound(index.sortedWords, prefixSuccessor(token));
    for (var i = start; i < end; i++) stampPostings(index.wordPostings[i], index, stamp, out);
    if (token.length >= 3) stampPostings(index.trigramPostings.get(token.slice(0, 3)), index, stamp, out);
    return out;
  }

  function compareScored(a, b) {
    return b.s - a.s || a.e.card.name.localeCompare(b.e.card.name) || a.e.index - b.e.index;
  }

  function searchIndex(index, q) {
    var phrase = norm(q);
    if (!phrase) return [];
    var tokens = phrase.split(" ");
    var scan = null;
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (NON_ASCII.test(token)) continue;
      var candidates = asciiCandidates(index, token);
      if (!candidates.length) return [];
      if (!scan || candidates.length < scan.length) scan = candidates;
    }
    var entries = index.entries;
    var count = scan ? scan.length : entries.length;
    var out = [];
    for (var n = 0; n < count; n++) {
      var entry = entries[scan ? scan[n] : n];
      var s = scoreEntry(entry, tokens, phrase);
      if (s > 0) out.push({ s: s, e: entry });
    }
    out.sort(compareScored);
    return out.map(function (x) { return x.e.card; });
  }

  function createIndex(cards) {
    var entries = cards.map(function (card, i) {
      var entry = indexCard(card);
      entry.index = i;
      return entry;
    });
    var cardsById = new Map();
    var wordMap = new Map();
    var trigramMap = new Map();
    entries.forEach(function (entry, i) {
      cardsById.set(entry.card.id, entry.card);
      addWordIndexes(entry, i, wordMap, trigramMap);
    });
    var wordEntries = Array.from(wordMap.entries()).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    var trigramPostings = new Map();
    trigramMap.forEach(function (posting, trigram) { trigramPostings.set(trigram, Uint32Array.from(posting)); });
    var index = {
      entries: entries,
      cardsById: cardsById,
      sortedWords: wordEntries.map(function (item) { return item[0]; }),
      wordPostings: wordEntries.map(function (item) { return Uint32Array.from(item[1]); }),
      trigramPostings: trigramPostings,
      candidateStamps: new Uint32Array(entries.length),
      stamp: 0
    };
    index.search = function (q) { return searchIndex(index, q); };
    return index;
  }

  var moneyFormatters = {};

  function money(n, currency) {
    var cur = currency || "USD";
    var decimals = n % 1 ? 2 : 0;
    var key = cur + ":" + decimals;
    try {
      var fmt = moneyFormatters[key];
      if (!fmt) {
        fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: cur, minimumFractionDigits: decimals, maximumFractionDigits: 2 });
        moneyFormatters[key] = fmt;
      }
      return fmt.format(n);
    } catch (e) { return n.toLocaleString("en-US") + " " + cur; }
  }

  function fee(card) {
    var f = card.annual_fee;
    if (!f || typeof f.amount !== "number") return "Annual fee not listed";
    if (f.amount === 0) return money(0, f.currency) + " annual fee";
    var s = money(f.amount, f.currency) + " annual fee";
    if (f.first_year === 0) s += ", " + money(0, f.currency) + " in the first year";
    return s;
  }

  function isNum(n) { return typeof n === "number" && isFinite(n); }
  function text(s) { return typeof s === "string" && s.trim() ? s.trim() : ""; }
  function pct(n) { return (+n.toFixed(2)).toString() + "%"; }

  function countryOrder(c) { var i = ["us", "ca", "cn"].indexOf(c); return i < 0 ? 99 : i; }

  function listCountries(codes) {
    var names = codes.slice().sort(function (a, b) { return countryOrder(a) - countryOrder(b); }).map(function (c) {
      return c === "us" ? "the US" : (COUNTRIES[c] || c.toUpperCase());
    });
    return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  function tierName(card) {
    return card.network_tier && card.network_tier !== "none" ? TIERS[card.network_tier] || card.network_tier : "";
  }

  function longDate(s) {
    if (!text(s)) return "";
    var d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + "T00:00:00Z" : s);
    return isNaN(d) ? s : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  }

  var PERIODS = {
    month: "a month", monthly: "a month", quarter: "a quarter", calendar_quarter: "a calendar quarter",
    year: "a year", calendar_year: "a calendar year", billing_cycle: "a billing cycle",
    anniversary_year: "an account year", account_year: "an account year", per_account_year: "an account year",
    account_anniversary_year: "an account year", first_6_months: "in the first 6 months"
  };

  function period(p) {
    p = text(p);
    if (!p) return "";
    var head = p.split(",")[0].trim();
    if (PERIODS[head]) return PERIODS[head] + p.slice(head.length);
    if (PERIODS[p]) return PERIODS[p];
    return /^(every|per|in|a|an|each)\b/i.test(p) ? p : "per " + p.replace(/_/g, " ");
  }

  function rate(n, rewards) {
    if (!isNum(n)) return "";
    var t = rewards.rate_type;
    var cash = t === "cashback_percent" || (!t && /cash/i.test(rewards.currency || ""));
    return cash ? pct(n) : (+n.toFixed(2)) + "x";
  }

  function aprRange(r) {
    if (!r || (!isNum(r.min) && !isNum(r.max))) return "";
    var s = isNum(r.min) && isNum(r.max) ? (r.min === r.max ? pct(r.min) : pct(r.min) + " to " + pct(r.max)) : isNum(r.min) ? "From " + pct(r.min) : "Up to " + pct(r.max);
    return s + (r.type === "variable" ? " variable" : r.type === "fixed" ? " fixed" : "");
  }

  function amountPeriod(amount, currency, value) {
    return "Up to " + money(amount, currency) + (period(value) ? " " + period(value) : "");
  }

  function linkText(url) {
    try {
      var u = new URL(url);
      var path = u.pathname.replace(/\/$/, "");
      var s = u.hostname.replace(/^www\./, "") + path;
      return s.length > 64 ? s.slice(0, 61) + "\u2026" : s;
    } catch (e) { return url; }
  }

  function bonusAmount(b) {
    if (!isNum(b.amount)) return "";
    var unit = text(b.unit);
    if (!unit || unit === "other") return "";
    var code = unit.match(/(^|[\s_])(usd|cad|cny)(?=$|[\s_])/i);
    if (code) {
      var rest = unit.replace(code[0], " ").replace(/_/g, " ").replace(/\s+/g, " ").trim();
      return money(b.amount, code[2].toUpperCase()) + (rest ? " " + rest.toLowerCase() : "");
    }
    return b.amount.toLocaleString("en-US") + " " + unit.replace(/_/g, " ");
  }

  var api = {
    NETWORKS: NETWORKS,
    TIERS: TIERS,
    ALIASES: ALIASES,
    TIER_ALIASES: TIER_ALIASES,
    COUNTRIES: COUNTRIES,
    STATUS: STATUS,
    PERIODS: PERIODS,
    norm: norm,
    aliases: aliases,
    indexCard: indexCard,
    hasWordPrefix: hasWordPrefix,
    scoreEntry: scoreEntry,
    createIndex: createIndex,
    searchIndex: searchIndex,
    money: money,
    fee: fee,
    isNum: isNum,
    text: text,
    pct: pct,
    longDate: longDate,
    period: period,
    rate: rate,
    aprRange: aprRange,
    amountPeriod: amountPeriod,
    listCountries: listCountries,
    tierName: tierName,
    linkText: linkText,
    bonusAmount: bonusAmount
  };
  root.OpenCardSearch = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    module.exports.OpenCardSearch = api;
    module.exports.default = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
