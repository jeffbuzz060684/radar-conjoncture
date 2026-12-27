#!/usr/bin/env node
"use strict";
// Porte d'entrée unique, identique en local, en CI et avant Pages.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const BUILD = require("./build-dist.js");
const CHECKS = require("./checks.js").CHECKS;
const ROOT = path.join(__dirname, "..");
function summarize(output) {
  const lines = String(output || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const useful = lines.filter(s => /verts|échecs|SIM OK|scripts compilés| OK[: ]|valide|Artifact|Harnais/i.test(s) && !/UNDICI|trace-warnings/i.test(s));
  return useful.slice(-4);
}
function main() {
  const results = [];
  for (const check of CHECKS) {
    const file = path.join(ROOT, check.command);
    if (!fs.existsSync(file)) {
      results.push({ id: check.id, command: "node " + check.command, status: "failed", summary: ["outil absent"] });
      console.error("❌ " + check.id + " : outil absent");
      continue;
    }
    const r = spawnSync(process.execPath, [file], { cwd: ROOT, env: process.env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    const output = String(r.stdout || "") + String(r.stderr || "");
    const status = r.status === 0 && !r.error ? "passed" : "failed";
    results.push({ id: check.id, command: "node " + check.command, status: status, summary: summarize(output) });
    console.log((status === "passed" ? "✅ " : "❌ ") + check.id + (r.status === null ? " (" + (r.error ? r.error.message : "signal") + ")" : ""));
    if (status !== "passed") console.error(output.slice(-5000));
  }
  const report = {
    app: "radar-conjoncture", sourceSha: BUILD.sourceSha(process.env),
    sourceFingerprint: BUILD.sourceFingerprint(ROOT),
    status: results.every(r => r.status === "passed") ? "passed" : "failed",
    checks: results
  };
  const dest = path.join(ROOT, "verification-report.json");
  fs.writeFileSync(dest, JSON.stringify(report, null, 2) + "\n");
  const failed = results.filter(r => r.status !== "passed");
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " contrôles verts. Rapport : " + path.basename(dest));
  if (failed.length) process.exit(1);
}
if (require.main === module) main();
module.exports = { CHECKS: CHECKS, summarize: summarize };
