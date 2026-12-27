/* Radar v11.4 — tests du moteur 🔎 Scanner ETF (scanner.js) + gardes d'intégration.
 * Usage : node tools/test-scanner.js  (0 échec obligatoire en CI) */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; console.error("❌ " + label); }
}
function eq(a, b, label) {
  const good = JSON.stringify(a) === JSON.stringify(b);
  if (!good) console.error("❌ " + label + " : attendu " + JSON.stringify(b) + ", reçu " + JSON.stringify(a));
  good ? pass++ : fail++;
}

const S = require(path.join(ROOT, "scanner.js"));

/* ---- garde anti-page-blanche : scanner.js doit compiler en script navigateur ---- */
{
  const src = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
  let threw = false;
  try { new vm.Script(src); } catch (e) { threw = true; console.error("❌ scanner.js ne compile pas : " + e.message); }
  ok(!threw, "scanner.js compile comme script navigateur (pas de return top-level)");
  ok(src.indexOf("module.exports") > 0, "scanner.js exporte module.exports (convention Radar)");
  ok(/var SCANNER = \(function/.test(src), "scanner.js : IIFE var SCANNER (convention Radar)");
}
/* ---- garde : window.ScannerRender défini en contexte navigateur ---- */
{
  const ctx = { window: {}, module: undefined };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8"), ctx, { filename: "scanner.js" });
  ok(typeof ctx.window.ScannerRender === "function", "window.ScannerRender exposé en navigateur");
}
/* ---- garde : aucun accès DOM au chargement (sécurisé pour le sim du Radar) ---- */
{
  const ctx = { window: {} };
  vm.createContext(ctx);
  let domTouched = false;
  ctx.document = new Proxy({}, { get() { domTouched = true; return function () {}; } });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8"), ctx, { filename: "scanner.js" });
  ok(!domTouched, "chargement de scanner.js sans toucher au DOM");
}

/* ---- intégration index.html / sw.js / workflows (pattern v11.2) ---- */
{
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  ok(html.indexOf('<script src="scanner.js"></script>') >= 0, "index.html : script scanner.js chargé");
  ok(html.indexOf('id="view-etf"') >= 0, "index.html : section view-etf");
  ok(html.indexOf('data-v="etf"') >= 0, "index.html : bouton nav data-v=etf");
  ok(html.indexOf('ScannerRender') >= 0, "index.html : handler nav ScannerRender");
  ok(html.indexOf('id="scannerRoot"') >= 0, "index.html : scannerRoot présent");
  ok(html.indexOf("<b>v11.4</b>") >= 0 && html.indexOf("<b>v11.3</b>") === -1, "index.html : badge courant v11.4, ancien badge v11.3 absent");

  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  ok(sw.indexOf("./scanner.js") >= 0, "sw.js : scanner.js dans SHELL");
  ok(sw.indexOf("./historique.js") >= 0, "sw.js : historique.js dans SHELL");
  ok(sw.indexOf('CACHE = "radar-v52"') >= 0 && sw.indexOf('CACHE = "radar-v51"') === -1, "sw.js : cache courant radar-v52, ancien cache radar-v51 absent");
  ok(sw.indexOf("etf-catalogue.json") >= 0, "sw.js : etf-catalogue.json géré");
  ok(sw.indexOf("./etf-catalogue-seed.json") >= 0, "sw.js : seed ETF disponible hors ligne dès l'installation");
  ok(sw.indexOf("data-historique.json") >= 0, "sw.js : data-historique.json géré");
  const scannerSrc = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
  ok(scannerSrc.indexOf('fetch(url + "?v="') === -1 && scannerSrc.indexOf('fetch("etf-details.json?v="') === -1,
    "scanner.js : pas de paramètre anti-cache qui empêcherait le repli hors ligne");

  const pages = fs.readFileSync(path.join(ROOT, ".github", "workflows", "pages.yml"), "utf8");
  const etfWorkflow = fs.readFileSync(path.join(ROOT, ".github", "workflows", "etf-data.yml"), "utf8");
  ok(etfWorkflow.indexOf("fetch-etf-catalog.js") >= 0, "etf-data.yml : fetch catalogue avant commit");
  ok(etfWorkflow.indexOf("fetch-etf-details.js") >= 0, "etf-data.yml : fetch details avant commit");
  ok(pages.indexOf("node tools/fetch-") === -1 && pages.indexOf("git commit") === -1, "pages.yml : aucune collecte ETF et aucun commit pendant le déploiement");
  const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
  const suiteEntry = fs.readFileSync(path.join(ROOT, "tools", "verify-all.js"), "utf8");
  const suite = fs.readFileSync(path.join(ROOT, "tools", "checks.js"), "utf8");
  ok(ci.indexOf("node tools/verify-all.js") >= 0 && suiteEntry.indexOf('require("./checks.js")') >= 0, "ci.yml : suite unique obligatoire et liste de contrôles partagée");
  ok(suite.indexOf('command: "tools/test-scanner.js"') >= 0, "suite unique : test-scanner.js");
  ok(suite.indexOf('command: "tools/validate-etf.js"') >= 0, "suite unique : validate-etf.js");
  ok(suite.indexOf('command: "tools/sim-scanner.js"') >= 0, "suite unique : sim-scanner.js");
  if (fs.existsSync(path.join(ROOT, ".github", "workflows", "etf-data.yml"))) {
    ok(true, "workflow etf-data.yml présent");
    const etfwf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "etf-data.yml"), "utf8");
    ok(etfwf.indexOf("fetch-etf-catalog.js") >= 0, "etf-data.yml : fetch catalogue");
    ok(etfwf.indexOf("fetch-etf-details.js") >= 0, "etf-data.yml : fetch details");
  } else {
    ok(false, "workflow etf-data.yml présent");
    ok(false, "etf-data.yml : fetch catalogue");
    ok(false, "etf-data.yml : fetch details");
  }
}

/* ---- stepScore / stepScoreGe ---- */
eq(S.stepScore(S.TER_STEPS, 0.05), 5.0, "TER 0.05 → 5");
eq(S.stepScore(S.TER_STEPS, 0.20), 4.5, "TER 0.20 → 4.5");
eq(S.stepScore(S.TER_STEPS, 0.50), 3.0, "TER 0.50 → 3");
eq(S.stepScore(S.TER_STEPS, 1.5), 0.75, "TER 1.5 → 0.75");
eq(S.stepScore(S.TER_STEPS, 5), 0.25, "TER 5 → 0.25");
eq(S.stepScore(S.TER_STEPS, null), null, "TER null → null");
eq(S.stepScoreGe(S.RPR_STEPS, 1.23), 4.0, "rpr 1.23 → 4");
eq(S.stepScoreGe(S.RPR_STEPS, 0.4), 2.5, "rpr 0.4 → 2.5");

/* ---- SRRI (bandes PRIIPs) ---- */
eq(S.srriFromVol(0.3), 1, "SRRI vol 0.3 → 1");
eq(S.srriFromVol(1.5), 2, "SRRI vol 1.5 → 2");
eq(S.srriFromVol(4), 3, "SRRI vol 4 → 3");
eq(S.srriFromVol(11.9), 4, "SRRI vol 11.9 → 4");
eq(S.srriFromVol(15.38), 5, "SRRI vol 15.38 → 5");
eq(S.srriFromVol(50), 6, "SRRI vol 50 → 6");
eq(S.srriFromVol(90), 7, "SRRI vol 90 → 7");
eq(S.srriFromVol(null), null, "SRRI null → null");

/* ---- normalisation ---- */
eq(S.normReplication("Physical (full replication)"), "physique-integrale", "réplication full");
eq(S.normReplication("Physique (échantillonnage)"), "physique-echantillonnee", "réplication échantillonnée");
eq(S.normReplication("Synthétique (swap)"), "synthetique", "réplication synthétique");
eq(S.normReplication("Physical (optimised)"), "physique-echantillonnee", "optimised → échantillonnée");
eq(S.normReplication("-"), "inconnue", "réplication absente");
eq(S.normDistribution("Accumulating"), "Accumulation", "distribution acc");
eq(S.normDistribution("Capitalisation"), "Accumulation", "capitalisation → acc");
eq(S.normDistribution("Distributing"), "Distribution", "distribution dist");
eq(S.normStrategy("Long-only"), "Long-only", "stratégie long-only");
eq(S.normStrategy("Active"), "Actif", "stratégie active");
eq(S.normStrategy("Short & Leveraged"), "Short & Levier", "stratégie short & levier");
eq(S.normInstrument("etf"), "ETF", "instrument etf→ETF");
eq(S.normInstrument("foo"), null, "instrument inconnu → null");
eq(S.normText("ÉTFS PÉA"), "etfs pea", "normText accents");

/* ---- scoring complet : cas EUNL (données vérifiées justETF 04/12/2026) ---- */
const eunl = {
  isin: "IE00B4L5Y983", ter: 0.20, replication: "physique-echantillonnee",
  rpr: { y3: 1.23 }, vol: { y1: 15.38 }, holdings: 1247, sizeMln: 130934
};
{
  const sc = S.scoreFund(eunl);
  eq(sc.dims[0].pts, 4.5, "EUNL frais 4.5");
  eq(sc.dims[1].pts, 3.25, "EUNL réplication 3.25");
  eq(sc.dims[2].pts, 4.0, "EUNL perf 4 (rpr 1.23)");
  eq(sc.dims[3].pts, 1.5, "EUNL vol 1.5 (15.38 > 15, <= 20)");
  eq(sc.dims[4].pts, 2.0, "EUNL diversification 2 (1247)");
  eq(sc.dims[5].pts, 2.0, "EUNL taille 2 (130 Md€)");
  eq(sc.total, 17.3, "EUNL total 17.3/20");
  eq(sc.missing.length, 0, "EUNL aucune dimension manquante");
}
/* ---- scoring avec données manquantes : prorata ---- */
{
  const sc = S.scoreFund({ isin: "X", ter: 0.20, replication: "synthetique" });
  eq(sc.missing.length, 4, "4 dimensions manquantes");
  eq(sc.total, Math.round((2.75 + 4.5) / 9 * 20 * 10) / 10, "prorata (7.25/9 → /20)");
}
/* ---- ETC mono-actif (or) ---- */
{
  const sc = S.scoreFund({ isin: "X", ter: 0.12, replication: "physique-integrale",
    holdings: 1, vol: { y1: 16 }, sizeMln: 30000, rpr: { y3: 1.4 } });
  eq(sc.dims[4].pts, 0.25, "or : diversification 0.25 (1 ligne)");
  ok(sc.total > 10 && sc.total < 20, "or : total cohérent");
}
/* ---- fonds minuscule et cher ---- */
{
  const sc = S.scoreFund({ isin: "X", ter: 2.5, replication: "synthetique",
    rpr: { y3: -0.5 }, vol: { y1: 35 }, holdings: 5, sizeMln: 10 });
  eq(sc.dims[0].pts, 0.25, "TER 2.5 → 0.25");
  eq(sc.dims[2].pts, 0.5, "rpr négatif → 0.5");
  ok(sc.total < 8, "fonds mauvais : total < 8 (prorata)");
}

/* ---- recherche & filtres ---- */
const funds = [
  Object.assign({}, eunl, { name: "iShares Core MSCI World", pea: null, instrument: "ETF", distribution: "Accumulation", strategy: "Long-only" }),
  { isin: "FR001400U5Q4", name: "Amundi PEA Monde", pea: true, instrument: "ETF",
    distribution: "Accumulation", strategy: "Long-only", ter: 0.20,
    replication: "synthetique", sizeMln: 500, vol: { y1: 14 }, rpr: { y3: 1.1 }, holdings: 1400 },
  { isin: "GB00BLD4ZL17", name: "CoinShares Physical Bitcoin", pea: false, instrument: "ETC",
    distribution: "Accumulation", strategy: "Long-only", ter: 0.15,
    replication: "physique-integrale", sizeMln: 2000, vol: { y1: 60 }, rpr: { y3: 0.8 }, holdings: 1 }
];
eq(S.searchFunds(funds, "IE00B4L5Y983", null, "score").length, 1, "recherche par ISIN");
eq(S.searchFunds(funds, "pea monde", null, "score").length, 1, "recherche insensible aux accents");
eq(S.searchFunds(funds, "", { pea: true }, "score").length, 1, "filtre PEA");
eq(S.searchFunds(funds, "", { pea: true }, "score")[0].isin, "FR001400U5Q4", "filtre PEA → DCAM");
eq(S.searchFunds(funds, "", { instrument: "ETC" }, "score").length, 1, "filtre ETC");
eq(S.searchFunds(funds, "", { replication: "synthetique" }, "score").length, 1, "filtre synthétique");
eq(S.searchFunds(funds, "", { terMax: 0.16 }, "score").length, 1, "TER max 0.16 → BITC seul");
eq(S.searchFunds(funds, "", { sizeMin: 1000 }, "score").length, 2, "encours min 1000 M€");
eq(S.searchFunds(funds, "", { distribution: "Distribution" }, "score").length, 0, "aucun distribuant");
eq(S.searchFunds(funds, "", { hedged: "oui" }, "score").length, 0, "aucun couvert");
{
  const byTer = S.searchFunds(funds, "", null, "ter");
  ok(byTer[0].ter <= byTer[byTer.length - 1].ter, "tri TER croissant");
  const byScore = S.searchFunds(funds, "", null, "-score");
  const s0 = S.scoreFund(byScore[0]).total, s1 = S.scoreFund(byScore[byScore.length - 1]).total;
  ok(s0 >= s1, "tri score décroissant");
}

/* ---- couverture réelle des fiches détaillées ---- */
{
  const list = [{ isin: "A" }, { isin: "B" }, { isin: "A" }, { isin: null }];
  eq(S.detailCoverage(list, { funds: { A: { top10: [] }, B: { top10: [] } } }),
    { total: 2, covered: 2, missing: 0, pct: 100 }, "couverture complète et ISIN dupliqués dédupliqués");
  eq(S.detailCoverage(list, { funds: { A: { top10: [] } } }),
    { total: 2, covered: 1, missing: 1, pct: 50 }, "couverture partielle explicite");
  eq(S.detailCoverage(list, { funds: {} }),
    { total: 2, covered: 0, missing: 2, pct: 0 }, "échec total des fiches : zéro couvert, jamais estimé");
  eq(S.detailCoverage([], null), { total: 0, covered: 0, missing: 0, pct: null }, "catalogue vide sans pourcentage trompeur");
  const scannerSrc = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
  ok(scannerSrc.includes("Mode secours") && scannerSrc.includes("detailCoverage"), "scanner : mode secours et couverture visibles");
  ok(scannerSrc.includes('role=\"button\" tabindex=\"0\"'), "scanner : lignes ouvrables au clavier");
  ok(scannerSrc.includes('e.key === "Enter"') && scannerSrc.includes('e.key === "Escape"'), "scanner : Entrée et Échap gérées");
  ok(scannerSrc.includes('aria-label="Rechercher un ETF') && scannerSrc.includes('aria-pressed'), "scanner : libellés et état PEA accessibles");
}

/* ---- formats ---- */
eq(S.fmtMln(130934), "130,9 Md€", "fmtMln Md€");
eq(S.fmtMln(500), "500 M€", "fmtMln M€");
eq(S.fmtMln(null), "—", "fmtMln null");
eq(S.fmtSigned(16.42), "+16,42 %", "fmtSigned positif");
eq(S.fmtScore(17.25), "17,3", "fmtScore arrondi");
eq(S.fmtYears(365 * 17), "17 ans", "fmtYears");
ok(S.scoreColor(17) === "#22c55e" && S.scoreColor(5) === "#ef4444", "couleurs de score");

/* ---- données livrées ---- */
{
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, "etf-catalogue-seed.json"), "utf8"));
  ok(seed.funds.length >= 10, "seed : au moins 10 fonds");
  ok(seed.funds.every(f => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(f.isin)), "seed : ISIN valides");
  ok(seed.funds.filter(f => f.pea === true).length >= 5, "seed : au moins 5 PEA");
  const cat = JSON.parse(fs.readFileSync(path.join(ROOT, "etf-catalogue.json"), "utf8"));
  ok(cat.funds.length >= 10, "catalogue livré : au moins 10 fonds (seed au premier déploiement)");
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, "pea-fallback.json"), "utf8"));
  ok(Array.isArray(fb.isins) && fb.isins.length >= 5, "pea-fallback : liste présente");
  ok(fb.isins.every(i => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(i)), "pea-fallback : ISIN valides");
}

console.log("\n" + pass + " verts, " + fail + " échecs");
if (fail > 0) process.exit(1);
console.log("✅ Harnais scanner OK");
