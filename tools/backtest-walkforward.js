#!/usr/bin/env node
"use strict";
// Backtest walk-forward causal sur clôtures mensuelles. À chaque origine i, le signal
// ne reçoit que series[0..i] ; le rendement cible est i -> i+1, jamais connu au signal.
// Outil générique : il ne valide ni les paliers, ni les scores, ni une allocation du Radar.
const fs = require("fs");
const path = require("path");

function validateSeries(series) {
  if (!Array.isArray(series) || series.length < 2) throw new Error("série mensuelle insuffisante");
  const seen = {};
  let previous = "";
  series.forEach((point, index) => {
    if (!point || !/^\d{4}-\d{2}$/.test(point.ym) || !isFinite(Number(point.close)) || Number(point.close) <= 0) throw new Error("point invalide à l'index " + index);
    if (seen[point.ym]) throw new Error("mois dupliqué : " + point.ym);
    if (previous && point.ym <= previous) throw new Error("série non triée à " + point.ym);
    seen[point.ym] = true;
    previous = point.ym;
  });
  return series.map(point => ({ ym: point.ym, close: Number(point.close) }));
}
function sma(values, period) {
  if (!Number.isInteger(period) || period < 1 || values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i];
  return sum / period;
}
function maxDrawdown(returns) {
  let equity = 1, peak = 1, maxDd = 0;
  returns.forEach(value => {
    equity *= 1 + value;
    if (equity > peak) peak = equity;
    if (peak > 0) maxDd = Math.max(maxDd, 1 - equity / peak);
  });
  return maxDd;
}
function totalReturn(returns) {
  return returns.reduce((equity, value) => equity * (1 + value), 1) - 1;
}
function annualized(total, observations, periodsPerYear) {
  if (!observations || total <= -1) return null;
  return Math.pow(1 + total, periodsPerYear / observations) - 1;
}
function summarize(rows, periodsPerYear) {
  const strategyReturns = rows.map(row => row.strategyReturn);
  const assetReturns = rows.map(row => row.assetReturn);
  const strategyTotal = totalReturn(strategyReturns);
  const assetTotal = totalReturn(assetReturns);
  return {
    observations: rows.length,
    strategyTotalReturn: strategyTotal,
    buyHoldTotalReturn: assetTotal,
    strategyAnnualized: annualized(strategyTotal, rows.length, periodsPerYear),
    buyHoldAnnualized: annualized(assetTotal, rows.length, periodsPerYear),
    exposure: rows.length ? rows.reduce((sum, row) => sum + row.position, 0) / rows.length : null,
    strategyMaxDrawdown: maxDrawdown(strategyReturns),
    buyHoldMaxDrawdown: maxDrawdown(assetReturns)
  };
}
function walkForward(series, options) {
  const clean = validateSeries(series);
  const opts = options || {};
  const trainSize = opts.trainSize === undefined ? 60 : opts.trainSize;
  const costBps = opts.costBps === undefined ? 0 : Number(opts.costBps);
  const periodsPerYear = opts.periodsPerYear === undefined ? 12 : Number(opts.periodsPerYear);
  if (!Number.isInteger(trainSize) || trainSize < 1 || trainSize >= clean.length - 1) throw new Error("trainSize invalide pour cette série");
  if (typeof opts.signal !== "function") throw new Error("fonction signal connue requise");
  if (!isFinite(costBps) || costBps < 0) throw new Error("coût invalide");
  if (!isFinite(periodsPerYear) || periodsPerYear <= 0) throw new Error("périodicité invalide");
  const rows = [];
  let previousPosition = 0;
  for (let i = trainSize; i < clean.length - 1; i++) {
    const known = clean.slice(0, i + 1).map(point => ({ ym: point.ym, close: point.close }));
    const position = Number(opts.signal(known, i));
    if (position !== 0 && position !== 1) throw new Error("signal doit valoir 0 ou 1 à " + clean[i].ym);
    const assetReturn = clean[i + 1].close / clean[i].close - 1;
    const transactionCost = Math.abs(position - previousPosition) * costBps / 10000;
    const strategyReturn = position * assetReturn - transactionCost;
    rows.push({ origin: clean[i].ym, target: clean[i + 1].ym, position: position, assetReturn: assetReturn, transactionCost: transactionCost, strategyReturn: strategyReturn });
    previousPosition = position;
  }
  return { rows: rows, summary: summarize(rows, periodsPerYear) };
}
function walkForwardMA(series, options) {
  const opts = options || {};
  const fast = opts.fast === undefined ? 6 : Number(opts.fast);
  const slow = opts.slow === undefined ? 12 : Number(opts.slow);
  const trainSize = opts.trainSize === undefined ? 60 : Number(opts.trainSize);
  if (!Number.isInteger(fast) || !Number.isInteger(slow) || fast < 1 || slow <= fast) throw new Error("fenêtres SMA invalides");
  if (trainSize + 1 < slow) throw new Error("trainSize trop court pour la SMA lente");
  return walkForward(series, {
    trainSize: trainSize,
    costBps: opts.costBps,
    periodsPerYear: opts.periodsPerYear,
    signal: function (known) {
      const closes = known.map(point => point.close);
      const fastAvg = sma(closes, fast), slowAvg = sma(closes, slow);
      return fastAvg !== null && slowAvg !== null && fastAvg > slowAvg ? 1 : 0;
    }
  });
}
function parseArgs(argv) {
  const out = { input: "data-historique.json", asset: "actions", train: 60, fast: 6, slow: 12, costBps: 0, output: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--input") out.input = next();
    else if (arg === "--asset") out.asset = next();
    else if (arg === "--train") out.train = Number(next());
    else if (arg === "--fast") out.fast = Number(next());
    else if (arg === "--slow") out.slow = Number(next());
    else if (arg === "--cost-bps") out.costBps = Number(next());
    else if (arg === "--output") out.output = next();
    else throw new Error("argument inconnu : " + arg);
  }
  return out;
}
function main(argv) {
  const opts = parseArgs(argv || process.argv.slice(2));
  const inputPath = path.resolve(opts.input);
  const payload = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const asset = payload.assets && payload.assets[opts.asset];
  if (!asset || !Array.isArray(asset.monthly)) throw new Error("proxy mensuel absent : " + opts.asset);
  const result = walkForwardMA(asset.monthly, { trainSize: opts.train, fast: opts.fast, slow: opts.slow, costBps: opts.costBps });
  const report = {
    method: "walk-forward mensuel causal, SMA rapide > SMA lente, position 0/1 sur le mois suivant",
    validation: "Test hors échantillon d'une SMA générique uniquement. Ce n'est pas une validation des paliers, des scores ou de l'allocation du Radar.",
    input: path.basename(inputPath), asset: opts.asset, symbol: asset.symbol || null, isin: asset.isin || null,
    generatedAt: new Date().toISOString(), trainSize: opts.train, fast: opts.fast, slow: opts.slow, costBps: opts.costBps,
    firstOrigin: result.rows.length ? result.rows[0].origin : null,
    lastTarget: result.rows.length ? result.rows[result.rows.length - 1].target : null,
    summary: result.summary,
    limits: "Clôtures mensuelles, pas d'intra-month, pas de fiscalité, pas de frais de compte, pas de revenu du cash, paramètres choisis a priori et non optimisés sur ces mêmes résultats. Les performances passées ne prédisent pas les performances futures.",
    rows: result.rows
  };
  if (opts.output) {
    const outputPath = path.resolve(opts.output);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
    console.log("Walk-forward écrit : " + outputPath);
  }
  console.log(JSON.stringify({ asset: opts.asset, symbol: report.symbol, firstOrigin: report.firstOrigin, lastTarget: report.lastTarget, summary: report.summary, validation: report.validation }, null, 2));
  return report;
}
if (require.main === module) {
  try { main(); } catch (error) { console.error("WALK-FORWARD ÉCHOUÉ : " + error.message); process.exit(1); }
}
module.exports = { validateSeries: validateSeries, sma: sma, maxDrawdown: maxDrawdown, totalReturn: totalReturn, summarize: summarize, walkForward: walkForward, walkForwardMA: walkForwardMA, parseArgs: parseArgs, main: main };
