#!/usr/bin/env node
"use strict";
// Tests du build reproductible et des artefacts hostiles, dans un répertoire temporaire.
const fs = require("fs");
const os = require("os");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const BUILD = require("./build-dist.js");
const VERIFY = require("./verify-dist.js");
const REQUIRED_CHECK_IDS = require("./checks.js").IDS;
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function throws(fn, label) { let yes = false; try { fn(); } catch (e) { yes = true; } ok(yes, label); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "radar-build-test-"));
const source = path.join(tmp, "source"), out1 = path.join(tmp, "out1"), out2 = path.join(tmp, "out2");
fs.mkdirSync(source);
const sha = "0123456789abcdef0123456789abcdef01234567";
const env = { SOURCE_SHA: sha, REQUIRE_SOURCE_SHA: "1" };
const report = { app: "radar-conjoncture", sourceSha: sha, status: "passed", checks: REQUIRED_CHECK_IDS.map(id => ({ id: id, command: "node tools/" + id + ".js", status: "passed", summary: [] })) };
try {
  for (const name of BUILD.REQUIRED) {
    if (name === "verification-report.json") continue;
    fs.copyFileSync(path.join(ROOT, name), path.join(source, name));
  }
  for (const name of BUILD.OPTIONAL) if (fs.existsSync(path.join(ROOT, name))) fs.copyFileSync(path.join(ROOT, name), path.join(source, name));
  report.sourceFingerprint = BUILD.sourceFingerprint(source);
  fs.writeFileSync(path.join(source, "verification-report.json"), JSON.stringify(report, null, 2) + "\n");
  throws(() => BUILD.assertSafeOutDir(source, source), "racine source refusée comme destination");
  throws(() => BUILD.assertSafeOutDir(source, tmp), "ancêtre de la source refusé comme destination");
  throws(() => BUILD.assertSafeOutDir(source, path.parse(source).root), "racine filesystem refusée comme destination");
  const notDir = path.join(tmp, "not-dir");
  fs.writeFileSync(notDir, "ne pas supprimer");
  throws(() => BUILD.assertSafeOutDir(source, notDir), "destination non répertoire refusée");
  const linkTarget = path.join(tmp, "link-target"), link = path.join(tmp, "link");
  fs.mkdirSync(linkTarget);
  fs.symlinkSync(linkTarget, link, "dir");
  throws(() => BUILD.assertSafeOutDir(source, link), "lien symbolique de destination refusé");
  const unknownOut = path.join(tmp, "unknown-out");
  fs.mkdirSync(unknownOut);
  fs.writeFileSync(path.join(unknownOut, "a-conserver.txt"), "hostile");
  throws(() => BUILD.cleanOutputDir(source, unknownOut), "répertoire externe non vide sans manifeste refusé");
  ok(fs.readFileSync(path.join(unknownOut, "a-conserver.txt"), "utf8") === "hostile", "fichier inconnu préservé après refus");
  const m1 = BUILD.buildDist(source, out1, env), m2 = BUILD.buildDist(source, out2, env);
  ok(JSON.stringify(m1) === JSON.stringify(m2), "deux builds successifs produisent un manifeste identique");
  const m1Again = BUILD.buildDist(source, out1, env);
  ok(JSON.stringify(m1Again) === JSON.stringify(m1), "rebuild sur un ancien artifact valide et identique");
  fs.writeFileSync(path.join(out1, "inconnu.txt"), "ne pas supprimer");
  throws(() => BUILD.cleanOutputDir(source, out1), "fichier inconnu dans un ancien build refusé");
  ok(fs.existsSync(path.join(out1, "inconnu.txt")), "ancien build préservé quand un fichier inconnu apparaît");
  fs.rmSync(path.join(out1, "inconnu.txt"));
  const tamperedPath = path.join(out2, "index.html"), tamperedOriginal = fs.readFileSync(tamperedPath);
  fs.writeFileSync(tamperedPath, Buffer.concat([tamperedOriginal, Buffer.from(" ")]));
  throws(() => BUILD.cleanOutputDir(source, out2), "ancien build modifié refusé avant nettoyage");
  ok(fs.existsSync(tamperedPath), "fichier modifié préservé après refus du nettoyage");
  fs.writeFileSync(tamperedPath, tamperedOriginal);
  const files1 = VERIFY.walk(out1, "", []).sort(), files2 = VERIFY.walk(out2, "", []).sort();
  ok(JSON.stringify(files1) === JSON.stringify(files2) && files1.every(n => BUILD.sha256(fs.readFileSync(path.join(out1, n))) === BUILD.sha256(fs.readFileSync(path.join(out2, n)))), "deux builds successifs sont identique fichier par fichier");
  ok(!files1.some(n => n.startsWith("tools/") || n.startsWith(".github/") || n === "dist"), "dist ne contient ni outils, ni workflows, ni récursion dist");
  const checked = VERIFY.verifyDist(source, out1, env);
  ok(checked.manifest.sourceSha === sha && checked.files === files1.length - 1, "artifact valide accepté avec son SHA exact");
  throws(() => VERIFY.verifyDist(source, out1, { SOURCE_SHA: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", REQUIRE_SOURCE_SHA: "1" }), "SHA différent refusé");
  throws(() => VERIFY.verifyDist(source, out1, { SOURCE_SHA: "LOCAL", REQUIRE_SOURCE_SHA: "1" }), "SHA LOCAL refusé pour un déploiement");
  fs.writeFileSync(path.join(out1, "ajout.txt"), "hostile");
  throws(() => VERIFY.verifyDist(source, out1, env), "fichier ajouté après build refusé");
  fs.rmSync(path.join(out1, "ajout.txt"));
  const indexPath = path.join(out1, "index.html"), original = fs.readFileSync(indexPath);
  fs.writeFileSync(indexPath, Buffer.concat([original, Buffer.from(" ")]));
  throws(() => VERIFY.verifyDist(source, out1, env), "modification d'un octet après build refusée");
  fs.writeFileSync(indexPath, original);
  const readmePath = path.join(source, "README.md"), originalReadme = fs.readFileSync(readmePath);
  fs.writeFileSync(readmePath, Buffer.concat([originalReadme, Buffer.from("\nModification après les tests.\n")]));
  throws(() => BUILD.buildDist(source, out2, env), "sources modifiées après le rapport vert refusées");
  fs.writeFileSync(readmePath, originalReadme);
  const goodReport = fs.readFileSync(path.join(source, "verification-report.json"));
  fs.writeFileSync(path.join(source, "verification-report.json"), JSON.stringify(Object.assign({}, report, { status: "failed" })));
  throws(() => BUILD.buildDist(source, out2, env), "rapport de tests rouge refusé avant build");
  fs.writeFileSync(path.join(source, "verification-report.json"), goodReport);
  const badReport = Object.assign({}, report, { checks: report.checks.slice(1) });
  fs.writeFileSync(path.join(out1, "verification-report.json"), JSON.stringify(badReport));
  throws(() => VERIFY.verifyDist(source, out1, env), "contrôle requis absent du rapport refusé");
  fs.copyFileSync(path.join(source, "verification-report.json"), path.join(out1, "verification-report.json"));
  ok(VERIFY.verifyDist(source, out1, env).manifest.payloadSha256 === m1.payloadSha256, "artifact restauré à l'identique après les tests hostiles");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log("\n" + pass + " verts, " + fail + " échecs");
if (fail) process.exit(1);
console.log("✅ Build reproductible et artifact hostile OK");
