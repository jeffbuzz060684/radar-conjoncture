/*
 * Repères historiques pour le Radar Conjoncture, v11.2.
 * Logique pure, sans DOM ni réseau. Le module éclaire un apport exceptionnel :
 * il ne modifie ni les scores existants, ni les paliers, ni la cascade de versements.
 *
 * Méthode : cours courant / moyenne des 36 clôtures mensuelles précédentes.
 * Ce ratio est comparé aux 60 ratios mensuels précédents, calculés sans fuite.
 * Percentile <= 33 : bas de fourchette relatif ; >= 67 : haut ; sinon norme.
 * La moyenne 12 mois est affichée séparément et confirme seulement la stabilisation
 * d'un bas de fourchette. Minimum 96 clôtures mensuelles contiguës.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RadarHistorique = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var METHOD = {
    version: 1,
    maLong: 36,
    maShort: 12,
    ratioWindow: 60,
    minMonthly: 96,
    maxMonthly: 120,
    lowPercentile: 33,
    highPercentile: 67,
    maxDailyAgeDays: 10
  };

  var PROXIES = {
    actions: {
      kind: "price", symbol: "IWDA.AS",
      name: "iShares Core MSCI World UCITS ETF USD (Acc)",
      isin: "IE00B4L5Y983", currency: "EUR", market: "Euronext Amsterdam",
      note: "Proxy du marché monde en EUR, différent de DCAM. Le cours réel de DCAM reste à vérifier avant tout palier."
    },
    obligations: {
      kind: "price", symbol: "IEGA.AS",
      name: "iShares Core € Govt Bond UCITS ETF EUR (Dist)",
      isin: "IE00B4WXJJ64", currency: "EUR", market: "Euronext Amsterdam",
      note: "Proxy obligataire distribuant : son prix de part ne comprend pas les dividendes, à lire séparément. Ne pas confondre avec IEAG.AS."
    },
    or: {
      kind: "price", symbol: "XAD5.DE",
      name: "Xtrackers Physical Gold ETC (EUR)",
      isin: "DE000A1E0HR8", currency: "EUR", market: "Xetra",
      note: "Proxy ETC or physique en EUR, ni le spot ni Xetra-Gold."
    },
    crypto: {
      kind: "price", symbol: "BTC-EUR",
      name: "Bitcoin / euro", isin: "", currency: "EUR", market: "Yahoo Finance",
      note: "Proxy Bitcoin en EUR, pas un ETF. Forte volatilité et historique propre au Bitcoin."
    },
    monetaire: {
      kind: "carry", symbol: "", name: "Monétaire zone euro", isin: "", currency: "EUR", market: "",
      note: "Pas de moyenne de cours trompeuse : lire le taux de dépôt BCE, l'inflation et le rendement net."
    },
    immo: {
      kind: "carry", symbol: "", name: "Immobilier et SCPI", isin: "", currency: "EUR", market: "",
      note: "Pas de percentile de cours pour une SCPI : lire le carry, les frais, la décote, la dette et la liquidité."
    }
  };

  var PRICE_IDS = ["actions", "obligations", "or", "crypto"];
  var ALL_IDS = ["actions", "obligations", "or", "monetaire", "immo", "crypto"];
  var hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function isObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function finite(v) {
    return typeof v === "number" && isFinite(v) ? v : null;
  }

  function cleanString(v, max) {
    if (typeof v !== "string") return "";
    return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/\s+/g, " ").trim().slice(0, max);
  }

  function isRealDate(v) {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    var y = Number(v.slice(0, 4)), m = Number(v.slice(5, 7)), d = Number(v.slice(8, 10));
    if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function isRealMonth(v) {
    return typeof v === "string" && /^\d{4}-\d{2}$/.test(v) && isRealDate(v + "-01");
  }

  // Nombre de mois de a à b. Résultat positif si b est postérieur à a.
  function monthDiff(a, b) {
    if (!isRealMonth(a) || !isRealMonth(b)) return null;
    return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
      Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  }

  function validClose(v) {
    var n = finite(v);
    return n !== null && n > 0 && n <= 10000000 ? n : null;
  }

  function sanitizeMonthly(raw) {
    if (!Array.isArray(raw) || raw.length < METHOD.minMonthly || raw.length > METHOD.maxMonthly) return null;
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var r = raw[i];
      if (!isObject(r) || !isRealMonth(r.ym)) return null;
      var close = validClose(r.close);
      if (close === null) return null;
      if (i > 0 && monthDiff(out[i - 1].ym, r.ym) !== 1) return null;
      out.push({ ym: r.ym, close: close });
    }
    return out;
  }

  function sanitizeLatest(raw) {
    if (!isObject(raw) || !isRealDate(raw.date)) return null;
    var close = validClose(raw.close);
    if (close === null) return null;
    return { date: raw.date, close: close };
  }

  // L'identité affichée vient toujours de la liste blanche, jamais du JSON distant.
  function sanitizeAsset(id, raw) {
    var p = PROXIES[id];
    if (!p || p.kind !== "price" || !isObject(raw) || raw.kind !== "price") return null;
    if (raw.symbol !== p.symbol || raw.isin !== p.isin || raw.currency !== p.currency) return null;
    var monthly = sanitizeMonthly(raw.monthly);
    var latest = sanitizeLatest(raw.latest);
    var source = cleanString(raw.source, 240);
    if (!monthly || !latest || !source) return null;
    // Le cours quotidien appartient au mois qui suit la dernière clôture mensuelle.
    // Ainsi aucun cours n'entre deux fois dans le calcul et le mois courant n'est pas clos.
    if (monthDiff(monthly[monthly.length - 1].ym, latest.date.slice(0, 7)) !== 1) return null;
    var updatedAt = raw.updatedAt === undefined ? latest.date : raw.updatedAt;
    if (!isRealDate(updatedAt)) return null;
    return {
      kind: "price", symbol: p.symbol, name: p.name, isin: p.isin,
      currency: p.currency, market: p.market, note: p.note,
      source: source, updatedAt: updatedAt, monthly: monthly, latest: latest
    };
  }

  function sanitizePayload(raw) {
    if (!isObject(raw) || raw.version !== METHOD.version || !isObject(raw.assets)) return null;
    var keys = Object.keys(raw.assets);
    if (!keys.length) return null;
    for (var k = 0; k < keys.length; k++) {
      if (PRICE_IDS.indexOf(keys[k]) === -1) return null;
    }
    var generatedAt = cleanString(raw.generatedAt, 40);
    if (!generatedAt || !isFinite(Date.parse(generatedAt))) return null;
    var assets = {}, count = 0;
    for (var i = 0; i < PRICE_IDS.length; i++) {
      var id = PRICE_IDS[i];
      if (!hasOwn(raw.assets, id)) continue;
      var clean = sanitizeAsset(id, raw.assets[id]);
      // Une identité ou une série contradictoire invalide le payload au lieu de
      // produire un signal partiel silencieux.
      if (!clean) return null;
      assets[id] = clean;
      count++;
    }
    if (!count) return null;
    var warnings = [];
    if (Array.isArray(raw.warnings)) {
      for (var w = 0; w < Math.min(raw.warnings.length, 8); w++) {
        var text = cleanString(raw.warnings[w], 200);
        if (text) warnings.push(text);
      }
    }
    return { version: 1, generatedAt: generatedAt, assets: assets, warnings: warnings };
  }

  function mean(values) {
    if (!Array.isArray(values) || !values.length) return null;
    var total = 0;
    for (var i = 0; i < values.length; i++) {
      var n = finite(values[i]);
      if (n === null) return null;
      total += n;
    }
    return total / values.length;
  }

  function closes(monthly) {
    return monthly.map(function (r) { return r.close; });
  }

  // Ratio connu à la clôture du mois i, avec les 36 mois strictement précédents.
  function ratioAt(monthly, i) {
    if (i < METHOD.maLong || i >= monthly.length) return null;
    var base = mean(closes(monthly.slice(i - METHOD.maLong, i)));
    return base !== null && base > 0 ? monthly[i].close / base : null;
  }

  function signalOf(percentile) {
    if (percentile <= METHOD.lowPercentile) return "bas";
    if (percentile >= METHOD.highPercentile) return "haut";
    return "norme";
  }

  function calculateFromSeries(monthly, latest) {
    if (!Array.isArray(monthly) || monthly.length < METHOD.minMonthly || !isObject(latest)) return null;
    var n = monthly.length;
    var values = closes(monthly);
    var ma12 = mean(values.slice(n - METHOD.maShort, n));
    var ma36 = mean(values.slice(n - METHOD.maLong, n));
    var price = validClose(latest.close);
    if (ma12 === null || ma36 === null || ma36 <= 0 || price === null) return null;
    var ratio = price / ma36;
    var previous = [];
    for (var i = n - METHOD.ratioWindow; i < n; i++) {
      var r = ratioAt(monthly, i);
      if (r === null || !isFinite(r) || r <= 0) return null;
      previous.push(r);
    }
    if (previous.length !== METHOD.ratioWindow) return null;
    var lowerOrEqual = 0;
    for (var j = 0; j < previous.length; j++) {
      if (previous[j] <= ratio) lowerOrEqual++;
    }
    var percentile = 100 * lowerOrEqual / previous.length;
    var signal = signalOf(percentile);
    var confirmation = null;
    if (signal === "bas") confirmation = price >= ma12 ? "stabilisation" : "sans_confirmation";
    return {
      date: latest.date,
      price: price,
      ma12: ma12,
      ma36: ma36,
      ratio: ratio,
      percentile: percentile,
      signal: signal,
      confirmation: confirmation,
      historyLast: monthly[n - 1].ym,
      ratioCount: previous.length,
      monthlyCount: n
    };
  }

  function freshness(id, raw, nowMs) {
    var clean = sanitizeAsset(id, raw);
    if (!clean) return { ok: false, reason: "identite_ou_series_invalides" };
    var then = Date.parse(clean.latest.date + "T00:00:00Z");
    var now = new Date(typeof nowMs === "number" ? nowMs : Date.now());
    var today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    var ageDays = Math.round((today - then) / 86400000);
    if (!isFinite(ageDays) || ageDays < 0) return { ok: false, reason: "date_future_ou_invalide", ageDays: ageDays };
    if (ageDays > METHOD.maxDailyAgeDays) return { ok: false, reason: "perime", ageDays: ageDays };
    return { ok: true, ageDays: ageDays, asset: clean };
  }

  function evaluateAsset(id, raw, nowMs) {
    var proxy = PROXIES[id];
    if (!proxy || proxy.kind !== "price") return { status: "insuffisant", reason: "proxy_inconnu", proxy: proxy || null };
    var clean = sanitizeAsset(id, raw);
    if (!clean) return { status: "insuffisant", reason: "identite_ou_series_invalides", proxy: proxy };
    var fresh = freshness(id, clean, nowMs);
    if (!fresh.ok) return { status: fresh.reason === "perime" ? "perime" : "insuffisant", reason: fresh.reason, ageDays: fresh.ageDays, proxy: proxy, asset: clean };
    var metrics = calculateFromSeries(clean.monthly, clean.latest);
    if (!metrics) return { status: "insuffisant", reason: "calcul_impossible", proxy: proxy, asset: clean };
    return { status: "ok", reason: "", ageDays: fresh.ageDays, proxy: proxy, asset: clean, metrics: metrics };
  }

  function signalLabel(signal) {
    return signal === "bas" ? "bas de fourchette relatif" :
      signal === "haut" ? "haut de fourchette relatif" : "dans la norme historique";
  }

  function conjonctureScore(id, radarAsset) {
    if (!isObject(radarAsset)) return null;
    var value = id === "actions" ? finite(radarAsset.timingScore) : finite(radarAsset.score);
    return value !== null && value >= 0 && value <= 100 ? value : null;
  }

  // Croisement descriptif avec le moteur existant. Aucun nouveau score n'est créé.
  function crossRead(id, evaluation, radarAsset) {
    if (!evaluation || evaluation.status !== "ok" || !evaluation.metrics) {
      var reason = evaluation && evaluation.reason === "perime" ? "Les données historiques sont périmées" :
        "Les données historiques sont absentes, invalides ou insuffisantes";
      return { status: "insuffisant", label: "Aucun signal historique", score: null,
        text: reason + ". Identité, devise, fraîcheur et série sont à vérifier. Les autres moteurs restent inchangés." };
    }
    var m = evaluation.metrics;
    var score = conjonctureScore(id, radarAsset);
    if (score === null) {
      return { status: "insuffisant", label: "Croisement indisponible", score: null,
        text: "La lecture conjoncturelle existante est absente. Le repère de prix seul ne suffit pas à conclure." };
    }
    var base = { score: score, signal: m.signal, percentile: m.percentile };
    if (m.signal === "bas" && m.confirmation !== "stabilisation") {
      return { ...base, status: "a_confirmer", label: "Bas de fourchette, sans confirmation",
        text: "Le ratio est dans le tiers bas de son histoire, mais le cours reste sous sa moyenne 12 mois. Pas de signal d'achat exceptionnel tant que la stabilisation n'est pas confirmée." };
    }
    if (m.signal === "bas" && score < 45) {
      return { ...base, status: "contradictoire", label: "Signaux contradictoires",
        text: "Bas de fourchette avec stabilisation, mais lecture conjoncturelle défavorable (" + score + "/100). Données contradictoires : aucun signal d'achat exceptionnel." };
    }
    if (m.signal === "bas" && score >= 55) {
      return { ...base, status: "favorable", label: "Terrain favorable à étudier",
        text: "Bas de fourchette, stabilisation et conjoncture favorable (" + score + "/100). Un apport exceptionnel peut être étudié, sans modifier les versements, les paliers ou la cascade." };
    }
    if (m.signal === "bas") {
      return { ...base, status: "neutre", label: "Bas de fourchette, conjoncture neutre",
        text: "Le prix et la stabilisation sont favorables, mais la conjoncture reste neutre (" + score + "/100). Pas d'accélération automatique." };
    }
    if (m.signal === "haut" && score >= 55) {
      return { ...base, status: "contradictoire", label: "Prix haut malgré une conjoncture favorable",
        text: "Le ratio est dans le tiers haut de son histoire alors que la conjoncture est favorable (" + score + "/100). Signaux contradictoires : ne pas accélérer sur le seul score." };
    }
    if (m.signal === "haut") {
      return { ...base, status: "prudent", label: "Haut de fourchette relatif",
        text: "Le ratio est dans le tiers haut de son histoire et la conjoncture n'est pas favorable (" + score + "/100). Pas d'apport exceptionnel indiqué par ce module. Cela ne déclenche aucune vente." };
    }
    return { ...base, status: "neutre", label: "Dans la norme historique",
      text: "Le ratio est entre les tiers extrêmes. La conjoncture existante (" + score + "/100) et la stratégie restent les repères principaux, pas un signal historique seul." };
  }

  function carryRead(id, d) {
    if (!isObject(d) || (id !== "monetaire" && id !== "immo")) {
      return { status: "insuffisant", label: "Lecture non applicable", text: "Famille inconnue." };
    }
    if (id === "monetaire") {
      var rate = finite(d.bceDepot), inflation = finite(d.inflZE);
      if (rate === null || inflation === null) {
        return { status: "insuffisant", label: "Carry incomplet", text: "Taux BCE ou inflation manquant. Aucun signal de carry." };
      }
      var real = rate - inflation;
      return { status: "carry", label: "Carry monétaire", value: real,
        text: "Taux de dépôt BCE " + rate + " % moins inflation " + inflation + " % = " + Math.round(real * 100) / 100 + " point. Pas de moyenne de cours pour un livret ou un monétaire : rendement net et pouvoir d'achat priment." };
    }
    var propertyYield = finite(d.imoRendement), oat = finite(d.oat10);
    if (propertyYield === null || oat === null) {
      return { status: "insuffisant", label: "Carry incomplet", text: "Rendement locatif ou OAT 10 ans manquant. Aucun signal de carry." };
    }
    var margin = propertyYield - oat;
    return { status: "carry", label: "Carry immobilier", value: margin,
      text: "Rendement locatif " + propertyYield + " % moins OAT 10 ans " + oat + " % = " + Math.round(margin * 100) / 100 + " point. Pour une SCPI, ajouter frais, décote, dette et liquidité. Pas de percentile de cours." };
  }

  return {
    METHOD: METHOD, PROXIES: PROXIES, PRICE_IDS: PRICE_IDS, ALL_IDS: ALL_IDS,
    isRealDate: isRealDate, isRealMonth: isRealMonth, monthDiff: monthDiff,
    sanitizeMonthly: sanitizeMonthly, sanitizeAsset: sanitizeAsset, sanitizePayload: sanitizePayload,
    ratioAt: ratioAt, signalOf: signalOf, calculateFromSeries: calculateFromSeries,
    freshness: freshness, evaluateAsset: evaluateAsset, signalLabel: signalLabel,
    conjonctureScore: conjonctureScore, crossRead: crossRead, carryRead: carryRead
  };
});
