#!/usr/bin/env node
"use strict";
// Tests synthétiques anti-fuite et exécution sur le vrai proxy mensuel fourni.
const fs = require("fs");
const path = require("path");
const WF = require("./backtest-walkforward.js");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function closeTo(a, b, tolerance) { return Math.abs(a - b) <= (tolerance === undefined ? 1e-12 : tolerance); }
function throws(fn, label) { let yes = false; try { fn(); } catch (e) { yes = true; } ok(yes, label); }
function series(closes) { return closes.map((close, i) => ({ ym: "202" + Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0"), close: close })); }

throws(() => WF.validateSeries([{ ym: "2026-02", close: 100 }, { ym: "2026-01", close: 101 }]), "série non triée refusée");
throws(() => WF.validateSeries([{ ym: "2026-01", close: 100 }, { ym: "2026-01", close: 101 }]), "mois dupliqué refusé");
throws(() => WF.validateSeries([{ ym: "2026-01", close: 0 }, { ym: "2026-02", close: 101 }]), "clôture non positive refusée");
throws(() => WF.walkForward(series([100, 101]), { trainSize: 1, signal: () => 1 }), "échantillon sans mois cible refusé");

const causalSeries = series([100, 102, 101, 103, 104, 102, 105, 106]);
let causalCalls = 0;
const causal = WF.walkForward(causalSeries, { trainSize: 3, signal: (known, i) => {
  causalCalls++;
  if (known.length !== i + 1 || known[known.length - 1].ym !== causalSeries[i].ym) throw new Error("fuite de calendrier");
  return known[known.length - 1].close > known[0].close ? 1 : 0;
} });
ok(causalCalls === causalSeries.length - 1 - 3 && causal.rows.length === causalCalls, "une décision par origine, avec uniquement le passé connu");
const changedFuture = causalSeries.map(p => ({ ym: p.ym, close: p.close }));
changedFuture[changedFuture.length - 1].close = 100000;
const changed = WF.walkForward(changedFuture, { trainSize: 3, signal: known => known[known.length - 1].close > known[0].close ? 1 : 0 });
ok(JSON.stringify(causal.rows.map(r => r.position)) === JSON.stringify(changed.rows.map(r => r.position)) && causal.rows.slice(0, -1).every((r, i) => r.assetReturn === changed.rows[i].assetReturn), "modifier le futur ne change ni les signaux ni les rendements déjà observés");

const zero = WF.walkForward(series([100, 110, 121, 133.1]), { trainSize: 1, signal: () => 0 });
ok(zero.rows.length === 2 && zero.rows.every(r => r.strategyReturn === 0) && zero.summary.exposure === 0 && zero.summary.buyHoldTotalReturn > 0, "position zéro : performance stratégie nulle, benchmark conservé sur les mêmes mois");
const costed = WF.walkForward(series([100, 100, 100, 110]), { trainSize: 1, costBps: 10, signal: () => 1 });
ok(costed.rows.length === 2 && closeTo(costed.rows[0].transactionCost, 0.001) && closeTo(costed.rows[0].strategyReturn, -0.001) && costed.rows[1].transactionCost === 0 && closeTo(costed.rows[1].strategyReturn, 0.1), "coût facturé au changement de position, pas deux fois");
const ma = WF.walkForwardMA(series([100, 100, 100, 110, 120, 130, 140, 150]), { trainSize: 3, fast: 2, slow: 3 });
ok(ma.rows.length === 4 && ma.rows.every(r => r.origin < r.target) && ma.summary.observations === 4, "SMA walk-forward : origines et cibles strictement ordonnées");
ok(WF.maxDrawdown([-0.1, 0.05, -0.2]) > 0 && WF.totalReturn([0.1, -0.1]) < 0, "drawdown et rendement composé calculés");

// Le fixture public du SHA audité reste disponible même si le fichier vivant neutralise IWDA.
const historical = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/fixtures/data-historique-head-1aae33b.json"), "utf8"));
const real = WF.walkForwardMA(historical.assets.actions.monthly, { trainSize: 60, fast: 6, slow: 12, costBps: 0 });
ok(real.rows.length === historical.assets.actions.monthly.length - 61 && real.rows.length > 0 && real.rows.every(r => r.origin < r.target), "fixture IWDA authentifié exécuté hors échantillon sans valider les règles du Radar");
ok(real.rows.every(r => isFinite(r.assetReturn) && isFinite(r.strategyReturn)) && isFinite(real.summary.buyHoldTotalReturn), "résultats réels finis et auditables ligne par ligne");

console.log("\n" + pass + " verts, " + fail + " échecs");
console.log("IWDA walk-forward générique : " + real.rows.length + " mois OOS, stratégie " + (real.summary.strategyTotalReturn * 100).toFixed(2) + " %, buy-and-hold " + (real.summary.buyHoldTotalReturn * 100).toFixed(2) + " % (ne valide pas les paliers).");
if (fail) process.exit(1);
console.log("✅ Walk-forward causal et tests synthétiques OK");
