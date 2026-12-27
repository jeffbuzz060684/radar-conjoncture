#!/usr/bin/env node
"use strict";
// Tests du centre de confiance : lectures partielles, fraîcheur, aperçu sans écriture
// et chargement paresseux dans une VM qui rejoue le script navigateur réel.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Trust = require("../trust.js");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function throws(fn, label) { let yes = false; try { fn(); } catch (e) { yes = true; } ok(yes, label); }
const NOW = Date.parse("2026-12-26T12:00:00Z");
const SHA = "0123456789abcdef0123456789abcdef01234567";
function healthy(now) {
  const at = typeof now === "number" ? now : Date.now();
  const iso = hoursAgo => new Date(at - hoursAgo * 3600000).toISOString();
  return {
    "deployment-manifest.json": { ok: true, data: { version: "v11.4", patrimoineVersion: "v12.2", cache: "radar-v52", sourceSha: SHA, payloadSha256: "abc", files: { "index.html": "x" } } },
    "verification-report.json": { ok: true, data: { status: "passed", sourceSha: SHA, checks: [{ id: "syntax", status: "passed" }, { id: "test-auto", status: "passed" }] } },
    "quotes.json": { ok: true, data: { updated: iso(1), ok: true, missing: [], coverage: { expected: 120, quoted: 120, coveragePct: 100, mode: "yahoo", coverageStatus: "complet" } } },
    "etf-catalogue.json": { ok: true, data: { meta: { fetchedAt: iso(6), seed: false, counts: { total: 3400, pea: 500 } }, funds: [] } },
    "data-historique.json": { ok: true, data: { generatedAt: iso(2), assets: { actions: {} }, warnings: [] } }
  };
}
function sampleSanitized() {
  return { data: { envelopes: [
    { name: "PEA <b>texte</b>", assets: [{ quantity: 2, currentPrice: 100 }, { quantity: 1, currentPrice: 50 }] },
    { name: "Livret A", assets: [{ quantity: 3, currentPrice: 10 }] }
  ], snapshots: [{ date: "2026-12-26", total: 280 }] }, versements: [{ label: "DCAM", montant: 1000 }], warnings: ["Avertissement test"], stats: { envelopes: 2, assets: 3 } };
}

async function main() {
  ok(Trust.FILES.length === 5 && Trust.FILES.includes("deployment-manifest.json"), "cinq sources publiques lues séparément");
  let summary = Trust.summarize(healthy(NOW), NOW);
  ok(summary.level === "ok" && summary.rows.length === 5 && summary.warnings.length === 0, "payload sain : cinq lignes et aucun avertissement");

  const partial = healthy(NOW);
  partial["quotes.json"] = { ok: false, error: "HTTP 503" };
  summary = Trust.summarize(partial, NOW);
  ok(summary.level === "error" && summary.rows.length === 5 && summary.rows.some(r => r.name === "quotes.json" && r.status === "indisponible") && summary.rows.some(r => r.name === "data-historique.json" && r.status === "lu"), "échec partiel visible sans masquer les autres lectures");

  const mismatch = healthy(NOW);
  mismatch["verification-report.json"].data.sourceSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  summary = Trust.summarize(mismatch, NOW);
  ok(summary.level === "error" && summary.warnings.some(w => /SHA testé/.test(w.text)), "SHA de test différent du manifeste bloquant");

  const degraded = healthy(NOW);
  degraded["quotes.json"].data.coverage = { expected: 120, quoted: 113, coveragePct: 94.2, mode: "secours", coverageStatus: "partiel" };
  degraded["quotes.json"].data.missing = ["MT.PA"];
  degraded["etf-catalogue.json"].data.meta.seed = true;
  degraded["data-historique.json"].data.generatedAt = new Date(NOW - 6 * 86400000).toISOString();
  summary = Trust.summarize(degraded, NOW);
  ok(summary.level === "warn" && summary.warnings.some(w => /secours ou couverture partielle/.test(w.text)) && summary.warnings.some(w => /seed limité/.test(w.text)) && summary.warnings.some(w => /relevé ancien/.test(w.text)), "secours, seed et fraîcheur dégradée explicitement signalés");

  const failedReport = healthy(NOW);
  failedReport["verification-report.json"].data.status = "failed";
  failedReport["verification-report.json"].data.checks[1].status = "failed";
  ok(Trust.summarize(failedReport, NOW).level === "error", "rapport rouge bloquant");
  const noManifest = healthy(NOW);
  noManifest["deployment-manifest.json"] = { ok: false, error: "HTTP 404" };
  ok(Trust.summarize(noManifest, NOW).level === "warn", "manifeste absent hors dist signalé sans effacer les autres contrôles");
  const future = healthy(NOW);
  future["quotes.json"].data.updated = new Date(NOW + 2 * 86400000).toISOString();
  ok(Trust.summarize(future, NOW).level === "error", "date future incohérente bloquante");

  const preview = Trust.previewPatrimoine(sampleSanitized());
  ok(preview.total === 280 && preview.envelopes.length === 2 && preview.assets === 3 && preview.snapshots === 1 && preview.versements === 1, "aperçu : comptes, actifs, photos, versements et total recalculés");
  ok(preview.envelopes[0].name === "PEA <b>texte</b>" && preview.warnings.length === 1, "noms et warnings conservés comme données, sans HTML exécutable");

  let stored = "original", applies = 0;
  const controller = Trust.makeRestoreController({
    prepare: function (text) { if (text === "bad") throw new Error("JSON invalide"); return sampleSanitized(); },
    apply: function (prepared, options) { applies++; if (!options.confirm()) throw new Error("confirmation absente"); stored = "remplacé"; return { ok: true, stats: { envelopes: 2, assets: 3 } }; }
  });
  controller.preview("good");
  ok(applies === 0 && stored === "original" && controller.hasPending(), "aperçu sans aucun appel à apply ni écriture");
  controller.cancel();
  ok(applies === 0 && stored === "original" && !controller.hasPending(), "annulation sans écriture");
  controller.preview("good");
  throws(() => controller.preview("bad"), "second fichier invalide refusé");
  ok(!controller.hasPending() && applies === 0, "aperçu invalide ne laisse aucun ancien payload confirmable");
  controller.preview("good");
  const applied = controller.confirm();
  ok(applied.ok === true && applies === 1 && stored === "remplacé" && !controller.hasPending(), "confirmation unique applique une seule fois après l'aperçu");
  throws(() => controller.confirm(), "double confirmation impossible sans nouvel aperçu");

  // VM navigateur minimale : le script réel ne doit fetch qu'à l'ouverture des Réglages.
  function mkEl() {
    return { children: [], handlers: {}, style: {}, dataset: {}, className: "", textContent: "", value: "", files: null,
      appendChild: function (child) { this.children.push(child); return child; },
      addEventListener: function (type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); },
      setAttribute: function () {}, click: function () { (this.handlers.click || []).forEach(fn => fn({ target: this })); }
    };
  }
  const ids = ["trustCenter", "trustStatus", "trustDetails", "trustPreview", "trustRestoreFile", "trustRefresh", "trustExportRadar", "trustExportPat"];
  const elements = {};
  ids.forEach(id => { elements[id] = mkEl(); });
  let fetches = 0;
  const browser = { document: { getElementById: id => elements[id] || null, createElement: () => mkEl() }, console: console,
    FileReader: function () {}, Date: Date,
    fetch: function (name) { fetches++; const data = healthy()[name]; return Promise.resolve({ ok: !!data, status: data ? 200 : 404, json: () => Promise.resolve(data ? data.data : {}) }); }
  };
  browser.window = browser;
  vm.createContext(browser);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "trust.js"), "utf8"), browser, { filename: "trust.js" });
  ok(fetches === 0 && !!browser.TrustCenter && !!browser.TrustCenter._controller, "script réel chargé sans aucun fetch initial");
  await browser.TrustCenter.open();
  ok(fetches === 5 && /Tous les contrôles lus sont cohérents/.test(elements.trustStatus.textContent), "ouverture des Réglages : cinq lectures puis synthèse saine");

  console.log("\n" + pass + " verts, " + fail + " échecs");
  if (fail) process.exit(1);
  console.log("✅ Centre de confiance et restauration prévisualisée OK");
}
main().catch(error => { console.error("❌ harnais trust interrompu : " + error.stack); process.exit(1); });
