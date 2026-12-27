"use strict";
// ---------- Valeurs du jour, vérifiées le 18/10/2026 (sources cf. onglet Données) ----------
// Depuis la v5, le MSCI World (IWDA) est suivi en EUR via la cotation Euronext Amsterdam
// (IWDA.AS) : les paliers de la stratégie PEA (exécutée en euros via DCAM) réagissent au
// cours en euros, pas au cours en dollars.
var DEFAULT_DATA = {
  dateData: "2026-10-16",
  msci: 130.55, msciHigh52: 132.26, msciHigh52Date: "2026-10-12", msciLow52: 107.51,   // IWDA en € (Euronext Amsterdam, IWDA.AS) ; fenêtre 52 sem. Yahoo
  dateMacro: "2026-10-16",                                                                                  // date du dernier relevé macro (inflation, BCE…)
  cape: 40.38, vix: 19.99, vix5: 16.76,                                      // VIX clôture 16/10 ; moyenne 5 séances Yahoo
  inflZE: 3.8, inflUS: 3.7,
  bceDepot: 2.5, bceDir: "hausse",                       // +25 pb le 10/09/2026, effectif 16/09/2026
  bund10: 3.42, oat10: 4.79, pmiZE: 53.1,
  orEUR: 3729.84, orHigh52: 4592, orLow52: 3387.45,       // €/once
  btcEUR: 72598, btcHigh52: null,                        // 52 sem BTC : bouton « en direct » ou saisie
  dateGecko: "",
  imoRendement: 5.0,
  reserve: 0,
  paliersDone: { p5: false, p10: false, p15: false, p20: false }
};

var FIELDS = [
  { g: "Marchés actions" },
  { k: "dateData", l: "Date des données", t: "date", h: "date du relevé" },
  { k: "msci", l: "Cours MSCI World (IWDA, €)", t: "num", h: "clôture Euronext Amsterdam (IWDA.AS), en euros" },
  { k: "msciHigh52", l: "Plus haut 52 sem. MSCI (€)", t: "num", h: "sommet 52 semaines" },
  { k: "msciHigh52Date", l: "Date du sommet 52 sem.", t: "date", h: "optionnel — trace la référence des paliers" },
  { k: "msciLow52", l: "Plus bas 52 sem. MSCI (€)", t: "num", h: "optionnel, jauge de position" },
  { k: "cape", l: "CAPE Shiller (S&P 500)", t: "num", h: "valorisation actions US — proxy du monde, lent" },
  { k: "vix", l: "VIX", t: "num", h: "volatilité implicite S&P 500 à ~30 j — proxy de stress, non directionnel" },
  { k: "vix5", l: "VIX lissé 5 j", t: "num", h: "optionnel — moyenne 5 séances, lisse les spikes" },
  { g: "Macro zone euro & US" },
  { k: "dateMacro", l: "Date du relevé macro", t: "date", h: "date du dernier relevé vérifié (inflation, BCE, PMI…)" },
  { k: "inflZE", l: "Inflation zone euro (%), YoY", t: "num", h: "dernier mois publié, glissement sur un an (pas un taux annualisé)" },
  { k: "inflUS", l: "Inflation US (%), YoY", t: "num", h: "dernier mois publié, glissement sur un an (pas un taux annualisé)" },
  { k: "bceDepot", l: "Taux de dépôt BCE (%)", t: "num", h: "taux directeur" },
  { k: "bceDir", l: "Direction BCE", t: "sel", o: ["hausse", "stable", "baisse"], h: "dernière décision" },
  { k: "bund10", l: "Rendement Bund 10 ans (%)", t: "num", h: "obligations souveraines ZE" },
  { k: "oat10", l: "Rendement OAT 10 ans (%)", t: "num", h: "dette française" },
  { k: "pmiZE", l: "PMI composite zone euro", t: "num", h: "activité : >50 = croissance" },
  { g: "Or, BTC, immobilier" },
  { k: "orEUR", l: "Or (€ / once)", t: "num", h: "cours spot" },
  { k: "orHigh52", l: "Plus haut 52 sem. or (€)", t: "num", h: "sommet 52 semaines" },
  { k: "orLow52", l: "Plus bas 52 sem. or (€)", t: "num", h: "optionnel" },
  { k: "btcEUR", l: "Bitcoin (€)", t: "num", h: "cours" },
  { k: "btcHigh52", l: "Plus haut 52 sem. BTC (€)", t: "num", h: "optionnel — auto via bouton en direct" },
  { k: "dateGecko", l: "Date du relevé or/BTC en direct", t: "date", h: "optionnel — date du dernier « Or & BTC en direct », sans toucher aux marchés" },
  { k: "imoRendement", l: "Rendement locatif immo (%)", t: "num", h: "proxy SCPI (hors frais)" },
  { g: "Ta stratégie (PEA)" },
  { k: "reserve", l: "Réserve tactique actuelle (€)", t: "num", h: "montant disponible sur le monétaire PEA" }
];

var PALIERS = [5, 10, 15, 20];

function num(x) { var v = parseFloat(x); return (typeof v === "number" && isFinite(v)) ? v : null; }
function r1(x) { return Math.round(x * 10) / 10; }
function r2(x) { return Math.round(x * 100) / 100; }
function pctDD(cur, high) { if (num(cur) === null || num(high) === null || high <= 0) return null; return (cur / high - 1) * 100; }
function clampScore(s) { return Math.max(0, Math.min(100, Math.round(s))); }
function fmtPts(p) { return (p > 0 ? "+" + r1(p) : p < 0 ? r1(p) : "0"); }

// paliers croissants : [[borne sup, points], ...] ; renvoie les points de la 1re borne ≥ v (sinon dernière)
function stepScore(v, brackets) {
  if (num(v) === null) return 0;
  for (var i = 0; i < brackets.length; i++) { if (v < brackets[i][0]) return brackets[i][1]; }
  return brackets[brackets.length - 1][1];
}

function computeDerived(d) {
  var der = {};
  der.vixEff = (num(d.vix5) !== null) ? d.vix5 : num(d.vix);   // VIX lissé 5 j si dispo, sinon VIX du jour
  der.ddMsci = pctDD(d.msci, d.msciHigh52);
  der.ddOr = pctDD(d.orEUR, d.orHigh52);
  der.ddBtc = pctDD(d.btcEUR, d.btcHigh52);
  der.tauxReelZE = (num(d.bceDepot) !== null && num(d.inflZE) !== null) ? d.bceDepot - d.inflZE : null;   // dépôt BCE − inflation ZE (approximation : taux nominal − inflation OBSERVÉE, pas l'inflation anticipée)
  der.bundReal = (num(d.bund10) !== null && num(d.inflZE) !== null) ? d.bund10 - d.inflZE : null;         // rendement réel Bund (même approximation : nominal − inflation observée)
  der.spreadOat = (num(d.oat10) !== null && num(d.bund10) !== null) ? (d.oat10 - d.bund10) * 100 : null;  // points de base
  der.imoMarge = (num(d.imoRendement) !== null && num(d.oat10) !== null) ? d.imoRendement - d.oat10 : null; // rendement locatif immo − OAT 10 ans (taux sans risque de référence, pas un coût de crédit)
  if (num(d.orEUR) !== null && num(d.orHigh52) !== null && num(d.orLow52) !== null && d.orHigh52 > d.orLow52) {
    der.posOr = (d.orEUR - d.orLow52) / (d.orHigh52 - d.orLow52) * 100;
  } else der.posOr = null;
  // v5.6 : garde-fou d'unité — un drawdown ≤ −25 % sur MSCI World signale presque sûrement
  // des références mélangeant dollars et euros (ex. téléphone resté en USD au passage EUR).
  der.msciIncoherent = (der.ddMsci !== null && der.ddMsci <= -25);
  return der;
}

// ---------- Scores par actif (base 50, sous-scores cumulés, bornés 0-100) ----------
function mkPart(label, pts, detail) { return { label: label, pts: pts, detail: detail || "" }; }

function scoreActions(d, der) {
  var parts = [];
  parts.push(mkPart("Valorisation (CAPE " + (num(d.cape) !== null ? r1(d.cape) : "?") + ")",
    stepScore(d.cape, [[20, 20], [25, 10], [30, 0], [35, -10], [40, -18], [Infinity, -24]]),
    num(d.cape) === null ? "donnée manquante" : d.cape >= 30 ? "CAPE élevé : rendements long terme attendus faibles" : "CAPE raisonnable"));
  var dd = der.ddMsci;
  parts.push(mkPart("Opportunité de prix (drawdown)",
    dd === null ? 0 : stepScore(-dd, [[3, -4], [5, 4], [10, 10], [15, 18], [20, 24], [Infinity, 30]]),
    dd === null ? "données manquantes" : "cours à " + r1(dd) + " % du sommet 52 sem."));
  parts.push(mkPart("Volatilité (VIX " + (der.vixEff !== null ? r1(der.vixEff) : "?") + (num(d.vix5) !== null ? " lissé" : "") + ")",
    stepScore(der.vixEff, [[13, -6], [20, 0], [27, 8], [Infinity, 12]]),
    der.vixEff === null ? "données manquantes" : (der.vixEff >= 27 ? "peur sur les marchés = acheter à rabais" : (der.vixEff < 13 ? "complaisance" : "normal"))));
  var dirPts = d.bceDir === "baisse" ? 8 : d.bceDir === "hausse" ? -8 : 0;
  parts.push(mkPart("Politique monétaire BCE (" + d.bceDir + ")", dirPts,
    d.bceDir === "baisse" ? "des taux qui baissent soutiennent les actions" : "des taux qui montent pèsent sur les valorisations"));
  parts.push(mkPart("Croissance (PMI " + (num(d.pmiZE) !== null ? r1(d.pmiZE) : "?") + ")",
    stepScore(d.pmiZE, [[47, -8], [50, -3], [53, 3], [Infinity, 6]]),
    d.pmiZE >= 50 ? "l'économie européenne grandit" : "l'économie ralentit"));
  var _tot = parts.reduce(function (s, p) { return s + p.pts; }, 0);
  var _timing = _tot - parts[0].pts;   // v5.6 : timing = tout sauf la valorisation (CAPE, lente)
  return { id: "actions", icon: "🌍", name: "Actions monde (MSCI World)", score: clampScore(50 + _tot), timingScore: clampScore(50 + _timing), parts: parts };
}

function scoreObligations(d, der) {
  var parts = [];
  parts.push(mkPart("Rendement Bund 10 ans (" + (num(d.bund10) !== null ? r1(d.bund10) : "?") + " %)",
    stepScore(d.bund10, [[1, -15], [2, -5], [3, 5], [4, 10], [Infinity, 14]]),
    "plus le rendement d'entrée est haut, mieux c'est"));
  parts.push(mkPart("Rendement réel (Bund − inflation)",
    der.bundReal === null ? 0 : stepScore(der.bundReal, [[-2, -12], [-1, -8], [0, -4], [1, 4], [Infinity, 8]]),
    der.bundReal === null ? "données manquantes" : (r1(der.bundReal) + " % réel : l'inflation " + (der.bundReal < 0 ? "ronge" : "respecte") + " le coupon — approx. : taux nominal − inflation observée")));
  var dirPts = d.bceDir === "baisse" ? 12 : d.bceDir === "hausse" ? -10 : 0;
  parts.push(mkPart("Direction des taux BCE (" + d.bceDir + ")", dirPts,
    d.bceDir === "hausse" ? "les taux qui montent font baisser les obligations existantes" : "des taux qui baissent font monter les cours"));
  parts.push(mkPart("Risque dette française (spread " + (der.spreadOat !== null ? Math.round(der.spreadOat) + " pb" : "?") + ")",
    (der.spreadOat !== null && der.spreadOat >= 120) ? -5 : 0,
    "prime de risque sur la zone euro si le spread OAT-Bund dépasse 120 pb"));
  return { id: "obligations", icon: "📜", name: "Obligations zone euro (Bund 10 ans)", score: clampScore(50 + parts.reduce(function (s, p) { return s + p.pts; }, 0)), parts: parts };
}

function scoreOr(d, der) {
  var parts = [];
  parts.push(mkPart("Inflation (" + (num(d.inflZE) !== null ? r1(d.inflZE) : "?") + " %)",
    stepScore(d.inflZE, [[2, 0], [3, 6], [Infinity, 12]]),
    num(d.inflZE) === null ? "donnée manquante" : d.inflZE >= 3 ? "l'or est la couverture classique de l'inflation" : "peu de besoin de couverture"));
  parts.push(mkPart("Taux réels courts (" + (der.tauxReelZE !== null ? r1(der.tauxReelZE) : "?") + " %)",
    der.tauxReelZE === null ? 0 : stepScore(der.tauxReelZE, [[0, 8], [1, 3], [Infinity, 0]]),
    der.tauxReelZE !== null && der.tauxReelZE < 0 ? "taux réels négatifs = historiquement favorable à l'or" : "taux réels positifs = coût de portage pour l'or"));
  var dd = der.ddOr;
  parts.push(mkPart("Prix vs sommet 52 sem.",
    dd === null ? 0 : stepScore(-dd, [[5, -4], [12, 6], [20, 10], [Infinity, 12]]),
    dd === null ? "données manquantes" : (r1(dd) + " % sous le sommet" + (dd <= -12 ? " : corrigé, meilleur point d'entrée qu'au pic" : ""))));
  parts.push(mkPart("Position dans la fourchette 52 sem.",
    der.posOr === null ? 0 : stepScore(der.posOr, [[30, -4], [70, 0], [Infinity, -6]]),
    der.posOr === null ? "données manquantes" : Math.round(der.posOr) + " % de la fourchette annuelle"));
  return { id: "or", icon: "🥇", name: "Or (physique / ETF or)", score: clampScore(50 + parts.reduce(function (s, p) { return s + p.pts; }, 0)), parts: parts };
}

function scoreMonetaire(d, der) {
  var parts = [];
  parts.push(mkPart("Taux de dépôt BCE (" + (num(d.bceDepot) !== null ? r1(d.bceDepot) : "?") + " %)",
    stepScore(d.bceDepot, [[1, -15], [2, -5], [3, 8], [4, 14], [Infinity, 18]]),
    "rendement sans risque du monétaire"));
  parts.push(mkPart("Rendement réel (" + (der.tauxReelZE !== null ? r1(der.tauxReelZE) : "?") + " %)",
    der.tauxReelZE === null ? 0 : stepScore(der.tauxReelZE, [[0, -6], [1, 2], [Infinity, 6]]),
    der.tauxReelZE !== null && der.tauxReelZE < 0 ? "l'inflation dépasse le taux : le monétaire perd du pouvoir d'achat (approx. : taux nominal − inflation observée)" : "préserve le pouvoir d'achat (approx. : taux nominal − inflation observée)"));
  var refuge = ((der.vixEff !== null && der.vixEff >= 25) || (der.ddMsci !== null && der.ddMsci <= -15)) ? 6 : 0;
  parts.push(mkPart("Rôle de refuge", refuge, refuge ? "marchés stressés : le monétaire protège" : "marchés calmes : peu d'avantage refuge"));
  return { id: "monetaire", icon: "🛡️", name: "Monétaire zone euro", score: clampScore(50 + parts.reduce(function (s, p) { return s + p.pts; }, 0)), parts: parts };
}

function scoreImmo(d, der) {
  var parts = [];
  parts.push(mkPart("Rendement locatif vs OAT 10 ans (" + (der.imoMarge !== null ? r1(der.imoMarge) : "?") + " pts)",
    der.imoMarge === null ? 0 : stepScore(der.imoMarge, [[0, -15], [0.5, -5], [1.5, 5], [Infinity, 10]]),
    der.imoMarge === null ? "données manquantes" : "rendement locatif " + (der.imoMarge > 0 ? "au-dessus" : "sous") + " du taux OAT 10 ans"));
  var dirPts = d.bceDir === "baisse" ? 8 : d.bceDir === "hausse" ? -8 : 0;
  parts.push(mkPart("Direction des taux (" + d.bceDir + ")", dirPts,
    d.bceDir === "hausse" ? "le crédit se renchérit : pression sur les prix et les SCPI" : "des taux qui baissent soutiennent l'immobilier"));
  parts.push(mkPart("Indexation des loyers (inflation " + (num(d.inflZE) !== null ? r1(d.inflZE) : "?") + " %)",
    stepScore(d.inflZE, [[2, 0], [3, 3], [Infinity, 6]]),
    "loyers indexés sur l'inflation : actif réel"));
  return { id: "immo", icon: "🏠", name: "Immobilier (SCPI / ETF immo)", score: clampScore(50 + parts.reduce(function (s, p) { return s + p.pts; }, 0)), parts: parts };
}

function scoreCrypto(d, der) {
  var parts = [];
  var dd = der.ddBtc;
  parts.push(mkPart("Prix vs sommet 52 sem.",
    dd === null ? 0 : stepScore(-dd, [[10, -6], [30, 4], [50, 10], [Infinity, 14]]),
    dd === null ? "donnée manquante : « Or & BTC en direct » ou saisie du sommet 52 sem." : (r1(dd) + " % sous le sommet 52 sem.")));
  var dirPts = d.bceDir === "baisse" ? 10 : d.bceDir === "hausse" ? -10 : 0;
  parts.push(mkPart("Liquidité mondiale (BCE " + d.bceDir + ")", dirPts,
    d.bceDir === "hausse" ? "le resserrement monétaire prive les actifs spéculatifs de liquidité" : "la baisse des taux ravive l'appétit pour le risque"));
  parts.push(mkPart("Inflation (" + (num(d.inflZE) !== null ? r1(d.inflZE) : "?") + " %)",
    stepScore(d.inflZE, [[2, 0], [Infinity, 4]]),
    num(d.inflZE) === null ? "donnée manquante" : d.inflZE >= 3 ? "thèse « réserve de valeur hors monnaie fiat » relancée" : "peu d'attrait spécifique"));
  var panique = (der.vixEff !== null && der.vixEff >= 30) ? -8 : 0;
  parts.push(mkPart("Stress marché (VIX)", panique, panique ? "panique généralisée : le BTC tombe avec le marché" : "pas de stress marqué"));
  return { id: "crypto", icon: "₿", name: "Crypto (BTC)", score: clampScore(50 + parts.reduce(function (s, p) { return s + p.pts; }, 0)), parts: parts, partial: dd === null };
}

function badgeOf(score) {
  if (score >= 65) return { cls: "good", icon: "🟢", label: "À privilégier" };
  if (score >= 45) return { cls: "mid", icon: "🟡", label: "Neutre" };
  return { cls: "bad", icon: "🔴", label: "Défavorable" };
}

function radarAll(d) {
  var der = computeDerived(d);
  var list = [scoreOr(d, der), scoreMonetaire(d, der), scoreActions(d, der), scoreObligations(d, der), scoreImmo(d, der), scoreCrypto(d, der)];
  list.forEach(function (a) { a.badge = badgeOf(a.score); });
  list.sort(function (a, b) { return b.score - a.score; });
  return { der: der, list: list };
}

function regimeOf(d) {
  var vx = (num(d.vix5) !== null) ? d.vix5 : num(d.vix);
  var pmi = num(d.pmiZE), inf = num(d.inflZE), infUS = num(d.inflUS), dep = num(d.bceDepot), bund = num(d.bund10);
  var growth = pmi === null ? "Données manquantes" : pmi >= 53 ? "Expansion" : pmi >= 50 ? "Croissance modérée" : pmi >= 47 ? "Ralentissement" : "Contraction";
  var infl = inf === null ? "donnée manquante" : inf >= 3 ? "élevée" : inf >= 2 ? "au-dessus de la cible" : "sous contrôle";
  var dirTxt = d.bceDir === "hausse" ? "en relèvement de taux" : d.bceDir === "baisse" ? "en assouplissement" : "en pause";
  var label = growth + " · inflation " + infl + " · BCE " + dirTxt;
  var recs = [];
  if (inf !== null && inf >= 3) recs.push("l'inflation > 3 % favorise l'or et les actifs réels (immo indexé)");
  if (d.bceDir === "hausse") recs.push("le resserrement monétaire pèse sur les obligations et les valorisations élevées");
  if (pmi !== null && pmi >= 52) recs.push("la croissance soutenue soutient les bénéfices des entreprises");
  if (num(d.cape) !== null && d.cape >= 35) recs.push("CAPE ≥ 35 : les actions vivent au-dessus de leurs valorisations historiques — rendements long terme attendus modestes");
  var desc = "PMI " + (pmi === null ? "—" : r1(pmi)) + " · inflation ZE " + (inf === null ? "—" : r1(inf)) + " % (US " + (infUS === null ? "—" : r1(infUS)) + " %) · dépôt BCE " + (dep === null ? "—" : r1(dep)) + " % · Bund " + (bund === null ? "—" : r1(bund)) + " % · VIX " + (vx === null ? "—" : r1(vx)) + (num(d.vix5) !== null ? " (lissé 5 j)" : "") + ". Historiquement dans ce régime : " + (recs.length ? recs.join(" ; ") + "." : "pas de biais marqué.");
  return { label: label, desc: desc };
}

function paliersOf(d, der) {
  if (num(d.msciHigh52) === null) return [];
  if (der && der.msciIncoherent) return [];   // v5.6 : références incohérentes → aucun palier calculé
  return PALIERS.map(function (p) {
    return { p: p, seuil: r2(d.msciHigh52 * (1 - p / 100)), atteint: der.ddMsci !== null && der.ddMsci <= -p };
  });
}

function strategyOf(d, der, paliers, top) {
  var lines = [];
  if (der && der.msciIncoherent && num(d.msci) !== null && num(d.msciHigh52) !== null) {
    lines.push("⛔ RÉFÉRENCES INCOHÉRENTES : le cours (" + d.msci + " €) est à " + r1(der.ddMsci) + " % du sommet 52 sem. (" + d.msciHigh52 + " €) — unités probablement mélangées (USD/EUR). Les paliers sont désactivés. Utilise « Valeurs du 16/10/2026 » (onglet Données) pour réparer, ou réinstalle la carte.");
  } else {
  lines.push("Socle inchangé : 1 575 €/mois tout compris en versements automatiques — PEA Bourse Direct 1 000 €/mois DCAM (Amundi PEA Monde) + 200 €/mois TotalEnergies (exécution le 07) + 125 €/mois de Sparpläne Trade Republic (5 × 25 €) + 150 €/mois AV Louve Infinity + 100 €/mois AV Ramify Vie. La conjoncture ne change pas le socle, et on ne vend jamais sur baisse.");
  var next = null, i;
  for (i = 0; i < paliers.length; i++) {
    if (paliers[i].atteint && !d.paliersDone["p" + paliers[i].p]) { next = paliers[i]; break; }
  }
  var reserve = num(d.reserve);
  if (next) {
    var montant = (reserve !== null && reserve > 0) ? Math.round(reserve * 0.25) : null;
    lines.push("Palier −" + next.p + " % FRANCHI (cours " + num(d.msci) + " €, seuil " + next.seuil + " €)" + (montant !== null ? " → déployer 25 % de la réserve ≈ " + montant + " € sur DCAM, une seule fois cet épisode." : " → déployer 25 % de la réserve sur DCAM, une seule fois cet épisode."));
    lines.push("Après déploiement, marque le palier comme « déployé » ci-dessus pour l'ignorer jusqu'au prochain épisode.");
    lines.push("Plusieurs seuils franchis d'un coup ? Politique explicite : UN seul déploiement par relevé — le premier palier franchi non déployé ; les suivants se déclencheront un par un aux relevés suivants (jamais de double tranche le même jour).");
  } else {
    var pending = paliers.filter(function (p) { return p.atteint; });
    if (pending.length) {
      lines.push("Tous les paliers franchis sont marqués déployés — plus rien à faire jusqu'au palier suivant.");
    }
    var nxt = null;
    for (i = 0; i < paliers.length; i++) { if (!paliers[i].atteint) { nxt = paliers[i]; break; } }
    if (nxt && num(d.msci) !== null && nxt.seuil > 0) {
      // nxt = premier palier NON atteint → seuil toujours SOUS le cours : dist > 0 = baisse restante
      var dist = 1 - nxt.seuil / d.msci;
      lines.push("Prochain palier : −" + nxt.p + " % à " + nxt.seuil + " €, soit encore " + r1(dist * 100) + " % de baisse sous le cours actuel (" + d.msci + " €).");
    }
  }
  if (num(d.cape) !== null && d.cape >= 30) lines.push("Anti-accumulation : CAPE à " + r1(d.cape) + " (≥ 30) — hors paliers, la réserve reste au monétaire, pas de déploiement « par ennui ».");
  if (top) lines.push("Radar du jour : l'actif le plus favorable est " + top.name + " (" + top.score + "/100) — information, la stratégie PEA reste la règle.");
  }
  var warns = [];
  if (der && der.msciIncoherent) warns.push("Paliers désactivés : références incohérentes avec le cours (−" + r1(Math.abs(der.ddMsci)) + " %) — unités USD/EUR mélangées ?");
  if (reserve !== null && reserve > 3000) warns.push("Réserve > 3 000 € : règle anti-accumulation — vérifie le CAPE avant tout déploiement hors palier (actuellement " + (num(d.cape) !== null ? r1(d.cape) : "?") + ").");
  return { lines: lines, warns: warns };
}

// ---------- v5.4 : conseil d'allocation — posture, stances par actif, simulateur d'apport ----------
// Tout dérive du scoring existant (transparence) : aucune donnée nouvelle, une lecture orientée décision.
// Rappel maison : le socle PEA ne se vend jamais sur la baisse ; « alléger » ne concerne que l'enveloppe libre.

// v5.7 : la posture devient PILOTABLE — auto (timing), conseil selon la situation économique
// (regimePostureOf), ou forçage manuel par Jade. Chaque poste déplace les seuils :
// Offensive libère l'achat plus tôt, Défensive n'accepte que les scores élevés.
var POSTURES = ["Défensive", "Prudente", "Neutre", "Constructive", "Offensive"];   // rang 0 → 4
// v5.10 (B1, revue externe) : UNE SEULE table de seuils pour le conseil ET le simulateur.
// Avant : stanceOf recalculait ses seuils par décalage de rang (±5) et ALLOC_EXCL était une
// 2e table maintenue à la main — deux sources qui pouvaient diverger en silence. Chaque
// posture fixe désormais 4 seuils de stance (sur/ren/con/npr) + le seuil d'exclusion
// alloc (excl) au même endroit. La ligne « Neutre » = seuils v5.6 stricts (65/55/45/35,
// excl 45) inchangés — c'est la base en auto ; les autres lignes reproduisent EXACTEMENT
// les décalages de rang v5.7/v5.8 (vérifié au harnais : mêmes sorties, mêmes entrées).
var CUTS = {
  "Défensive":    { sur: 75, ren: 65, con: 55, npr: 45, excl: 55 },
  "Prudente":     { sur: 70, ren: 60, con: 50, npr: 40, excl: 50 },
  "Neutre":       { sur: 65, ren: 55, con: 45, npr: 35, excl: 45 },
  "Constructive": { sur: 60, ren: 50, con: 40, npr: 30, excl: 40 },
  "Offensive":    { sur: 55, ren: 45, con: 35, npr: 25, excl: 35 }
};
var ALLOC_EXCL = {};   // v5.10 : dérivé de CUTS — plus jamais une 2e table écrite à la main
POSTURES.forEach(function (p) { ALLOC_EXCL[p] = CUTS[p].excl; });
// v5.8 : plancher monétaire du simulateur — l'exclusion renormalisait les actifs restants et
// pouvait laisser la majorité du lot en or (57 %) ; en Prudente/Défensive forcées, la part de
// préservation ne descend jamais sous ce plancher.
var ALLOC_MON_FLOOR = { "Prudente": 35, "Défensive": 50 };   // en % du montant
// v5.9 : liste fermée pour toute clé de posture — « constructor »/« toString » (hérités
// d'Object.prototype) passaient le test ALLOC_EXCL[p] !== undefined et ouvraient les seuils.
function isPosture(p) { return typeof p === "string" && POSTURES.indexOf(p) !== -1; }

// v5.11 : UNIVERS RÉEL de Jade (déclaré le 18/10/2026) — le simulateur d'apport place un
// SUPPLÉMENT dans ce qu'il détient VRAIMENT, pas dans un univers théorique. Le socle mensuel
// reste le socle PEA programmé (stratégie maîtresse INCHANGÉE, cf. strategie-epargne — depuis le 22/11/2026 : 1 000 €/mois DCAM + 200 €/mois TTE) ;
// seul le supplément (prime, don, virement) peut aller partout où il possède déjà quelque
// chose. Chaque ligne du radar = un actif réellement détenu ; « ou » = la destination
// concrète de l'argent, « reel » = le détail affiché dans le simulateur. Le private equity
// (7e actif réel) est ILLIQUIDE (fenêtres de souscription, horizon long) : affiché pour
// couvrir tout le patrimoine, jamais alloué par le simulateur. Le livret est l'épargne de
// précaution : destination possible du monétaire, mais JAMAIS compté dans la capacité paliers.
var PATRIMOINE = {
  actions:     { ou: "PEA — DCAM",                 reel: "ton socle actions (Amundi PEA Monde) — exécutable en une fois ou en DCA, paliers possibles" },
  obligations: { ou: "AV — fonds euro",            reel: "ton exposition obligataire réelle : le fonds euro de ton assurance vie (capital garanti, gains verrouillés chaque année) — l'ETF IEGA reste l'exemple marché, CTO en pause" },
  immo:        { ou: "AV — SCPI",                  reel: "tes SCPI en assurance vie — frais de souscription élevés : pertinent en une fois, pas idéal en DCA mensuel" },
  monetaire:   { ou: "Livret ou monétaire PEA",    reel: "ton livret (épargne de précaution) ou la réserve tactique du monétaire PEA — le livret ne compte jamais dans la capacité paliers" },
  or:          { ou: "Or détenu",                  reel: "tu détiens déjà de l'or — renfort possible à la reprise du CTO (SGLD), lecture d'ici là" },
  crypto:      { ou: "BTC détenu",                 reel: "tu détiens déjà du Bitcoin — renfort possible sur plateforme agréée CASP (MiCA) ou à la reprise du CTO (BITC)" }   // v5.13 : le régime transitoire PSAN a pris fin le 01/07/2026 (AMF) — agrément CASP requis
};
var PATRIMOINE_HORS_RADAR = [
  { nom: "Private equity", reel: "illiquide — souscriptions aux fenêtres seulement, horizon long ; affiché pour couvrir tout le patrimoine, jamais alloué par le simulateur" }
];

// v5.12 : les 7 actifs RÉELLEMENT détenus par Jade, pour l'affichage PERMANENT (carte
// « 👤 Ton patrimoine réel », onglet Radar). Avant la v5.12, l'univers réel n'était visible
// qu'en sortie de simulateur — et seulement les lignes allouées : le livret et le private
// equity n'apparaissaient nulle part en tant qu'actifs. Chaque entrée pointe vers la ligne
// du radar qui la note (radar: id → score du jour affiché), ou null = hors radar
// (private equity : illiquide, jamais alloué). Le livret est un actif à part entière
// (épargne de précaution), pas seulement la destination du monétaire.
var PATRIMOINE_ACTIFS = [
  { nom: "Actions — MSCI World",  enceinte: "PEA · DCAM",           radar: "actions",     reel: "ton socle actions (Amundi PEA Monde) — 1 000 €/mois en plan programmé, paliers déployés sur ce support" },
  { nom: "Fonds euro",            enceinte: "Assurance vie",        radar: "obligations", reel: "capital garanti, gains verrouillés chaque année — ton exposition obligataire réelle (l'ETF IEGA reste l'exemple marché, CTO en pause)" },
  { nom: "SCPI",                  enceinte: "Assurance vie",        radar: "immo",        reel: "frais de souscription élevés : pertinent en une fois, pas idéal en DCA mensuel" },
  { nom: "Livret",                enceinte: "Épargne de précaution", radar: "monetaire",  reel: "ta poche de sécurité — jamais compté dans la capacité paliers, jamais déployé en paliers" },
  { nom: "Or",                    enceinte: "Détenu",               radar: "or",          reel: "déjà détenu — renfort possible à la reprise du CTO (SGLD), lecture d'ici là" },
  { nom: "Bitcoin",               enceinte: "Détenu",               radar: "crypto",      reel: "déjà détenu — renfort possible sur plateforme agréée CASP (MiCA) ou à la reprise du CTO (BITC)" },
  { nom: "Private equity",        enceinte: "Hors radar",           radar: null,          reel: "illiquide — souscriptions aux fenêtres seulement, horizon long ; jamais alloué par le simulateur" }
];

// v7.0 : fusion de l'app Patrimoine 💼 — classe les actifs de l'app Patrimoine (données de la
// clé « suivi-patrimoine-v4 » du stockage du téléphone, même origine GitHub Pages que le Radar) vers les
// 7 lignes de la carte 👤. Heuristique par mots-clés sur nom + catégorie + type d'enveloppe ;
// L'ORDRE DES RÈGLES COMPTE : private equity AVANT actions (« Private Equity Europe » contient
// « equity »), fonds euro avant actions, SCPI avant immo… Valeur retenue = valeur actuelle
// (quantité × prix actuel). Actif non classé → ignoré (la ligne garde la valeur ✏️ manuelle,
// qui reste TOUJOURS prioritaire ligne par ligne). Fonction pure, testée sous Node.
// v7.4 : repli sur la CATÉGORIE quand aucun mot-clé nom+catégorie n'a matché — demande de Jade
// (« s'aider de la catégorie »). La catégorie est une donnée STRUCTURÉE du module 💼 (liste fermée
// de 13 valeurs via le select, et l'import CSV Finary y ramène tout via ASSET_CAT_ALIASES :
// « assurance vie »/« fonds euro » → Fonds, « obligation » → Obligations, « livret » → Liquidités),
// donc plus fiable que le nom. Mapping conscient de l'univers réel : Obligations/Fonds → Fonds euro
// (l'exposition obligataire réelle = fonds euro AV ; l'ETF IEGA/CTO est en pause), Immobilier → SCPI
// (l'immo de Jade = SCPI AV). Crowdfunding/Art/Défiscalisation/Autre restent non classés — jamais
// devinés (le crowdfunding n'est pas forcément de l'immo, la défiscalisation pas forcément du PE) :
// ils sont AFFICHÉS par leur nom dans la carte 👤 (indicateur v7.3). Les mots-clés ci-dessus gardent
// la priorité (un nom explicite est plus spécifique que la catégorie).
var PATRIMOINE_CAT_LINES = {
  "actions": "Actions — MSCI World",
  "etf": "Actions — MSCI World",
  "obligations": "Fonds euro",
  "fonds": "Fonds euro",
  "crypto": "Bitcoin",
  "immobilier": "SCPI",
  "liquidités": "Livret",
  "métal": "Or",
  "scpi": "SCPI"
};
function patLineOf(a, isLivretEnv) {
  var s = (String(a.name || "") + " · " + String(a.category || "")).toLowerCase();
  if (/private equity|capital investissement|fcpr|fcpi|fpci/.test(s)) return "Private equity";
  if (/fonds ?€|fonds ?euro/.test(s)) return "Fonds euro";
  if (/scpi/.test(s)) return "SCPI";
  if (/\bor\b|gold|xau|métal/.test(s)) return "Or";
  if (/bitcoin|btc|crypto|ethereum|solana|ripple|xrp/.test(s)) return "Bitcoin";
  if (isLivretEnv) return "Livret";
  if (/liquidit|monétaire|cash/.test(s)) return "Livret";       // cash = poche de précaution
  if (/action|etf|equity|msci|world|monde|sp ?500|nasdaq|stoxx|cac ?40/.test(s)) return "Actions — MSCI World";
  var catLine = PATRIMOINE_CAT_LINES[String(a.category || "").toLowerCase().trim()];
  if (catLine) return catLine;   // v7.4 : repli catégorie (liste fermée du module 💼)
  return null;   // non classé → jamais inventé (v7.3 : affiché par son nom dans la carte 👤)
}
function patReelsOf(patData) {
  var out = {};
  if (!patData || typeof patData !== "object" || !Array.isArray(patData.envelopes)) return out;
  patData.envelopes.forEach(function (env) {
    if (!env || !Array.isArray(env.assets)) return;
    var isLivretEnv = /livret/i.test(String(env.type || "") + " " + String(env.name || ""));
    env.assets.forEach(function (a) {
      if (!a) return;
      var val = (Number(a.quantity) || 0) * (Number(a.currentPrice) || 0);
      if (!(val > 0)) return;
      var line = patLineOf(a, isLivretEnv);
      if (line) out[line] = Math.round((out[line] || 0) + val);
    });
  });
  return out;
}

// v7.3 : transparence — retourne les actifs de 💼 que patLineOf IGNORE (null), avec noms + total,
// pour que l'omission soit VISIBLE dans la carte 👤 (fin du « tout mon patrimoine n'est pas pris
// en compte » invisible : l'utilisateur voit exactement quels actifs demandent un mot-clé).
// Jamais de valeur inventée : quantité × prix > 0 seulement, noms dédupliqués, gardes hostiles → vide.
function patNonClassesOf(patData) {
  var out = { noms: [], total: 0, count: 0 };
  if (!patData || typeof patData !== "object" || !Array.isArray(patData.envelopes)) return out;
  patData.envelopes.forEach(function (env) {
    if (!env || !Array.isArray(env.assets)) return;
    var isLivretEnv = /livret/i.test(String(env.type || "") + " " + String(env.name || ""));
    env.assets.forEach(function (a) {
      if (!a) return;
      var val = (Number(a.quantity) || 0) * (Number(a.currentPrice) || 0);
      if (!(val > 0)) return;
      if (patLineOf(a, isLivretEnv) === null) {
        out.count++;
        out.total += val;
        var nom = String(a.name || "sans nom").trim() || "sans nom";
        if (out.noms.indexOf(nom) === -1) out.noms.push(nom);
      }
    });
  });
  return out;
}

function stanceOf(score, posture) {
  var c = isPosture(posture) ? CUTS[posture] : CUTS["Neutre"];   // inconnu/absent → base v5.6 (v5.10 : lit CUTS, plus de recalcul de rang)
  if (score >= c.sur) return { cls: "good", label: "Sur-pondérer", verb: "INVESTIR" };
  if (score >= c.ren) return { cls: "good", label: "Renforcer", verb: "INVESTIR" };
  if (score >= c.con) return { cls: "mid", label: "Conserver", verb: "CONSERVER" };
  if (score >= c.npr) return { cls: "mid", label: "Ne pas renforcer", verb: "ATTENDRE" };
  return { cls: "bad", label: "Sous-pondérer", verb: "SOUS-PONDÉRER" };
}

// v5.7/v5.8 : lecture descriptive du contexte macro (croissance PMI, inflation, direction BCE,
// stress de marché). ATTENTION : PMI/BCE/VIX sont PARTAGÉS avec le timing — ce n'est pas un
// signal indépendant, d'où un vocabulaire séparé (risque macro : Calme/Modéré/Tendu/Stress)
// pour ne pas prêter à confusion avec la posture de timing (Offensive…Défensive).
// Heuristique transparente (base 50, déplacements motivés un par un), non validée historiquement.
function regimePostureOf(d) {
  var pmi = num(d.pmiZE), inf = num(d.inflZE), vx = (num(d.vix5) !== null) ? num(d.vix5) : num(d.vix);
  var sc = 50, drv = [];
  if (pmi !== null) {
    if (pmi >= 53) { sc += 8; drv.push("PMI " + r1(pmi) + " (expansion franche)"); }
    else if (pmi >= 50) { sc += 4; drv.push("PMI " + r1(pmi) + " (croissance modérée)"); }
    else if (pmi >= 47) { sc -= 6; drv.push("PMI " + r1(pmi) + " (ralentissement)"); }
    else { sc -= 12; drv.push("PMI " + r1(pmi) + " (contraction)"); }
  }
  if (inf !== null) {
    if (inf >= 3) { sc -= 4; drv.push("inflation " + r1(inf) + " % (élevée)"); }
    else if (inf < 2) { sc += 4; drv.push("inflation " + r1(inf) + " % (sous contrôle)"); }
    else drv.push("inflation " + r1(inf) + " % (au-dessus de la cible)");
  }
  if (d.bceDir === "hausse") { sc -= 6; drv.push("BCE en relèvement"); }
  else if (d.bceDir === "baisse") { sc += 6; drv.push("BCE en assouplissement"); }
  else if (d.bceDir === "stable") { drv.push("BCE en pause"); }
  if (vx !== null) {
    if (vx >= 25) { sc -= 8; drv.push("VIX lissé " + r1(vx) + " (stress)"); }
    else if (vx < 18) { sc += 4; drv.push("VIX lissé " + r1(vx) + " (calme)"); }
  }
  sc = clampScore(sc);
  var posture = (sc >= 65) ? "Offensive" : (sc >= 55) ? "Constructive" : (sc >= 45) ? "Neutre" : (sc >= 35) ? "Prudente" : "Défensive";
  var risque = (sc >= 55) ? "Calme" : (sc >= 45) ? "Modéré" : (sc >= 35) ? "Tendu" : "Stress";   // v5.8 : vocabulaire macro séparé du timing
  return { score: sc, posture: posture, risque: risque, drivers: drv.join(" · ") };
}

// v5.10 (B2, revue externe) : UNE SEULE source pour « une fois / hybride / DCA ». Avant, la
// synthèse du conseil (adviceOf) promettait « les apports peuvent aller au marché sans
// attendre » (texte Offensive inconditionnel) alors que le verdict du simulateur, calculé
// séparément dans allocOf, disait « hybride » ou « DCA » le même jour — contradiction réelle
// signalée par la revue. Les deux lisent maintenant cette fonction : impossible de se
// contredire. Traçabilité (v5.9, inchangée) : +8 si drawdown ≤ −10 % (marché déjà corrigé) ;
// −6 à moins de 3 % du sommet 52 sem. (risque d'acheter le pic) ; −5 si CAPE ≥ 30
// (valorisations tendues) ; « une fois » ≥ 60, « hybride » 45-59, « DCA » < 45 — heuristique
// motivée point par point, NON validée historiquement (cf. note de méthode).
function entryPrefOf(d, der, timingScore) {
  var cape = num(d.cape), ddM = (der && num(der.ddMsci) !== null) ? der.ddMsci : null;
  var pref = (num(timingScore) !== null) ? num(timingScore) : null;
  if (pref === null) pref = 50;   // v5.10 (B3) : sans donnée chiffrable, base Neutre — le résultat est TRACÉ manquant par l'appelant, jamais glissé en silence
  if (ddM !== null && ddM <= -10) pref += 8;     // marché déjà corrigé : moins de risque d'entrée
  if (ddM !== null && ddM > -3) pref -= 6;       // au contact du sommet : risque d'acheter le pic
  if (cape !== null && cape >= 30) pref -= 5;    // valorisations tendues : prudence sur la mise en une fois
  pref = clampScore(pref);
  var recommande = (pref >= 60) ? "une fois" : (pref >= 45) ? "hybride" : "dca";
  var labels = {
    "une fois": "Les signaux d'opportunité suffisent, inutile d'attendre un point d'entrée meilleur.",
    "hybride": "Moitié immédiate, moitié étalée — le compromis entre regret et rendement.",
    "dca": "Étaler l'apport : le contexte ne se prête pas à tout miser aujourd'hui."
  };
  var phrases = {
    "une fois": "un apport du jour peut aller au marché sans attendre",
    "hybride": "un apport du jour se lisse — moitié immédiate, moitié étalée",
    "dca": "un apport du jour s'étale plutôt qu'il ne se place d'un coup"
  };
  return { pref: pref, recommande: recommande, label: labels[recommande], phrase: phrases[recommande] };
}

function adviceOf(d, radar, override) {
  var der = radar.der;
  var byId = {};
  radar.list.forEach(function (a) { byId[a.id] = a; });
  var res = { posture: "", postureScore: 0, timingScore: null, detail: "", synthese: "", assets: [], contexte: [], desinv: [] };
  var act = byId.actions || null;
  // v5.6 : la posture suit le TIMING (drawdown, VIX, BCE, PMI) qui bouge ; la valorisation
  // (CAPE) est lente et structurelle → affichée en contexte, pas en signal du jour.
  // v5.10 (B3) : plus de repli muet sur 50 — si le timing ET le score des actions sont
  // absents, la base Neutre est prise mais TRACÉE (res.manquantes) : le conseil dit
  // « données manquantes » au lieu d'inventer un score.
  var ap = (act && num(act.timingScore) !== null) ? act.timingScore : (act ? num(act.score) : null);
  res.manquantes = (ap === null);
  if (ap === null) ap = 50;
  res.timingScore = ap;
  res.postureScore = ap;
  if (ap >= 65) res.posture = "Offensive";
  else if (ap >= 55) res.posture = "Constructive";
  else if (ap >= 45) res.posture = "Neutre";
  else if (ap >= 35) res.posture = "Prudente";
  else res.posture = "Défensive";
  // v5.7 : forçage manuel — une posture choisie prime sur l'auto (tracée), stances et simulateur alignés.
  res.autoPosture = res.posture;
  res.autoPostureScore = ap;
  res.override = (typeof override === "string" && POSTURES.indexOf(override) !== -1) ? override : null;
  if (res.override) res.posture = res.override;
  var top = radar.list[0];
  if (res.manquantes)
    res.detail = "Données manquantes : ni le timing ni le score des actions ne sont chiffrables aujourd'hui — conseil affiché sur la base Neutre (50), mets à jour le relevé. Règles de sécurité (jamais vendre sur la baisse) et stratégie PEA restent maîtresses.";
  else if (res.override)
    res.detail = "Posture choisie : " + res.override + " — elle déplace les SEUILS des stances et du simulateur, jamais les scores ; en auto, ce sont les seuils de base qui s'appliquent. L'auto (timing actions " + ap + "/100) aurait dit " + res.autoPosture + ", l'auto reste affichée pour comparaison. Règles de sécurité (jamais vendre sur la baisse) et stratégie PEA restent maîtresses.";
  else
    res.detail = "Pilotée par le timing actions (" + ap + "/100 — drawdown, VIX, direction BCE, PMI). Actif le plus favorable du jour : " + top.name + " (" + top.score + "/100).";
  var syn = {
    "Offensive": "Le timing domine à l'achat : la trajectoire d'investissement reste la bonne.",
    "Constructive": "Contexte globalement favorable : investir reste la bonne trajectoire.",
    "Neutre": "Aucun signal de timing fort dans un sens ou l'autre : la régularité du socle prime.",
    "Prudente": "Le timing dégradé appelle la prudence : privilégier monétaire et actifs défensifs.",
    "Défensive": "Préservation du capital d'abord : monétaire, or en couverture, aucune précipitation."
  };
  // v5.10 (B2) : la phrase d'entrée d'apport vient de la MÊME source que le verdict du
  // simulateur (entryPrefOf) — conseil et simulateur ne peuvent plus se contredire le même
  // jour. Les textes de posture ci-dessus ne promettent plus rien sur l'entrée d'un apport.
  var ep = entryPrefOf(d, der, res.manquantes ? null : ap);
  res.synthese = syn[res.posture] + " Entrée : " + ep.phrase + " (" + ep.pref + "/100).";
  // v5.7/v5.8 : risque macro descriptif (vocabulaire séparé du timing : Calme/Modéré/Tendu/Stress)
  var rg = regimePostureOf(d);
  res.regime = { risque: rg.risque, score: rg.score, drivers: rg.drivers };   // v5.9 : plus de « posture » régime — jamais affichée, vocabulaire abandonné
  radar.list.forEach(function (a) {
    // v5.8 : les seuils ne sont déplacés QUE par le FORÇAGE manuel (en auto, seuils de base v5.6) ;
    // le monétaire (préservation) garde toujours ses seuils de base ; les actions sont pilotées
    // par leur TIMING — le score global, verrouillé par le CAPE structurel, interdisait tout achat.
    var st;
    if (a.id === "monetaire") st = stanceOf(a.score);
    else if (a.id === "actions") st = stanceOf(ap, res.override);
    else st = stanceOf(a.score, res.override);
    // v5.9 : « Sous-pondérer » sur les actions se lirait comme un conseil de VENTE, en
    // contradiction avec la règle maison (le socle PEA ne se vend jamais sur la baisse) —
    // vocabulaire d'apports à la place.
    if (a.id === "actions" && st.verb === "SOUS-PONDÉRER") st = { cls: "mid", label: "Apports minimum", verb: "RALENTIR" };
    var why = a.parts.slice().sort(function (x, y) { return Math.abs(y.pts) - Math.abs(x.pts); }).slice(0, 2).map(function (p) { return p.label.split(" (")[0]; });
    if (a.id === "actions") why = ["timing " + ap + "/100 — drawdown · VIX · BCE · PMI"];   // v5.9 : la stance actions est pilotée par le timing — la justification aussi (le CAPE reste en « contexte »)
    if (a.partial) why = ["score partiel : 52 sem. manquantes"];
    res.assets.push({ id: a.id, icon: a.icon, name: a.name, score: a.score, stance: st.label, cls: st.cls, verb: st.verb, why: why.join(" · ") });
  });
  // ---- contexte de valorisation (axes LENTS : information structurelle, pas des signaux du jour) ----
  var cape = num(d.cape), ddM = der.ddMsci, ddO = der.ddOr, tr = der.tauxReelZE, marge = der.imoMarge;
  if (cape !== null && cape >= 30)
    res.contexte.push("Valorisation lente : CAPE " + r1(cape) + " — les actions vivent au-dessus de leurs valorisations historiques, rendements long terme attendus faibles. C'est un contexte structurel, pas un signal du jour : il ne déclenche rien à lui seul.");
  if (d.bceDir === "hausse")
    res.contexte.push("BCE en relèvement : tant que le cycle n'est pas retourné, la poche obligations se limite aux maturités courtes ou au taux variable.");
  if (marge !== null && marge < 0)
    res.contexte.push("Immobilier : rendement locatif (" + r1(num(d.imoRendement)) + " %) sous le taux sans risque OAT 10 ans (" + r1(num(d.oat10)) + " %) — défavorable aux nouvelles souscriptions SCPI.");
  // ---- signaux d'arbitrage / désinvestissement (uniquement DÉCLENCHÉS par le prix, jamais permanents) ----
  if (ddM !== null && ddM <= -5)
    res.desinv.push("Actions en drawdown (" + r1(ddM) + " %) — règle maison absolue : on ne vend JAMAIS sur la baisse ; les paliers tactiques achètent cette faiblesse au contraire.");
  if (byId.or && ddO !== null && ddO > -3 && tr !== null && tr > 0 && byId.or.score < 55)
    res.desinv.push("Or : à " + r1(-ddO) + " % du sommet 52 sem. avec des taux réels positifs (" + r1(tr) + " %) — prise de profit partielle possible sur l'ETF ou le physique si besoin de liquidités.");
  // v5.8 : avertissement de cohérence — forcer une posture en plein drawdown ne suspend jamais
  // la règle maison (les paliers tactiques ACHÈTENT cette faiblesse).
  res.warns = [];
  if (res.override && ddM !== null && ddM <= -5)
    res.warns.push("Posture forcée en plein drawdown (" + r1(ddM) + " %) : la règle maison des paliers reste maîtresse — elle achète cette faiblesse ; le forçage déplace des seuils d'entrée, il ne remplace jamais la stratégie PEA.");
  else if (ddM !== null && ddM <= -5 && ap < (res.override ? ALLOC_EXCL[res.override] : 45))
    res.warns.push("Le simulateur exclura les actions de tout apport (timing " + ap + " < seuil " + (res.override ? ALLOC_EXCL[res.override] : 45) + ") alors que le marché est en drawdown (" + r1(ddM) + " %) : la règle maison des paliers ACHÈTE cette faiblesse — le simulateur ne remplace jamais la stratégie PEA.");
  return res;
}

// Simulateur d'apport : répartition d'un montant exceptionnel (hors socle mensuel).
var ALLOC_IDS = ["actions", "obligations", "or", "monetaire", "immo", "crypto"];
var ALLOC_BASE = { actions: 40, obligations: 15, or: 12, monetaire: 13, immo: 15, crypto: 5 };   // pondération de référence (somme 100)

function allocOf(montant, mode, months, d, radar, posture) {
  var m = num(montant);
  if (m === null || m < 1 || m > 10000000) return null;   // v5.9 : borne basse alignée sur le message d'erreur (« entre 1 et 10 000 000 »)
  if (mode !== "une fois" && mode !== "dca") return null;
  var n = null;
  if (mode === "dca") {
    n = Number(months);
    if (n !== Math.floor(n) || n < 2 || n > 24) return null;   // v5.9 : ENTIER strict — « 2.9 » n'est plus silencieusement tronqué en 2 (parseInt), NaN/1/25 rejetés
  }
  var byId = {};
  radar.list.forEach(function (a) { byId[a.id] = a; });
  // v5.7/v5.8 : le seuil d'exclusion suit UNIQUEMENT la posture FORCÉE — en auto, seuil de base
  // 45 (comportement v5.6 strict) : la posture auto ne décale plus rien. En Défensive forcée on
  // n'achète que ce qui est solide (≥ 55), en Offensive forcée le seuil descend à 35. Le monétaire
  // reste TOUJOURS éligible : c'est l'actif de préservation, l'exclure n'a pas de sens.
  var seuil = isPosture(posture) ? CUTS[posture].excl : 45;   // v5.9 : liste fermée — « constructor » n'ouvre plus les seuils ; v5.10 (B1) : lu dans CUTS, la même table que stanceOf
  var cape = num(d.cape);
  var raw = {}, total = 0, i, k, manquantes = [];
  for (i = 0; i < ALLOC_IDS.length; i++) {
    k = ALLOC_IDS[i];
    var sc = byId[k] ? num(byId[k].score) : null;
    if (sc === null) { raw[k] = 0; manquantes.push(k); continue; }   // v5.10 (B3) : actif non chiffrable = exclu et TRACÉ « données manquantes » — plus de score inventé (repli 50 muet)
    if (k === "actions") {
      // v5.8 : les actions sont pilotées par leur TIMING — le score global, verrouillé par le
      // CAPE structurel (−24 en données du jour), les excluait à jamais, même en Offensive.
      // Éligibilité ET tilt sur le timing ; CAPE ≥ 30 → tilt plafonné à ×1,0 (valorisations
      // tendues : jamais de bonus d'achat) — la valorisation reste un garde-fou, plus un verrou.
      var actA = byId.actions;
      var ts = (actA && num(actA.timingScore) !== null) ? actA.timingScore : sc;
      var multA = Math.max(0.4, Math.min(1.6, ts / 50));
      if (cape !== null && cape >= 30) multA = Math.min(multA, 1.0);
      raw[k] = (ts >= seuil) ? ALLOC_BASE[k] * multA : 0;
    } else {
      raw[k] = (k === "monetaire" || sc >= seuil) ? ALLOC_BASE[k] * Math.max(0.4, Math.min(1.6, sc / 50)) : 0;
    }
    total += raw[k];
  }
  // v5.10 (B3) : le monétaire était « toujours éligible » par construction (scores clampés par
  // radarAll) — depuis qu'un score manquant est traité honnêtement (exclu, tracé), total peut
  // être nul. Plus de répartition inventée ni de division par zéro : lot signalé manquant,
  // alerte explicite, verdict neutralisé. La propriété (somme = montant au €) est testée au harnais.
  if (total <= 0) {
    var partsVides = [], pi, pk, pa;
    for (pi = 0; pi < ALLOC_IDS.length; pi++) {
      pk = ALLOC_IDS[pi]; pa = byId[pk];
      partsVides.push({ id: pk, icon: pa ? pa.icon : "•", name: pa ? pa.name : pk, pct: 0, euros: 0, exclu: true, manquant: true, ou: (PATRIMOINE[pk] ? PATRIMOINE[pk].ou : null) });   // v5.11
    }
    return {
      montant: m, mode: mode, months: n, mensualite: n ? r2(m / n) : null,
      parts: partsVides, pref: null, recommande: null, recommandeLabel: null,
      posture: isPosture(posture) ? posture : null, seuil: seuil,
      alerte: "Données insuffisantes : aucun actif n'est chiffrable aujourd'hui (" + manquantes.join(", ") + ") — mets à jour le relevé avant de simuler un apport.",
      manquantes: manquantes,
      note: "Aucune répartition calculée : le simulateur n'invente pas de score."
    };
  }
  var shares = {};
  for (i = 0; i < ALLOC_IDS.length; i++) { k = ALLOC_IDS[i]; shares[k] = raw[k] / total; }
  // v5.8 : plancher monétaire en Prudente (35 %) et Défensive (50 %) forcées — l'exclusion
  // renormalisait les actifs restants (or jusqu'à 57 % en Défensive) : la préservation ne se
  // dilue pas. Les actifs risqués restants sont renormalisés sur (100 − plancher).
  var floor = (isPosture(posture) && ALLOC_MON_FLOOR[posture] !== undefined) ? ALLOC_MON_FLOOR[posture] / 100 : 0;   // v5.9 : liste fermée
  if (floor > 0 && shares.monetaire < floor) {
    var restRaw = 0;
    for (i = 0; i < ALLOC_IDS.length; i++) { k = ALLOC_IDS[i]; if (k !== "monetaire") restRaw += raw[k]; }
    if (restRaw > 0) {
      for (i = 0; i < ALLOC_IDS.length; i++) {
        k = ALLOC_IDS[i];
        shares[k] = (k === "monetaire") ? floor : raw[k] / restRaw * (1 - floor);
      }
    }
  }
  var parts = [], sum = 0, firstIdx = -1;
  for (i = 0; i < ALLOC_IDS.length; i++) {
    k = ALLOC_IDS[i];
    var a = byId[k];
    var excl = !(shares[k] > 0);
    if (!excl && firstIdx === -1) firstIdx = i;
    var eur = Math.round(m * shares[k]);
    sum += eur;
    parts.push({ id: k, icon: a ? a.icon : "•", name: a ? a.name : k, pct: r1(shares[k] * 100), euros: eur, exclu: excl, manquant: (manquantes.indexOf(k) !== -1), ou: (PATRIMOINE[k] ? PATRIMOINE[k].ou : null) });   // v5.11 : destination réelle de l'argent chez Jade
  }
  if (firstIdx !== -1) parts[firstIdx].euros += m - sum;   // reste d'arrondi au premier actif inclus (déterministe)
  // verdict « une fois » vs « DCA » : piloté par le TIMING actions (le CAPE, lent, pèse à part).
  // v5.9 — traçabilité des seuils (heuristiques motivées point par point, NON validées
  // historiquement — cf. note de méthode) : +8 si drawdown ≤ −10 % (marché déjà corrigé, prix
  // bas absorbés) ; −6 à moins de 3 % du sommet 52 sem. (risque d'acheter le pic maximal) ;
  // −5 si CAPE ≥ 30 (valorisations tendues) ; « une fois » à ≥ 60, « hybride » sur 45-59
  // (l'indécision honnête entre regret et rendement — repère Vanguard ~2/3).
  var ddM = radar.der.ddMsci;
  // v5.10 (B2) : le verdict passe par entryPrefOf — la MÊME fonction que la synthèse du conseil
  // (adviceOf). Fin de la contradiction « sans attendre » (conseil) vs « hybride » (simulateur)
  // le même jour : une seule source, deux affichages. Traçabilité des seuils : cf. entryPrefOf
  // (v5.9, conservée telle quelle : +8 / −6 / −5 ; « une fois » ≥ 60, « hybride » 45-59, « DCA » < 45).
  var actTs = (actA && num(actA.timingScore) !== null) ? actA.timingScore : (actA ? actA.score : null);
  var ver = entryPrefOf(d, radar.der, actTs);
  var pref = ver.pref;
  var recommande = ver.recommande;
  // v5.9 : alerte fondée sur le RÉSULTAT (actions réellement exclues de ce lot), plus sur la
  // posture choisie — la contradiction avec la règle maison existe aussi en auto ou en Prudente
  // forcée, dès que le timing passe sous le seuil pendant un drawdown.
  var actExclues = false;
  for (i = 0; i < parts.length; i++) if (parts[i].id === "actions" && parts[i].exclu) actExclues = true;
  var alerte = (actExclues && ddM !== null && ddM <= -5)
    ? "Actions exclues de ce lot alors que le marché est en drawdown (" + r1(ddM) + " %) : ta règle maison ACHÈTE cette faiblesse aux paliers (−5/−10/−15/−20 %) — le simulateur ne remplace jamais la stratégie PEA."
    : null;
  return {
    montant: m, mode: mode, months: n,
    mensualite: n ? r2(m / n) : null,
    parts: parts, pref: pref, recommande: recommande, recommandeLabel: ver.label,
    manquantes: (manquantes.length > 0) ? manquantes : null,
    posture: isPosture(posture) ? posture : null,
    seuil: seuil,
    alerte: alerte,
    note: "Méthode : pondération de référence (actions 40 % · immo 15 % · obligations 15 % · monétaire 13 % · or 12 % · crypto 5 %) pondérée par le score du jour (× score/50, borné ×0,4 à ×1,6) — pour les actions, le TIMING du jour pilote éligibilité et tilt, avec tilt plafonné à ×1,0 si CAPE ≥ 30 ; renormalisée à 100 %. Les actifs sous le seuil de la posture CHOISIE sont exclus (en auto, seuil de base 45 quelle que soit la posture automatique ; 35 en Offensive forcée, 55 en Défensive forcée). L'éligibilité au seuil est BINAIRE : un score juste sous le seuil reçoit 0 %, juste au-dessus la pondération pleine — une falaise, pas une rampe ; choix assumé pour garder « auto = seuils v5.6 stricts », documenté ici plutôt que lissé (rampe écartée en revue v5.10). Le monétaire reste toujours éligible (actif de préservation) avec un plancher de 35 % en Prudente et 50 % en Défensive forcées. Un actif sans score chiffrable est exclu et affiché « données manquantes », jamais noté 50 en silence. En DCA, la répartition est recalculée à chaque échéance sur les données du jour. Repère : sur les actions US 1926-2015, l'étude Vanguard « Cost Averaging: Invest Now or Temporarily Hold Your Cash » trouve que l'investissement en une fois bat le DCA ~2 fois sur 3 — un résultat propre à cette étude, qui ne valide pas ce simulateur multi-actifs. Heuristique transparente, pas un conseil financier : l'allocation dépend aussi de ton horizon, de ton portefeuille existant et de ta tolérance au risque (non demandés ici). Le verdict « une fois / hybride / DCA » (seuils 60/45, ajustements +8 / −6 / −5) est une heuristique motivée point par point, non validée historiquement."
  };
}

function parseGecko(json) {
  try {
    var prices = json && json.prices;
    if (!prices || !prices.length) return null;
    var high = -Infinity, low = Infinity, cur = prices[prices.length - 1][1];
    for (var i = 0; i < prices.length; i++) {
      var v = prices[i][1];
      if (typeof v !== "number" || !isFinite(v)) return null;
      if (v > high) high = v;
      if (v < low) low = v;
    }
    if (typeof cur !== "number" || !isFinite(cur)) return null;
    return { cur: r2(cur), high: r2(high), low: r2(low) };
  } catch (e) { return null; }
}

function staleDays(dateStr, nowMs) {
  var t = Date.parse(dateStr + "T12:00:00Z");
  if (isNaN(t)) return null;
  return Math.floor((nowMs - t) / 86400000);
}

// v5.9 : validité CALENDAIRE stricte d'une date YYYY-MM-DD — le regex seul acceptait 2026-02-30
// ou 2026-99-99. Utilisée par la sanitisation d'import du forçage daté ; l'UI a son équivalent
// en jours locaux (daysSinceLocal) pour l'expiration.
function isRealDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

function normalizeData(d) {
  // Un champ PRÉSENT mais vidé (null / "") reste vide → « donnée manquante » (jamais la valeur
  // par défaut du 17/10, sinon vix5 reviendrait à 16,76 pour toujours). Seule l'ABSENCE
  // totale du champ retombe sur DEFAULT_DATA.
  var out = {};
  FIELDS.forEach(function (f) {
    if (!f.k) return;
    var has = Object.prototype.hasOwnProperty.call(d, f.k);
    if (f.t === "num") {
      out[f.k] = num(d[f.k]) !== null ? num(d[f.k]) : (has ? null : num(DEFAULT_DATA[f.k]));
    } else if (f.t === "sel") {
      out[f.k] = ["hausse", "stable", "baisse"].indexOf(d[f.k]) >= 0 ? d[f.k] : DEFAULT_DATA[f.k];
    } else {
      out[f.k] = has ? (typeof d[f.k] === "string" ? d[f.k] : "") : DEFAULT_DATA[f.k];
    }
  });
  out.paliersDone = { p5: false, p10: false, p15: false, p20: false };
  if (d.paliersDone) PALIERS.forEach(function (p) { out.paliersDone["p" + p] = !!d.paliersDone["p" + p]; });
  // v5.6 : sources datées véhiculées par data.json/data-daily.json (affichées dans l'onglet
  // Données à la place de SOURCES codées en dur). Sanitisation stricte : paires de chaînes.
  out.sources = null;
  if (Array.isArray(d.sources)) {
    var srcs = d.sources.map(function (s) {
      return (Array.isArray(s) && typeof s[0] === "string" && s[0] && typeof s[1] === "string" && s[1]) ? [s[0], s[1]] : null;
    }).filter(Boolean).slice(0, 20);
    if (srcs.length) out.sources = srcs;
  }
  return out;
}

function snapshotOf(d, radar) {
  return {
    date: d.dateData,
    top: radar.list[0].name,
    topScore: radar.list[0].score,
    scores: radar.list.reduce(function (m, a) { m[a.id] = a.score; return m; }, {}),
    ddMsci: radar.der.ddMsci
  };
}

var SOURCES = [
  ["MSCI World (IWDA) : 130,55 € (clôture du 16/10/2026, IWDA.AS Euronext Amsterdam) ; plus haut 52 sem. 132,26 € (12/10/2026) ; plus bas 107,51 €", "Yahoo Finance (IWDA.AS) — même source pour le cours et les références 52 sem."],
  ["CAPE Shiller : 40,38 (01/10/2026) — 98,9e percentile historique, seule la bulle 1999-2000 a été plus haute", "GuruFocus, corroboré par thetrading.tools (40,7)"],
  ["VIX : 19,99 (+21,5 %, clôture du 16/10/2026) ; moyenne 5 séances : 16,76", "CBOE via Yahoo Finance (^VIX)"],
  ["Inflation zone euro : 3,8 % en septembre 2026 (confirmé le 16/10, en hausse depuis 3 mois ; énergie +18,8 %)", "Eurostat, communiqués du 02/10 et du 16/10/2026"],
  ["Inflation US : 3,7 % en septembre 2026 (core 2,6 %) ; essence +34,2 % sur un an", "BLS via CNBC / Trading Economics (14/10/2026)"],
  ["BCE : taux de dépôt 2,50 % (+25 pb, décision du 10/09/2026) ; marché attend stable le 29/10 (90 %)", "Communiqué BCE, ECB Watch Tool"],
  ["Bund 10 ans : 3,42 % ; OAT 10 ans : 4,79 % ; spread ≈ 137 pb (16/10/2026)", "Trading Economics / suivi spread OAT-Bund"],
  ["PMI composite zone euro : 53,1 en septembre 2026 (plus haut depuis 3,5 ans)", "S&P Global"],
  ["Or : 3 729,84 €/once (16/10/2026, 4 186,70 $ / taux ECB 1,1225) ; fourchette 52 sem. 3 387–4 592 €", "Yahoo Finance / BCE"],
  ["Bitcoin : 72 598 € (17/10/2026)", "CoinGecko"]
];

// ---------- Sanitisation des imports (anti-injection HTML) ----------
// Les exports/imports JSON contiennent de l'état (historique, épisodes, alertes) qui est
// injecté dans l'UI : un fichier malveillant ne doit jamais pouvoir y glisser du HTML.
// Coercition stricte : chaînes tronquées, nombres ou rien.

function Auto_sanStr(x, maxLen) {
  if (typeof x === "string") return x.slice(0, maxLen || 60);
  if (typeof x === "number" && isFinite(x)) return String(x);
  return "";
}
function Auto_sanNum(x) {
  return (typeof x === "number" && isFinite(x)) ? x : null;
}

function Auto_sanitizeImport(raw) {
  var out = { history: [], episodes: [], refAlert: null };
  if (!raw || typeof raw !== "object") return out;
  if (Array.isArray(raw.history)) {
    out.history = raw.history.slice(0, 200).map(function (h) {
      if (!h || typeof h !== "object") return null;
      var o = {
        date: Auto_sanStr(h.date, 10),
        top: Auto_sanStr(h.top, 60),
        topScore: Auto_sanNum(h.topScore),
        scores: {},
        ddMsci: Auto_sanNum(h.ddMsci)
      };
      if (h.scores && typeof h.scores === "object") {
        Object.keys(h.scores).slice(0, 12).forEach(function (k) {
          o.scores[Auto_sanStr(k, 20)] = Auto_sanNum(h.scores[k]);
        });
      }
      return o;
    }).filter(Boolean);
  }
  if (Array.isArray(raw.episodes)) {
    out.episodes = raw.episodes.slice(0, 50).map(function (e) {
      if (!e || typeof e !== "object") return null;
      return {
        date: Auto_sanStr(e.date, 10),
        oldHigh52: Auto_sanNum(e.oldHigh52),
        newHigh52: Auto_sanNum(e.newHigh52),
        deployed: Auto_sanNum(e.deployed)
      };
    }).filter(Boolean);
  }
  if (raw.refAlert && typeof raw.refAlert === "object") {
    var ra = { date: Auto_sanStr(raw.refAlert.date, 10), from: Auto_sanNum(raw.refAlert.from), to: Auto_sanNum(raw.refAlert.to) };
    out.refAlert = (ra.date && ra.from !== null && ra.to !== null) ? ra : null;
  }
  // v5.7/v5.8 : forçage importé seulement s'il est dans la liste (anti-injection), avec sa date
  // de forçage (YYYY-MM-DD) — le forçage expire après 30 jours (v5.8).
  if (typeof raw.postureOverride === "string" && POSTURES.indexOf(raw.postureOverride) !== -1) {
    out.postureOverride = raw.postureOverride;
    if (typeof raw.postureOverrideDate === "string" && isRealDate(raw.postureOverrideDate))
      out.postureOverrideDate = raw.postureOverrideDate;   // v5.9 : date calendaire RÉELLE (2026-02-30 rejeté), pas seulement le format
  }
  return out;
}

// ---------- v6.0 : 🎯 Ma décision — flux du mois, supplément, lecture du stock ----------
// Répond à « investir au bon moment, sur le bon actif » en consolidant les fonctions déjà
// testées (paliersOf, adviceOf, allocOf, entryPrefOf) : AUCUNE donnée nouvelle, AUCUN seuil
// nouveau — la carte est une lecture décisionnelle, pas un second moteur. Trois blocs :
//   flux       → le socle PEA programmé (1 000 €/mois DCAM + 200 €/mois TTE) : y a-t-il un palier à déployer ce mois-ci ?
//   supplement → un apport exceptionnel : verdict d'entrée (entryPrefOf) + répartition (allocOf)
//   stock      → le patrimoine détenu : écarts de poids vs la référence, LECTURE jamais ordre.
// Règles maîtresses inchangées : on ne vend JAMAIS sur la baisse ; le livret n'entre jamais
// dans la capacité paliers ; le private equity (radar === null) est affiché mais jamais
// arbitrable ; la pondération de référence est un repère de RÉPARTITION D'APPORTS, pas une
// cible à rattraper en vendant. Les montants réels (reels) sont fournis par l'UI depuis le
// téléphone de Jade (stockage local « radar-reels ») : jamais dans l'état exporté, jamais
// dans le dépôt public.

// Sanitisation stricte des montants réels : liste blanche des 7 noms de PATRIMOINE_ACTIFS,
// nombres 0..1e12 uniquement, clés héritées (« constructor », « toString ») rejetées par
// hasOwnProperty (v5.9 : leçon isPosture). Garde anti-skew : un logic.js partiellement
// périmé (cache SW/CDN pendant la bascule) ne doit JAMAIS faire de page blanche.
function sanitizeReels(raw) {
  var out = {};
  if (typeof PATRIMOINE_ACTIFS === "undefined") return out;
  if (!raw || typeof raw !== "object") return out;
  var noms = PATRIMOINE_ACTIFS.map(function (a) { return a.nom; });
  for (var i = 0; i < noms.length; i++) {
    var k = noms[i];
    if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;   // héritées d'Object.prototype → ignorées
    var v = num(raw[k]);
    if (v !== null && v >= 0 && v <= 1e12) out[k] = v;
  }
  return out;
}

function decisionOf(d, radar, opts) {
  var o = (opts && typeof opts === "object") ? opts : {};
  var der = radar.der;
  var res = { flux: null, supplement: null, stock: null };

  // ---- 1 · FLUX DU MOIS (socle PEA programmé, 1 200 €/mois — la seule question : un palier à déployer ?) ----
  var pal = paliersOf(d, der);
  var reserve = num(d.reserve);
  var flux = { etat: null, palier: null, seuil: null, montant: null, dist: null, lines: [], warns: [] };
  if (!pal.length) {
    // v5.6 : références 52 sem. manquantes ou incohérentes → paliers suspendus, socle intact
    flux.etat = "suspendu";
    flux.lines.push("Paliers suspendus (référence 52 sem. manquante ou incohérente) : le socle PEA programmé (1 000 €/mois DCAM + 200 €/mois TTE) continue normalement, aucun déploiement tant que les références ne sont pas réparées.");
  } else {
    var next = null;
    for (var i = 0; i < pal.length; i++) if (pal[i].atteint && !d.paliersDone["p" + pal[i].p]) { next = pal[i]; break; }
    if (next) {
      flux.etat = "deploy";
      flux.palier = next.p;
      flux.seuil = next.seuil;
      flux.montant = (reserve !== null && reserve > 0) ? Math.round(reserve * 0.25) : null;
      flux.lines.push("Palier −" + next.p + " % FRANCHI (cours " + num(d.msci) + " €, seuil " + next.seuil + " €) → déploye 25 % de la réserve" + (flux.montant !== null ? " ≈ " + flux.montant + " €" : "") + " sur DCAM, UNE seule fois cet épisode, puis marque le palier « déployé » dans la carte paliers.");
    } else {
      flux.etat = "normal";
      var nxt = null;
      for (var j = 0; j < pal.length; j++) { if (!pal[j].atteint) { nxt = pal[j]; break; } }
      if (nxt) {
        flux.palier = nxt.p;
        flux.seuil = nxt.seuil;
        if (num(d.msci) !== null && nxt.seuil > 0) {
          flux.dist = r1((1 - nxt.seuil / d.msci) * 100);   // v4.1 : dist = 1 − seuil/cours, positif = baisse restante
          flux.lines.push("Socle normal : 1 000 €/mois DCAM + 200 €/mois TotalEnergies (PEA, exécution le 07), rien à déployer aujourd'hui. Prochain palier −" + nxt.p + " % à " + nxt.seuil + " €, soit encore " + flux.dist + " % de baisse sous le cours actuel (" + num(d.msci) + " €).");
        } else {
          flux.lines.push("Socle normal : le cours n'est pas chiffrable — le prochain relevé recalcule la distance au prochain palier (−" + nxt.p + " % à " + nxt.seuil + " €).");
        }
      } else {
        var pending = pal.filter(function (p) { return p.atteint; });
        flux.lines.push(pending.length
          ? "Tous les paliers franchis sont marqués déployés — plus rien à faire jusqu'au prochain épisode (un nouveau plus haut 52 sem. réinitialise la mécanique)."
          : "Socle normal : 1 000 €/mois DCAM + 200 €/mois TotalEnergies, aucun palier à portée aujourd'hui.");
      }
    }
  }
  if (reserve !== null && reserve > 3000)
    flux.warns.push("Réserve > 3 000 € : règle anti-accumulation — hors palier, la réserve reste au monétaire, pas de déploiement « par ennui » (CAPE actuel : " + (num(d.cape) !== null ? r1(num(d.cape)) : "?") + ").");
  if (der.ddMsci !== null && der.ddMsci <= -5)
    flux.warns.push("Marché en drawdown (" + r1(der.ddMsci) + " %) : on ne vend JAMAIS sur la baisse — la mécanique des paliers achète cette faiblesse au contraire.");
  res.flux = flux;

  // ---- 2 · SUPPLÉMENT (prime, don, virement — en plus du socle) ----
  var sup = { montant: null, alloc: null, verdict: null, topStances: null };
  var m = (o.supplement && num(o.supplement.montant) !== null) ? num(o.supplement.montant) : null;
  if (m !== null && m >= 1) {
    sup.montant = m;
    sup.alloc = allocOf(m, (o.supplement.mode === "dca") ? "dca" : "une fois", num(o.supplement.months), d, radar, isPosture(o.override) ? o.override : null);
  }
  // Verdict d'entrée = la MÊME source que conseil et simulateur (entryPrefOf, v5.10) : les
  // trois affichages ne peuvent pas se contredire le même jour.
  var actA = null;
  radar.list.forEach(function (a) { if (a.id === "actions") actA = a; });
  var ts = (actA && num(actA.timingScore) !== null) ? actA.timingScore : (actA ? num(actA.score) : null);
  sup.verdict = entryPrefOf(d, der, ts);
  if (!sup.alloc) {
    // Pas de montant saisi → les actifs à renforcer/consolider selon le conseil du jour
    var adv = adviceOf(d, radar, isPosture(o.override) ? o.override : null);
    sup.topStances = adv.assets.filter(function (a) { return a.verb === "INVESTIR" || a.verb === "CONSERVER"; }).slice(0, 3);
  }
  res.supplement = sup;

  // ---- 3 · STOCK (patrimoine détenu — LECTURE d'écarts, jamais un ordre d'arbitrage) ----
  var stock = { actifs: [], tot: null, ecarts: [], note: "" };
  if (typeof PATRIMOINE_ACTIFS === "undefined") {   // garde anti-skew (classe v5.12.1)
    stock.note = "Lecture du stock indisponible (logique incomplète) — mets à jour l'app.";
    res.stock = stock;
    return res;
  }
  var reels = sanitizeReels(o.reels);
  var hasReels = false;
  for (var k in reels) if (Object.prototype.hasOwnProperty.call(reels, k)) hasReels = true;
  if (!hasReels) {
    stock.note = "Saisis tes montants réels (bouton ✏️ de la carte 👤 patrimoine) pour voir tes écarts de poids vs la pondération de référence — ils restent sur ton téléphone, jamais exportés, jamais sur GitHub.";
    res.stock = stock;
    return res;
  }
  var byId = {};
  radar.list.forEach(function (a) { byId[a.id] = a; });
  var perRadar = {};   // id radar → € cumulés (Livret compte avec monétaire ; PE exclu du total)
  var tot = 0;
  PATRIMOINE_ACTIFS.forEach(function (act) {
    var v = Object.prototype.hasOwnProperty.call(reels, act.nom) ? reels[act.nom] : null;
    stock.actifs.push({ nom: act.nom, enceinte: act.enceinte, radar: act.radar, montant: v, score: (act.radar !== null && byId[act.radar] && num(byId[act.radar].score) !== null) ? byId[act.radar].score : null });
    if (act.radar !== null && v !== null) {
      perRadar[act.radar] = (perRadar[act.radar] || 0) + v;
      tot += v;
    }
  });
  stock.tot = tot;
  if (tot > 0) {
    var ecarts = [];
    ALLOC_IDS.forEach(function (k2) {
      if (!Object.prototype.hasOwnProperty.call(perRadar, k2)) return;   // actif non déclaré → pas d'écart inventé
      var userPct = r1(perRadar[k2] / tot * 100);
      ecarts.push({ id: k2, name: byId[k2] ? byId[k2].name : k2, userPct: userPct, ref: ALLOC_BASE[k2], ecart: r1(userPct - ALLOC_BASE[k2]) });
    });
    ecarts.sort(function (x, y) { return Math.abs(y.ecart) - Math.abs(x.ecart); });
    stock.ecarts = ecarts;
    stock.note = "Lecture de ton stock vs la pondération de référence du simulateur (actions 40 · immo 15 · obligations 15 · monétaire 13 · or 12 · crypto 5). Fonds euro, SCPI, livret et private equity ne s'arbitrent pas vite (capital garanti, frais de souscription, fenêtres) ; or et Bitcoin se lisent, ne se vendent pas sur un signal ; et on ne vend JAMAIS sur la baisse. La référence est un repère pour répartir tes PROCHAINS apports, pas une cible à rattraper en vendant.";
  } else {
    stock.note = "Aucun montant exploitable saisi (0 € sur les 6 actifs du radar) — les écarts apparaîtront dès qu'un montant réel est enregistré.";
  }
  res.stock = stock;
  return res;
}

// ---------- v7.5 : 🏆 Meilleure opportunité — dropdown des actifs à avoir ----------
// Demande de Jade : « le dropdown des actifs qu'il faut avoir avec un système qui indique la
// meilleure opportunité ». Consolidation PURE du conseil du jour (adviceOf) : AUCUNE donnée
// nouvelle, AUCUN seuil nouveau. Le classement réutilise les stances déjà calculées (verbs
// INVESTIR/CONSERVER/ATTENDRE/RALENTIR/SOUS-PONDÉRER — actions pilotées par le timing,
// seuils uniques CUTS, forçage manuel, vocabulaire RALENTIR) et trie : d'abord ce que le
// conseil dit d'ACHETER (Investir/Sur-pondérer/Renforcer, score pilote décroissant), puis
// Conserver, puis le reste. La « meilleure opportunité » = la 1re ligne achetable ; s'il
// n'y en a aucune, la meilleure LECTURE (Conserver) est désignée sans devenir un signal
// d'achat. Le tri intra-rang suit le score qui a PILOTÉ la stance : le timing pour les
// actions (le score global, verrouillé par le CAPE structurel, les reléguerait à la queue
// même quand le timing dit ATTENDRE à 44). Le livret (préservation) et le private equity
// (illiquide, hors radar) ne sont pas des lignes d'achat : jamais listés. Le verdict
// d'entrée vient d'entryPrefOf — la MÊME source que le conseil 💼, le simulateur 🧮 et la
// carte 🎯 : les quatre affichages ne peuvent pas se contredire le même jour.
function opportuniteOf(d, radar, override) {
  var adv = adviceOf(d, radar, override);   // adviceOf sanitarise l'override (liste POSTURES)
  var VERB_RANK = { "INVESTIR": 3, "CONSERVER": 2, "ATTENDRE": 1, "RALENTIR": 1, "SOUS-PONDÉRER": 0 };
  var byId = {};
  radar.list.forEach(function (a) { byId[a.id] = a; });
  var classe = adv.assets.map(function (a) {
    var pat = (typeof PATRIMOINE !== "undefined" && PATRIMOINE[a.id]) ? PATRIMOINE[a.id] : null;
    var tsAct = (a.id === "actions" && byId.actions) ? byId.actions.timingScore : null;
    return {
      id: a.id, icon: a.icon, name: a.name, score: a.score,
      sortScore: (a.id === "actions" && num(tsAct) !== null) ? num(tsAct) : a.score,   // score PILOTE (timing pour les actions)
      timingScore: tsAct,
      stance: a.stance, verb: a.verb, cls: a.cls, why: a.why,
      rank: (VERB_RANK[a.verb] !== undefined) ? VERB_RANK[a.verb] : 0,
      ou: pat ? pat.ou : null, reel: pat ? pat.reel : null
    };
  });
  classe.sort(function (x, y) { return (y.rank - x.rank) || (y.sortScore - x.sortScore); });
  var achetables = classe.filter(function (a) { return a.verb === "INVESTIR"; });
  var aucun = achetables.length === 0;
  var top = aucun ? null : achetables[0];
  var conserve = aucun ? (classe.filter(function (a) { return a.verb === "CONSERVER"; })[0] || null) : null;
  // verdict d'entrée = la MÊME source que conseil/simulateur/🎯 (entryPrefOf, v5.10)
  var ts = (byId.actions && num(byId.actions.timingScore) !== null) ? byId.actions.timingScore : (byId.actions ? num(byId.actions.score) : null);
  var verdict = entryPrefOf(d, radar.der, ts);
  // garde d'honnêteté : un signal d'arbitrage du conseil (desinv) qui concerne l'actif
  // vedette est retourné avec lui — jamais un bandeau « INVESTIR l'or » qui tairait une
  // prise de profit conseillée le même jour, ni « INVESTIR les actions » qui tairait la
  // règle « on ne vend jamais sur la baisse » en plein drawdown.
  var motTop = top ? String(top.name).split(" ")[0] : "";
  var desinvTop = top ? adv.desinv.filter(function (x) { return String(x).indexOf(motTop) === 0; }) : [];
  var note = aucun
    ? "Aucun actif ne reçoit de signal d'achat net aujourd'hui (aucune stance Investir/Renforcer) — la ligne affichée est la meilleure LECTURE (Conserver), pas un conseil d'achat. La régularité du socle et les règles de sécurité (jamais vendre sur la baisse) restent maîtresses."
    : "Classement du jour par le conseil : les actifs à ACHETER (Investir/Sur-pondérer/Renforcer) d'abord, triés par score pilote ; puis ceux à Conserver ; puis le reste. Le forçage de posture déplace les seuils des stances — ce classement suit le même jour. Lecture d'aide à la décision, pas un ordre : la stratégie PEA (paliers, jamais vendre sur baisse) reste maîtresse.";
  return { top: top, conserve: conserve, aucun: aucun, classe: classe, verdict: verdict,
           manquantes: adv.manquantes, desinvTop: desinvTop, note: note,
           posture: adv.posture, override: adv.override || null };
}

// ---------- v7.6 : 📉 Drawdown par actif — la position vs sommet 52 sem. pour TOUT l'univers ----------
// Demande de Jade : « le drawdown avec le World, avec les autres actifs » — la carte paliers
// affiche le drawdown MSCI World depuis la v1 ; la même lecture est étendue aux autres
// lignes du radar. Consolidation PURE de computeDerived (ddMsci/ddOr/ddBtc existent déjà
// pour le scoring) : AUCUNE donnée nouvelle, AUCUN seuil nouveau. Trois lignes n'ont PAS de
// drawdown de cours — jamais de valeur inventée : obligations et immo se lisent par le
// rendement (Bund, locatif vs OAT — pas de référence de cours 52 sem. relevée), le monétaire
// est stable par nature. Un dd chiffrable manquant (crypto sans référence) est TRACé
// « données manquantes » — le bouton « Or & BTC en direct » de l'onglet Données la remplit.
function ddAssetOf(d, radar) {
  var der = (radar && radar.der) || computeDerived(d);
  var list = (radar && Array.isArray(radar.list)) ? radar.list : [];
  var out = [];
  list.forEach(function (a) {
    var e = { id: a.id, icon: a.icon, name: a.name, dd: null, ref: null, note: null };
    if (a.id === "actions") {
      e.dd = der.ddMsci;
      e.ref = (num(d.msci) !== null && num(d.msciHigh52) !== null) ? "cours " + d.msci + " € vs sommet 52 sem. " + d.msciHigh52 + " € (IWDA.AS) — c'est lui qui pilote les paliers" : null;
      if (e.dd === null) e.note = "données manquantes — mets à jour le relevé (onglet Données)";
    } else if (a.id === "or") {
      e.dd = der.ddOr;
      e.ref = (num(d.orEUR) !== null && num(d.orHigh52) !== null) ? "cours " + d.orEUR + " €/once vs sommet 52 sem. " + d.orHigh52 + " €" : null;
      if (e.dd === null) e.note = "données manquantes — bouton « Or & BTC en direct » (onglet Données)";
    } else if (a.id === "crypto") {
      e.dd = der.ddBtc;
      e.ref = (num(d.btcEUR) !== null && num(d.btcHigh52) !== null) ? "cours " + d.btcEUR + " € vs sommet 52 sem. " + d.btcHigh52 + " €" : null;
      if (e.dd === null) e.note = "données manquantes — bouton « Or & BTC en direct » (onglet Données)";
    } else if (a.id === "obligations") {
      e.note = "pas de drawdown de cours suivi — la ligne se lit par le rendement Bund (" + (num(d.bund10) !== null ? r1(d.bund10) + " %" : "?") + ")";
    } else if (a.id === "immo") {
      e.note = "pas de drawdown de cours suivi — la ligne se lit par le rendement locatif vs OAT 10 ans (" + (der.imoMarge !== null ? r1(der.imoMarge) + " pts" : "?") + ")";
    } else if (a.id === "monetaire") {
      e.note = "capital stable par nature — pas de drawdown";
    }
    out.push(e);
  });
  return out;
}

// ---------- v8.0 : 💧 Ton prochain euro — la cascade officielle des versements (demande de Jade du 22/11/2026) ----------
// « À chaque ouverture, l'app doit me dire où mettre le prochain euro selon MON patrimoine
// et le contexte économique. » Consolidation PURE : paliersOf (la même règle que la carte 🎯
// — un palier franchi non déployé se déploie AVANT toute autre affectation), sanitizeReels
// (les montants réels du téléphone, ✏️ + auto 💼 fusionnés ; jamais exportés), adviceOf
// (stance du jour pour l'or), entryPrefOf (verdict d'entrée PARTAGÉ avec le conseil 💼, le
// simulateur 🧮 et la carte 🎯 — les quatre affichages ne peuvent pas se contredire le même
// jour). SEULE nouveauté : CIBLES — la structure cible gravée le 22/11/2026 au bilan
// patrimoine (sécurisé ~24 %, actions ~30 %, immo plafond 35 %, PE 10 %, or bande 1–5 %,
// BTC plafond ABSOLU 2 %) : une PRÉFÉRENCE patrimoniale, pas un signal de marché. La
// cascade désigne une DESTINATION par priorité ; elle n'alloue jamais un montant (le
// simulateur 🧮 reste l'outil de répartition fine) et la règle maison « jamais vendre sur
// une baisse » reste maîtresse.
var CIBLES = { securise: 24, actions: 30, immo: 35, pe: 10, or: 5, btc: 2 };   // en % du patrimoine total (7 lignes, PE inclus)
var CIBLES_OR_MIN = 3;         // sous 3 % d'or : le profil Louve referme la bande tout seul — renfort direct seulement si le conseil dit INVESTIR
var CIBLES_SEC_MARGE = 2;      // hystérésis : la poche sécurisée est « à ravitailler » sous (24 − 2) = 22 %
var CIBLES_LIVRET_MIN = 16000; // Livret A sacré : jamais une destination au-dessus de 16 000 € — et à recharger EN PREMIER s'il est en dessous (quand le montant est saisi)

// Noms littéraux des 7 lignes (liste blanche PATRIMOINE_ACTIFS — cohérence vérifiée par le harnais v8.0)
var CASC_R_ACT = "Actions — MSCI World", CASC_R_FEU = "Fonds euro", CASC_R_SCP = "SCPI";
var CASC_R_LIV = "Livret", CASC_R_OR = "Or", CASC_R_BTC = "Bitcoin", CASC_R_PE = "Private equity";

// Helper local : stance d'un actif du jour (or…) via adviceOf, sans jamais tuer la cascade
// (piège 35 : adviceOf exige un radar sain — sur données incohérentes on rend null, la carte reste)
function cascadeStanceOf(d, radar, override, id) {
  try {
    var adv = adviceOf(d, radar, isPosture(override) ? override : null);
    var f = null;
    (adv.assets || []).forEach(function (a) { if (a.id === id) f = a; });
    return f ? { verb: f.verb, stance: f.stance, cls: f.cls } : null;
  } catch (e) { return null; }
}

// La cascade : (0) Livret A sacré → (1) palier de baisse franchi non déployé → (2) poche
// sécurisée sous sa cible → (3) sinon le moteur DCAM. Satellites et interdits en lecture.
function cascadeOf(d, radar, rawReels, override) {
  var der = (radar && radar.der) ? radar.der : {};
  var out = {
    dispo: false, total: null, poids: null,
    etat: null,          // "livret" | "palier" | "securise" | "moteur"
    destination: null,   // { titre, enceinte, msg, couleur }
    verdictEntree: null, // entryPrefOf — même source que 💼/🧮/🎯
    satellites: [], interdits: [], warns: [], etapes: [], note: ""
  };
  if (typeof PATRIMOINE_ACTIFS === "undefined" || typeof sanitizeReels !== "function" ||
      typeof paliersOf !== "function" || typeof entryPrefOf !== "function") {   // garde anti-skew (classe v5.12.1)
    out.note = "Lecture de la cascade indisponible (logique incomplète) — mets à jour l'app.";
    return out;
  }
  var reels = sanitizeReels(rawReels);
  var has = false, k0;
  for (k0 in reels) if (Object.prototype.hasOwnProperty.call(reels, k0)) { has = true; break; }
  if (!has) {
    out.note = "Saisis tes montants réels (bouton ✏️ de la carte 👤, ou importe le JSON du 22/11 dans l'onglet 💼) pour que la cascade te dise où va le prochain euro — ils restent sur ton téléphone, jamais exportés, jamais sur GitHub.";
    return out;
  }

  // ---- poids réels par poche (7 lignes → 6 classes ; total = patrimoine complet, PE inclus) ----
  var vAct = reels[CASC_R_ACT] || 0, vFeu = reels[CASC_R_FEU] || 0, vScp = reels[CASC_R_SCP] || 0;
  var vLiv = reels[CASC_R_LIV] || 0, vOr = reels[CASC_R_OR] || 0, vBtc = reels[CASC_R_BTC] || 0, vPe = reels[CASC_R_PE] || 0;
  var total = vAct + vFeu + vScp + vLiv + vOr + vBtc + vPe;
  out.total = Math.round(total);
  if (!(total > 0)) {
    out.note = "Aucun montant exploitable (0 € sur les 7 lignes) — la cascade apparaîtra dès qu'un montant réel est enregistré.";
    return out;
  }
  out.dispo = true;
  out.poids = {
    actions: r1(vAct / total * 100),
    securise: r1((vFeu + vLiv) / total * 100),
    immo: r1(vScp / total * 100),
    pe: r1(vPe / total * 100),
    or: r1(vOr / total * 100),
    btc: r1(vBtc / total * 100)
  };

  // ---- verdict d'entrée PARTAGÉ (entryPrefOf) : timing actions du radar du jour ----
  var actA = null, ts = null;
  (radar.list || []).forEach(function (a) { if (a.id === "actions") actA = a; });
  if (actA && num(actA.timingScore) !== null) ts = actA.timingScore;
  else if (actA && num(actA.score) !== null) ts = actA.score;
  out.verdictEntree = entryPrefOf(d, der, ts);

  // ---- règle 0 : Livret A sacré — à recharger d'abord s'il est SAISI et sous 16 000 € (règle ABSOLUE, indépendante du reste de la poche sécurisée) ----
  if (num(reels[CASC_R_LIV]) !== null && reels[CASC_R_LIV] < CIBLES_LIVRET_MIN) {
    out.etat = "livret";
    out.destination = {
      titre: "Livret A — recharge la précaution d'abord",
      enceinte: "Épargne de précaution (capitaux garantis)",
      couleur: "var(--good)",
      msg: "Livret à " + reels[CASC_R_LIV] + " € < 16 000 € de sécurité : le prochain euro va D'ABORD à la poche garantie — tout le reste attend (règle « Livret A sacré », jamais une destination au-dessus de 16 000 €)."
    };
  }

  // ---- règle 1 : palier de baisse franchi non déployé → DCAM (priorité absolue, même règle que 🎯) ----
  if (!out.etat) {
    var pal = paliersOf(d, der), next = null, i;
    for (i = 0; i < pal.length; i++) {
      if (pal[i].atteint && !d.paliersDone["p" + pal[i].p]) { next = pal[i]; break; }
    }
    if (next) {
      out.etat = "palier";
      out.destination = {
        titre: "DCAM — déploie le palier",
        enceinte: "PEA (Amundi PEA Monde MSCI World)",
        couleur: "var(--mid)",
        msg: "Palier −" + next.p + " % FRANCHI (seuil " + next.seuil + " €) : déploye 25 % de la réserve sur DCAM puis marque le palier « déployé » — l'exception qui court-circuite toute la cascade (même règle que la carte 🎯, une seule fois par épisode)."
      };
    }
  }

  // ---- règle 2 : poche sécurisée sous sa cible (hystérésis 22 %) → fonds euro AV ----
  if (!out.etat && out.poids.securise < CIBLES.securise - CIBLES_SEC_MARGE) {
    out.etat = "securise";
    out.destination = {
      titre: "Fonds euro AV (boosté)",
      enceinte: "Assurance vie",
      couleur: "var(--good)",
      msg: "Poche sécurisée à " + out.poids.securise + " % < cible " + CIBLES.securise + " % (fonds euro + livret) : le prochain euro va au fonds euro AV — capital garanti, gains verrouillés chaque année, offre bonifiée possible (Meilleurtaux). C'est l'anti-krach du patrimoine : hors palier, cette poche se ravitaille AVANT le moteur actions."
    };
  }

  // ---- règle 3 (défaut) : le moteur DCAM ----
  if (!out.etat) {
    out.etat = "moteur";
    out.destination = {
      titre: "DCAM — ETF monde",
      enceinte: "PEA (Amundi PEA Monde MSCI World)",
      couleur: "var(--mid)",
      msg: "Poche sécurisée OK (" + out.poids.securise + " % ≥ " + (CIBLES.securise - CIBLES_SEC_MARGE) + " %) et actions à " + out.poids.actions + " % vs cible " + CIBLES.actions + " % à terme : le prochain euro va au moteur — DCAM en PEA (0 impôt sur les retraits après 5 ans, 0 frais de structure), en une fois ou étalé selon le verdict d'entrée du jour."
    };
  }

  // ---- satellites (lecture à doses, jamais la destination principale) ----
  var sOr = cascadeStanceOf(d, radar, override, "or");
  out.satellites.push({
    id: "or", nom: "Or", poids: out.poids.or, bande: "1–" + CIBLES.or + " %",
    statut: out.poids.or < CIBLES_OR_MIN ? "sous-dosé" : (out.poids.or > CIBLES.or ? "au-dessus de la bande" : "dans la bande"),
    msg: out.poids.or < CIBLES_OR_MIN
      ? "Or à " + out.poids.or + " % < " + CIBLES_OR_MIN + " % : le profil Louve Infinity (25 % or) referme la bande tout seul — renfort direct UNIQUEMENT si le conseil du jour dit or " + (sOr ? sOr.verb : "?") + " (stance du jour : " + (sOr ? sOr.stance : "lecture indisponible") + "), et en satellite, jamais en destination principale."
      : (out.poids.or > CIBLES.or
        ? "Or à " + out.poids.or + " % > bande 1–" + CIBLES.or + " % : plus de renfort — la poche fait son travail d'assurance, on ne la gave pas."
        : "Or à " + out.poids.or + " % dans la bande 1–" + CIBLES.or + " % : laisser le profil Louve travailler, aucun geste.")
  });
  out.satellites.push({
    id: "crypto", nom: "Bitcoin", poids: out.poids.btc, plafond: CIBLES.btc + " % (ABSOLU)",
    statut: out.poids.btc >= CIBLES.btc ? "PLAFOND ATTEINT" : "sous le plafond",
    msg: out.poids.btc >= CIBLES.btc
      ? "BTC à " + out.poids.btc + " % ≥ plafond ABSOLU " + CIBLES.btc + " % : n'ajoute PLUS un euro — position d'asymétrie, argent admissible à −80 %, le plafond ne se négocie pas."
      : "BTC à " + out.poids.btc + " % (plafond ABSOLU " + CIBLES.btc + " %) : un renfort reste possible à dose fixe (DCA), jamais au-dessus du plafond."
  });
  out.satellites.push({
    id: "scv", nom: "Small Cap Value (satellite ~5 %)", poids: null, statut: "non lancé",
    msg: "Satellite Small Cap Value (~5 % du patrimoine, prime documentée +2–3 pt/an sur le long terme) : non lancé — à ouvrir via UC en AV ou CTO (AVWS IE0003R87OG3, non éligible PEA) au moment d'un bilan, en DCA, jamais d'un coup."
  });

  // ---- interdits de la cascade (dynamiques pour l'immo) ----
  out.interdits = [
    { q: "Livret P / comptes à terme", p: "NON renouvelés aux échéances (décision du 22/11/2026) : rendement non garanti, risque de contrepartie — chaque échéance repart sur la cascade, jamais dans un renouvellement." },
    { q: "Crowdfunding (toutes plateformes)", p: "aucun renfort, cantonné — tout remboursement reçu part sur la cascade (règle actée Irénée/Shery/Citesia/Anaxago)." },
    { q: "SCPI / immobilier coté", p: "Immo à " + out.poids.immo + " % vs plafond " + CIBLES.immo + " % : aucun renfort tant que le Radar immo ne dit pas INVESTIR — et même alors, d'abord via AV, en une fois, pas en DCA (frais de souscription)." },
    { q: "TotalEnergies (flux)", p: "Ligne conviction GARDEE : TTE ≈ 34–35 % du PEA (plafond de vigilance 30–32 %) — les 143 actions et le dividende (~4,6 %) restent, plan 200 €/mois MAINTENU (décision de Jade du 22/11/2026 : garder le plan tel quel) ; si un mois est difficile, réduire/stopper le plan TTE en priorité, jamais le socle DCAM." },
    { q: "Versement volontaire sur le CTO", p: "Tant que le plafond PEA (225 000 €) n'est pas atteint, le PEA boit en premier : 0 impôt après 5 ans contre PFU 30 %. Le CTO ne reçoit que ses Sparpläne programmés (125 €/mois TR)." },
    { q: "Vendre sur une baisse", p: "JAMAIS — les paliers achètent la faiblesse, le fonds euro et le livret absorbent les urgences (règle maison maîtresse, inchangée)." }
  ];

  // ---- les 5 règles, affichées ----
  out.etapes = [
    "1 · Livret A sacré : ≥ 16 000 € garantis, jamais une destination au-dessus — rechargé en premier s'il est en dessous",
    "2 · Palier de baisse franchi → déployer 25 % de la réserve sur DCAM (l'exception qui court-circuite tout, une fois par épisode)",
    "3 · Poche sécurisée < " + CIBLES.securise + " % → fonds euro AV (anti-krach garanti, offre bonifiée possible)",
    "4 · Sinon → DCAM en PEA (le moteur, " + CIBLES.actions + " % à terme)",
    "5 · Satellites en dernier, à doses fixes : or (bande 1–" + CIBLES.or + " %), BTC (plafond ABSOLU " + CIBLES.btc + " %), Small Cap Value (~5 %)"
  ];

  if (num(der.ddMsci) !== null && der.ddMsci <= -5) {
    out.warns.push("Marché en drawdown (" + r1(der.ddMsci) + " % du sommet 52 sem.) : la cascade ne vend jamais — le palier correspondant achète la faiblesse.");
  }

  out.note = "Cascade gravée le 22/11/2026 (structure cible : sécurisé " + CIBLES.securise + " % · actions " + CIBLES.actions + " % · immo plafond " + CIBLES.immo + " % · PE " + CIBLES.pe + " % · or 1–" + CIBLES.or + " % · BTC ≤ " + CIBLES.btc + " %). Lecture d'aide à la décision, pas un ordre ni un conseil en investissement : la cascade désigne la DESTINATION du prochain euro, jamais un montant — la répartition exacte d'un apport se calcule dans le simulateur 🧮. Cibles actualisables au bilan mensuel.";
  return out;
}

// ==================== v9.0 : backbone monde — XIRR + portefeuille fantôme 100 % ETF monde ====================

// XIRR par bissection (versements négatifs = sorties de poche, valeur finale positive).
// flows : [{date: "YYYY-MM-DD"|"YYYY-MM", amount: nombre signé}] ; retour en %/an, ou null
// si indéterminable (entrées invalides, pas de changement de signe, ou racine hors bornes).
var XIRR_BORNE_HAUTE = 100000;   // %/an : au-delà, on ne promet plus rien
var XIRR_BORNE_BASSE = -99.99;   // %/an : f(r) diverge quand r → −100 %
function flowsTOf(flows) {
  // dates → fractions d'année depuis le premier flux ; retour null si entrée invalide
  if (!Array.isArray(flows) || flows.length < 2) return null;
  var ms = [], am = [], i;
  for (i = 0; i < flows.length; i++) {
    var f = flows[i];
    if (!f || typeof f !== "object") return null;
    var a = num(f.amount);
    if (a === null || a === 0) return null;
    var t = (typeof f.date === "string") ? Date.parse(f.date.length === 7 ? f.date + "-01" : f.date) : (typeof f.date === "number" ? f.date : NaN);
    if (!isFinite(t)) return null;
    ms.push(t); am.push(a);
  }
  var t0 = Math.min.apply(null, ms);
  var neg = false, pos = false;
  for (i = 0; i < am.length; i++) {
    if (am[i] < 0) neg = true; else pos = true;
    ms[i] = (ms[i] - t0) / (365.25 * 24 * 3600 * 1000);
  }
  if (!neg || !pos) return null;   // XIRR exige un changement de signe
  return { t: ms, a: am };
}
function xirrOf(flows) {
  var P = flowsTOf(flows);
  if (!P) return null;
  function f(r) {  // VAN au taux r (fraction)
    var s = 0;
    for (var i = 0; i < P.t.length; i++) s += P.a[i] / Math.pow(1 + r, P.t[i]);
    return s;
  }
  var lo = XIRR_BORNE_BASSE / 100, hi = XIRR_BORNE_HAUTE / 100;
  if (f(lo) * f(hi) > 0) return null;   // aucune racine encadrée
  for (var it = 0; it < 60 && hi - lo > 1e-10; it++) {   // 60 pas : 2^-60 ≈ 1e-18, la précision double est atteinte
    var mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid; else hi = mid;   // VAN décroissante en r (flux croissants)
  }
  var r = (lo + hi) / 2;
  if (!isFinite(r) || r <= lo || r >= hi) return null;   // racine collée à une borne → indéterminé
  return r * 100;   // %/an
}

// Portefeuille FANTÔME 100 % ETF monde : mêmes versements (socle €/mois) aux mêmes mois,
// achetés à la clôture mensuelle IWDA connue AVANT le mois du versement (causalité stricte :
// jamais de prix postérieur ni inventé). versements = { socleMensuel: €, premierMois: "YYYY-MM" } ;
// valeurFinale = valorisation réelle actuelle (≥ 0) ; serieIwda = [{ym, close}, ...] triée ;
// dateFinale = "YYYY-MM" de valorisation (prix = clôture de ce mois si connu, sinon la
// dernière clôture ANTÉRIEURE). Verses hors série (avant la 1re clôture) sont comptés
// à part, jamais valorisés : le fantôme reste honnête.
function perfVsWorld(versements, valeurFinale, serieIwda, dateFinale) {
  if (!versements || typeof versements !== "object") return null;
  var socle = num(versements.socleMensuel);
  var premier = versements.premierMois;
  var vf = num(valeurFinale);
  var dateF = dateFinale;
  if (socle === null || socle <= 0 || vf === null || vf < 0) return null;
  if (typeof premier !== "string" || !/^\d{4}-\d{2}$/.test(premier) || typeof dateF !== "string" || !/^\d{4}-\d{2}$/.test(dateF)) return null;
  if (dateF < premier) return null;   // valoraison avant le premier versement : incohérent
  if (!Array.isArray(serieIwda) || serieIwda.length < 2) return null;
  var serie = [], i;
  for (i = 0; i < serieIwda.length; i++) {
    var s = serieIwda[i];
    if (!s || !/^\d{4}-\d{2}$/.test(s.ym) || num(s.close) === null || s.close <= 0) return null;
    serie.push({ ym: s.ym, close: num(s.close) });
  }
  serie.sort(function (x, y) { return x.ym < y.ym ? -1 : x.ym > y.ym ? 1 : 0; });

  // dernier prix mensuel connu AVANT (strictement) le mois du versement
  function prixAvant(ym) {
    var p = null;
    for (var k = 0; k < serie.length; k++) { if (serie[k].ym < ym) p = serie[k]; else break; }
    return p;
  }
  var prixFinal = null;
  for (i = 0; i < serie.length; i++) { if (serie[i].ym <= dateF) prixFinal = serie[i]; else break; }
  if (!prixFinal) return null;   // aucune clôture ≤ dateFinale : rien à valoriser

  var parts = 0, verse = 0, horsSerie = 0, flux = [], avis = null, mois = 0, ym = premier;
  while (ym <= dateF) {
    mois++;
    var pxAch = prixAvant(ym);
    if (pxAch) {
      parts += socle / pxAch.close;
      verse += socle;
      flux.push({ date: ym + "-01", amount: -socle });
    } else {
      horsSerie++;   // versement AVANT la série : signalé, jamais inventé
    }
    // mois suivant (les mois de 28 à 31 jours se suivent ; on itère sur la chaîne YYYY-MM)
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
    m++; if (m > 12) { m = 1; y++; }
    ym = y + "-" + (m < 10 ? "0" : "") + m;
  }
  if (verse === 0) return null;   // aucun versement valorisable
  var valeurGhost = parts * prixFinal.close;
  flux.push({ date: prixFinal.ym + "-28", amount: valeurGhost });
  avis = xirrOf(flux);

  // XIRR réel : mêmes sorties de poche, valeur finale saisie
  var fluxReel = flux.slice(0, flux.length - 1);
  fluxReel.push({ date: prixFinal.ym + "-28", amount: vf });
  var reel = (vf + verse > 0 || vf > 0) ? xirrOf(fluxReel) : null;   // vf = 0 avec versements : −100 % borné par la bissection
  if (vf === 0 && verse > 0) reel = XIRR_BORNE_BASSE;

  return {
    xirrReel: reel,
    xirrMonde: avis,
    ecart: (reel !== null && avis !== null) ? reel - avis : null,   // pts de %/an
    valeurGhost: valeurGhost,
    partsGhost: parts,
    investis: verse,
    mois: mois,
    horsSerie: horsSerie,
    prixFinalYm: prixFinal.ym
  };
}

// ---------- v11.4 : schéma strict et sécurité des imports patrimoine ----------
// Listes partagées par le module 💼 et par le validateur. Les identifiants du fichier ne sont
// jamais conservés : ils sont régénérés à l'import. Les nombres doivent être de vrais nombres
// JSON finis, pas des chaînes converties silencieusement.
var PAT_ENVELOPE_TYPES = ["PEA","PEA-PME","Assurance-vie","Compte-titres","Livret / Épargne","Compte courant","Immobilier","Crypto","SCPI","Crowdfunding","Autre"];
var PAT_CATEGORIES = ["Actions","ETF","Obligations","Fonds","Crypto","Immobilier","Liquidités","Métal","SCPI","Crowdfunding","Art","Défiscalisation","Autre"];
var PAT_PALETTE = ["#38bdf8","#34d399","#fbbf24","#f472b6","#a78bfa","#fb7185","#4ade80","#f97316","#22d3ee","#e879f9"];
var PAT_CAT_COLORS = {"Actions":"#38bdf8","ETF":"#34d399","Obligations":"#a78bfa","Fonds":"#fbbf24","Crypto":"#f472b6","Immobilier":"#f97316","Liquidités":"#4ade80","Métal":"#e879f9","SCPI":"#f59e0b","Crowdfunding":"#60a5fa","Art":"#e11d48","Défiscalisation":"#a16207","Autre":"#94a3b8"};

function patImportFail(message) { throw new Error(message); }
function patPlainObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) patImportFail(label + " doit être un objet.");
  var proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) patImportFail(label + " a un prototype inhabituel.");
  return value;
}
function patAllowedKeys(obj, allowed, label) {
  Object.keys(obj).forEach(function (key) {
    if (allowed.indexOf(key) < 0) patImportFail(label + " : clé non autorisée « " + key + " ».");
  });
}
function patImportString(value, label, max, required) {
  if (value === undefined || value === null || value === "") {
    if (required) patImportFail(label + " est obligatoire.");
    return "";
  }
  if (typeof value !== "string") patImportFail(label + " doit être une chaîne.");
  if (/[\u0000-\u001f\u007f]/.test(value)) patImportFail(label + " contient un caractère de contrôle.");
  var out = value.replace(/\s+/g, " ").trim();
  if (required && !out) patImportFail(label + " est obligatoire.");
  if (out.length > max) patImportFail(label + " dépasse " + max + " caractères.");
  return out;
}
function patImportNumber(value, label, min, max) {
  if (typeof value !== "number" || !isFinite(value) || value < min || value > max) {
    patImportFail(label + " doit être un nombre fini entre " + min + " et " + max + ".");
  }
  return value;
}
function patImportColor(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) {
    patImportFail("Couleur invalide : seuls #RGB et #RRGGBB sont acceptés.");
  }
  var hex = value.slice(1).toLowerCase();
  if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
  return "#" + hex;
}
function patImportId(value, label) {
  if (value === undefined) return;
  if (typeof value !== "string" || value.length > 100 || /[\u0000-\u001f\u007f]/.test(value)) {
    patImportFail(label + " : identifiant invalide.");
  }
}
function patrimoineCounts(data) {
  var out = { envelopes: 0, assets: 0, snapshots: 0 };
  if (!data || !Array.isArray(data.envelopes)) return out;
  out.envelopes = data.envelopes.length;
  data.envelopes.forEach(function (env) {
    if (env && Array.isArray(env.assets)) out.assets += env.assets.length;
  });
  if (Array.isArray(data.snapshots)) out.snapshots = data.snapshots.length;
  return out;
}
function sanitizePatrimoineImport(raw, options) {
  var opts = options || {};
  var types = opts.types || PAT_ENVELOPE_TYPES;
  var categories = opts.categories || PAT_CATEGORIES;
  var palette = opts.palette || PAT_PALETTE;
  var idFactory = opts.idFactory || function () {
    patImportFail("Générateur d'identifiant manquant.");
  };
  patPlainObject(raw, "Fichier");
  patAllowedKeys(raw, ["savedAt","envelopes","snapshots","versements","driveCfg"], "Fichier");
  if (!Array.isArray(raw.envelopes)) patImportFail("La liste envelopes est obligatoire.");
  if (raw.envelopes.length > 200) patImportFail("Import limité à 200 enveloppes.");
  var warnings = [];
  if (Object.prototype.hasOwnProperty.call(raw, "driveCfg")) {
    warnings.push("La configuration Drive ancienne n'est pas importée.");
  }
  var savedAt = 0;
  if (raw.savedAt !== undefined) savedAt = patImportNumber(raw.savedAt, "savedAt", 0, 8640000000000000);
  var totalAssets = 0;
  var defaults = 0;
  var envelopes = raw.envelopes.map(function (env, ei) {
    var label = "Enveloppe " + (ei + 1);
    patPlainObject(env, label);
    patAllowedKeys(env, ["id","name","type","color","assets"], label);
    patImportId(env.id, label);
    var name = patImportString(env.name, label + " : nom", 120, true);
    var type = patImportString(env.type, label + " : type", 60, false) || "Autre";
    if (types.indexOf(type) < 0) patImportFail(label + " : type hors liste « " + type + " ».");
    if (!env.type) defaults++;
    if (!Array.isArray(env.assets)) patImportFail(label + " : la liste assets est obligatoire.");
    if (env.assets.length > 2000) patImportFail(label + " : import limité à 2 000 actifs par enveloppe.");
    totalAssets += env.assets.length;
    if (totalAssets > 10000) patImportFail("Import limité à 10 000 actifs au total.");
    var color = patImportColor(env.color, palette[ei % palette.length]);
    if (!env.color) defaults++;
    var assets = env.assets.map(function (asset, ai) {
      var aLabel = label + ", actif " + (ai + 1);
      patPlainObject(asset, aLabel);
      patAllowedKeys(asset, ["id","name","category","quantity","buyPrice","currentPrice"], aLabel);
      patImportId(asset.id, aLabel);
      var aName = patImportString(asset.name, aLabel + " : nom", 160, true);
      var category = patImportString(asset.category, aLabel + " : catégorie", 60, false) || "Autre";
      if (categories.indexOf(category) < 0) patImportFail(aLabel + " : catégorie hors liste « " + category + " ».");
      if (!asset.category) defaults++;
      return {
        id: String(idFactory()),
        name: aName,
        category: category,
        quantity: patImportNumber(asset.quantity, aLabel + " : quantité", 0.000000000001, 1000000000000),
        buyPrice: patImportNumber(asset.buyPrice, aLabel + " : prix d'achat", 0, 1000000000000000),
        currentPrice: patImportNumber(asset.currentPrice, aLabel + " : valeur actuelle", 0, 1000000000000000)
      };
    });
    return { id: String(idFactory()), name: name, type: type, color: color, assets: assets };
  });
  var snapshots = [];
  if (raw.snapshots !== undefined) {
    if (!Array.isArray(raw.snapshots)) patImportFail("snapshots doit être une liste.");
    if (raw.snapshots.length > 365) patImportFail("Import limité à 365 snapshots.");
    var dates = {};
    snapshots = raw.snapshots.map(function (snap, si) {
      var label = "Snapshot " + (si + 1);
      patPlainObject(snap, label);
      patAllowedKeys(snap, ["date","total"], label);
      var date = patImportString(snap.date, label + " : date", 10, true);
      if (typeof isRealDate === "function" ? !isRealDate(date) : !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        patImportFail(label + " : date invalide.");
      }
      if (dates[date]) patImportFail(label + " : date dupliquée « " + date + " ».");
      dates[date] = true;
      return { date: date, total: patImportNumber(snap.total, label + " : total", 0, 1000000000000000) };
    });
    snapshots.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  var versements = null;
  if (raw.versements !== undefined) {
    if (!Array.isArray(raw.versements)) patImportFail("versements doit être une liste.");
    if (raw.versements.length > 20) patImportFail("Import limité à 20 versements automatiques.");
    versements = typeof sanitizeVersements === "function" ? sanitizeVersements(raw.versements) : [];
    if (versements.length !== raw.versements.length) patImportFail("Un versement automatique est invalide.");
  }
  var data = { envelopes: envelopes, snapshots: snapshots };
  var stats = patrimoineCounts(data);
  stats.versements = versements === null ? 0 : versements.length;
  stats.defaults = defaults;
  return { data: data, savedAt: savedAt, versements: versements, warnings: warnings, stats: stats };
}
function patrimoineImportMessage(sanitized, current) {
  var inc = sanitized.stats || patrimoineCounts(sanitized.data);
  var cur = patrimoineCounts(current);
  var lines = [
    "Remplacer les données actuelles du patrimoine ?",
    "",
    "Actuelles : " + cur.envelopes + " enveloppe(s), " + cur.assets + " actif(s), " + cur.snapshots + " snapshot(s).",
    "Import validé : " + inc.envelopes + " enveloppe(s), " + inc.assets + " actif(s), " + inc.snapshots + " snapshot(s).",
    "",
    "Les identifiants sont régénérés. Les données actuelles seront remplacées après une copie de secours locale et une tentative de téléchargement."
  ];
  if (inc.versements) lines.push("Versements automatiques importés : " + inc.versements + ".");
  if (sanitized.warnings && sanitized.warnings.length) lines.push("", sanitized.warnings.join(" "));
  return lines.join("\n");
}
function csvCell(value, isText) {
  var numeric = typeof value === "number" && isFinite(value);
  var s = numeric ? String(value).replace(".", ",") : String(value);
  var text = !!isText || !numeric;
  if (text && /^(?:\s*[=+\-@]|[\t\r\n])/.test(s)) s = "'" + s;
  if (/[";\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

// ---------- v9.2 : versements automatiques programmés (importés AVEC le patrimoine, même fichier) ----------
// Le fichier d'import 📥 transporte désormais la clé facultative « versements » : la liste des
// plans programmés RÉELLEMENT actifs (PEA Bourse Direct le 07, Sparpläne Trade Republic, AV
// Louve Infinity). Validations strictes de la même veine que sanitizeReels : liste ≤ 20
// entrées, montant > 0 et ≤ 1e6 (rejeté sinon), chaînes nettoyées puis bornées — un fichier
// tordu ne casse jamais la page. Stockage téléphone uniquement (clé « radar-versements »),
// jamais dans un export ni dans le dépôt public.
function sanitizeVersements(raw) {
  var out = [];
  if (!Array.isArray(raw)) return out;
  function s(v, max) {   // chaîne : espaces normalisés, coupée proprement
    if (typeof v !== "string") return "";
    return v.replace(/\s+/g, " ").trim().slice(0, max);
  }
  var n = Math.min(raw.length, 20);
  for (var i = 0; i < n; i++) {
    var r = raw[i];
    if (!r || typeof r !== "object") continue;
    var m = num(r.montant);
    if (m === null || m <= 0 || m > 1e6) continue;
    var label = s(r.label, 120);
    if (!label) continue;
    out.push({ label: label, montant: m, jour: s(r.jour, 80), detail: s(r.detail, 200) });
  }
  return out;
}
// Total mensuel des plans programmés (null si la liste est vide) — affiché sur la carte 📍.
function versementsTotal(vs) {
  if (!Array.isArray(vs) || !vs.length) return null;
  var t = 0;
  for (var i = 0; i < vs.length; i++) if (vs[i] && num(vs[i].montant) > 0) t += num(vs[i].montant);
  return t > 0 ? Math.round(t * 100) / 100 : null;
}

// Export Node pour le harnais de tests (logique pure, aucun accès DOM).
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DEFAULT_DATA: DEFAULT_DATA, FIELDS: FIELDS, PALIERS: PALIERS, SOURCES: SOURCES,
    num: num, r1: r1, r2: r2, pctDD: pctDD, clampScore: clampScore, fmtPts: fmtPts,
    stepScore: stepScore, computeDerived: computeDerived, regimeOf: regimeOf,
    paliersOf: paliersOf, strategyOf: strategyOf, normalizeData: normalizeData,
    snapshotOf: snapshotOf, badgeOf: badgeOf, radarAll: radarAll, parseGecko: parseGecko,
    staleDays: staleDays, Auto_sanStr: Auto_sanStr, Auto_sanNum: Auto_sanNum, Auto_sanitizeImport: Auto_sanitizeImport,
    stanceOf: stanceOf, adviceOf: adviceOf, allocOf: allocOf, entryPrefOf: entryPrefOf,
    regimePostureOf: regimePostureOf, POSTURES: POSTURES, ALLOC_EXCL: ALLOC_EXCL, ALLOC_MON_FLOOR: ALLOC_MON_FLOOR, CUTS: CUTS,
    isRealDate: isRealDate, isPosture: isPosture,
    decisionOf: decisionOf, sanitizeReels: sanitizeReels,   // v6.0 : carte 🎯 Ma décision
    cascadeOf: cascadeOf, CIBLES: CIBLES, CIBLES_OR_MIN: CIBLES_OR_MIN, CIBLES_SEC_MARGE: CIBLES_SEC_MARGE, CIBLES_LIVRET_MIN: CIBLES_LIVRET_MIN,   // v8.0 : 💧 cascade des versements (destination du prochain euro)
    opportuniteOf: opportuniteOf,   // v7.5 : carte 🏆 Meilleure opportunité (dropdown des actifs à avoir)
    ddAssetOf: ddAssetOf,   // v7.6 : 📉 drawdown par actif (vs sommet 52 sem.) — consolidation ddMsci/ddOr/ddBtc
    patReelsOf: patReelsOf, patLineOf: patLineOf, patNonClassesOf: patNonClassesOf,   // v7.0 : fusion app Patrimoine — classification auto vers les 7 lignes 👤 ; v7.3 : actifs ignorés rendus VISIBLES
    PATRIMOINE: PATRIMOINE, PATRIMOINE_HORS_RADAR: PATRIMOINE_HORS_RADAR, PATRIMOINE_ACTIFS: PATRIMOINE_ACTIFS,
    xirrOf: xirrOf, perfVsWorld: perfVsWorld, XIRR_BORNE_HAUTE: XIRR_BORNE_HAUTE, XIRR_BORNE_BASSE: XIRR_BORNE_BASSE,   // v5.11/v5.12 : univers réel de Jade (mapping + liste des 7 actifs)
    sanitizeVersements: sanitizeVersements, versementsTotal: versementsTotal,   // v9.2 : versements automatiques importés (même fichier que le patrimoine)
    PAT_ENVELOPE_TYPES: PAT_ENVELOPE_TYPES, PAT_CATEGORIES: PAT_CATEGORIES, PAT_PALETTE: PAT_PALETTE, PAT_CAT_COLORS: PAT_CAT_COLORS,
    patrimoineCounts: patrimoineCounts, sanitizePatrimoineImport: sanitizePatrimoineImport,
    patrimoineImportMessage: patrimoineImportMessage, csvCell: csvCell   // v11.4 : imports stricts, aperçu et CSV sûr
  };
}
