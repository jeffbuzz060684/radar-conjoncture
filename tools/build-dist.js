#!/usr/bin/env node
"use strict";
// Build déterministe : liste blanche explicite, aucun fichier de travail ni workflow dans Pages.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const CSP = require("./csp.js");
const REQUIRED_CHECK_IDS = require("./checks.js").IDS;
const ROOT = path.join(__dirname, "..");
const REQUIRED = [
  "index.html", "logic.js", "historique.js", "cac.js", "fundamentals.js", "scanner.js", "auto.js", "trust.js", "vehicles.js",
  "manifest.webmanifest", "sw.js", "icon.svg", "icon-192.png", "icon-512.png",
  "data.json", "data-daily.json", "data-serie.json", "data-historique.json",
  "quotes.json", "sbf120.json", "screen-log.json", "ops.json", "targets-cache.json",
  "etf-catalogue.json", "etf-catalogue-seed.json", "pea-fallback.json",
  "VERSION.md", "README.md", "verification-report.json"
];
const OPTIONAL = ["etf-details.json"];
const PUBLIC_NAMES = REQUIRED.concat(OPTIONAL);
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function deriveVersions(root) {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const badge = /<span class="badge">[\s\S]*?<b>(v\d+\.\d+(?:\.\d+)?)<\/b>/.exec(html);
  const pat = /var APP_VERSION = "(v\d+\.\d+(?:\.\d+)?)";/.exec(html);
  const cache = /var CACHE = "(radar-v\d+)";/.exec(sw);
  if (!badge || !pat || !cache) throw new Error("version globale, version Patrimoine ou cache SW introuvable");
  return { version: badge[1], patrimoineVersion: pat[1], cache: cache[1] };
}
function sourceSha(env) {
  env = env || process.env;
  const value = String(env.SOURCE_SHA || env.GITHUB_SHA || "LOCAL");
  if (value !== "LOCAL" && !/^[0-9a-f]{40}$/i.test(value)) throw new Error("SHA source invalide : " + value);
  return value.toLowerCase();
}
function payloadHash(files) {
  const canonical = Object.keys(files).sort().map(name => name + "\0" + files[name] + "\n").join("");
  return sha256(Buffer.from(canonical, "utf8"));
}
// Empreinte des sources qui peuvent influencer les tests ou l'artifact. Le rapport
// généré et les répertoires de build sont exclus pour éviter toute auto-référence.
function sourceFingerprint(root) {
  root = path.resolve(root || ROOT);
  const files = [];
  function walk(dir, relativeDir, recurse) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const absolute = path.join(dir, entry.name);
      const relative = relativeDir ? relativeDir + "/" + entry.name : entry.name;
      if (entry.isSymbolicLink()) throw new Error("lien symbolique refusé dans les sources : " + relative);
      if (entry.isDirectory()) {
        if (recurse || relative === "tools" || relative === ".github") walk(absolute, relative, true);
      } else if (entry.isFile()) {
        if (relative !== "verification-report.json") files.push(relative);
      }
    }
  }
  walk(root, "", false);
  const hash = crypto.createHash("sha256");
  for (const name of files.sort()) {
    hash.update(name, "utf8");
    hash.update("\0", "utf8");
    hash.update(fs.readFileSync(path.join(root, name)));
    hash.update("\0", "utf8");
  }
  return hash.digest("hex");
}
function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel));
}
function lstatOrNull(file) {
  try { return fs.lstatSync(file); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
}
function assertSafeOutDir(root, outDir) {
  const rootAbs = path.resolve(root || ROOT);
  const outAbs = path.resolve(outDir || path.join(rootAbs, "dist"));
  const rootStat = lstatOrNull(rootAbs);
  if (!rootStat || !rootStat.isDirectory()) throw new Error("racine source absente ou non répertoire");
  const rootReal = fs.realpathSync(rootAbs);
  const fsRoot = path.parse(outAbs).root;
  if (outAbs === fsRoot) throw new Error("dist ne peut pas être la racine du filesystem");
  // Refuse la source, son ancêtre et tout chemin qui la contient, avant toute suppression.
  if (isInside(outAbs, rootAbs)) throw new Error("dist ne peut pas remplacer la source ou l'un de ses ancêtres");
  // Un lien symbolique, même sur un ancêtre existant, peut rediriger la suppression hors du dossier prévu.
  let current = fsRoot;
  const parts = path.relative(fsRoot, outAbs).split(path.sep).filter(Boolean);
  for (const part of parts) {
    current = path.join(current, part);
    const stat = lstatOrNull(current);
    if (stat && stat.isSymbolicLink()) throw new Error("dist ne peut pas traverser un lien symbolique : " + current);
  }
  const outStat = lstatOrNull(outAbs);
  if (outStat && !outStat.isDirectory()) throw new Error("dist existe mais n'est pas un répertoire");
  let ancestor = outAbs;
  while (!lstatOrNull(ancestor) && ancestor !== path.dirname(ancestor)) ancestor = path.dirname(ancestor);
  const ancestorStat = lstatOrNull(ancestor);
  if (!ancestorStat || !ancestorStat.isDirectory()) throw new Error("parent de dist absent ou non répertoire");
  const resolvedOut = path.join(fs.realpathSync(ancestor), path.relative(ancestor, outAbs));
  if (resolvedOut === path.parse(resolvedOut).root || isInside(resolvedOut, rootReal)) {
    throw new Error("chemin réel de dist dangereux pour la source");
  }
  return outAbs;
}
function readManifestForCleaning(outDir) {
  const manifestPath = path.join(outDir, "deployment-manifest.json");
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); }
  catch (e) { throw new Error("répertoire dist non vide sans manifeste Radar lisible"); }
  if (!manifest || manifest.app !== "radar-conjoncture" || manifest.algorithm !== "sha256" ||
      !manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files) ||
      !Object.keys(manifest.files).length || !/^[0-9a-f]{64}$/.test(String(manifest.payloadSha256 || ""))) {
    throw new Error("manifeste Radar invalide pour le nettoyage de dist");
  }
  const entries = fs.readdirSync(outDir);
  const declared = Object.keys(manifest.files);
  const allowed = new Set(declared.concat(["deployment-manifest.json"]));
  const unknown = entries.filter(name => !allowed.has(name));
  if (unknown.length) throw new Error("fichier inconnu dans dist, suppression refusée : " + unknown.join(", "));
  const actual = Object.create(null);
  for (const name of declared) {
    if (!PUBLIC_NAMES.includes(name) || name !== path.basename(name) || name.includes("/") || name.includes("\\")) {
      throw new Error("nom de fichier invalide dans le manifeste : " + name);
    }
    const file = path.join(outDir, name);
    const stat = lstatOrNull(file);
    if (!stat || !stat.isFile() || stat.isSymbolicLink()) throw new Error("fichier déclaré absent ou non régulier : " + name);
    const expected = manifest.files[name];
    if (!/^[0-9a-f]{64}$/.test(String(expected))) throw new Error("empreinte invalide dans le manifeste : " + name);
    const real = sha256(fs.readFileSync(file));
    if (real !== expected) throw new Error("fichier dist modifié, nettoyage refusé : " + name);
    actual[name] = real;
  }
  if (payloadHash(actual) !== manifest.payloadSha256) throw new Error("empreinte globale du manifeste invalide");
  return { manifestPath: manifestPath, declared: declared };
}
function cleanOutputDir(root, outDir) {
  const rootAbs = path.resolve(root || ROOT);
  const outAbs = assertSafeOutDir(rootAbs, outDir);
  if (!lstatOrNull(outAbs)) {
    fs.mkdirSync(outAbs, { recursive: true });
    return;
  }
  if (!fs.readdirSync(outAbs).length) return;
  // On ne supprime jamais récursivement un répertoire non vide : seulement un ancien build dont chaque octet est vérifié.
  const old = readManifestForCleaning(outAbs);
  for (const name of old.declared) fs.unlinkSync(path.join(outAbs, name));
  fs.unlinkSync(old.manifestPath);
}
function buildDist(root, outDir, env) {
  root = path.resolve(root || ROOT); outDir = assertSafeOutDir(root, outDir || path.join(root, "dist"));
  const reportPath = path.join(root, "verification-report.json");
  if (!fs.existsSync(reportPath)) throw new Error("verification-report.json absent : exécuter tools/verify-all.js avant le build");
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  if (!report || report.status !== "passed" || !Array.isArray(report.checks) || !report.checks.length || report.checks.some(c => c.status !== "passed")) {
    throw new Error("le rapport de vérification n'est pas vert");
  }
  const expectedSha = sourceSha(env);
  if (report.sourceSha !== expectedSha) throw new Error("le rapport vert appartient à un autre SHA que le build");
  const actualSourceFingerprint = sourceFingerprint(root);
  if (!/^[0-9a-f]{64}$/.test(String(report.sourceFingerprint || "")) || report.sourceFingerprint !== actualSourceFingerprint) {
    throw new Error("le rapport vert ne correspond pas aux sources actuelles : relancer verify-all.js après toute modification");
  }
  for (const id of REQUIRED_CHECK_IDS) {
    if (!report.checks.some(c => c.id === id && c.status === "passed")) throw new Error("contrôle requis absent du rapport : " + id);
  }
  // Préflight complet avant de toucher à l'ancien artifact : une source absente ne doit pas détruire le dernier build valide.
  const buffers = Object.create(null);
  const files = Object.create(null);
  let cspMeta = null;
  for (const name of REQUIRED.concat(OPTIONAL)) {
    const src = path.join(root, name);
    if (!fs.existsSync(src)) {
      if (OPTIONAL.includes(name)) continue;
      throw new Error("fichier public requis absent : " + name);
    }
    let buf = fs.readFileSync(src);
    if (name === "index.html") {
      const injected = CSP.injectCsp(buf.toString("utf8"));
      buf = Buffer.from(injected.html, "utf8");
      cspMeta = { mode: "script-src-self-sha256", inlineHashes: injected.hashes };
    }
    buffers[name] = buf;
    files[name] = sha256(buf);
  }
  const versions = deriveVersions(root);
  const manifest = Object.assign({
    app: "radar-conjoncture", sourceSha: expectedSha, algorithm: "sha256",
    sourceFingerprint: actualSourceFingerprint,
    payloadSha256: payloadHash(files), files: files,
    csp: cspMeta || { mode: "absent" }
  }, versions);
  cleanOutputDir(root, outDir);
  fs.mkdirSync(outDir, { recursive: true });
  for (const name of Object.keys(buffers)) fs.writeFileSync(path.join(outDir, name), buffers[name]);
  fs.writeFileSync(path.join(outDir, "deployment-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}
if (require.main === module) {
  try {
    const out = process.argv[2] || path.join(ROOT, "dist");
    const m = buildDist(ROOT, out);
    console.log("Build dist OK : " + m.version + " / " + m.cache + " / SHA " + m.sourceSha + " / " + Object.keys(m.files).length + " fichiers");
    console.log("Empreinte payload : " + m.payloadSha256);
  } catch (e) { console.error("BUILD ÉCHOUÉ : " + e.message); process.exit(1); }
}
module.exports = { REQUIRED: REQUIRED, OPTIONAL: OPTIONAL, sha256: sha256, payloadHash: payloadHash, sourceFingerprint: sourceFingerprint, deriveVersions: deriveVersions, sourceSha: sourceSha, assertSafeOutDir: assertSafeOutDir, cleanOutputDir: cleanOutputDir, buildDist: buildDist };
