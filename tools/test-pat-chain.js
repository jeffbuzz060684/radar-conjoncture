/* Test strict de la chaîne export/import du module 💼 (v11.1 — labels natifs).
   Contrairement au sim-dom (getElementById ne renvoie JAMAIS null), ici :
   - getElementById renvoie null pour tout id absent du HTML statique ou non créé par innerHTML ;
   - les innerHTML sont parsés (id=, data-*, for=) pour créer de vrais éléments ;
   - FileReader est FONCTIONNEL (lit file._text, déclenche onload en synchrone) :
     on simule donc un VRAI import de bout en bout via l'événement « change » ;
   - on vérifie que les exports partent en URL data: (pas de blob:) et que
     l'ancre de téléchargement est bien cliquée.
   Exécution : node tools/test-pat-chain.js */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var ROOT = path.join(__dirname, "..");
var src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

// ---------- DOM strict ----------
var registry = {};   // id -> élément
var allParsed = [];   // tous les éléments parsés (avec ou sans id)
var clicks = [];     // trace des click() programmatiques : {id, href, download}
var alerts = [];
var confirms = [];
var toasts = [];
var confirmResult = true;

function attrsFromHtml(html) {
  // extrait les éléments avec id=/for=/data-* du fragment HTML (approx. suffisant)
  var out = [];
  var re = /<(button|input|div|select|a|label|span)\b([^>]*)>/g, m;
  while ((m = re.exec(html))) {
    var tag = m[1], rest = m[2];
    var el = mkEl(tag);
    var idM = rest.match(/id="([^"]+)"/);
    if (idM) el.id = idM[1];
    var forM = rest.match(/\bfor="([^"]+)"/);
    if (forM) el.htmlFor = forM[1];   // v11.1 : <label for="...">
    var dre = /data-([a-z-]+)="([^\"]*)"/g, dm;
    while ((dm = dre.exec(rest))) {
      var key = dm[1].replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
      el.dataset[key] = dm[2];
    }
    var cls = rest.match(/class="([^"]*)"/);
    if (cls) el.className = cls[1];
    if (/type="file"/.test(rest)) el.type = "file";
    out.push(el);
  }
  allParsed.push.apply(allParsed, out);
  return out;
}

function mkEl(tag) {
  var el = {
    tagName: (tag || "DIV").toUpperCase(),
    style: {}, children: [], handlers: {}, value: "", textContent: "",
    className: "", href: "", download: "", files: null, id: "", type: "", htmlFor: "",
    dataset: {}, checked: false, disabled: false,
    classList: { add: function () {}, remove: function () {}, contains: function () { return false; }, toggle: function () {} },
    addEventListener: function (t, f) { (el.handlers[t] = el.handlers[t] || []).push(f); },
    removeEventListener: function () {},
    appendChild: function (c) { el.children.push(c); return c; },
    removeChild: function () {}, remove: function () {},
    setAttribute: function () {}, getAttribute: function () { return null; },
    querySelectorAll: function () { return []; },
    querySelector: function () { return null; },
    closest: function (sel) {
      // délégation : l'élément lui-même porte-t-il l'attribut cherché ?
      if (sel === "[data-action]" && el.dataset.action) return el;
      return null;
    },
    click: function () {
      clicks.push({ id: el.id || el.tagName, href: el.href, download: el.download });
      (el.handlers.click || []).forEach(function (f) { f({ target: el }); });
    },
    fire: function (t, ev) { (el.handlers[t] || []).forEach(function (f) { f(ev || {}); }); }
  };
  return el;
}

function setInnerHTML(el, html) {
  el._html = html;
  attrsFromHtml(String(html)).forEach(function (child) {
    if (child.id) registry[child.id] = child;   // les ids dynamiques deviennent résolubles
    el.children.push(child);
  });
  el._parsed = attrsFromHtml(String(html));
}

var document = {
  getElementById: function (id) { return registry[id] || null; },   // STRICT : null si inconnu
  querySelectorAll: function () { return []; },
  querySelector: function () { return null; },
  createElement: function (t) { return mkEl(t); },
  documentElement: mkEl("HTML"),
  body: mkEl("BODY"),
  addEventListener: function (t, f) { (sandbox._listeners[t] = sandbox._listeners[t] || []).push(f); }
};
var store = {};
var localStorage = {
  getItem: function (k) { return store[k] === undefined ? null : store[k]; },
  setItem: function (k, v) { store[k] = String(v); },
  removeItem: function (k) { delete store[k]; }
};
var sandbox = {
  document: document, localStorage: localStorage, console: console,
  navigator: {
    storage: { persist: function () { return Promise.resolve(true); } },
    serviceWorker: { register: function () { return Promise.resolve({}); }, controller: null, addEventListener: function () {} },
    onLine: true, userAgent: "strict-test"
  },
  setTimeout: function (f) { return 0; }, clearTimeout: function () {},
  setInterval: function () { return 0; }, clearInterval: function () {},
  fetch: function () { return Promise.reject(new Error("strict hors ligne")); },
  Blob: function (parts) { this._parts = parts; },
  // v11.1 : FileReader FONCTIONNEL — lit file._text et déclenche onload en synchrone
  FileReader: function () {
    this.readAsText = function (file) {
      this.result = file && file._text !== undefined ? file._text : "";
      if (this.onload) this.onload();
    };
  },
  URL: { createObjectURL: function () { return "blob:x"; }, revokeObjectURL: function () {} },
  alert: function (m) { alerts.push(String(m)); },
  confirm: function (m) { confirms.push(String(m)); return confirmResult; },
  toast: function (m) { toasts.push(String(m)); },
  location: { reload: function () {}, hash: "" },
  _listeners: {},
  addEventListener: function (t, f) { (sandbox._listeners[t] = sandbox._listeners[t] || []).push(f); },
  removeEventListener: function () {}
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// ---------- ids statiques : tout le HTML avant le premier <script> ----------
var firstScript = src.indexOf("<script");
var staticHtml = src.slice(0, firstScript);
attrsFromHtml(staticHtml).forEach(function (el) { if (el.id) registry[el.id] = el; });
// innerHTML traçable sur les conteneurs clés
["patrimoineRoot", "pat-modal-root"].forEach(function (id) {
  var el = registry[id];
  var _h = "";
  Object.defineProperty(el, "innerHTML", {
    get: function () { return _h; },
    set: function (v) { _h = v; setInnerHTML(el, v); },
    configurable: true
  });
});

// ---------- moteur pur puis bloc module 💼, dans le même ordre que index.html ----------
try {
  vm.runInContext(fs.readFileSync(path.join(ROOT, "logic.js"), "utf8"), sandbox, { filename: "logic.js" });
} catch (e) {
  console.error("FAIL: logic.js plante au chargement :", e.message);
  process.exit(1);
}
var blocks = [];
var reS = /<script>([\s\S]*?)<\/script>/g, mS;
while ((mS = reS.exec(src))) blocks.push(mS[1]);
if (blocks.length < 1) { console.error("FAIL: bloc module introuvable"); process.exit(1); }
var moduleBlock = blocks.find(function (b) { return b.indexOf("App Patrimoine") !== -1; }) || blocks[0];
try {
  vm.runInContext(moduleBlock, sandbox, { filename: "pat-module.js" });
} catch (e) {
  console.error("FAIL: le bloc module 💼 plante au chargement :", e.message);
  process.exit(1);
}
// Exécuter la vraie fonction du second bouton sans charger toute la couche UI du Radar.
var aujFunction = src.match(/function aujImportFilePicked\(inp\) \{[\s\S]*?\n\}/);
if (!aujFunction) { console.error("FAIL: fonction aujImportFilePicked introuvable"); process.exit(1); }
vm.runInContext(aujFunction[0] + "\nthis.__aujImportFilePicked = aujImportFilePicked;", sandbox, { filename: "auj-import.js" });

var ok = 0, fail = 0;
function ck(label, cond) {
  if (cond) { ok++; console.log("✅ " + label); }
  else { fail++; console.log("❌ " + label); }
}

// 1. le module s'est initialisé et a rendu l'état vide
ck("module 💼 chargé sans erreur, PatrimoineRender exposé", typeof sandbox.window.PatrimoineRender === "function");
ck("état vide rendu (« Bienvenue ! ») dans patrimoineRoot", /Bienvenue/.test(registry["patrimoineRoot"]._html || ""));
ck("aucune alerte d'erreur émise par le module au chargement", alerts.length === 0);

// 2. délégations attachées sur patrimoineRoot
ck("délégation click attachée sur patrimoineRoot", (registry["patrimoineRoot"].handlers.click || []).length >= 1);
ck("délégation change attachée sur patrimoineRoot (v11.1)", (registry["patrimoineRoot"].handlers.change || []).length >= 1);

// 3. passer à l'onglet Historique via un VRAI clic sur le bouton 📅
function tap(action, dataTab) {
  var btn = null;
  for (var i = 0; i < allParsed.length; i++) {
    var el = allParsed[i];
    if (el.dataset && el.dataset.action === action && (!dataTab || el.dataset.tab === dataTab)) { btn = el; break; }
  }
  if (!btn) return false;
  (registry["patrimoineRoot"].handlers.click || []).forEach(function (h) { h({ target: btn }); });
  return true;
}
ck("clic 📅 Historique (data-action=tab) transmis via la délégation", tap("tab", "historique") && /Sauvegarde des données/.test(registry["patrimoineRoot"]._html || ""));

// 4. v11.1 : les imports sont des <label for="..."> natifs, plus de data-action d'import
ck("plus aucun bouton data-action=\"import-data\" ni \"import-csv\" (remplacés par des labels)",
  !allParsed.some(function (e) { return e.dataset.action === "import-data" || e.dataset.action === "import-csv"; }));
ck("label « ⤒ Importer JSON » avec for=\"import-file\" dans le DOM rendu",
  allParsed.some(function (e) { return e.tagName === "LABEL" && e.htmlFor === "import-file"; }));
ck("label « ⤒ Importer CSV » avec for=\"import-csv-file\" dans le DOM rendu",
  allParsed.some(function (e) { return e.tagName === "LABEL" && e.htmlFor === "import-csv-file"; }));
ck("l'input caché import-file existe dans le DOM rendu", !!registry["import-file"]);
ck("l'input caché import-csv-file existe dans le DOM rendu", !!registry["import-csv-file"]);
ck("le statut d'export #patExportStatus est rendu dans l'Historique", !!registry["patExportStatus"]);

// 5. VRAI import JSON : on dépose un fichier dans l'input puis on dispatch « change »
var sourceSavedAt = Date.UTC(2026, 11, 22, 12);
var payload = JSON.stringify({
  savedAt: sourceSavedAt,
  envelopes: [{ id: "e1", name: "PEA Test", type: "PEA", color: "#0a0", assets: [{ id: "a1", name: "ETF Monde", category: "ETF", quantity: 2, buyPrice: 100, currentPrice: 110 }] }],
  snapshots: []
});
registry["import-file"].value = "C:\\fake\\pat.json";
registry["import-file"].files = [{ name: "pat.json", _text: payload }];
alerts = [];
(registry["patrimoineRoot"].handlers.change || []).forEach(function (h) { h({ target: registry["import-file"] }); });
ck("change sur import-file → aperçu puis import complet avec copie précédente",
  alerts.length === 1 && /Import réussi : 1 enveloppe/.test(alerts[0]) && /Copie précédente conservée/.test(alerts[0]));
ck("aperçu de remplacement affiché avant le premier import",
  confirms.length === 1 && /Remplacer les données actuelles/.test(confirms[0]) && /Import validé : 1 enveloppe\(s\), 1 actif\(s\)/.test(confirms[0]));
ck("identifiants du fichier régénérés et couleur #RGB normalisée",
  (function () { var p = JSON.parse(store["suivi-patrimoine-v4"]); return p.envelopes[0].id !== "e1" && p.envelopes[0].assets[0].id !== "a1" && p.envelopes[0].color === "#00aa00"; })());
ck("date source conservée et aucun snapshot artificiel créé à la date du jour",
  (function () { var p = JSON.parse(store["suivi-patrimoine-v4"]); return p.savedAt === sourceSavedAt && p.snapshots.length === 0; })());
ck("copie locale et téléchargement de secours créés avant remplacement",
  !!store["suivi-patrimoine-v4-backup"] && clicks.some(function (c) { return /^patrimoine-avant-import-/.test(c.download || ""); }));
ck("l'état importé est persisté dans localStorage (suivi-patrimoine-v4 → PEA Test)",
  /PEA Test/.test(store["suivi-patrimoine-v4"] || ""));
ck("l'input est réarmé (value=\"\") pour permettre un 2e import", registry["import-file"].value === "");
ck("le statut #patExportStatus confirme l'import", /Import réussi : 1 enveloppe/.test(registry["patExportStatus"].textContent || ""));

// 6. import invalide → alerte d'erreur, pas de crash
registry["import-file"].files = [{ name: "bad.json", _text: "{pas du json" }];
alerts = [];
(registry["patrimoineRoot"].handlers.change || []).forEach(function (h) { h({ target: registry["import-file"] }); });
ck("fichier JSON invalide → alerte « Import impossible » sans crash",
  alerts.length === 1 && /Import impossible/.test(alerts[0]));

// 6 bis. Validation stricte, second chemin d'import, annulation et attaques rejouées.
function validPayload(name) {
  return JSON.stringify({
    savedAt: sourceSavedAt,
    envelopes: [{ id: "source-env", name: name, type: "PEA", color: "#000", assets: [
      { id: "source-asset", name: "ETF Test", category: "ETF", quantity: 2, buyPrice: 100, currentPrice: 110 }
    ] }],
    snapshots: []
  });
}
function sendModuleImport(text, size) {
  var input = registry["import-file"];
  input.files = [{ name: "test.json", _text: text, size: typeof size === "number" ? size : String(text).length }];
  alerts = []; clicks = [];
  (registry["patrimoineRoot"].handlers.change || []).forEach(function (h) { h({ target: input }); });
}
var invalidCases = [
  ["clé inconnue refusée", JSON.stringify({ envelopes: [], admin: true })],
  ["couleur hors format refusée", JSON.stringify({ envelopes: [{ name: "X", type: "PEA", color: "#000;position:fixed", assets: [] }] })],
  ["clé de prototype refusée", '{"envelopes":[{"name":"X","type":"PEA","color":"#000000","assets":[],"__proto__":{"polluted":true}}]}'],
  ["nombre non fini refusé", '{"envelopes":[{"name":"X","type":"PEA","color":"#000000","assets":[{"name":"A","category":"ETF","quantity":1e400,"buyPrice":1,"currentPrice":1}]}]}']
];
invalidCases.forEach(function (item) {
  var before = store["suivi-patrimoine-v4"];
  var confirmCount = confirms.length;
  sendModuleImport(item[1]);
  ck(item[0] + " sans aperçu ni modification de l'état",
    alerts.length === 1 && /Import impossible/.test(alerts[0]) && store["suivi-patrimoine-v4"] === before && confirms.length === confirmCount);
});
var beforeLarge = store["suivi-patrimoine-v4"];
sendModuleImport(validPayload("Trop volumineux"), 5 * 1024 * 1024 + 1);
ck("fichier de plus de 5 Mo refusé avant lecture sans modification",
  /trop volumineux/i.test(alerts[0] || "") && store["suivi-patrimoine-v4"] === beforeLarge);

// Annulation via le VRAI second bouton « Aujourd’hui » : aucune écriture, aucun téléchargement.
var beforeCancel = store["suivi-patrimoine-v4"];
var backupBeforeCancel = store["suivi-patrimoine-v4-backup"];
confirmResult = false; clicks = []; toasts = [];
sandbox.__aujImportFilePicked({ files: [{ name: "cancel.json", _text: validPayload("Ne doit pas passer"), size: 100 }], value: "x" });
ck("second bouton : annulation après aperçu sans changement ni copie ni téléchargement",
  store["suivi-patrimoine-v4"] === beforeCancel && store["suivi-patrimoine-v4-backup"] === backupBeforeCancel &&
  clicks.length === 0 && toasts.length === 1 && /annulé/.test(toasts[0]));
confirmResult = true;

// Succès via ce second bouton, avec versements automatiques et copie de l'état précédent.
confirms = []; toasts = []; clicks = [];
var todayPayload = JSON.parse(validPayload("PEA Aujourd’hui"));
todayPayload.versements = [{ label: "DCAM", montant: 1000, jour: "le 07", detail: "plan test" }];
sandbox.__aujImportFilePicked({ files: [{ name: "today.json", _text: JSON.stringify(todayPayload), size: 200 }], value: "x" });
ck("second bouton : même validation, même aperçu et persistance du patrimoine",
  confirms.length === 1 && /PEA Aujourd’hui/.test(store["suivi-patrimoine-v4"]) && toasts.length === 1 && /Import réussi|Patrimoine importé/.test(toasts[0]));
ck("second bouton : versements importés et état précédent restaurable",
  JSON.parse(store["radar-versements"]).length === 1 &&
  JSON.parse(store["suivi-patrimoine-v4-backup"]).patrimoine.envelopes[0].name === "PEA Test");

// Identifiant et nom hostiles : les IDs sont régénérés et le HTML réel est échappé.
var hostilePayload = JSON.stringify({
  savedAt: sourceSavedAt,
  envelopes: [{
    id: 'e\"><span id="attack">', name: "=1+1", type: "PEA", color: "#000",
    assets: [{ id: 'a\"><span id="asset-attack">', name: '+cmd\"><span data-proof="x">', category: "ETF", quantity: 2, buyPrice: 100, currentPrice: 110 }]
  }],
  snapshots: []
});
sendModuleImport(hostilePayload);
tap("tab", "actifs");
var hostileHtml = registry["patrimoineRoot"]._html || "";
var hostileStored = JSON.parse(store["suivi-patrimoine-v4"]);
ck("rupture d’attribut neutralisée : aucun span injecté dans le HTML rendu",
  hostileHtml.indexOf('<span id="attack">') === -1 && hostileHtml.indexOf('<span data-proof="x">') === -1 && hostileHtml.indexOf("&lt;span") !== -1);
ck("identifiants hostiles non conservés et couleur normalisée",
  !/[<>\"]/.test(hostileStored.envelopes[0].id) && !/[<>\"]/.test(hostileStored.envelopes[0].assets[0].id) && hostileStored.envelopes[0].color === "#000000");

// Formules CSV rejouées avec la vraie fonction d'export, nombres négatifs préservés.
clicks = [];
tap("export-csv");
var csvHref = clicks.length ? clicks[0].href : "";
var csvText = csvHref ? decodeURIComponent(csvHref.slice(csvHref.indexOf(",") + 1)) : "";
ck("formules CSV neutralisées dans les cellules texte",
  csvText.indexOf("'=1+1;") !== -1 && csvText.indexOf("'+cmd") !== -1);
ck("nombres négatifs inchangés mais chaîne négative traitée comme texte",
  sandbox.csvCell(-12.5, false) === "-12,5" && sandbox.csvCell("-12.5", true) === "'-12.5" && sandbox.csvCell(" =1+1", true) === "' =1+1");
ck("une chaîne hostile reste neutralisée même dans une colonne numérique",
  sandbox.csvCell("=1+1", false) === "'=1+1");

// Reproduction du bug F2 : modification externe du stockage puis appel du hook réel.
store["suivi-patrimoine-v4"] = validPayload("PEA Rechargé");
sandbox.window.PatrimoineRender();
var reloadedHtml = registry["patrimoineRoot"]._html || "";
ck("hook PatrimoineRender recharge réellement le nouvel état",
  reloadedHtml.indexOf("PEA Rechargé") !== -1 && reloadedHtml.indexOf("=1+1") === -1);

//La copie automatique peut être restaurée par le même chemin validé, versements compris.
// La liste 999 € est hostile : elle ne doit ni remplacer le plan restauré ni être perdue dans la copie d'annulation.
store["radar-versements"] = JSON.stringify([{ label: "Hostile", montant: 999, jour: "le 31", detail: "ne pas conserver" }]);
confirms = [];
var restoreResult = sandbox.window.PatrimoineImport.restoreBackup();
ck("restauration de la copie avant import avec aperçu et identifiants régénérés",
  restoreResult.ok === true && confirms.length === 1 && /PEA Aujourd’hui/.test(store["suivi-patrimoine-v4"]) && /PEA Rechargé/.test(store["suivi-patrimoine-v4-backup"]));
var restoredVersements = JSON.parse(store["radar-versements"] || "null");
var undoBackup = JSON.parse(store["suivi-patrimoine-v4-backup"] || "null");
ck("restauration des versements et conservation de la liste remplacée pour annulation",
  Array.isArray(restoredVersements) && restoredVersements.length === 1 && restoredVersements[0].montant === 1000 &&
  undoBackup && Array.isArray(undoBackup.versements) && undoBackup.versements.length === 1 && undoBackup.versements[0].montant === 999 &&
  undoBackup.patrimoine && /PEA Rechargé/.test(undoBackup.patrimoine.envelopes[0].name));

// 7. export JSON : ancre cliquée avec URL data: (v11.1 — plus jamais blob:)
// Des secrets distincts prouvent que la copie complète ne déborde pas sur les autres clés.
store["radar-versements"] = JSON.stringify([{ label: "DCAM", montant: 1000, jour: "le 07" }]);
store["radar-reels"] = JSON.stringify({ Actions: 888888 });
store["radar-notify-v1"] = JSON.stringify({ tgToken: "SECRET_TOKEN_NE_PAS_EXPORTER" });
clicks = [];
tap("export-data");
ck("« Exporter » → ancre de téléchargement cliquée (a.click())", clicks.length >= 1 && clicks[0].id === "A");
ck("l'ancre d'export pointe vers une URL data:application/json (lisible par Android)",
  clicks.length >= 1 && /^data:application\/json;charset=utf-8,/.test(clicks[0].href || ""));
ck("le fichier exporté s'appelle patrimoine-AAAA-MM-JJ.json", clicks.length >= 1 && /^patrimoine-\d{4}-\d{2}-\d{2}\.json$/.test(clicks[0].download || ""));
ck("le statut #patExportStatus confirme l'export", /Copie exportée/.test(registry["patExportStatus"].textContent || ""));
var exportedPatText = clicks.length ? decodeURIComponent(clicks[0].href.slice(clicks[0].href.indexOf(",") + 1)) : "";
var exportedPat = exportedPatText ? JSON.parse(exportedPatText) : {};
ck("export Patrimoine complet : enveloppes, photos et versements courants transportés",
  Array.isArray(exportedPat.envelopes) && Array.isArray(exportedPat.snapshots) &&
  Array.isArray(exportedPat.versements) && exportedPat.versements.length === 1 && exportedPat.versements[0].montant === 1000);
ck("export Patrimoine : montants manuels REELS et secrets de notification exclus",
  exportedPatText.indexOf("888888") === -1 && exportedPatText.indexOf("SECRET_TOKEN_NE_PAS_EXPORTER") === -1 &&
  exportedPatText.indexOf("radar-reels") === -1 && exportedPatText.indexOf("radar-notify") === -1);

// 8. export CSV : URL data:text/csv avec BOM
clicks = [];
tap("export-csv");
ck("« Exporter CSV » → ancre cliquée avec URL data:text/csv (BOM pour Excel)",
  clicks.length >= 1 && clicks[0].id === "A" && /^data:text\/csv;charset=utf-8,%EF%BB%BF/.test(clicks[0].href || ""));

// 9. v11.1 au niveau source (bloc UI principale, non exécuté ici) : labels natifs partout
ck("saisie Radar : btnImport est un <label for=\"importFile\"> natif",
  /<label class="btn ghost" id="btnImport" for="importFile">/.test(src));
ck("aucun clic synthétique $(\"importFile\").click() restant", !/\$\("importFile"\)\.click\(\)/.test(src));
ck("📍 : aujImportBtn est un <label for=\"aujImportFile\"> natif (texte conservé)",
  /<label class="toggle" id="aujImportBtn" for="aujImportFile"[^>]*>📥 Mettre à jour mes montants/.test(src));
ck("📍 : écouteur « change » attaché sur aujImportFile au chargement",
  /\$\("aujImportFile"\)\.addEventListener\("change"/.test(src));
ck("btnExport Radar : URL data: + toast de confirmation",
  /btnExport[\s\S]{0,600}data:application\/json;charset=utf-8,/.test(src) && /Copie exportée/.test(src));
ck("plus AUCUNE URL blob: dans tout index.html (createObjectURL disparu)", src.indexOf("createObjectURL") === -1);
ck("plus aucun handler onclick programmatique d'import (input.click() synthétique disparu du module)",
  !/input\.click\(\)/.test(moduleBlock));

console.log("\n" + ok + " OK, " + fail + " échec(s)");
process.exit(fail ? 1 : 0);
