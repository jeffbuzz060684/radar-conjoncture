/* Scanner ETF (Radar v10.0) — validation qualité des données AVANT déploiement.
 * Échec → exit 1 → pas de déploiement. Usage : node tools/validate-etf.js */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
let errors = [], warns = [];

function readJSON(p) { return JSON.parse(fs.readFileSync(p, "utf8")); }

function validateCatalogue(file, opts) {
  opts = opts || {};
  let j;
  try { j = readJSON(file); }
  catch (e) { errors.push(file + " : JSON illisible — " + e.message); return; }
  if (!j.meta) errors.push(file + " : meta manquant");
  if (!Array.isArray(j.funds)) { errors.push(file + " : funds doit être un tableau"); return; }
  if (j.funds.length === 0) errors.push(file + " : aucun fonds");
  const isSeed = j.meta && j.meta.seed === true;
  if (!isSeed && j.funds.length < 100) {
    errors.push(file + " : " + j.funds.length + " fonds seulement — un catalogue complet en fait > 1 000 (fetch partiel ?)");
  }
  const seen = new Set();
  for (const f of j.funds) {
    const id = f.isin || "(sans isin)";
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(f.isin || "")) {
      errors.push(file + " : ISIN invalide — " + id);
      continue;
    }
    if (seen.has(f.isin)) errors.push(file + " : ISIN dupliqué — " + f.isin);
    seen.add(f.isin);
    if (f.ter !== null && f.ter !== undefined && (f.ter < 0 || f.ter > 5))
      errors.push(f.isin + " : TER aberrant (" + f.ter + ")");
    if (f.sizeMln !== null && f.sizeMln !== undefined && (f.sizeMln < 0 || f.sizeMln > 2000000))
      errors.push(f.isin + " : encours aberrant (" + f.sizeMln + " M€)");
    const vols = f.vol || {};
    for (const k of Object.keys(vols)) {
      if (vols[k] !== null && vols[k] !== undefined && (vols[k] < 0 || vols[k] > 400))
        errors.push(f.isin + " : volatilité aberrante (" + k + "=" + vols[k] + ")");
    }
    if (f.holdings !== null && f.holdings !== undefined &&
        (!Number.isInteger(f.holdings) || f.holdings < 1))
      errors.push(f.isin + " : nb lignes aberrant (" + f.holdings + ")");
    if (f.instrument && ["ETF", "ETC", "ETN"].indexOf(f.instrument) < 0)
      errors.push(f.isin + " : instrument inconnu (" + f.instrument + ")");
    if (f.inception && !/^\d{4}-\d{2}-\d{2}$/.test(f.inception))
      errors.push(f.isin + " : date de création invalide (" + f.inception + ")");
    if (f.inception && (f.inception < "1990-01-01" || f.inception > "2027-12-31"))
      errors.push(f.isin + " : date de création aberrante (" + f.inception + ")");
  }
  const pea = j.funds.filter(f => f.pea === true).length;
  if (!isSeed && pea < 20) warns.push(file + " : seulement " + pea + " ETF PEA détectés (filtre pea=true a-t-il fonctionné ?)");
  console.log((isSeed ? "[seed] " : "[catalogue] ") + j.funds.length + " fonds, " + pea + " PEA — " + file);
}

function validateDetails(file) {
  if (!fs.existsSync(file)) { console.log("[details] absent — ignoré"); return; }
  let j;
  try { j = readJSON(file); }
  catch (e) { errors.push(file + " : JSON illisible — " + e.message); return; }
  const keys = Object.keys(j.funds || {});
  for (const isin of keys) {
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) errors.push("details : ISIN invalide — " + isin);
    const d = j.funds[isin];
    if (d.top10 && d.top10.length > 10) errors.push("details " + isin + " : > 10 lignes en top10");
    for (const h of (d.top10 || [])) {
      if (h.pct === null || h.pct === undefined || h.pct < 0 || h.pct > 100)
        errors.push("details " + isin + " : poids aberrant (" + h.name + " " + h.pct + ")");
    }
    if (d.srri !== null && d.srri !== undefined && (d.srri < 1 || d.srri > 7))
      errors.push("details " + isin + " : SRRI aberrant (" + d.srri + ")");
  }
  console.log("[details] " + keys.length + " fiches — " + file);
}

function validatePeaFallback(file) {
  if (!fs.existsSync(file)) return;
  let j;
  try { j = readJSON(file); }
  catch (e) { errors.push(file + " : JSON illisible"); return; }
  for (const i of (j.isins || [])) {
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(i)) errors.push("pea-fallback : ISIN invalide — " + i);
  }
  console.log("[pea-fallback] " + (j.isins || []).length + " ISIN");
}

validateCatalogue(path.join(ROOT, "etf-catalogue.json"));
validateCatalogue(path.join(ROOT, "etf-catalogue-seed.json"), { seed: true });
validateDetails(path.join(ROOT, "etf-details.json"));
validatePeaFallback(path.join(ROOT, "pea-fallback.json"));

for (const w of warns) console.log("⚠️  " + w);
if (errors.length) {
  for (const e of errors) console.error("❌ " + e);
  console.error("VALIDATION ÉCHOUÉE : " + errors.length + " erreur(s)");
  process.exit(1);
}
console.log("✅ Validation OK");
