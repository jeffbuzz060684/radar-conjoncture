#!/usr/bin/env node
"use strict";
// Tests de la couverture des cotations : ok technique != couverture complète.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const CAC = require(path.join(ROOT, "cac.js"));
const FQ = require(path.join(ROOT, "tools", "fetch-quotes.js"));
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function eq(a, b, label) {
  const good = JSON.stringify(a) === JSON.stringify(b);
  if (!good) console.error("❌ " + label + " : attendu " + JSON.stringify(b) + ", reçu " + JSON.stringify(a));
  good ? pass++ : fail++;
}
function row(y, px, t) { return { y: y, n: y, mn: y, g: "cac40", px: px === undefined ? 100 : px, t: t === undefined ? 1767225600 : t }; }
function fixture(source) {
  return {
    updated: "2026-12-26T01:46:07Z", source: source || "Yahoo Finance", ok: true,
    idx: { px: 8000, name: "SBF 120" }, list: [row("A.PA"), row("B.PA"), row("C.PA")], missing: [], n: 3,
    universe: ["A.PA", "B.PA", "C.PA"]
  };
}
const sbf = { list: ["A.PA", "B.PA", "C.PA"].map(y => ({ y: y })) };

{
  const q = fixture(), c = CAC.quoteCoverage(q, sbf);
  eq([c.status, c.coverageStatus, c.mode], ["complet", "complet", "principal"], "Yahoo complet : statut complet");
  eq([c.expected, c.quoted, c.missing, c.coveragePct], [3, 3, 0, 100], "Yahoo complet : 3/3");
  ok(c.unionExact && c.compositionVerified && !c.okConflict && c.timestampMissing === 0, "Yahoo complet : union, recoupement et horodatage valides");
}
{
  const q = fixture(); q.list.pop(); q.missing = ["C.PA"]; q.n = 2;
  const c = CAC.quoteCoverage(q, sbf);
  eq([c.status, c.coverageStatus, c.quoted, c.missing], ["partiel", "partiel", 2, 1], "Yahoo partiel malgré ok=true");
  ok(c.unionExact && c.okConflict, "partiel : union exacte mais conflit ok/couverture explicitement détecté");
}
{
  const q = fixture("TradingView (repli — Yahoo indisponible)"); q.idx.name = "CAC 40 (repli)";
  const c = CAC.quoteCoverage(q, sbf);
  eq([c.status, c.coverageStatus, c.mode], ["secours", "complet", "secours"], "repli TradingView distinct d'une couverture complète");
}
{
  const q = fixture(); q.missing = ["A.PA"];
  const c = CAC.quoteCoverage(q, sbf);
  ok(!c.unionExact && c.overlap.join(",") === "A.PA", "chevauchement list/missing refusé");
}
{
  const q = fixture(); q.list.push(row("A.PA"));
  const c = CAC.quoteCoverage(q, sbf);
  ok(!c.unionExact && c.duplicates.join(",") === "A.PA", "doublon de cotation refusé");
}
{
  const q = fixture(); q.missing = ["C.PA", "C.PA"]; q.list.pop();
  const c = CAC.quoteCoverage(q, sbf);
  ok(!c.unionExact && c.missingDuplicates.join(",") === "C.PA", "doublon de manquant refusé");
}
{
  const q = fixture(); q.list.pop();
  const c = CAC.quoteCoverage(q, sbf);
  ok(!c.unionExact && c.unaccounted.join(",") === "C.PA", "valeur ni cotée ni déclarée manquante détectée");
}
{
  const q = fixture(); q.list.push(row("XX.PA")); q.universe.push("XX.PA");
  const c = CAC.quoteCoverage(q, sbf);
  ok(!c.unionExact && c.unexpected.join(",") === "XX.PA", "ticker étranger à sbf120 détecté même s'il est dans universe");
}
{
  const q = fixture(); q.list[1].px = null; q.list[1].t = null; q.list[2].t = null;
  const c = CAC.quoteCoverage(q, sbf);
  eq([c.listed, c.quoted, c.timestamped, c.timestampMissing], [3, 2, 1, 2], "cours invalide et horodatages null comptés séparément");
  eq(c.coverageStatus, "partiel", "cours invalide : couverture non complète");
}
{
  const q = fixture(); delete q.universe;
  const c = CAC.quoteCoverage(q, null);
  ok(!c.referenceProvided && !c.unionExact && c.expected === null && c.coverageStatus === "partiel", "sans univers, aucune couverture prétendument vérifiée");
}
{
  const q = fixture(); q.n = 999; delete q.universe; delete q.coverage;
  const out = FQ.finalizeQuotes(q, sbf);
  eq(out.n, 3, "finalizeQuotes corrige n depuis list");
  eq(out.universe, ["A.PA", "B.PA", "C.PA"], "finalizeQuotes embarque la composition");
  ok(out.coverage.unionExact && out.coverage.compositionVerified && out.coverage.status === "complet", "finalizeQuotes recalcule la couverture depuis sbf120");
}
{
  const q = JSON.parse(fs.readFileSync(path.join(ROOT, "quotes.json"), "utf8"));
  const realSbf = JSON.parse(fs.readFileSync(path.join(ROOT, "sbf120.json"), "utf8"));
  const c = CAC.quoteCoverage(q, realSbf);
  eq([c.expected, c.quoted, c.missing], [realSbf.list.length, q.list.length, realSbf.list.length - q.list.length], "fichier réel : couverture recalculée depuis la composition, sans effectif figé");
  ok(c.unionExact && c.referenceProvided && c.compositionVerified, "fichier réel : union exacte avec sbf120");
  eq(q.coverage.status, c.status, "fichier réel : statut stocké identique au recalcul");
  eq(q.coverage.coverageStatus, c.coverageStatus, "fichier réel : couverture stockée identique au recalcul");
  eq(q.coverage.timestampMissing, c.timestampMissing, "fichier réel : horodatages manquants recalculés");
  eq(q.coverage.actualMissingTickers, c.actualMissingTickers, "fichier réel : liste des manquants explicite et à jour");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  ok(html.includes("CAC.quoteCoverage(q, null)") && html.includes("ne signifie pas relevé complet") && html.includes("mode secours TradingView"), "UI : avertissements indépendants de q.ok");
}

console.log("\n" + pass + " verts, " + fail + " échecs");
if (fail) process.exit(1);
console.log("✅ Harnais couverture des cotations OK");
