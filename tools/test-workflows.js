#!/usr/bin/env node
"use strict";
// Gardes statiques des workflows : pas de collecte/commit pendant Pages, SHA et ordre des données.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", ".github", "workflows");
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function read(name) { return fs.readFileSync(path.join(ROOT, name), "utf8"); }
const names = fs.readdirSync(ROOT).filter(n => n.endsWith(".yml")).sort();
const all = Object.fromEntries(names.map(n => [n, read(n)]));
const pages = all["pages.yml"], ci = all["ci.yml"], daily = all["daily-data.yml"], sbf = all["sbf120.yml"], quotes = all["quotes.yml"];
ok(names.length >= 6, "six workflows ou plus présents");
for (const [name, src] of Object.entries(all)) {
  const checkouts = src.split("\n").filter(l => l.includes("actions/checkout@"));
  const setups = src.split("\n").filter(l => l.includes("actions/setup-node@"));
  ok(checkouts.length > 0 && checkouts.every(l => l.includes("11d5960a326750d5838078e36cf38b85af677262")), name + " : checkout épinglé au SHA vérifié");
  ok(setups.length > 0 && setups.every(l => l.includes("49933ea5288caeca8642d1e84afbd3f7d6820020")), name + " : setup-node épinglé au SHA vérifié");
  const uses = src.split("\n").filter(l => /^\s*-?\s*uses:/.test(l));
  ok(uses.length > 0 && uses.every(l => /@[0-9a-f]{40}(?:\s|$)/.test(l)), name + " : toute action directe est épinglée à un SHA complet");
}
const pagesPins = {
  "actions/configure-pages@": "983d7736d9b0ae728b81ab479565c72886d7745b",
  "actions/upload-pages-artifact@": "56afc609e74202658d3ffba0e8f6dda462b719fa",
  "actions/deploy-pages@": "d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e"
};
for (const [action, sha] of Object.entries(pagesPins)) {
  const lines = pages.split("\n").filter(l => l.includes(action));
  ok(lines.length === 1 && lines[0].includes(sha), action + " épinglé au commit officiel du tag");
}
ok(/contents:\s*read/.test(pages) && !/contents:\s*write/.test(pages), "Pages : contents en lecture seule");
ok(!/node tools\/fetch-/.test(pages) && !/git\s+(push|commit)/.test(pages), "Pages : aucune collecte, aucun commit et aucun push");
const iconsBeforeVerify = src => {
  const icons = src.indexOf("node tools/gen-icons.js");
  const verify = src.indexOf("node tools/verify-all.js");
  return icons >= 0 && verify > icons;
};
ok(iconsBeforeVerify(pages) && iconsBeforeVerify(ci), "Pages et CI génèrent les icônes puis executent la même suite complète");
ok(/node tools\/build-dist\.js dist/.test(pages) && /node tools\/verify-dist\.js dist/.test(pages), "Pages : build puis vérification de dist");
ok(/path:\s*["']?dist["']?/.test(pages) && !/path:\s*["']?\.["']?/.test(pages), "Pages : upload de dist uniquement, jamais de la racine");
ok(/REQUIRE_SOURCE_SHA:\s*["']1["']/.test(pages) && /REQUIRE_SOURCE_SHA:\s*["']1["']/.test(ci), "SHA Git exact obligatoire pour les artifacts CI/Pages");
ok(/node tools\/test-build\.js/.test(pages) && /node tools\/test-build\.js/.test(ci), "tests hostiles du build présents en CI et Pages");
ok(daily.indexOf("node tools/fetch-daily.js") >= 0 && daily.indexOf("node tools/fetch-daily.js") < daily.indexOf("node tools/fetch-historique.js"), "quotidien : fetch-daily précède fetch-historique");
ok(daily.indexOf("cp /tmp/radar-data-historique.last-valid.json data-historique.json") !== -1 &&
  daily.indexOf("node tools/validate-historique.js --neutralize-actions") > daily.indexOf("cp /tmp/radar-data-historique.last-valid.json data-historique.json"),
"quotidien : tout ancien IWDA restauré est recoupé ou neutralisé avant la validation finale");
ok(sbf.indexOf("node tools/build-sbf120.js") < sbf.indexOf("node tools/fetch-quotes.js") && sbf.indexOf("node tools/fetch-quotes.js") < sbf.indexOf("node tools/validate-quotes.js"), "SBF : composition, cotations puis validation croisée");
ok(/git add sbf120\.json quotes\.json ops\.json targets-cache\.json screen-log\.json/.test(sbf), "SBF : commit atomique composition + cotations");
ok(/git status --porcelain quotes\.json ops\.json targets-cache\.json screen-log\.json/.test(quotes), "cotations : screen-log inclus dans la détection de changement");
for (const [name, src] of Object.entries(all)) {
  if (src.includes("node tools/fetch-historique.js") && src.includes("node tools/fetch-daily.js")) {
    ok(src.indexOf("node tools/fetch-daily.js") < src.indexOf("node tools/fetch-historique.js"), name + " : ordre IWDA strict respecté");
  }
}
console.log("\n" + pass + " verts, " + fail + " échecs");
if (fail) process.exit(1);
console.log("✅ Gardes workflows OK");
