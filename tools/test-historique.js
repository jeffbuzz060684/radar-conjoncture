/* Harnais du module de repères historiques, v11.2. */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const H = require('../historique.js');
const F = require('./fetch-historique.js');
const V = require('./validate-historique.js');

const ROOT = path.join(__dirname, '..');
let passed = 0, failed = 0;
function t(name, condition) {
  if (condition) { passed++; console.log('ok ' + passed + ' - ' + name); }
  else { failed++; console.error('FAIL - ' + name); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1e-10 : eps); }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function throws(fn, label) { try { fn(); t(label, false); } catch (e) { t(label, true); } }

const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'data-historique.json'), 'utf8'));
// Référence Python indépendante figée dans le dépôt : le test ne dépend d'aucun poste local.
const expected = {
  date: '2026-12-23',
  price: 131.27,
  ma12: 120.66708333333334,
  ma36: 105.74319444444444,
  ratio_ma36: 1.2414037677759668,
  percentile_ratio: 71.66666666666667,
  history_last: '2026-11',
  ratio_count: 60
};
const seed = payload.assets.actions;
const now = Date.parse('2026-12-25T11:00:00+01:00');

// ---------- Référence Python / JS et méthode ----------
t('méthode : 36 mois, 12 mois, 60 ratios, minimum 96, seuils 33/67',
  H.METHOD.maLong === 36 && H.METHOD.maShort === 12 && H.METHOD.ratioWindow === 60 &&
  H.METHOD.minMonthly === 96 && H.METHOD.lowPercentile === 33 && H.METHOD.highPercentile === 67);
const evaluation = H.evaluateAsset('actions', seed, now);
t('évaluation IWDA valide au 25/12/2026', evaluation.status === 'ok' && evaluation.ageDays === 2);
const m = evaluation.metrics;
t('cours et date IWDA concordent avec la référence', m.date === expected.date && m.price === expected.price);
t('moyenne 12 mois IWDA concordante', near(m.ma12, expected.ma12));
t('moyenne 36 mois IWDA concordante', near(m.ma36, expected.ma36));
t('ratio cours / moyenne 36 mois concordant', near(m.ratio, expected.ratio_ma36));
t('percentile des 60 ratios concordant', near(m.percentile, expected.percentile_ratio));
t('signal IWDA haut de fourchette, sans confirmation inventée', m.signal === 'haut' && m.confirmation === null);
t('historique jusqu\'à 2026-11 et 60 ratios', m.historyLast === expected.history_last && m.ratioCount === expected.ratio_count);
t('120 clôtures mensuelles dans le seed', m.monthlyCount === 120);

// ---------- Seuils, causalité et confirmation ----------
t('seuil bas inclusif à 33', H.signalOf(33) === 'bas');
t('juste au-dessus de 33 = norme', H.signalOf(33.0001) === 'norme');
t('seuil haut inclusif à 67', H.signalOf(67) === 'haut');
t('juste sous 67 = norme', H.signalOf(66.9999) === 'norme');

const causalA = seed.monthly.map(r => ({ ym: r.ym, close: r.close }));
const causalB = clone(causalA);
causalB[causalB.length - 1].close = 999999;
t('ratioAt ne lit aucun mois futur', H.ratioAt(causalA, 80) === H.ratioAt(causalB, 80));

function monthlySeries(ymStart, count, closeFn) {
  const out = [];
  let y = Number(ymStart.slice(0, 4)), mo = Number(ymStart.slice(5, 7));
  for (let i = 0; i < count; i++) {
    out.push({ ym: y + '-' + String(mo).padStart(2, '0'), close: closeFn(i) });
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  return out;
}
const flat96 = monthlySeries('2018-01', 96, () => 100);
const lowFlat = H.calculateFromSeries(flat96, { date: '2026-01-15', close: 90 });
t('bas de fourchette sans stabilisation sous la moyenne 12 mois',
  lowFlat && lowFlat.signal === 'bas' && lowFlat.percentile === 0 && lowFlat.confirmation === 'sans_confirmation');

const step96 = monthlySeries('2018-01', 96, i => i < 84 ? 100 : 80);
const lowStep = H.calculateFromSeries(step96, { date: '2026-01-15', close: 80 });
t('bas de fourchette avec stabilisation à la moyenne 12 mois',
  lowStep && lowStep.signal === 'bas' && near(lowStep.percentile, 20) && lowStep.confirmation === 'stabilisation');
const lowStepFall = H.calculateFromSeries(step96, { date: '2026-01-15', close: 70 });
t('même historique, rechute sous la moyenne 12 mois = sans confirmation',
  lowStepFall && lowStepFall.signal === 'bas' && lowStepFall.confirmation === 'sans_confirmation');

// ---------- Profondeur, calendrier, identité et données hostiles ----------
t('96 mois restent calculables', H.calculateFromSeries(seed.monthly.slice(-96), seed.latest) !== null);
t('95 mois sont refusés par le calcul', H.calculateFromSeries(seed.monthly.slice(-95), seed.latest) === null);
t('95 mois sont refusés par la sanitisation', H.sanitizeMonthly(seed.monthly.slice(-95)) === null);
t('121 mois sont refusés par la sanitisation', H.sanitizeMonthly(seed.monthly.concat([{ ym: '2026-12', close: 130 }])) === null);

function altered(fn) { const x = clone(seed); fn(x); return x; }
t('mauvais ticker refusé', H.sanitizeAsset('actions', altered(x => { x.symbol = 'IWDA.L'; })) === null);
t('mauvais ISIN refusé', H.sanitizeAsset('actions', altered(x => { x.isin = 'FR001400U5Q4'; })) === null);
t('mauvaise devise refusée', H.sanitizeAsset('actions', altered(x => { x.currency = 'USD'; })) === null);
t('cours en chaîne refusé', H.sanitizeAsset('actions', altered(x => { x.latest.close = '131.27'; })) === null);
t('cours infini refusé', H.sanitizeAsset('actions', altered(x => { x.latest.close = Infinity; })) === null);
t('date calendaire impossible refusée', H.sanitizeAsset('actions', altered(x => { x.latest.date = '2026-02-30'; })) === null);
t('mois dupliqué refusé', H.sanitizeAsset('actions', altered(x => { x.monthly[10].ym = x.monthly[9].ym; })) === null);
t('mois manquant refusé', H.sanitizeAsset('actions', altered(x => { x.monthly.splice(10, 1); x.monthly.push({ ym: '2026-12', close: 130 }); })) === null);
t('cours courant dans le même mois que la dernière clôture refusé', H.sanitizeAsset('actions', altered(x => { x.latest.date = '2026-11-28'; })) === null);
t('trou de calendrier entre historique et cours refusé', H.sanitizeAsset('actions', altered(x => { x.latest.date = '2027-01-15'; })) === null);
t('nom HTML distant ignoré au profit de l\'identité canonique', H.sanitizeAsset('actions', altered(x => { x.name = '<img src=x onerror=alert(1)>'; })).name === H.PROXIES.actions.name);

const badPayload = clone(payload);
badPayload.assets.actions.currency = 'USD';
t('un actif contradictoire invalide tout le payload', H.sanitizePayload(badPayload) === null);
const unknownPayload = clone(payload);
unknownPayload.assets.constructor = unknownPayload.assets.actions;
t('clé d\'actif héritée ou inconnue refusée', H.sanitizePayload(unknownPayload) === null);
throws(() => V.exactKeys({ version: 1, generatedAt: 'x', assets: {}, warnings: [], reserve: 1000 }, ['version', 'generatedAt', 'assets', 'warnings'], 'test'), 'validateur : clé personnelle supplémentaire refusée');
throws(() => V.walkKeys({ data: { paliersDone: { p5: true } } }), 'validateur : paliers personnels refusés récursivement');
t('seed sans clés personnelles', (() => { try { V.walkKeys(payload); return true; } catch (e) { return false; } })());

// ---------- Fraîcheur ----------
t('fraîcheur à 10 jours acceptée', H.evaluateAsset('actions', seed, Date.parse('2027-01-02T12:00:00Z')).status === 'ok');
const stale = H.evaluateAsset('actions', seed, Date.parse('2027-01-03T12:00:00Z'));
t('fraîcheur à 11 jours = périmé, aucun signal', stale.status === 'perime' && stale.reason === 'perime');
const future = H.evaluateAsset('actions', seed, Date.parse('2026-12-22T12:00:00Z'));
t('date future refusée', future.status === 'insuffisant' && future.reason === 'date_future_ou_invalide');

// ---------- Croisement avec la conjoncture, sans nouveau score ----------
function fakeEval(signal, confirmation) {
  return { status: 'ok', metrics: { signal, confirmation, percentile: signal === 'bas' ? 20 : signal === 'haut' ? 80 : 50 } };
}
let cross = H.crossRead('actions', fakeEval('bas', 'sans_confirmation'), { timingScore: 80 });
t('bas sans stabilisation = à confirmer même si conjoncture favorable', cross.status === 'a_confirmer');
cross = H.crossRead('actions', fakeEval('bas', 'stabilisation'), { timingScore: 80 });
t('bas stabilisé + conjoncture favorable = terrain à étudier', cross.status === 'favorable' && cross.score === 80);
cross = H.crossRead('actions', fakeEval('bas', 'stabilisation'), { timingScore: 40 });
t('bas stabilisé + conjoncture défavorable = contradictoire', cross.status === 'contradictoire');
cross = H.crossRead('actions', fakeEval('haut', null), { timingScore: 80 });
t('haut + conjoncture favorable = contradictoire', cross.status === 'contradictoire');
cross = H.crossRead('actions', fakeEval('haut', null), { timingScore: 40 });
t('haut + conjoncture défavorable = prudent et aucune vente', cross.status === 'prudent' && cross.text.indexOf('aucune vente') !== -1);
cross = H.crossRead('actions', fakeEval('norme', null), { timingScore: 50 });
t('norme = pas de signal historique seul', cross.status === 'neutre');
cross = H.crossRead('actions', fakeEval('bas', 'stabilisation'), {});
t('score conjoncturel absent = croisement indisponible', cross.status === 'insuffisant');
cross = H.crossRead('actions', stale, { timingScore: 80 });
t('données périmées = aucun signal', cross.status === 'insuffisant');
t('actions utilisent le timing existant, pas un nouveau score', H.conjonctureScore('actions', { score: 10, timingScore: 44 }) === 44);

// ---------- Carry pour monétaire et SCPI ----------
const monetary = H.carryRead('monetaire', { bceDepot: 2.75, inflZE: 3.7 });
t('monétaire : carry réel calculé et moyenne de cours écartée', monetary.status === 'carry' && near(monetary.value, -0.95) && monetary.text.indexOf('Pas de moyenne de cours') !== -1);
const property = H.carryRead('immo', { imoRendement: 5, oat10: 4.5 });
t('SCPI : marge de carry calculée avec frais et liquidité rappelés', property.status === 'carry' && near(property.value, 0.5) && property.text.indexOf('liquidité') !== -1);
t('carry incomplet = données insuffisantes', H.carryRead('immo', {}).status === 'insuffisant');

// ---------- Générateur Yahoo : transformation pure ----------
t('date dans le fuseau de la place', F.dateInTimeZone(Date.UTC(2026, 0, 1, 23, 30) / 1000, 'Europe/Paris') === '2026-01-02' && F.dateInTimeZone(Date.UTC(2026, 0, 1, 23, 30) / 1000, 'UTC') === '2026-01-01');
function yahooFixture(currency) {
  const monthly = monthlySeries('2016-12', 120, i => 100 + i * 0.25);
  const records = monthly.map((r, i) => ({ date: r.ym + '-15', close: r.close }));
  records.push({ date: '2026-12-23', close: 131.27 });
  return { chart: { error: null, result: [{ meta: { currency: currency || 'EUR', exchangeTimezoneName: 'UTC' },
    timestamp: records.map(r => Date.parse(r.date + 'T12:00:00Z') / 1000),
    indicators: { quote: [{ close: records.map(r => r.close) }] } }] } };
}
const generated = F.buildAssetFromChart('actions', yahooFixture('EUR'));
t('générateur : 120 mois complets et cours courant séparé', generated.monthly.length === 120 && generated.monthly[119].ym === '2026-11' && generated.latest.date === '2026-12-23');
t('générateur : calcul du bloc produit valide', H.evaluateAsset('actions', generated, Date.parse('2026-12-25T12:00:00Z')).status === 'ok');
const preciseFixture = yahooFixture('EUR');
const preciseClose = 131.2700042724609;
preciseFixture.chart.result[0].indicators.quote[0].close[preciseFixture.chart.result[0].indicators.quote[0].close.length - 1] = preciseClose;
const preciseGenerated = F.buildAssetFromChart('actions', preciseFixture);
t('générateur : cours courant arrondi au centime comme data-daily.json',
  preciseGenerated.latest.close === 131.27 && preciseGenerated.latest.close === Math.round(preciseClose * 100) / 100);
const candidateDate = '2026-12-25T12:00:00Z';
t('validation isolée : le seed IWDA recoupé est accepté', F.validateCandidate('actions', seed, candidateDate).symbol === 'IWDA.AS');
const preciseSeed = altered(x => { x.latest.close = preciseClose; });
throws(() => F.validateCandidate('actions', preciseSeed, candidateDate), 'validation isolée : un cours IWDA non recoupé est refusé');
throws(() => F.validateCandidate('actions', generated, candidateDate), 'validation isolée : une série IWDA synthétique contradictoire est refusée');
const generatedBonds = F.buildAssetFromChart('obligations', yahooFixture('EUR'));
t('validation isolée : un proxy obligataire valide ne dépend pas du recoupement IWDA',
  F.validateCandidate('obligations', generatedBonds, candidateDate).symbol === 'IEGA.AS');
throws(() => F.buildAssetFromChart('actions', yahooFixture('USD')), 'générateur : devise Yahoo incohérente bloquée');
const jump = yahooFixture('EUR');
jump.chart.result[0].indicators.quote[0].close[jump.chart.result[0].indicators.quote[0].close.length - 1] = 10000;
throws(() => F.buildAssetFromChart('actions', jump), 'générateur : saut quotidien invraisemblable bloqué');

// ---------- Validateur du fichier livré ----------
const summary = V.validate();
t('validateur : seed IWDA accepté', summary.length === 1 && summary[0].symbol === 'IWDA.AS' && summary[0].months === 120);

console.log('\nRésultat test-historique : ' + passed + '/' + (passed + failed) + ' verts, ' + failed + ' échec(s).');
if (failed) process.exit(1);
