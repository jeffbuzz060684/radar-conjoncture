#!/usr/bin/env node
"use strict";
// Vérifie que l'artifact est exactement celui qui a passé les tests, sans fichier ajouté.
const fs = require("fs");
const path = require("path");
const BUILD = require("./build-dist.js");
const CSP = require("./csp.js");
const REQUIRED_CHECK_IDS = require("./checks.js").IDS;
const ROOT = path.join(__dirname, "..");
function fail(msg) { throw new Error(msg); }
function walk(dir, base, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = base ? base + "/" + entry.name : entry.name;
    if (entry.isDirectory()) walk(abs, rel, out);
    else out.push(rel);
  }
  return out;
}
function verifyDist(root, dist, env) {
  root = path.resolve(root || ROOT); dist = path.resolve(dist || path.join(root, "dist"));
  env = env || process.env;
  const manifestPath = path.join(dist, "deployment-manifest.json");
  if (!fs.existsSync(manifestPath)) fail("deployment-manifest.json absent");
  const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!m || m.app !== "radar-conjoncture" || m.algorithm !== "sha256") fail("manifeste invalide");
  const expectedSha = BUILD.sourceSha(env);
  if (m.sourceSha !== expectedSha) fail("SHA du manifeste " + m.sourceSha + " != SHA vérifié " + expectedSha);
  if (env.REQUIRE_SOURCE_SHA === "1" && !/^[0-9a-f]{40}$/.test(m.sourceSha)) fail("un SHA Git exact est obligatoire pour ce déploiement");
  const actual = walk(dist, "", []).filter(n => n !== "deployment-manifest.json").sort();
  const declared = Object.keys(m.files || {}).sort();
  if (JSON.stringify(actual) !== JSON.stringify(declared)) fail("fichiers de dist différents du manifeste : ajout, retrait ou renommage");
  const hashes = {};
  for (const name of actual) {
    if (name.startsWith("/") || name.split("/").includes("..")) fail("chemin unsafe : " + name);
    hashes[name] = BUILD.sha256(fs.readFileSync(path.join(dist, name)));
    if (hashes[name] !== m.files[name]) fail("empreinte différente : " + name);
  }
  if (BUILD.payloadHash(hashes) !== m.payloadSha256) fail("empreinte globale du payload invalide");
  const versions = BUILD.deriveVersions(dist);
  for (const k of ["version", "patrimoineVersion", "cache"]) if (versions[k] !== m[k]) fail("version incohérente : " + k);
  const report = JSON.parse(fs.readFileSync(path.join(dist, "verification-report.json"), "utf8"));
  if (!report || report.status !== "passed" || !Array.isArray(report.checks) || !report.checks.length || report.checks.some(c => c.status !== "passed")) fail("rapport de tests absent ou non vert");
  if (report.sourceSha !== m.sourceSha) fail("rapport de tests exécuté sur un SHA différent de l'artifact");
  if (!/^[0-9a-f]{64}$/.test(String(m.sourceFingerprint || "")) || report.sourceFingerprint !== m.sourceFingerprint) fail("empreinte des sources absente ou différente entre le rapport et le manifeste");
  for (const id of REQUIRED_CHECK_IDS) if (!report.checks.some(c => c.id === id && c.status === "passed")) fail("contrôle requis absent du rapport : " + id);
  const sw = fs.readFileSync(path.join(dist, "sw.js"), "utf8");
  const shellMatch = /var SHELL = (\[[^\n]+\]);/.exec(sw);
  if (!shellMatch) fail("SHELL du service worker illisible");
  const shell = JSON.parse(shellMatch[1]);
  for (const raw of shell) {
    const name = String(raw).replace(/^\.\//, "");
    if (!name) continue;
    if (!fs.existsSync(path.join(dist, name))) fail("fichier SHELL absent de dist : " + name);
  }
  const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const csp = CSP.verifyCsp(html);
  if (!m.csp || m.csp.mode !== "script-src-self-sha256" || JSON.stringify(m.csp.inlineHashes) !== JSON.stringify(csp.hashes)) {
    fail("manifeste CSP absent ou différent des scripts publiés");
  }
  const scripts = /<script\s+src="([^"]+)"><\/script>/g;
  let match;
  while ((match = scripts.exec(html))) {
    if (/^https?:/i.test(match[1])) continue;
    if (!fs.existsSync(path.join(dist, match[1]))) fail("script HTML absent de dist : " + match[1]);
  }
  const webmanifest = JSON.parse(fs.readFileSync(path.join(dist, "manifest.webmanifest"), "utf8"));
  for (const icon of webmanifest.icons || []) if (!fs.existsSync(path.join(dist, icon.src))) fail("icône absente : " + icon.src);
  return { manifest: m, files: actual.length, checks: report.checks.length };
}
if (require.main === module) {
  try {
    const dist = process.argv[2] || path.join(ROOT, "dist");
    const r = verifyDist(ROOT, dist);
    console.log("Artifact vérifié : " + r.files + " fichiers, " + r.checks + " contrôles verts, SHA " + r.manifest.sourceSha + ", payload " + r.manifest.payloadSha256);
  } catch (e) { console.error("ARTIFACT REFUSÉ : " + e.message); process.exit(1); }
}
module.exports = { verifyDist: verifyDist, walk: walk };
