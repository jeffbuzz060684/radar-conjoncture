/* Radar v10.0 — simulation DOM de l'onglet 🔎 Scanner ETF : charge scanner.js
 * avec des stubs (document, fetch local) et rejoue les interactions clés.
 * Usage : node tools/sim-scanner.js  (0 échec obligatoire en CI) */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) pass++;
  else { fail++; console.error("❌ " + label); }
}
function has(el, needle, label) {
  ok(el && ((el.innerHTML || "") + (el.textContent || "")).indexOf(needle) >= 0,
    label + " (contient « " + needle + " »)");
}

/* ---------- Stubs DOM ---------- */
function makeEl(id) {
  const listeners = {};
  return {
    id: id, innerHTML: "", textContent: "", value: "",
    style: {}, classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    fire(ev) { (listeners[ev] || []).forEach(fn => fn({ target: this })); },
    querySelectorAll() { return []; },
    getAttribute() { return null; }, setAttribute() {}, appendChild() {}, focus() {}
  };
}
const els = {};
const documentStub = {
  getElementById(id) { if (!els[id]) els[id] = makeEl(id); return els[id]; },
  querySelectorAll() { return []; },
  createElement() { return makeEl("_tmp"); },
  addEventListener() {}
};
function fetchStub(url) {
  const clean = String(url).split("?")[0];
  const p = path.join(ROOT, clean);
  return new Promise((resolve) => {
    fs.readFile(p, (err, buf) => {
      if (err) return resolve({ ok: false, status: 404, json: () => Promise.reject(new Error("404")) });
      resolve({
        ok: true, status: 200,
        text: () => Promise.resolve(buf.toString("utf8")),
        json: () => Promise.resolve(JSON.parse(buf.toString("utf8")))
      });
    });
  });
}
const windowStub = { scrollTo() {}, addEventListener() {} };

/* ---------- Chargement ---------- */
const src = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
const ctx = {
  document: documentStub, window: windowStub,
  fetch: fetchStub, console, Promise, Math, Date, JSON, Object, Array,
  String, Number, RegExp, isNaN, parseInt, parseFloat,
  setTimeout: (fn) => fn(), clearTimeout() {}
};
ctx.globalThis = ctx;
vm.createContext(ctx);
let loadErrors = [];
try { vm.runInContext(src, ctx, { filename: "scanner.js" }); }
catch (e) { loadErrors.push(e.message); }
ok(loadErrors.length === 0, "scanner.js chargé sans erreur" + (loadErrors.length ? " — " + loadErrors.join("|") : ""));
ok(typeof ctx.SCANNER === "object" && typeof ctx.SCANNER.render === "function", "SCANNER exposé dans le contexte");
ok(typeof ctx.window.ScannerRender === "function", "window.ScannerRender défini");

/* ---------- rendu initial ---------- */
ctx.SCANNER.render();
ok(els["scannerRoot"] && els["scannerRoot"].innerHTML.indexOf("sc-search") >= 0, "squelette UI construit dans scannerRoot");
ok(els["sc-results"] && els["sc-results"].innerHTML.indexOf("Chargement du catalogue") >= 0, "message de chargement affiché");

setTimeout(() => {
  /* 1) Catalogue seed chargé et rendu */
  ok(els["sc-meta"].textContent.indexOf("12 fonds") >= 0, "meta : 12 fonds");
  ok(els["sc-meta"].textContent.indexOf("6 PEA") >= 0, "meta : 6 PEA");
  ok(els["sc-results"].innerHTML.indexOf("IE00B4L5Y983") >= 0, "liste : EUNL présent");
  ok(els["sc-results"].innerHTML.indexOf("FR001400U5Q4") >= 0, "liste : DCAM présent");
  ok(els["sc-results"].innerHTML.indexOf("GB00BLD4ZL17") >= 0, "liste : BITC (ETC) présent");
  ok(els["sc-count"].textContent.indexOf("12") >= 0, "compteur = 12 fonds");
  has(els["sc-trust"], "Mode secours", "trust : catalogue seed signalé comme limité");
  has(els["sc-trust"], "12 fonds", "trust : perimeter du catalogue affiché");
  ok(els["sc-results"].innerHTML.indexOf('role="button" tabindex="0"') >= 0, "lignes ETF focusables et exposées comme boutons");

  /* 2) Recherche */
  els["sc-q"].value = "msci world";
  ctx.SCANNER.renderList();
  ok(els["sc-results"].innerHTML.indexOf("IE00B4L5Y983") >= 0, "recherche « msci world » → EUNL");
  ok(els["sc-results"].innerHTML.indexOf("GB00BLD4ZL17") < 0, "recherche exclut BITC");
  els["sc-q"].value = "FR001400U5Q4";
  ctx.SCANNER.renderList();
  ok(els["sc-count"].textContent.indexOf("1 fonds") >= 0, "recherche ISIN exact → 1 fonds");
  els["sc-q"].value = "";
  ctx.SCANNER.renderList();

  /* 3) Filtre PEA */
  ctx.SCANNER.togglePea();
  ok(els["sc-count"].textContent.indexOf("6 fonds") >= 0, "filtre PEA → 6 fonds");
  ok(els["sc-results"].innerHTML.indexOf("LU3215541056") >= 0, "PEA : OVNI présent");
  ok(els["sc-results"].innerHTML.indexOf("IE00B4L5Y983") < 0, "PEA : EUNL exclu");
  ctx.SCANNER.togglePea();
  ok(els["sc-count"].textContent.indexOf("12 fonds") >= 0, "PEA désactivé → 12 fonds");

  /* 4) Filtres avancés */
  els["sc-f-instrument"].value = "ETC";
  ctx.SCANNER.renderList();
  ok(els["sc-count"].textContent.indexOf("2 fonds") >= 0, "filtre ETC → 2 fonds");
  els["sc-f-instrument"].value = "tous";
  els["sc-f-replication"].value = "synthetique";
  ctx.SCANNER.renderList();
  ok(els["sc-results"].innerHTML.indexOf("FR001400U5Q4") >= 0, "synthétique → DCAM");
  els["sc-f-replication"].value = "toutes";
  els["sc-f-ter"].value = "0.16";
  ctx.SCANNER.renderList();
  ok(els["sc-results"].innerHTML.indexOf("GB00BLD4ZL17") >= 0 &&
     els["sc-count"].textContent.indexOf("5 fonds") >= 0,
    "TER max 0.16 → 5 fonds");
  els["sc-f-ter"].value = "";
  ctx.SCANNER.renderList();

  /* 5) Tri */
  els["sc-sort"].value = "ter";
  ctx.SCANNER.renderList();
  ok(true, "tri TER exécuté sans erreur");
  els["sc-sort"].value = "-score";
  ctx.SCANNER.renderList();

  /* 6) Fiche complète (type capture Twitter) */
  ctx.SCANNER.openFiche("IE00B4L5Y983");
  ok(els["sc-fiche"].style.display === "block", "fiche ouverte");
  ok(els["sc-results"].style.display === "none", "liste masquée");
  has(els["sc-fiche-body"], "iShares Core MSCI World", "fiche : nom du fonds");
  has(els["sc-fiche-body"], "Fiche d", "fiche : bloc identité");
  has(els["sc-fiche-body"], "18,1", "fiche : score 18,1/20 (seed sans perf/vol, prorata)");
  has(els["sc-fiche-body"], "Physique échantillonnée", "fiche : réplication");
  has(els["sc-fiche-body"], "130,9 Md€", "fiche : encours");
  has(els["sc-fiche-body"], "Scores détaillés", "fiche : bloc scores");
  has(els["sc-fiche-body"], "25/09/2009", "fiche : date de création");
  has(els["sc-fiche-body"], "Données manquantes", "fiche : dimensions manquantes tracées");
  has(els["sc-fiche-body"], "bandes PRIIPs", "fiche : méthodologie motivée");

  /* 6b) Fiche PEA */
  ctx.SCANNER.openFiche("FR001400U5Q4");
  has(els["sc-fiche-body"], "Éligible PEA", "fiche DCAM : badge PEA");
  has(els["sc-fiche-body"], "Synthétique (swap)", "fiche DCAM : réplication");

  /* 6c) Fiche ETC mono-actif */
  ctx.SCANNER.openFiche("IE00B579F325");
  has(els["sc-fiche-body"], "Invesco Physical Gold", "fiche SGLD : nom");
  has(els["sc-fiche-body"], "ETC", "fiche SGLD : type ETC");

  /* 7) Fermeture */
  ctx.SCANNER.closeFiche();
  ok(els["sc-fiche"].style.display === "none", "fiche fermée");
  ok(els["sc-results"].style.display === "block", "liste restaurée");

  /* 8) Détails async : échec explicite (etf-details.json absent) */
  ctx.SCANNER.openFiche("IE00B4L5Y983");
  setTimeout(() => {
    has(els["sc-fiche-extra"], "pas encore synchronisée", "extra : message détails non synchronisés");
    has(els["sc-fiche-extra"], "Collecte des fiches en échec", "extra : échec de collecte explicite, aucune composition inventée");
    has(els["sc-trust"], "Fiches détaillées indisponibles", "trust : échec des fiches visible hors de la fiche");
    has(els["sc-trust"], "Couverture 0/12", "trust : couverture réelle 0/12 après échec");
    console.log("\n" + pass + " verts, " + fail + " échecs");
    if (fail > 0) process.exit(1);
    console.log("✅ Simulation DOM scanner OK");
  }, 50);
}, 100);
