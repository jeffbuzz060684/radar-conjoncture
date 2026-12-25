/* Validation stricte de data-historique.json avant commit ou déploiement Pages. */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const H = require('../historique.js');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'data-historique.json');

const PAYLOAD_KEYS = ['version', 'generatedAt', 'assets', 'warnings'];
const ASSET_KEYS = ['kind', 'symbol', 'name', 'isin', 'currency', 'market', 'note', 'source', 'updatedAt', 'monthly', 'latest'];
const FORBIDDEN_KEYS = ['reserve', 'paliersdone', 'reels', 'versements', 'token', 'chatid', 'password', 'secret'];

function exactKeys(value, expected, label) {
  assert(value && typeof value === 'object' && !Array.isArray(value), label + ' : objet requis');
  assert.deepStrictEqual(Object.keys(value).sort(), expected.slice().sort(), label + ' : clés exactes requises');
}

function walkKeys(value) {
  if (!value || typeof value !== 'object') return;
  Object.keys(value).forEach(k => {
    assert(FORBIDDEN_KEYS.indexOf(k.toLowerCase()) === -1, 'clé interdite ou personnelle : ' + k);
    walkKeys(value[k]);
  });
}

function validate(rawInput, quiet) {
  const raw = rawInput || JSON.parse(fs.readFileSync(FILE, 'utf8'));
  exactKeys(raw, PAYLOAD_KEYS, 'payload');
  walkKeys(raw);
  const clean = H.sanitizePayload(raw);
  assert(clean, 'payload refusé par la sanitisation : version, identité, devise, dates ou séries invalides');
  assert.deepStrictEqual(raw, clean, 'le fichier contient des champs non canoniques ou ignorés par la sanitisation');

  Object.keys(raw.assets).forEach(id => {
    const asset = raw.assets[id];
    exactKeys(asset, ASSET_KEYS, id);
    asset.monthly.forEach((r, i) => exactKeys(r, ['ym', 'close'], id + ' monthly[' + i + ']'));
    exactKeys(asset.latest, ['date', 'close'], id + ' latest');
    const evaluation = H.evaluateAsset(id, asset, Date.parse(asset.latest.date + 'T12:00:00Z'));
    assert.strictEqual(evaluation.status, 'ok', id + ' : calcul impossible à sa propre date');
    assert.strictEqual(evaluation.metrics.ratioCount, 60, id + ' : 60 ratios précédents requis');
    assert(evaluation.metrics.monthlyCount >= 96 && evaluation.metrics.monthlyCount <= 120, id + ' : profondeur incorrecte');
    assert(asset.source.indexOf('Yahoo Finance, API chart ') === 0, id + ' : source non reconnue');
  });

  // Recoupement IWDA avec la série mensuelle déjà utilisée par le backbone.
  // Une divergence de plus de 0,5 % sur un mois commun bloque le signal actions.
  const seriePath = path.join(ROOT, 'data-serie.json');
  const dailyPath = path.join(ROOT, 'data-daily.json');
  if (raw.assets.actions && fs.existsSync(seriePath)) {
    const serie = JSON.parse(fs.readFileSync(seriePath, 'utf8'));
    assert.strictEqual(serie.actif, 'IWDA.AS', 'data-serie.json : actif inattendu');
    assert.strictEqual(serie.devise, 'EUR', 'data-serie.json : devise inattendue');
    const reference = new Map(serie.serie.map(r => [r.ym, r.close]));
    let overlap = 0;
    raw.assets.actions.monthly.forEach(r => {
      if (!reference.has(r.ym)) return;
      overlap++;
      const other = reference.get(r.ym);
      const relative = Math.abs(r.close / other - 1);
      assert(relative <= 0.005, 'IWDA contradictoire sur ' + r.ym + ' : ' + r.close + ' contre ' + other);
    });
    assert(overlap >= 36, 'IWDA : chevauchement insuffisant avec data-serie.json (' + overlap + ' mois)');
  }
  if (raw.assets.actions && fs.existsSync(dailyPath)) {
    const daily = JSON.parse(fs.readFileSync(dailyPath, 'utf8'));
    if (daily.dateData === raw.assets.actions.latest.date) {
      assert.strictEqual(raw.assets.actions.latest.close, daily.data.msci, 'IWDA : cours différent de data-daily.json à date égale');
    }
  }

  const summary = Object.keys(raw.assets).map(id => ({
    id,
    symbol: raw.assets[id].symbol,
    months: raw.assets[id].monthly.length,
    historyLast: raw.assets[id].monthly[raw.assets[id].monthly.length - 1].ym,
    latest: raw.assets[id].latest
  }));
  if (!quiet) {
    console.log('data-historique.json valide : ' + summary.length + ' proxy(s), identité/devise/calendrier/calculs et absence de données personnelles contrôlés.');
    console.log(JSON.stringify(summary, null, 2));
  }
  return summary;
}

if (require.main === module) {
  try { validate(); } catch (e) { console.error('::error::data-historique.json : ' + e.message); process.exit(1); }
}

module.exports = { validate, exactKeys, walkKeys };
