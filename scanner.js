// Radar Conjoncture — v10.0 : moteur 🔎 Scanner ETF — tous les ETF/ETC/ETN européens.
// Fiche d'identité + score /20 transparent pour chaque fonds, recherche par ISIN/nom/
// ticker/indice, filtres (PEA, distribution, réplication, type, stratégie, TER, encours,
// couverture), top 10 lignes / secteurs / pays quand la fiche profil est synchronisée.
//
// DONNÉES (aucune clé API, aucun abonnement) :
//  - etf-catalogue.json : screener justETF (justetf.com) — 3 400+ ETF/ETC/ETN européens,
//    rafraîchi par le workflow etf-data.yml (cron hebdo lundi 6h30 Paris) + à chaque
//    déploiement (pages.yml, best effort). Endpoint documenté par les projets open
//    source justetf-scraping / etf-data (POST wicket sur /fr/search.html).
//  - Éligibilité PEA : filtre officiel pea=true du screener (pays FR) ; liste de secours
//    curée dans pea-fallback.json (vérifiée 2026-12-05 : dcatracker.fr, justETF, émetteurs).
//  - etf-catalogue-seed.json : 12 fonds vérifiés à la main — l'onglet n'est JAMAIS vide,
//    même si justETF est injoignable (le seed reste dans le dépôt, le fetch le remplace).
//  - etf-details.json : fiches profil justETF (top 10, secteurs, pays, SRRI) pour le
//    top 300 par encours + tous les PEA — chargées À LA DEMANDE à l'ouverture d'une fiche.
//
// SCORE /20 (transparent, chaque seuil motivé, affiché dans la fiche) :
//  Frais (TER) /5 : ≤0,10 % → 5 ; 0,20 % → 4,5 ; 0,50 % → 3 ; 1 % → 1,5 ; >2 % → 0,25.
//  Réplication /4 : intégrale 4 ; échantillonnée 3,25 ; synthétique 2,75 (risque de
//    contrepartie du swap — mais seule voie pour certains indices en PEA).
//  Performance /4 : rendement par unité de risque 3 ans (comparable entre classes
//    d'actifs) : ≥1,2 → 4 ; 0,6 → 3 ; <0 → 0,5.
//  Volatilité /3 : note de risque, bandes PRIIPs : ≤5 % → 3 ; ≤10 % → 2,5 ; ≤15 % → 2 ;
//    >30 % → 0,25.
//  Diversification /2 : ≥500 lignes → 2 ; ≥100 → 1,6 ; ≥20 → 0,8 ; mono-actif 0,25.
//  Taille /2 : ≥10 Md€ → 2 ; ≥500 M€ → 1,5 ; <25 M€ → 0,5 (risque de fermeture).
//  Donnée manquante → dimension EXCLUE, total ramené sur 20 au prorata (jamais de
//  note inventée). Le score décrit le produit (coût, risque, construction) :
//  ce n'est pas un conseil d'achat.
"use strict";
var SCANNER = (function () {

  // ---------- Seuils de scoring ----------
  var TER_STEPS = [
    [0.10, 5.0], [0.15, 4.75], [0.20, 4.5], [0.25, 4.0], [0.30, 3.75],
    [0.40, 3.5], [0.50, 3.0], [0.75, 2.25], [1.00, 1.5], [2.00, 0.75]
  ];
  var RPR_STEPS = [[1.20, 4.0], [0.90, 3.5], [0.60, 3.0], [0.30, 2.5], [0.00, 2.0]];
  var VOL_STEPS = [[5, 3.0], [10, 2.5], [15, 2.0], [20, 1.5], [30, 1.0]];
  var HOLDINGS_STEPS = [[500, 2.0], [100, 1.6], [50, 1.2], [20, 0.8], [2, 0.4]];
  var SIZE_STEPS = [[10000, 2.0], [2000, 1.75], [500, 1.5], [100, 1.0], [25, 0.5]];
  var REPLICATION_SCORES = {
    "physique-integrale": 4.0,
    "physique-echantillonnee": 3.25,
    "synthetique": 2.75
  };
  var REPLICATION_LABELS = {
    "physique-integrale": "Physique intégrale",
    "physique-echantillonnee": "Physique échantillonnée",
    "synthetique": "Synthétique (swap)",
    "inconnue": "Inconnue"
  };

  // ---------- Normalisation ----------
  function normText(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function normReplication(raw) {
    var s = normText(raw);
    if (!s || s === "-") return "inconnue";
    if (s.indexOf("synth") === 0 || s.indexOf("swap") >= 0) return "synthetique";
    if (s.indexOf("echant") >= 0 || s.indexOf("sampl") >= 0 || s.indexOf("optimi") >= 0) return "physique-echantillonnee";
    if (s.indexOf("physique") >= 0 || s.indexOf("physical") >= 0) return "physique-integrale";
    return "inconnue";
  }
  function normDistribution(raw) {
    var s = normText(raw);
    if (!s || s === "-") return null;
    if (s.indexOf("accumul") >= 0 || s.indexOf("capitalis") >= 0) return "Accumulation";
    if (s.indexOf("distrib") >= 0) return "Distribution";
    return null;
  }
  function normStrategy(raw) {
    var s = normText(raw);
    if (s.indexOf("long") >= 0 && s.indexOf("active") < 0) return "Long-only";
    if (s.indexOf("active") >= 0) return "Actif";
    if (s.indexOf("short") >= 0 || s.indexOf("lever") >= 0) return "Short & Levier";
    return s || null;
  }
  function normInstrument(raw) {
    var s = String(raw || "").toUpperCase();
    if (s === "ETF" || s === "ETC" || s === "ETN") return s;
    return null;
  }
  function normalizeFund(f) {
    var g = Object.assign({}, f);
    g.replication = normReplication(f.replication);
    g.distribution = normDistribution(f.distribution);
    g.strategy = normStrategy(f.strategy);
    g.instrument = normInstrument(f.instrument);
    return g;
  }

  // ---------- SRRI estimé (bandes PRIIPs sur la volatilité 1 an) ----------
  function srriFromVol(vol1y) {
    if (vol1y === null || vol1y === undefined || isNaN(vol1y)) return null;
    if (vol1y < 0.5) return 1;
    if (vol1y < 2) return 2;
    if (vol1y < 5) return 3;
    if (vol1y < 12) return 4;
    if (vol1y < 20) return 5;
    if (vol1y < 80) return 6;
    return 7;
  }

  // ---------- Paliers ----------
  function stepScore(steps, value) { // "≤ seuil" (TER, volatilité)
    if (value === null || value === undefined || isNaN(value)) return null;
    for (var i = 0; i < steps.length; i++) {
      if (value <= steps[i][0]) return steps[i][1];
    }
    return 0.25;
  }
  function stepScoreGe(steps, value) { // "≥ seuil" (perf, diversification, taille)
    if (value === null || value === undefined || isNaN(value)) return null;
    for (var i = 0; i < steps.length; i++) {
      if (value >= steps[i][0]) return steps[i][1];
    }
    return 0.25;
  }

  // ---------- Scoring /20 ----------
  function scoreFund(f) {
    var dims = [];
    var terPts = stepScore(TER_STEPS, f.ter);
    dims.push({
      key: "frais", label: "Frais (TER)", pts: terPts, max: 5,
      note: (f.ter === null || f.ter === undefined) ? null : (f.ter + " %/an"),
      why: "TER " + (f.ter === null || f.ter === undefined ? "?" : f.ter + " %") +
        " — 5 pts à ≤0,10 %, 3 pts à 0,50 %, 1,5 pt à 1 %."
    });
    var rep = f.replication || "inconnue";
    dims.push({
      key: "replication", label: "Réplication", pts: REPLICATION_SCORES[rep] === undefined ? null : REPLICATION_SCORES[rep],
      max: 4, note: REPLICATION_LABELS[rep],
      why: "Intégrale 4/4, échantillonnée 3,25/4, synthétique 2,75/4 (risque de contrepartie du swap — mais seule voie pour certains indices en PEA)."
    });
    var rpr = f.rpr && (f.rpr.y3 !== undefined) ? f.rpr.y3 : null;
    var perfPts = stepScoreGe(RPR_STEPS, rpr);
    if (rpr !== null && rpr < 0) perfPts = 0.5;
    dims.push({
      key: "performance", label: "Performance", pts: perfPts, max: 4,
      note: rpr === null ? null : ("R/R 3 ans " + rpr),
      why: "Rendement par unité de risque 3 ans : ≥1,2 excellent (4/4), 0,6 solide (3/4), <0 (0,5/4)."
    });
    var vol = f.vol && (f.vol.y1 !== undefined) ? f.vol.y1 : null;
    dims.push({
      key: "volatilite", label: "Volatilité", pts: stepScore(VOL_STEPS, vol), max: 3,
      note: vol === null ? null : ("Vol 1 an " + vol + " %"),
      why: "Note de risque (bandes PRIIPs) : ≤5 % → 3/3, ≤10 % → 2,5/3, ≤15 % → 2/3, >30 % → 0,25/3."
    });
    dims.push({
      key: "diversification", label: "Diversification", pts: stepScoreGe(HOLDINGS_STEPS, f.holdings), max: 2,
      note: (f.holdings === null || f.holdings === undefined) ? null : (f.holdings + " lignes"),
      why: "≥500 lignes 2/2, ≥100 → 1,6, ≥20 → 0,8 ; ETC/ETN mono-actif (or, BTC) : 0,25."
    });
    dims.push({
      key: "taille", label: "Taille & liquidité", pts: stepScoreGe(SIZE_STEPS, f.sizeMln), max: 2,
      note: (f.sizeMln === null || f.sizeMln === undefined) ? null : (f.sizeMln + " M€"),
      why: "≥10 Md€ 2/2, ≥500 M€ 1,5, ≥100 M€ 1 ; <25 M€ 0,5 (risque de fermeture)."
    });
    var pts = 0, max = 0, missing = [];
    for (var i = 0; i < dims.length; i++) {
      var d = dims[i];
      if (d.pts === null || d.pts === undefined) { missing.push(d.label); continue; }
      pts += d.pts; max += d.max;
    }
    var total = max > 0 ? Math.round((pts / max) * 20 * 10) / 10 : null;
    return { total: total, dims: dims, missing: missing };
  }

  // ---------- Recherche & filtres ----------
  function fundMatchesQuery(f, q) {
    if (!q) return true;
    var nq = normText(q).trim();
    if (!nq) return true;
    var hay = normText([f.name, f.isin, f.ticker, f.wkn, f.index, f.provider].join(" "));
    return nq.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }
  var FILTER_DEFAULTS = {
    pea: false, instrument: "tous", distribution: "toutes",
    replication: "toutes", strategy: "toutes", hedged: "tous",
    terMax: null, sizeMin: null
  };
  function fundPassesFilters(f, fl) {
    fl = fl || FILTER_DEFAULTS;
    if (fl.pea && f.pea !== true) return false;
    if (fl.instrument && fl.instrument !== "tous" && f.instrument !== fl.instrument) return false;
    if (fl.distribution && fl.distribution !== "toutes" && f.distribution !== fl.distribution) return false;
    if (fl.replication && fl.replication !== "toutes" && f.replication !== fl.replication) return false;
    if (fl.strategy && fl.strategy !== "toutes" && f.strategy !== fl.strategy) return false;
    if (fl.hedged === "oui" && f.hedged !== true) return false;
    if (fl.hedged === "non" && f.hedged === true) return false;
    if (fl.terMax !== null && fl.terMax !== undefined && fl.terMax !== "" &&
        (f.ter === null || f.ter === undefined || f.ter > Number(fl.terMax))) return false;
    if (fl.sizeMin !== null && fl.sizeMin !== undefined && fl.sizeMin !== "" &&
        (f.sizeMln === null || f.sizeMln === undefined || f.sizeMln < Number(fl.sizeMin))) return false;
    return true;
  }
  function searchFunds(funds, q, fl, sort) {
    var out = [];
    for (var i = 0; i < funds.length; i++) {
      var f = funds[i];
      if (fundMatchesQuery(f, q) && fundPassesFilters(f, fl)) out.push(f);
    }
    var key = sort || "-score";
    var dir = 1, field = key;
    if (key.charAt(0) === "-") { dir = -1; field = key.slice(1); }
    var scoreCache = {};
    out.sort(function (a, b) {
      var va, vb;
      if (field === "score") {
        if (scoreCache[a.isin] === undefined) scoreCache[a.isin] = scoreFund(a).total;
        if (scoreCache[b.isin] === undefined) scoreCache[b.isin] = scoreFund(b).total;
        va = scoreCache[a.isin] === null ? -1 : scoreCache[a.isin];
        vb = scoreCache[b.isin] === null ? -1 : scoreCache[b.isin];
      } else if (field === "ter") {
        va = (a.ter === null || a.ter === undefined) ? 1e9 : a.ter;
        vb = (b.ter === null || b.ter === undefined) ? 1e9 : b.ter;
      } else if (field === "size") {
        va = a.sizeMln || 0; vb = b.sizeMln || 0;
      } else if (field === "perf1") {
        va = (a.returns && a.returns.y1 !== undefined) ? a.returns.y1 : -1e9;
        vb = (b.returns && b.returns.y1 !== undefined) ? b.returns.y1 : -1e9;
      } else if (field === "vol") {
        va = (a.vol && a.vol.y1 !== undefined) ? a.vol.y1 : 1e9;
        vb = (b.vol && b.vol.y1 !== undefined) ? b.vol.y1 : 1e9;
      } else if (field === "name") {
        return normText(a.name).localeCompare(normText(b.name));
      } else { va = 0; vb = 0; }
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return normText(a.name).localeCompare(normText(b.name));
    });
    return out;
  }

  // ---------- Formatage ----------
  function fmtMln(v) {
    if (v === null || v === undefined) return "—";
    if (v >= 1000) return (v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " Md€";
    return v.toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " M€";
  }
  function fmtSigned(v, dec) {
    if (v === null || v === undefined) return "—";
    return (v > 0 ? "+" : "") + v.toLocaleString("fr-FR", { maximumFractionDigits: dec === undefined ? 2 : dec }) + " %";
  }
  function fmtScore(n) {
    return (n === null || n === undefined) ? "—" :
      n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  }
  function fmtYears(days) {
    if (!days) return "—";
    return Math.floor(days / 365) + " ans";
  }
  function scoreColor(total) {
    if (total === null || total === undefined) return "var(--mut)";
    if (total >= 16) return "#22c55e";
    if (total >= 13) return "#84cc16";
    if (total >= 10) return "#eab308";
    if (total >= 7) return "#f97316";
    return "#ef4444";
  }
  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ================= UI =================
  var state = {
    funds: [], loaded: false, loadMsg: "",
    catalogueMode: "chargement", catalogueMeta: {}, catalogueError: "",
    details: null, detailsPromise: null, detailsStatus: "inconnu", detailsError: "",
    filters: { pea: false }, sort: "-score", ficheIsin: null, built: false
  };

  function $(id) { return document.getElementById(id); }

  // Couverture réelle des fiches, jamais déduite du seul succès HTTP du fichier.
  function detailCoverage(funds, details) {
    var list = Array.isArray(funds) ? funds : [];
    var byIsin = details && details.funds && typeof details.funds === "object" ? details.funds : {};
    var seen = {}, covered = 0;
    list.forEach(function (f) {
      if (!f || !f.isin || seen[f.isin]) return;
      seen[f.isin] = true;
      if (byIsin[f.isin]) covered++;
    });
    var total = Object.keys(seen).length;
    return { total: total, covered: covered, missing: total - covered,
      pct: total ? Math.round(covered / total * 1000) / 10 : null };
  }

  var CSS = [
    "<style id=\"sc-style\">",
    "#scannerRoot .sc-search{display:flex;gap:8px;margin:10px 0}",
    "#scannerRoot .sc-search input[type=search]{flex:1;background:var(--card2);border:1px solid var(--line);border-radius:12px;padding:11px 13px;color:var(--txt);font-size:15px;outline:none}",
    "#scannerRoot .sc-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
    "#scannerRoot select,#scannerRoot input[type=number]{background:var(--card2);border:1px solid var(--line);color:var(--txt);border-radius:10px;padding:8px 10px;font-size:13px;outline:none}",
    "#scannerRoot details.sc-filters{margin:8px 0}",
    "#scannerRoot details.sc-filters summary{cursor:pointer;color:var(--mut);font-size:13px;padding:4px 0;user-select:none}",
    "#scannerRoot .sc-fgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:4px 0 8px}",
    "@media(min-width:640px){#scannerRoot .sc-fgrid{grid-template-columns:1fr 1fr 1fr 1fr}}",
    "#scannerRoot .sc-fgrid label{font-size:11px;color:var(--mut);display:block;margin-bottom:3px}",
    "#scannerRoot .sc-count{color:var(--mut);font-size:12.5px;margin:2px 2px 8px}",
    "#scannerRoot .sc-fund{display:flex;gap:10px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 12px;margin-bottom:8px;cursor:pointer}",
    "#scannerRoot .sc-fund .main{flex:1;min-width:0}",
    "#scannerRoot .sc-fund .nm{font-weight:600;font-size:13.5px;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}",
    "#scannerRoot .sc-fund .sub{color:var(--mut);font-size:11.5px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    "#scannerRoot .sc-score{min-width:52px;text-align:center}",
    "#scannerRoot .sc-score b{display:block;font-size:17px;line-height:1.1}",
    "#scannerRoot .sc-score span{font-size:9.5px;color:var(--mut)}",
    "#scannerRoot .sc-fh h2{margin:0;font-size:17px;line-height:1.3}",
    "#scannerRoot .sc-isin{color:var(--mut);font-size:12.5px;margin-top:3px}",
    "#scannerRoot .sc-bigscore{display:flex;align-items:center;gap:14px;margin-top:10px}",
    "#scannerRoot .sc-bigscore .num{font-size:34px;font-weight:700;line-height:1}",
    "#scannerRoot .sc-bigscore .num small{font-size:14px;color:var(--mut);font-weight:400}",
    "#scannerRoot .sc-gauge{flex:1;height:10px;background:var(--card2);border:1px solid var(--line);border-radius:6px;overflow:hidden;min-width:80px}",
    "#scannerRoot .sc-gauge i,#scannerRoot .sc-bar i{display:block;height:100%}",
    "#scannerRoot h3.sc-h3{font-size:13px;color:var(--mut);text-transform:uppercase;letter-spacing:.05em;margin:16px 0 8px;font-weight:600}",
    "#scannerRoot table.sc-kv{width:100%;border-collapse:collapse;font-size:13.5px}",
    "#scannerRoot table.sc-kv td{padding:7px 2px;border-bottom:1px solid var(--line);vertical-align:top}",
    "#scannerRoot table.sc-kv td:first-child{color:var(--mut);width:44%}",
    "#scannerRoot table.sc-kv tr:last-child td{border-bottom:none}",
    "#scannerRoot .sc-dim{margin-bottom:10px}",
    "#scannerRoot .sc-dim .t{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}",
    "#scannerRoot .sc-dim .bar,#scannerRoot .sc-hold .bar{height:8px;background:var(--card2);border:1px solid var(--line);border-radius:5px;overflow:hidden}",
    "#scannerRoot .sc-dim .why{font-size:11px;color:var(--mut);margin-top:4px}",
    "#scannerRoot table.sc-perf{width:100%;border-collapse:collapse;font-size:13px}",
    "#scannerRoot table.sc-perf th{color:var(--mut);font-weight:400;text-align:right;padding:5px 2px;font-size:11.5px}",
    "#scannerRoot table.sc-perf td{text-align:right;padding:5px 2px;border-top:1px solid var(--line)}",
    "#scannerRoot table.sc-perf th:first-child,#scannerRoot table.sc-perf td:first-child{text-align:left}",
    "#scannerRoot .sc-hold{margin-bottom:7px}",
    "#scannerRoot .sc-hold .t{display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:3px}",
    "#scannerRoot .sc-hold .t span:last-child{color:var(--mut)}",
    "#scannerRoot .sc-hold .bar i{background:var(--acc)}",
    "#scannerRoot .sc-miss{color:var(--mut);font-size:12.5px;font-style:italic}",
    "#scannerRoot .sc-back{cursor:pointer;color:var(--acc);font-size:13px;padding:2px 2px 10px;user-select:none}",
    "#scannerRoot .sc-note{font-size:11.5px;color:var(--mut);line-height:1.5}",
    "</style>"
  ].join("\n");

  function buildSkeleton() {
    if (state.built) return;
    var root = $("scannerRoot");
    if (!root) return;
    root.innerHTML = CSS +
      '<div class="sc-search"><input id="sc-q" type="search" aria-label="Rechercher un ETF par ISIN, nom, ticker ou indice" placeholder="ISIN, nom, ticker, indice… (ex. FR001400U5Q4, MSCI World, PEA monde)" autocomplete="off"></div>' +
      '<div class="sc-row" style="margin-bottom:8px">' +
      '<select id="sc-sort" aria-label="Trier les fonds">' +
      '<option value="-score">Tri : score /20</option>' +
      '<option value="ter">Tri : frais (TER croissant)</option>' +
      '<option value="-size">Tri : encours</option>' +
      '<option value="-perf1">Tri : perf 1 an</option>' +
      '<option value="vol">Tri : volatilité</option>' +
      '<option value="name">Tri : nom</option>' +
      "</select>" +
      '<button type="button" class="chip" id="sc-peachip" aria-pressed="false" style="cursor:pointer">PEA seulement</button>' +
      '<span class="chip" id="sc-meta" aria-live="polite">—</span>' +
      "</div>" +
      '<div id="sc-trust" role="status" aria-live="polite" style="margin:7px 0"></div>' +
      '<details class="sc-filters"><summary>⚙️ Filtres avancés</summary><div class="sc-fgrid">' +
      '<div><label for="sc-f-instrument">Type</label><select id="sc-f-instrument" aria-label="Type" style="width:100%"><option value="tous">Tous (ETF/ETC/ETN)</option><option>ETF</option><option>ETC</option><option>ETN</option></select></div>' +
      '<div><label for="sc-f-distribution">Distribution</label><select id="sc-f-distribution" aria-label="Distribution" style="width:100%"><option value="toutes">Toutes</option><option>Accumulation</option><option>Distribution</option></select></div>' +
      '<div><label for="sc-f-replication">Réplication</label><select id="sc-f-replication" aria-label="Réplication" style="width:100%"><option value="toutes">Toutes</option><option value="physique-integrale">Physique intégrale</option><option value="physique-echantillonnee">Physique échantillonnée</option><option value="synthetique">Synthétique</option></select></div>' +
      '<div><label for="sc-f-strategy">Stratégie</label><select id="sc-f-strategy" aria-label="Stratégie" style="width:100%"><option value="toutes">Toutes</option><option>Long-only</option><option>Actif</option><option>Short &amp; Levier</option></select></div>' +
      '<div><label for="sc-f-ter">TER max (%)</label><input id="sc-f-ter" aria-label="TER max (%)" type="number" step="0.05" min="0" placeholder="ex. 0.25"></div>' +
      '<div><label for="sc-f-size">Encours min (M€)</label><input id="sc-f-size" aria-label="Encours min (M€)" type="number" step="50" min="0" placeholder="ex. 100"></div>' +
      '<div><label for="sc-f-hedged">Couverture devise</label><select id="sc-f-hedged" aria-label="Couverture devise" style="width:100%"><option value="tous">Indifférent</option><option value="non">Non couvert</option><option value="oui">Couverte</option></select></div>' +
      "</div></details>" +
      '<div class="sc-count" id="sc-count" aria-live="polite"></div>' +
      '<div id="sc-results"></div>' +
      '<div id="sc-fiche" role="region" aria-label="Fiche détaillée du fonds" tabindex="-1" style="display:none">' +
      '<button type="button" class="sc-back" id="sc-back">← Retour au scanner</button>' +
      '<div id="sc-fiche-body"></div>' +
      "</div>" +
      '<details class="card" style="margin-top:14px"><summary style="cursor:pointer;color:var(--mut)">ℹ️ Comment lire le score /20 ?</summary>' +
      '<div class="sc-note" style="margin-top:10px">' +
      "<b>Frais (TER) /5</b> — 5 pts à ≤0,10 %, 3 pts à 0,50 %, 1,5 pt à 1 %.<br>" +
      "<b>Réplication /4</b> — intégrale 4, échantillonnée 3,25, synthétique 2,75 (risque de contrepartie du swap — mais seule voie pour certains indices en PEA).<br>" +
      "<b>Performance /4</b> — rendement par unité de risque 3 ans (comparable entre classes d'actifs) : ≥1,2 → 4.<br>" +
      "<b>Volatilité /3</b> — note de risque, bandes PRIIPs : ≤5 % → 3, ≤10 % → 2,5, ≤15 % → 2, &gt;30 % → 0,25.<br>" +
      "<b>Diversification /2</b> — nombre de lignes : ≥500 → 2 ; ETC/ETN mono-actif (or, BTC) : 0,25.<br>" +
      "<b>Taille /2</b> — encours (liquidité, risque de fermeture) : ≥10 Md€ → 2, &lt;25 M€ → 0,5.<br>" +
      "Une donnée manquante exclut sa dimension et le total est ramené sur 20 au prorata. " +
      "Le score décrit le produit (coût, risque, construction), ce n'est pas un conseil d'achat. " +
      "Données justETF — vérifie toujours l'ISIN et la fiche produit de l'émetteur avant tout ordre." +
      "</div></details>";
    state.built = true;
    $("sc-q").addEventListener("input", renderList);
    $("sc-sort").addEventListener("change", function (e) { state.sort = e.target.value; renderList(); });
    $("sc-peachip").addEventListener("click", togglePea);
    $("sc-back").addEventListener("click", closeFiche);
    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.ficheIsin) closeFiche();
    });
    ["sc-f-instrument", "sc-f-distribution", "sc-f-replication", "sc-f-strategy",
     "sc-f-hedged", "sc-f-ter", "sc-f-size"].forEach(function (id) {
      $(id).addEventListener("change", renderList);
      $(id).addEventListener("input", renderList);
    });
  }

  function loadCatalogue() {
    var urls = ["etf-catalogue.json", "etf-catalogue-seed.json"];
    var i = 0;
    var errors = [];
    function tryNext() {
      if (i >= urls.length) {
        state.catalogueMode = "erreur";
        state.catalogueError = errors.join(" · ") || "catalogue indisponible";
        state.loadMsg = "erreur de chargement des données";
        renderTrust();
        return Promise.resolve(null);
      }
      var url = urls[i++];
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (j) {
        if (!j || !Array.isArray(j.funds) || !j.funds.length) throw new Error("vide");
        state.funds = j.funds.map(normalizeFund);
        var m = j.meta || {};
        var seed = m.seed === true || url === "etf-catalogue-seed.json";
        state.catalogueMode = seed ? "secours" : "catalogue";
        state.catalogueMeta = m;
        state.catalogueError = errors.join(" · ");
        state.loadMsg = (seed ? "MODE SECOURS · catalogue limité · " : "") +
          state.funds.length.toLocaleString("fr-FR") + " fonds · " +
          state.funds.filter(function (f) { return f.pea === true; }).length + " PEA · " +
          (m.fetchedAt ? "données du " + m.fetchedAt.slice(0, 10) : "date de collecte inconnue");
        renderList();
        return j;
      }).catch(function (e) {
        errors.push(url + " : " + (e && e.message ? e.message : "échec"));
        return tryNext();
      });
    }
    return tryNext();
  }

  function loadDetails() {
    if (state.details) return Promise.resolve(state.details);
    if (state.detailsPromise) return state.detailsPromise;
    state.detailsStatus = "chargement";
    renderTrust();
    state.detailsPromise = fetch("etf-details.json")
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.funds || typeof j.funds !== "object" || Array.isArray(j.funds)) throw new Error("fiches invalides");
        state.details = j;
        state.detailsStatus = "ok";
        state.detailsError = "";
        renderTrust();
        return j;
      })
      .catch(function (e) {
        state.details = { funds: {} };
        state.detailsStatus = "erreur";
        state.detailsError = e && e.message ? e.message : "collecte impossible";
        renderTrust();
        return state.details;
      });
    return state.detailsPromise;
  }

  function renderTrust() {
    if (!state.built) return;
    var el = $("sc-trust");
    if (!el) return;
    var coverage = detailCoverage(state.funds, state.details);
    var html = "";
    if (state.catalogueMode === "secours") {
      html += '<div class="warnbox" role="alert"><b>⚠️ Mode secours : catalogue limité à ' + coverage.total + ' fonds.</b><br>' +
        "Ce n'est pas le screener européen complet. L'absence d'un ETF ici ne prouve ni son absence du marché ni son inéligibilité PEA. " +
        "Vérifie l'ISIN et la fiche de l'émetteur avant tout ordre." +
        (state.catalogueError ? '<br><b>Échec du catalogue complet :</b> ' + esc(state.catalogueError) : "") + '</div>';
    } else if (state.catalogueMode === "erreur") {
      html += '<div class="warnbox" role="alert"><b>⚠️ Catalogue ETF indisponible.</b> Aucun classement ne doit être utilisé. ' + esc(state.catalogueError) + '</div>';
    } else if (state.catalogueMode === "catalogue") {
      html += '<div class="sc-note"><b>Catalogue synchronisé :</b> ' + coverage.total + ' fonds, collecte ' +
        esc(state.catalogueMeta.fetchedAt || "date inconnue") + '.</div>';
    }
    if (state.detailsStatus === "erreur") {
      html += '<div class="warnbox" role="alert"><b>⚠️ Fiches détaillées indisponibles :</b> ' + esc(state.detailsError) +
        '. Couverture 0/' + coverage.total + '. Les top 10, secteurs et pays ne sont pas estimés ; les scores restent calculés sur les seules données du catalogue.</div>';
    } else if (state.detailsStatus === "ok") {
      html += '<div class="' + (coverage.missing ? 'warnbox' : 'sc-note') + '"><b>Couverture des fiches détaillées : ' + coverage.covered + '/' + coverage.total +
        (coverage.pct === null ? '' : ' (' + coverage.pct + ' %)') + '.</b> ' + coverage.missing + ' fonds sans top 10/secteurs/pays synchronisé. ' +
        (coverage.missing ? 'Les champs absents restent vides, jamais remplacés par zéro ou une estimation.' : 'Toutes les fiches du catalogue sont couvertes.') + '</div>';
    } else if (state.detailsStatus === "chargement") {
      html += '<div class="sc-note">Chargement des fiches détaillées… La couverture sera affichée après contrôle du fichier.</div>';
    }
    el.innerHTML = html;
  }

  function currentFilters() {
    var fl = Object.assign({}, FILTER_DEFAULTS, state.filters);
    if (!state.built) return fl;
    fl.instrument = $("sc-f-instrument").value;
    fl.distribution = $("sc-f-distribution").value;
    fl.replication = $("sc-f-replication").value;
    fl.strategy = $("sc-f-strategy").value;
    fl.hedged = $("sc-f-hedged").value;
    fl.terMax = $("sc-f-ter").value;
    fl.sizeMin = $("sc-f-size").value;
    return fl;
  }

  function renderList() {
    if (!state.built) return;
    var q = $("sc-q").value;
    var fl = currentFilters();
    var res = searchFunds(state.funds, q, fl, state.sort);
    $("sc-meta").textContent = state.loadMsg;
    renderTrust();
    $("sc-count").textContent =
      res.length.toLocaleString("fr-FR") + " fonds" +
      (state.funds.length - res.length > 0
        ? " · " + (state.funds.length - res.length).toLocaleString("fr-FR") + " filtrés" : "") +
      " · sur " + state.funds.length.toLocaleString("fr-FR");
    var html = [];
    var max = Math.min(res.length, 300);
    for (var i = 0; i < max; i++) {
      var f = res[i];
      var sc = scoreFund(f);
      var chips = [];
      if (f.pea === true) chips.push('<span class="chip" style="color:#22c55e;border-color:#22c55e">PEA</span>');
      if (f.instrument) chips.push(esc(f.instrument));
      if (f.ter !== null && f.ter !== undefined) chips.push("TER " + f.ter + " %");
      if (f.sizeMln !== null && f.sizeMln !== undefined) chips.push(fmtMln(f.sizeMln));
      if (f.strategy && f.strategy !== "Long-only") chips.push(esc(f.strategy));
      html.push(
        '<div class="sc-fund" role="button" tabindex="0" data-isin="' + esc(f.isin) + '">' +
        '<div class="main">' +
        '<div class="nm">' + esc(f.name) + "</div>" +
        '<div class="sub">' + esc(f.isin) +
        (f.ticker ? " · " + esc(f.ticker) : "") +
        (f.index ? " · " + esc(f.index) : "") + "</div>" +
        '<div class="sc-row" style="margin-top:6px;gap:5px">' +
        chips.map(function (c) { return '<span class="chip">' + c + "</span>"; }).join("") +
        "</div></div>" +
        '<div class="sc-score"><b style="color:' + scoreColor(sc.total) + '">' +
        fmtScore(sc.total) + '</b><span>/20</span></div></div>');
    }
    if (res.length > 300) {
      html.push('<div class="sc-note" style="text-align:center;padding:6px">' +
        (res.length - 300) + " autres fonds — affine la recherche pour les voir.</div>");
    }
    $("sc-results").innerHTML = html.join("") ||
      '<div class="card sc-miss">Aucun fonds ne correspond. Élargis les filtres.</div>';
    // écouteurs de clic (délégation)
    var rows = $("sc-results").querySelectorAll(".sc-fund");
    Array.prototype.forEach.call(rows, function (row) {
      row.addEventListener("click", function () { openFiche(row.getAttribute("data-isin")); });
      row.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openFiche(row.getAttribute("data-isin"));
        }
      });
    });
  }

  function togglePea() {
    state.filters.pea = !state.filters.pea;
    var c = $("sc-peachip");
    c.setAttribute("aria-pressed", state.filters.pea ? "true" : "false");
    if (state.filters.pea) {
      c.textContent = "PEA : activé ✓";
      c.style.color = "#22c55e"; c.style.borderColor = "#22c55e";
    } else {
      c.textContent = "PEA seulement";
      c.style.color = ""; c.style.borderColor = "";
    }
    renderList();
  }

  function kvRow(k, v) { return "<tr><td>" + k + "</td><td>" + v + "</td></tr>"; }

  function openFiche(isin) {
    var f = null;
    for (var i = 0; i < state.funds.length; i++) {
      if (state.funds[i].isin === isin) { f = state.funds[i]; break; }
    }
    if (!f) return;
    state.ficheIsin = isin;
    var sc = scoreFund(f);
    var srri = srriFromVol(f.vol ? f.vol.y1 : null);
    var chips = [];
    if (f.pea === true) chips.push('<span class="chip" style="color:#22c55e;border-color:#22c55e">Éligible PEA</span>');
    if (f.pea === false) chips.push('<span class="chip">Non éligible PEA</span>');
    if (f.instrument) chips.push('<span class="chip">' + esc(f.instrument) + "</span>");
    if (f.distribution) chips.push('<span class="chip">' + esc(f.distribution) + "</span>");
    if (f.hedged === true) chips.push('<span class="chip">Devise couverte</span>');
    if (f.strategy) chips.push('<span class="chip">' + esc(f.strategy) + "</span>");

    var h = [];
    h.push('<div class="card sc-fh">' +
      "<h2>" + esc(f.name) + "</h2>" +
      '<div class="sc-isin">' + esc(f.isin) +
      (f.ticker ? " · " + esc(f.ticker) : "") +
      (f.wkn ? " · WKN " + esc(f.wkn) : "") + "</div>" +
      (f.index ? '<div class="sc-isin">Indice : ' + esc(f.index) + "</div>" : "") +
      '<div class="sc-row" style="margin-top:8px">' + chips.join("") + "</div>" +
      '<div class="sc-bigscore">' +
      '<div><div class="num" style="color:' + scoreColor(sc.total) + '">' +
      fmtScore(sc.total) + '<small>/20</small></div></div>' +
      '<div class="sc-gauge"><i style="width:' +
      (sc.total === null ? 0 : Math.min(100, sc.total / 20 * 100)) + "%;background:" +
      scoreColor(sc.total) + '"></i></div></div>');
    if (sc.missing.length) {
      h.push('<div class="sc-miss" style="margin-top:8px">Données manquantes : ' +
        esc(sc.missing.join(", ")) + " — dimensions exclues, total au prorata.</div>");
    }
    h.push("</div>");

    var ageDays = f.inception
      ? Math.floor((Date.now() - new Date(f.inception).getTime()) / 86400000) : null;
    h.push('<h3 class="sc-h3">Fiche d\u2019identité</h3><div class="card"><table class="sc-kv">');
    h.push(kvRow("Indicateur de risque (SRRI)",
      srri === null ? "—" : srri + " / 7" +
      (f.vol && f.vol.y1 !== undefined && f.vol.y1 !== null
        ? " (estimé PRIIPs, vol 1 an " + f.vol.y1 + " %)" : " (estimé)")));
    h.push(kvRow("Date de création",
      (f.inception ? esc(f.inception.split("-").reverse().join("/")) : "—") +
      (ageDays ? " · " + fmtYears(ageDays) : "")));
    h.push(kvRow("Réplication", esc(REPLICATION_LABELS[f.replication || "inconnue"])));
    h.push(kvRow("Frais annuels (TER)", (f.ter === null || f.ter === undefined) ? "—" : f.ter + " %/an"));
    h.push(kvRow("Distribution", esc(f.distribution || "—") +
      (f.divYield && f.divYield.last !== null && f.divYield.last !== undefined
        ? " · rendement " + f.divYield.last + " %" : "")));
    h.push(kvRow("Devise", esc(f.currency || "—") + (f.hedged ? " (couverte)" : "")));
    h.push(kvRow("Encours", fmtMln(f.sizeMln)));
    h.push(kvRow("Nombre de lignes", (f.holdings === null || f.holdings === undefined) ? "—" : f.holdings));
    h.push(kvRow("Domicile", esc(f.domicile || "—")));
    h.push(kvRow("Prêt de titres", f.securitiesLending === true ? "Oui" : f.securitiesLending === false ? "Non" : "—"));
    h.push("</table></div>");

    h.push('<h3 class="sc-h3">Scores détaillés</h3><div class="card">');
    for (var d = 0; d < sc.dims.length; d++) {
      var dim = sc.dims[d];
      var pct = dim.pts === null ? 0 : Math.round(dim.pts / dim.max * 100);
      h.push('<div class="sc-dim"><div class="t"><b>' + esc(dim.label) + "</b><span>" +
        (dim.pts === null ? '<span class="sc-miss">manquant</span>'
          : (Math.round(dim.pts * 100) / 100) + " / " + dim.max) +
        "</span></div>" +
        '<div class="bar"><i style="width:' + pct + "%;background:" +
        (dim.pts === null ? "var(--mut)" : scoreColor(dim.pts / dim.max * 20)) + '"></i></div>' +
        (dim.note ? '<div class="why">' + esc(dim.note) + "</div>" : "") +
        '<div class="why">' + esc(dim.why) + "</div></div>");
    }
    h.push("</div>");

    h.push('<h3 class="sc-h3">Performances &amp; risque</h3><div class="card">');
    var anyPerf = false;
    var per = [["Depuis 1 janv.", "ytd"], ["1 mois", "m1"], ["3 mois", "m3"],
      ["6 mois", "m6"], ["1 an", "y1"], ["3 ans", "y3"], ["5 ans", "y5"]];
    h.push('<table class="sc-perf"><tr><th>Période</th><th>Rendement</th></tr>');
    for (var p = 0; p < per.length; p++) {
      var v = f.returns ? f.returns[per[p][1]] : null;
      if (v === null || v === undefined) continue;
      anyPerf = true;
      h.push("<tr><td>" + per[p][0] + "</td><td>" + fmtSigned(v) + "</td></tr>");
    }
    if (!anyPerf) h.push('<tr><td colspan="2" class="sc-miss">Aucune donnée de performance pour l\u2019instant — elle arrive avec la première synchronisation du catalogue complet.</td></tr>');
    h.push("</table>");
    var kv2 = [];
    if (f.vol && f.vol.y1 !== null && f.vol.y1 !== undefined) kv2.push("Volatilité 1 an : " + f.vol.y1 + " %");
    if (f.vol && f.vol.y3 !== null && f.vol.y3 !== undefined) kv2.push("3 ans : " + f.vol.y3 + " %");
    if (f.dd && f.dd.max !== null && f.dd.max !== undefined) kv2.push("Perte max : " + f.dd.max + " %");
    if (f.rpr && f.rpr.y3 !== null && f.rpr.y3 !== undefined) kv2.push("Rendement/risque 3 ans : " + f.rpr.y3);
    if (kv2.length) h.push('<div class="sc-note" style="margin-top:10px">' + esc(kv2.join(" · ")) + "</div>");
    h.push("</div>");

    h.push('<div id="sc-fiche-extra"></div>');
    $("sc-fiche-body").innerHTML = h.join("");
    $("sc-results").style.display = "none";
    $("sc-fiche").style.display = "block";
    $("sc-back").focus();
    window.scrollTo(0, 0);

    loadDetails().then(function (det) {
      var dd = det && det.funds ? det.funds[isin] : null;
      var ex = $("sc-fiche-extra");
      if (!ex) return;
      if (!dd) {
        var coverage = detailCoverage(state.funds, det);
        var reason = state.detailsStatus === "erreur"
          ? "Collecte des fiches en échec : " + esc(state.detailsError) + ". Aucune composition n’est inventée."
          : "Fiche absente du fichier synchronisé (" + coverage.covered + "/" + coverage.total + " fonds couverts). Aucune composition n’est inventée.";
        ex.innerHTML = '<h3 class="sc-h3">Top 10 lignes</h3><div class="card"><div class="sc-miss">' +
          "Fiche détaillée pas encore synchronisée pour ce fonds (top 10, secteurs, pays). " + reason + '</div></div>';
        return;
      }
      var x = [];
      if (dd.srri) {
        x.push('<div class="card sc-note">Indicateur de risque officiel (DIC) : <b>' + dd.srri + " / 7</b></div>");
      }
      if (dd.top10 && dd.top10.length) {
        x.push('<h3 class="sc-h3">Top 10 lignes</h3><div class="card">');
        for (var t = 0; t < dd.top10.length; t++) {
          var hd = dd.top10[t];
          x.push('<div class="sc-hold"><div class="t"><span>' + (t + 1) + ". " + esc(hd.name) +
            "</span><span>" + hd.pct + " %</span></div>" +
            '<div class="bar"><i style="width:' + Math.min(100, hd.pct * 8) + '%"></i></div></div>');
        }
        if (dd.holdingsDate) x.push('<div class="sc-note" style="margin-top:8px">Composition au ' + esc(dd.holdingsDate) + "</div>");
        x.push("</div>");
      }
      if (dd.sectors && dd.sectors.length) {
        x.push('<h3 class="sc-h3">Secteurs</h3><div class="card">');
        for (var s = 0; s < Math.min(6, dd.sectors.length); s++) {
          x.push('<div class="sc-hold"><div class="t"><span>' + esc(dd.sectors[s].name) +
            "</span><span>" + dd.sectors[s].pct + " %</span></div>" +
            '<div class="bar"><i style="width:' + Math.min(100, dd.sectors[s].pct * 2) + '%"></i></div></div>');
        }
        x.push("</div>");
      }
      if (dd.countries && dd.countries.length) {
        x.push('<h3 class="sc-h3">Pays</h3><div class="card">');
        for (var c = 0; c < Math.min(6, dd.countries.length); c++) {
          x.push('<div class="sc-hold"><div class="t"><span>' + esc(dd.countries[c].name) +
            "</span><span>" + dd.countries[c].pct + " %</span></div>" +
            '<div class="bar"><i style="width:' + Math.min(100, dd.countries[c].pct) + '%"></i></div></div>');
        }
        x.push("</div>");
      }
      ex.innerHTML = x.join("");
    });
  }

  function closeFiche() {
    if (!state.built) return;
    var previous = state.ficheIsin;
    $("sc-fiche").style.display = "none";
    $("sc-results").style.display = "block";
    state.ficheIsin = null;
    var rows = $("sc-results").querySelectorAll('.sc-fund[data-isin="' + previous + '"]');
    if (rows && rows[0] && rows[0].focus) rows[0].focus();
  }

  // ---------- Point d'entrée (appelé par le nav du Radar) ----------
  function render() {
    buildSkeleton();
    if (!state.built) return;
    if (!state.loaded) {
      state.loaded = true;
      $("sc-results").innerHTML = '<div class="card sc-miss">Chargement du catalogue ETF…</div>';
      loadCatalogue();
    } else {
      renderList();
    }
  }

  return {
    // logique pure (testée par tools/test-scanner.js)
    TER_STEPS: TER_STEPS, RPR_STEPS: RPR_STEPS, VOL_STEPS: VOL_STEPS,
    HOLDINGS_STEPS: HOLDINGS_STEPS, SIZE_STEPS: SIZE_STEPS,
    REPLICATION_SCORES: REPLICATION_SCORES, REPLICATION_LABELS: REPLICATION_LABELS,
    FILTER_DEFAULTS: FILTER_DEFAULTS,
    normText: normText, normReplication: normReplication,
    normDistribution: normDistribution, normStrategy: normStrategy,
    normInstrument: normInstrument, normalizeFund: normalizeFund,
    srriFromVol: srriFromVol, scoreFund: scoreFund,
    stepScore: stepScore, stepScoreGe: stepScoreGe,
    fundMatchesQuery: fundMatchesQuery, fundPassesFilters: fundPassesFilters,
    searchFunds: searchFunds,
    fmtMln: fmtMln, fmtSigned: fmtSigned, fmtScore: fmtScore,
    fmtYears: fmtYears, scoreColor: scoreColor, esc: esc,
    // UI
    state: state, render: render, renderList: renderList,
    openFiche: openFiche, closeFiche: closeFiche, togglePea: togglePea,
    loadCatalogue: loadCatalogue, loadDetails: loadDetails,
    detailCoverage: detailCoverage, renderTrust: renderTrust,
    buildSkeleton: buildSkeleton
  };
})();
if (typeof module !== "undefined" && module.exports) { module.exports = SCANNER; }
if (typeof window !== "undefined") {
  window.ScannerRender = function () { SCANNER.render(); };
}
