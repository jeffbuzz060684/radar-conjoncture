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

// ---------- exécution du bloc module 💼 (1er bloc inline du fichier) ----------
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
var payload = JSON.stringify({
  envelopes: [{ id: "e1", name: "PEA Test", type: "PEA", color: "#0a0", assets: [{ id: "a1", name: "ETF Monde", category: "ETF", quantity: 2, buyPrice: 100, currentPrice: 110 }] }],
  snapshots: []
});
registry["import-file"].value = "C:\\fake\\pat.json";
registry["import-file"].files = [{ name: "pat.json", _text: payload }];
alerts = [];
(registry["patrimoineRoot"].handlers.change || []).forEach(function (h) { h({ target: registry["import-file"] }); });
ck("change sur import-file → import complet : alerte « Données importées : 1 enveloppe(s) »",
  alerts.length === 1 && /Données importées : 1 enveloppe/.test(alerts[0]));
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

// 7. export JSON : ancre cliquée avec URL data: (v11.1 — plus jamais blob:)
clicks = [];
tap("export-data");
ck("« Exporter » → ancre de téléchargement cliquée (a.click())", clicks.length >= 1 && clicks[0].id === "A");
ck("l'ancre d'export pointe vers une URL data:application/json (lisible par Android)",
  clicks.length >= 1 && /^data:application\/json;charset=utf-8,/.test(clicks[0].href || ""));
ck("le fichier exporté s'appelle patrimoine-AAAA-MM-JJ.json", clicks.length >= 1 && /^patrimoine-\d{4}-\d{2}-\d{2}\.json$/.test(clicks[0].download || ""));
ck("le statut #patExportStatus confirme l'export", /Copie exportée/.test(registry["patExportStatus"].textContent || ""));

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
