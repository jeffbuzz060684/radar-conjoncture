/*
 * Génère data-historique.json depuis l'API chart quotidienne Yahoo Finance.
 * Les mois sont agrégés sur les clôtures brutes dans le fuseau de la place.
 * Le mois du dernier cours quotidien est exclu des clôtures mensuelles : il reste
 * un cours courant séparé, jamais une fausse clôture mensuelle.
 *
 * En cas d'échec d'un proxy hors actions, son ancien bloc validé est conservé.
 * Le bloc actions est retiré s'il ne recoupe plus les fichiers indépendants : aucune
 * ancienne valeur n'est présentée comme un cours actualisé. Si rien ne peut être
 * écrit sans danger, aucun fichier n'est réécrit et le processus retourne une erreur.
 * Usage : node tools/fetch-historique.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const H = require('../historique.js');
const V = require('./validate-historique.js');

const OUT = path.join(__dirname, '..', 'data-historique.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function dateInTimeZone(ts, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(ts * 1000));
  const got = {};
  parts.forEach(p => { if (p.type !== 'literal') got[p.type] = p.value; });
  const out = got.year + '-' + got.month + '-' + got.day;
  if (!H.isRealDate(out)) throw new Error('date Yahoo invalide dans le fuseau ' + timeZone);
  return out;
}

function finitePositive(v) {
  return typeof v === 'number' && isFinite(v) && v > 0 && v <= 10000000 ? v : null;
}

function mean(values) {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

// Transformation pure et testable d'une réponse Yahoo chart quotidienne.
function buildAssetFromChart(id, raw) {
  const proxy = H.PROXIES[id];
  if (!proxy || proxy.kind !== 'price') throw new Error('proxy inconnu : ' + id);
  if (!raw || !raw.chart || raw.chart.error || !Array.isArray(raw.chart.result) || !raw.chart.result[0]) {
    throw new Error('réponse Yahoo chart invalide pour ' + proxy.symbol);
  }
  const result = raw.chart.result[0];
  const meta = result.meta || {};
  if (meta.currency !== proxy.currency) {
    throw new Error('devise incohérente pour ' + proxy.symbol + ' : ' + meta.currency + ' au lieu de ' + proxy.currency);
  }
  const timestamps = result.timestamp;
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0];
  if (!Array.isArray(timestamps) || !quote || !Array.isArray(quote.close) || quote.close.length !== timestamps.length) {
    throw new Error('série quotidienne absente pour ' + proxy.symbol);
  }
  const timeZone = typeof meta.exchangeTimezoneName === 'string' && meta.exchangeTimezoneName ? meta.exchangeTimezoneName : 'UTC';
  const byDate = new Map();
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const close = finitePositive(quote.close[i]);
    if (typeof ts !== 'number' || !isFinite(ts) || close === null) continue;
    const date = dateInTimeZone(ts, timeZone);
    const previous = byDate.get(date);
    if (!previous || ts >= previous.ts) byDate.set(date, { ts, date, close });
  }
  const daily = Array.from(byDate.values()).sort((a, b) => a.ts - b.ts);
  if (daily.length < 100) throw new Error('historique quotidien trop court pour ' + proxy.symbol);
  const latest = daily[daily.length - 1];
  const previousDaily = daily[daily.length - 2];
  const maxDailyJump = id === 'crypto' ? 1.0 : 0.60;
  if (previousDaily && Math.abs(latest.close / previousDaily.close - 1) > maxDailyJump) {
    throw new Error('saut quotidien implausible pour ' + proxy.symbol + ' : ' + latest.close + ' après ' + previousDaily.close);
  }

  // data-daily.json publie les cours IWDA au centime. Le générateur utilise la
  // même précision pour le cours courant afin que le recoupement strict à date
  // égale compare deux valeurs réellement identiques, pas des arrondis différents.
  const latestClose = Math.round(latest.close * 100) / 100;
  const latestMonth = latest.date.slice(0, 7);
  const monthlyByMonth = new Map();
  daily.forEach(r => {
    const ym = r.date.slice(0, 7);
    if (ym < latestMonth) monthlyByMonth.set(ym, { ym, close: r.close });
  });
  const monthly = Array.from(monthlyByMonth.values())
    .sort((a, b) => a.ym < b.ym ? -1 : a.ym > b.ym ? 1 : 0)
    .slice(-H.METHOD.maxMonthly);
  if (monthly.length < H.METHOD.minMonthly) {
    throw new Error('minimum ' + H.METHOD.minMonthly + ' mois requis pour ' + proxy.symbol + ', reçu ' + monthly.length);
  }
  const last36 = monthly.slice(-H.METHOD.maLong).map(r => r.close);
  const ratio = latestClose / mean(last36);
  const minRatio = id === 'crypto' ? 0.05 : 0.20;
  const maxRatio = id === 'crypto' ? 20 : 5;
  if (!isFinite(ratio) || ratio < minRatio || ratio > maxRatio) {
    throw new Error('ratio long terme implausible pour ' + proxy.symbol + ' : ' + ratio);
  }

  const candidate = {
    kind: 'price', symbol: proxy.symbol, name: proxy.name, isin: proxy.isin, currency: proxy.currency,
    source: 'Yahoo Finance, API chart ' + proxy.symbol + ' interval 1d, clôtures brutes, fuseau ' + timeZone + '. Mois du cours courant exclu des clôtures mensuelles.',
    updatedAt: latest.date,
    monthly,
    latest: { date: latest.date, close: latestClose }
  };
  const clean = H.sanitizeAsset(id, candidate);
  if (!clean) throw new Error('identité, continuité ou calendrier invalide pour ' + proxy.symbol);
  return clean;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' pour ' + url);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahoo(symbol, period1, period2) {
    const query = '?period1=' + period1 + '&period2=' + period2 + '&interval=1d&events=history';
    const urls = [
      'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + query,
      'https://query2.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + query
    ];
    let lastError = null;
    for (const url of urls) {
      try { return await fetchJson(url); } catch (e) { lastError = e; }
    }
    throw lastError || new Error('Yahoo injoignable pour ' + symbol);
}

// Valide un seul candidat avec les mêmes contrôles que le fichier complet.
// Ainsi un proxy contradictoire est écarté sans sacrifier les autres blocs.
function validateCandidate(id, candidate, generatedAt) {
  const single = H.sanitizePayload({
    version: 1,
    generatedAt,
    assets: { [id]: candidate },
    warnings: []
  });
  if (!single) throw new Error('bloc non canonique pour ' + id);
  V.validate(single, true, { candidate: true });
  return single.assets[id];
}

async function main() {
  const now = Date.now();
  const generatedAt = new Date(now).toISOString();
  const start = new Date(now);
  start.setUTCFullYear(start.getUTCFullYear() - 11);
  start.setUTCMonth(0, 1);
  start.setUTCHours(0, 0, 0, 0);
  const period1 = Math.floor(start.getTime() / 1000);
  const period2 = Math.floor((now + 86400000) / 1000);

  let previous = null;
  if (fs.existsSync(OUT)) {
    previous = H.sanitizePayload(JSON.parse(fs.readFileSync(OUT, 'utf8')));
    if (!previous) throw new Error('data-historique.json existant invalide : aucun écrasement automatique');
  }
  const assets = previous ? previous.assets : {};
  const warnings = [];
  let updated = 0;
  let actionsNeutralized = false;

  for (const id of H.PRICE_IDS) {
    const proxy = H.PROXIES[id];
    try {
      const raw = await fetchYahoo(proxy.symbol, period1, period2);
      const candidate = buildAssetFromChart(id, raw);
      assets[id] = validateCandidate(id, candidate, generatedAt);
      updated++;
      console.log(proxy.symbol + ' : ' + assets[id].monthly.length + ' mois jusqu\'à ' + assets[id].monthly[assets[id].monthly.length - 1].ym + ', cours ' + assets[id].latest.close + ' EUR du ' + assets[id].latest.date);
    } catch (e) {
      if (id === 'actions') {
        // IWDA est aussi la référence de data-daily.json et data-serie.json. En cas
        // de divergence, conserver l'ancien bloc créerait un faux signal daté du jour.
        if (assets.actions) {
          delete assets.actions;
          actionsNeutralized = true;
        }
        warnings.push(proxy.symbol + ' : signal actions neutralisé ou indisponible ; ' + e.message);
        console.error('::warning::' + proxy.symbol + ' neutralisé, aucune valeur de remplacement inventée : ' + e.message);
      } else {
        warnings.push(proxy.symbol + ' : ' + e.message);
        console.error('::warning::' + proxy.symbol + ' conservé tel quel si présent : ' + e.message);
      }
    }
  }

  if (!updated && !actionsNeutralized) throw new Error('aucun proxy actualisé ou neutralisé : ancien fichier conservé sans réécriture');
  const payload = H.sanitizePayload({
    version: 1,
    generatedAt,
    assets,
    warnings
  });
  if (!payload) throw new Error('payload final invalide : aucune écriture');
  V.validate(payload, true);
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 1) + '\n');
  console.log('data-historique.json écrit : ' + updated + ' proxy(s) actualisé(s), ' + (actionsNeutralized ? 'IWDA neutralisé, ' : '') + warnings.length + ' warning(s).');
}

if (require.main === module) {
  main().catch(e => { console.error('::error::Génération historique : ' + e.message); process.exit(1); });
}

module.exports = { dateInTimeZone, buildAssetFromChart, validateCandidate, fetchJson, fetchYahoo, main };
