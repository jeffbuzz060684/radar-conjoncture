/* Validation stricte de data-historique.json avant commit ou déploiement Pages. */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const H = require('../historique.js');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'data-historique.json');
const SERIE_FILE = path.join(ROOT, 'data-serie.json');
const DAILY_FILE = path.join(ROOT, 'data-daily.json');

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

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readOptional(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function hasExplicitIwdaWarning(warnings) {
  return Array.isArray(warnings) && warnings.some(w => /IWDA\.AS/i.test(String(w)) && /(neutralis|absent|non publié|indisponible|non recoup)/i.test(String(w)));
}

// Les deux recoupements sont des fonctions pures : un signal actions n'est publiable
// que si sa série mensuelle et son cours courant concordent avec les fichiers indépendants.
function serieRecoupementError(asset, serie) {
  if (!serie) return 'data-serie.json absent, recoupement mensuel IWDA impossible';
  if (serie.actif !== 'IWDA.AS' || serie.devise !== 'EUR' || !Array.isArray(serie.serie)) {
    return 'data-serie.json : référence IWDA EUR absente ou invalide';
  }
  if (!asset || !Array.isArray(asset.monthly)) return 'IWDA : série mensuelle absente';
  const reference = new Map(serie.serie.map(r => [r.ym, r.close]));
  let overlap = 0;
  for (const r of asset.monthly) {
    if (!reference.has(r.ym)) continue;
    overlap++;
    const other = reference.get(r.ym);
    if (typeof other !== 'number' || !isFinite(other) || other <= 0) return 'IWDA : référence mensuelle invalide sur ' + r.ym;
    const relative = Math.abs(r.close / other - 1);
    if (relative > 0.005) return 'IWDA contradictoire sur ' + r.ym + ' : ' + r.close + ' contre ' + other;
  }
  if (overlap < 36) return 'IWDA : chevauchement insuffisant avec data-serie.json (' + overlap + ' mois)';
  return '';
}

function dailyRecoupementError(asset, daily) {
  if (!daily || !H.isRealDate(daily.dateData) || !daily.data || typeof daily.data.msci !== 'number' || !isFinite(daily.data.msci)) {
    return 'data-daily.json : référence IWDA absente ou invalide';
  }
  if (!asset || !asset.latest) return 'IWDA : cours courant absent';
  // Ne jamais sauter silencieusement le recoupement parce que les dates diffèrent.
  if (asset.latest.date !== daily.dateData) {
    return 'IWDA : date du cours courant différente de data-daily.json (' + asset.latest.date + ' contre ' + daily.dateData + ')';
  }
  // La comparaison est stricte, y compris sur la précision : pas d'arrondi silencieux.
  if (asset.latest.close !== daily.data.msci) return 'IWDA : cours différent de data-daily.json à date égale';
  return '';
}

function recoupementErrors(asset, serie, daily) {
  return [serieRecoupementError(asset, serie), dailyRecoupementError(asset, daily)].filter(Boolean);
}

function validate(rawInput, quiet, options) {
  const opts = options || {};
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

  const serie = opts.serie !== undefined ? opts.serie : readOptional(SERIE_FILE);
  const daily = opts.daily !== undefined ? opts.daily : readOptional(DAILY_FILE);
  if (raw.assets.actions) {
    const errors = recoupementErrors(raw.assets.actions, serie, daily);
    assert.strictEqual(errors.length, 0, errors.join(' ; '));
  } else if (!opts.candidate) {
    // Un fichier complet peut volontairement ne plus publier IWDA, mais seulement
    // avec un warning explicite. Un proxy isolé en cours de génération n'a pas cette obligation.
    assert(hasExplicitIwdaWarning(raw.warnings), 'IWDA absent sans warning explicite de neutralisation ou d’indisponibilité');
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

function addIwdaWarning(raw, reason) {
  const text = 'IWDA.AS : signal actions neutralisé ou absent ; ' + reason + ' ; aucune valeur de remplacement inventée.';
  const previous = Array.isArray(raw.warnings) ? raw.warnings.filter(w => String(w).indexOf(text) === -1) : [];
  raw.warnings = [text].concat(previous).slice(0, 8);
}

// Transformation pure utilisée par le workflow de secours et par les tests.
// Elle ne fabrique aucun cours : elle retire le bloc actions si l'un des recoupements échoue.
function neutralizeActions(rawInput, dailyInput, serieInput) {
  const raw = clone(rawInput || JSON.parse(fs.readFileSync(FILE, 'utf8')));
  const daily = dailyInput !== undefined ? dailyInput : readOptional(DAILY_FILE);
  const serie = serieInput !== undefined ? serieInput : readOptional(SERIE_FILE);
  if (raw.assets && raw.assets.actions) {
    const errors = recoupementErrors(raw.assets.actions, serie, daily);
    if (!H.sanitizeAsset('actions', raw.assets.actions)) errors.unshift('bloc actions non canonique');
    if (errors.length) {
      delete raw.assets.actions;
      // Les anciens warnings IWDA décrivent un bloc qui n'est plus publié ; les
      // conserver pourrait laisser croire qu'une contradiction est encore active.
      raw.warnings = (Array.isArray(raw.warnings) ? raw.warnings : []).filter(w => !/IWDA\.AS/i.test(String(w)));
      addIwdaWarning(raw, errors.join(' ; ').slice(0, 150));
    }
  } else if (!hasExplicitIwdaWarning(raw.warnings)) {
    addIwdaWarning(raw, 'cours courant non publié faute de recoupement valide');
  }
  const clean = H.sanitizePayload(raw);
  assert(clean, 'neutralisation impossible : le payload restant est invalide ou ne contient aucun actif');
  return clean;
}

if (require.main === module) {
  try {
    if (process.argv.slice(2).includes('--neutralize-actions')) {
      const before = fs.readFileSync(FILE, 'utf8');
      const cleaned = neutralizeActions(JSON.parse(before));
      const after = JSON.stringify(cleaned, null, 1) + '\n';
      if (after !== before) fs.writeFileSync(FILE, after);
    }
    validate();
  } catch (e) { console.error('::error::data-historique.json : ' + e.message); process.exit(1); }
}

module.exports = {
  validate, neutralizeActions, recoupementErrors, serieRecoupementError, dailyRecoupementError,
  hasExplicitIwdaWarning, exactKeys, walkKeys
};
