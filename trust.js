/* Centre de confiance v11.4 : contrôle des artefacts publics et sauvegardes locales.
   Aucun fetch au chargement du script. Les lectures commencent seulement à l'ouverture
   des Réglages. Les exports et restaurations restent locaux, sans réseau ni ordre financier. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    root.TrustCenter = api;
    api.open = function () { return api._controller ? api._controller.open() : null; };
    api.refresh = function () { return api._controller ? api._controller.refresh() : null; };
    if (root.document) api._controller = api.mount(root);
  }
}(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var FILES = ["deployment-manifest.json", "verification-report.json", "quotes.json", "etf-catalogue.json", "data-historique.json"];
  var MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  function finite(value) {
    var n = Number(value);
    return isFinite(n) ? n : null;
  }
  function round2(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }
  function ageDays(value, now) {
    var time = Date.parse(value);
    if (!isFinite(time)) return null;
    return ((now === undefined ? Date.now() : now) - time) / 86400000;
  }
  function dateLine(label, value, now, limit, warnings) {
    var age = ageDays(value, now);
    if (age === null) {
      warnings.push({ level: "warn", text: label + " : date absente ou illisible (" + String(value || "non fournie") + ")." });
      return label + " : date indisponible";
    }
    if (age > limit) warnings.push({ level: "warn", text: label + " : relevé ancien de " + age.toFixed(1) + " jours (seuil d'alerte " + limit + " j)." });
    if (age < -1) warnings.push({ level: "error", text: label + " : date future incohérente." });
    return label + " : " + value + " (" + age.toFixed(1) + " j)";
  }
  function summarize(results, now) {
    var warnings = [];
    var rows = [];
    function result(name) { return results[name] || { ok: false, error: "lecture non exécutée" }; }
    function unavailable(name, warningOnly) {
      var r = result(name);
      rows.push({ name: name, status: "indisponible", lines: [r.error || "lecture impossible"] });
      warnings.push({ level: warningOnly ? "warn" : "error", text: name + " indisponible : " + (r.error || "lecture impossible") + (warningOnly ? " Conséquence : version déployée non prouvable depuis cette page." : "") });
    }

    var manifestResult = result("deployment-manifest.json");
    var manifest = null;
    if (!manifestResult.ok) unavailable("deployment-manifest.json", true);
    else {
      manifest = manifestResult.data || {};
      rows.push({ name: "deployment-manifest.json", status: "lu", lines: [
        "Version " + String(manifest.version || "?") + " · Patrimoine " + String(manifest.patrimoineVersion || "?") + " · cache " + String(manifest.cache || "?"),
        "SHA source " + String(manifest.sourceSha || "?"),
        "Empreinte payload " + String(manifest.payloadSha256 || "?"),
        Object.keys(manifest.files || {}).length + " fichier(s) emprunte(s)"
      ] });
    }

    var reportResult = result("verification-report.json");
    var report = null;
    if (!reportResult.ok) unavailable("verification-report.json", false);
    else {
      report = reportResult.data || {};
      var checks = Array.isArray(report.checks) ? report.checks : [];
      var failed = checks.filter(function (c) { return c.status !== "passed"; });
      var passed = checks.length - failed.length;
      rows.push({ name: "verification-report.json", status: report.status === "passed" && !failed.length ? "vert" : "échec", lines: [
        "Statut " + String(report.status || "?") + " · " + passed + "/" + checks.length + " contrôles verts",
        "SHA testé " + String(report.sourceSha || "?"),
        failed.length ? "Échecs : " + failed.map(function (c) { return c.id; }).join(", ") : "Aucun contrôle en échec dans le rapport"
      ] });
      if (report.status !== "passed" || failed.length || !checks.length) warnings.push({ level: "error", text: "Le rapport de vérification n'est pas entièrement vert." });
      if (manifest && report.sourceSha && manifest.sourceSha && report.sourceSha !== manifest.sourceSha) {
        warnings.push({ level: "error", text: "Le SHA testé et le SHA du manifeste diffèrent : ne pas utiliser ce build pour décider." });
      }
    }

    var quotesResult = result("quotes.json");
    if (!quotesResult.ok) unavailable("quotes.json", false);
    else {
      var q = quotesResult.data || {};
      var coverage = q.coverage || {};
      var expected = finite(coverage.expected);
      var quoted = finite(coverage.quoted);
      var missing = Array.isArray(q.missing) ? q.missing : (Array.isArray(coverage.actualMissingTickers) ? coverage.actualMissingTickers : []);
      var lines = [dateLine("Cotations", q.updated, now, 4, warnings),
        "Couverture " + String(quoted === null ? "?" : quoted) + "/" + String(expected === null ? "?" : expected) +
        " · " + String(finite(coverage.coveragePct) === null ? "?" : finite(coverage.coveragePct)) + " % · mode " + String(coverage.mode || q.source || "?"),
        missing.length ? "Manquantes : " + missing.join(", ") : "Aucune valeur manquante déclarée"];
      rows.push({ name: "quotes.json", status: q.ok === false ? "échec" : "lu", lines: lines });
      if (q.ok === false) warnings.push({ level: "error", text: "Le relevé de cotations signale un échec." });
      if (coverage.mode === "secours" || coverage.coverageStatus === "partiel" || (expected !== null && quoted !== null && quoted < expected)) {
        warnings.push({ level: "warn", text: "Cotations en mode secours ou couverture partielle : les classements ne sont pas un GO automatique." });
      }
    }

    var etfResult = result("etf-catalogue.json");
    if (!etfResult.ok) unavailable("etf-catalogue.json", false);
    else {
      var etf = etfResult.data || {};
      var meta = etf.meta || {};
      var counts = meta.counts || {};
      rows.push({ name: "etf-catalogue.json", status: meta.seed ? "secours" : "lu", lines: [
        dateLine("Catalogue ETF", meta.fetchedAt, now, 10, warnings),
        String(finite(counts.total) === null ? (Array.isArray(etf.funds) ? etf.funds.length : "?") : finite(counts.total)) + " fonds · " + String(counts.pea === undefined ? "?" : counts.pea) + " PEA · " + (meta.seed ? "MODE SECOURS / seed" : "catalogue collecté")
      ] });
      if (meta.seed) warnings.push({ level: "warn", text: "Le scanner ETF utilise son catalogue seed limité : ne pas le présenter comme un screener exhaustif." });
    }

    var historyResult = result("data-historique.json");
    if (!historyResult.ok) unavailable("data-historique.json", false);
    else {
      var h = historyResult.data || {};
      var historicalWarnings = Array.isArray(h.warnings) ? h.warnings : [];
      historicalWarnings.forEach(function (w) { warnings.push({ level: "warn", text: "Historique : " + String(w && w.message ? w.message : w) }); });
      rows.push({ name: "data-historique.json", status: historicalWarnings.length ? "avertissements" : "lu", lines: [
        dateLine("Historique", h.generatedAt, now, 4, warnings),
        Object.keys(h.assets || {}).length + " proxy(s) · " + historicalWarnings.length + " avertissement(s) source"
      ] });
    }

    var level = warnings.some(function (w) { return w.level === "error"; }) ? "error" : (warnings.length ? "warn" : "ok");
    return { level: level, warnings: warnings, rows: rows };
  }

  function previewPatrimoine(sanitized) {
    if (!sanitized || !sanitized.data || !Array.isArray(sanitized.data.envelopes)) throw new Error("Aperçu impossible : structure de sauvegarde invalide.");
    var envelopes = sanitized.data.envelopes.map(function (env) {
      var assets = Array.isArray(env.assets) ? env.assets : [];
      var total = assets.reduce(function (sum, asset) {
        var quantity = finite(asset.quantity), price = finite(asset.currentPrice);
        return sum + (quantity === null || price === null ? 0 : quantity * price);
      }, 0);
      return { name: String(env.name || "Sans nom"), assets: assets.length, total: round2(total) };
    });
    var total = round2(envelopes.reduce(function (sum, env) { return sum + env.total; }, 0));
    return {
      envelopes: envelopes,
      total: total,
      assets: envelopes.reduce(function (sum, env) { return sum + env.assets; }, 0),
      snapshots: sanitized.data.snapshots && Array.isArray(sanitized.data.snapshots) ? sanitized.data.snapshots.length : 0,
      versements: sanitized.versements && Array.isArray(sanitized.versements) ? sanitized.versements.length : 0,
      warnings: Array.isArray(sanitized.warnings) ? sanitized.warnings.map(String) : []
    };
  }

  function makeRestoreController(deps) {
    var pending = null;
    return {
      preview: function (text) {
        pending = null;
        var prepared = deps.prepare(text);
        var preview = previewPatrimoine(prepared);
        pending = prepared;
        return preview;
      },
      confirm: function () {
        if (!pending) throw new Error("Aucun aperçu de restauration en attente.");
        var prepared = pending;
        pending = null;
        // Le clic Confirmer de l'aperçu EST la confirmation. apply ne doit pas ouvrir
        // une seconde boîte de dialogue, mais conserve sa copie avant remplacement.
        return deps.apply(prepared, { confirm: function () { return true; } });
      },
      cancel: function () { pending = null; return { cancelled: true }; },
      hasPending: function () { return !!pending; }
    };
  }

  function mount(win) {
    var doc = win.document;
    var card = doc.getElementById("trustCenter");
    if (!card) return null;
    var status = doc.getElementById("trustStatus");
    var details = doc.getElementById("trustDetails");
    var previewNode = doc.getElementById("trustPreview");
    var fileInput = doc.getElementById("trustRestoreFile");
    var opened = false;
    var loading = false;
    var restore = makeRestoreController({
      prepare: function (text) {
        if (!win.PatrimoineImport || typeof win.PatrimoineImport.prepare !== "function") throw new Error("Moteur Patrimoine absent. Recharge complètement l'application.");
        return win.PatrimoineImport.prepare(text);
      },
      apply: function (prepared, options) {
        if (!win.PatrimoineImport || typeof win.PatrimoineImport.apply !== "function") throw new Error("Moteur Patrimoine absent. Recharge complètement l'application.");
        return win.PatrimoineImport.apply(prepared, options);
      }
    });

    function node(tag, className, text) {
      var el = doc.createElement(tag);
      if (className) el.className = className;
      if (text !== undefined) el.textContent = String(text);
      return el;
    }
    function clear(el) { if (el) el.textContent = ""; }
    function setStatus(kind, message) {
      if (!status) return;
      status.className = kind === "error" ? "warnbox" : (kind === "warn" ? "note" : "mut");
      status.setAttribute("role", kind === "error" ? "alert" : "status");
      status.textContent = message;
    }
    function renderSummary(summary) {
      clear(details);
      summary.rows.forEach(function (row) {
        var block = node("section", "note");
        block.appendChild(node("h3", "", row.name + " · " + row.status));
        row.lines.forEach(function (line) { block.appendChild(node("div", "mut", line)); });
        details.appendChild(block);
      });
      if (summary.warnings.length) {
        var warningBox = node("div", "warnbox");
        warningBox.appendChild(node("b", "", summary.level === "error" ? "⛔ Ne pas utiliser ce build pour décider" : "⚠️ Vigilance requise"));
        summary.warnings.forEach(function (w) { warningBox.appendChild(node("div", "", w.text)); });
        details.appendChild(warningBox);
      }
      var message = summary.level === "error" ? "⛔ " + summary.warnings.filter(function (w) { return w.level === "error"; }).length + " erreur(s) de confiance." :
        (summary.level === "warn" ? "⚠️ Lecture terminée avec " + summary.warnings.length + " avertissement(s)." : "✅ Tous les contrôles lus sont cohérents.");
      setStatus(summary.level, message + " Ces indicateurs ne valident ni une stratégie ni un ordre.");
    }
    function refresh() {
      if (loading || typeof win.fetch !== "function") {
        if (typeof win.fetch !== "function") setStatus("error", "⛔ Lecture réseau indisponible dans ce contexte.");
        return Promise.resolve(null);
      }
      loading = true;
      setStatus("warn", "Contrôle en cours, chaque fichier est lu séparément…");
      var requests = FILES.map(function (name) {
        return win.fetch(name, { cache: "no-store" }).then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        }).then(function (data) { return { name: name, result: { ok: true, data: data } }; })
          .catch(function (error) { return { name: name, result: { ok: false, error: error.message } }; });
      });
      return Promise.all(requests).then(function (loaded) {
        var results = {};
        loaded.forEach(function (item) { results[item.name] = item.result; });
        var summary = summarize(results, Date.now());
        renderSummary(summary);
        return summary;
      }).finally(function () { loading = false; });
    }
    function open() { opened = true; return refresh(); }

    function renderPreview(preview) {
      clear(previewNode);
      previewNode.appendChild(node("h3", "", "Aperçu de restauration · aucune donnée modifiée à cet stade"));
      previewNode.appendChild(node("div", "", preview.envelopes.length + " enveloppe(s) · " + preview.assets + " actif(s) · " + preview.snapshots + " photo(s) · " + preview.versements + " versement(s) · total valorisé " + preview.total.toFixed(2) + " €"));
      var list = node("ul", "mut");
      preview.envelopes.forEach(function (env) {
        list.appendChild(node("li", "", env.name + " · " + env.assets + " actif(s) · " + env.total.toFixed(2) + " €"));
      });
      previewNode.appendChild(list);
      preview.warnings.forEach(function (warning) { previewNode.appendChild(node("div", "warnbox", warning)); });
      var buttons = node("div", "btnrow");
      var confirm = node("button", "btn danger", "Confirmer le remplacement");
      var cancel = node("button", "btn ghost", "Annuler");
      confirm.type = "button"; cancel.type = "button";
      confirm.addEventListener("click", function () {
        try {
          var result = restore.confirm();
          clear(previewNode);
          setStatus("ok", "✅ Restauration effectuée : " + result.stats.envelopes + " enveloppe(s), " + result.stats.assets + " actif(s). Copie précédente conservée.");
        } catch (error) { setStatus("error", "⛔ Restauration impossible : " + error.message); }
      });
      cancel.addEventListener("click", function () {
        restore.cancel();
        clear(previewNode);
        setStatus("warn", "Restauration annulée : aucune donnée n'a été modifiée.");
      });
      buttons.appendChild(confirm); buttons.appendChild(cancel);
      previewNode.appendChild(buttons);
    }

    var refreshButton = doc.getElementById("trustRefresh");
    if (refreshButton) refreshButton.addEventListener("click", refresh);
    var exportRadar = doc.getElementById("trustExportRadar");
    if (exportRadar) exportRadar.addEventListener("click", function () {
      if (!win.RadarBackup || typeof win.RadarBackup.exportData !== "function") return setStatus("error", "⛔ Export Radar indisponible.");
      win.RadarBackup.exportData();
      setStatus("warn", "Export Radar demandé : vérifie dans tes Téléchargements que le fichier JSON est bien présent.");
    });
    var exportPat = doc.getElementById("trustExportPat");
    if (exportPat) exportPat.addEventListener("click", function () {
      if (!win.PatrimoineImport || typeof win.PatrimoineImport.exportData !== "function") return setStatus("error", "⛔ Export Patrimoine indisponible.");
      win.PatrimoineImport.exportData();
      setStatus("warn", "Export Patrimoine demandé : vérifie dans tes Téléchargements que le fichier JSON est bien présent.");
    });
    if (fileInput) fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      if (typeof file.size === "number" && file.size > MAX_IMPORT_BYTES) return setStatus("error", "⛔ Fichier trop volumineux : limite de 5 Mo.");
      var reader = new win.FileReader();
      reader.onerror = function () { setStatus("error", "⛔ Lecture du fichier impossible."); };
      reader.onload = function () {
        try { renderPreview(restore.preview(String(reader.result))); }
        catch (error) { clear(previewNode); setStatus("error", "⛔ Restauration impossible : " + error.message); }
      };
      reader.readAsText(file);
    });

    if (status && !opened) setStatus("warn", "Les contrôles se chargent à l'ouverture des Réglages. Aucun fichier n'a été lu au chargement de l'application.");
    return { open: open, refresh: refresh, isOpened: function () { return opened; }, restore: restore };
  }

  return {
    FILES: FILES,
    MAX_IMPORT_BYTES: MAX_IMPORT_BYTES,
    ageDays: ageDays,
    summarize: summarize,
    previewPatrimoine: previewPatrimoine,
    makeRestoreController: makeRestoreController,
    mount: mount
  };
}));
