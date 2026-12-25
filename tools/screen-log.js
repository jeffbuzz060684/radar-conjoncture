#!/usr/bin/env node
"use strict";
/* Radar Conjoncture — v9.8 : journal des MOUVEMENTS du screen long terme (entrées/sorties).
   Demande de Jade du 05/12/2026 : « je veux que les listes soient automatiquement modifiées
   en fonction de la conjoncture des résultats, avec de nouvelles intégrations et sorties ».
   Le screen 🎯 et la watchlist 👀 (cac.js) se recalculent déjà à chaque relevé — ce module rend
   ces changements VISIBLES et notifiés :
   - une évaluation par jour (porte lastEval : le premier run du jour évalue, les suivants ne
     refont rien — jamais de flicker intraday sur un PER qui oscille autour de 25) ;
   - chaque changement d'appartenance (constaté sur le relevé du jour vs le statut enregistré)
   devient un ÉVÉNEMENT daté avec sa raison chiffrée (le critère qui a basculé) ;
   - premier passage = BASELINE : le statut de départ est enregistré SANS événement (les 12+9
     valeurs présentes ne « viennent » pas d'entrer — on ne fabrique pas d'historique) ;
   - les événements alimentent l'UI (section 📜 de la carte 🎯, badge 🆕 sur les lignes entrées
     il y a ≤ 7 j) et une notification ntfy (via fetch-quotes.js, secret NTFY_TOPIC).
   Statut et événements vivent dans screen-log.json (committé par le pipeline, comme quotes.json).
   Heuristique de tri jamais validée : pas un conseil. */

var fs = require("fs");
var path = require("path");
var CAC = require("../cac.js");

var MAX_EVENTS = 200;

function logPath() { return path.join(__dirname, "..", "screen-log.json"); }

function isStr(v) { return typeof v === "string"; }
function fmt1(v) { return String(Math.round(v * 10) / 10).replace(".", ","); }
function fmt2(v) { return String(Math.round(v * 100) / 100).replace(".", ","); }

// date RÉELLE du calendrier (pas seulement la forme) : un « 2026-99-99 » en lastEval verrouillerait
// la porte quotidienne pour toujours avec une date inexistante — même exigence que isRealDate du Radar
function isDateStr(s) {
  if (!isStr(s) || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var y = parseInt(s.slice(0, 4), 10), m = parseInt(s.slice(5, 7), 10), d = parseInt(s.slice(8, 10), 10);
  if (m < 1 || m > 12 || d < 1) return false;
  var dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= dim[m - 1];
}

function emptyLog() { return { updated: null, lastEval: null, status: {}, events: [] }; }

// un événement ne vit que par ses champs contrôlés — tout le reste est rejeté (import hostile)
function isEvent(e) {
  return !!e && typeof e === "object" && isDateStr(e.d) &&
    isStr(e.y) && (e.list === "screen" || e.list === "watch") && (e.type === "in" || e.type === "out");
}

function loadLog(p) {
  var j = null;
  try { j = JSON.parse(fs.readFileSync(p || logPath(), "utf8")); } catch (eRead) { return emptyLog(); }
  if (!j || typeof j !== "object") return emptyLog();
  var status = {};
  if (j.status && typeof j.status === "object") {
    for (var k in j.status) {
      if (!Object.prototype.hasOwnProperty.call(j.status, k)) continue;
      var s = j.status[k];
      if (!s || typeof s !== "object") continue;
      if (s.s !== "screen" && s.s !== "watch") continue;
      status[k] = {
        s: s.s,
        since: isDateStr(s.since) ? s.since : null,
        n: isStr(s.n) ? s.n : null,
        score: (typeof s.score === "number" && isFinite(s.score)) ? s.score : null
      };
    }
  }
  return {
    updated: isStr(j.updated) ? j.updated : null,
    lastEval: isDateStr(j.lastEval) ? j.lastEval : null,
    status: status,
    events: Array.isArray(j.events) ? j.events.filter(isEvent).slice(-MAX_EVENTS) : []
  };
}

function saveLog(log, p) {
  fs.writeFileSync(p || logPath(), JSON.stringify(log));
}

// appartenance du jour : lignes du screen, de la watchlist, et évaluation complète (pour les RAISONS)
function membershipOf(quotes) {
  var list = (quotes && Array.isArray(quotes.list)) ? quotes.list : [];
  var ev = CAC.ltEval(list);
  var mem = { screen: {}, watch: {}, eval: {} };
  CAC.ltScreen(list).forEach(function (r) { mem.screen[r.y] = r; });
  CAC.ltWatchlist(list).forEach(function (r) { mem.watch[r.y] = r; });
  ev.forEach(function (r) { mem.eval[r.y] = r; });
  return mem;
}

// raisons chiffres — le critère qui a basculé, jamais une formule magique
function screenWhyOut(row) {
  if (!row) return "plus dans le périmètre coté";
  if (row.pea && row.pea.blocked) return "hors screener PEA : " + row.pea.reason;
  var c = row.checks || {};
  if (!c.per) return "PER " + (row.per != null ? fmt1(row.per) : "?") + " hors cadre 8-25";
  if (!c.roe) return "ROE " + (row.roe != null ? fmt1(row.roe * 100) + " %" : "?") + " < 12 %";
  if (!c.mOp) return "marge op. sous la médiane de référence";
  if (!c.de) return "dette/CP " + (row.de != null ? fmt1(row.de) + " %" : "?") + " > 100 %";
  if (!c.dY) return "rendement " + (row.dY != null ? fmt1(row.dY) + " %" : "?") + " hors 1-6 %";
  if (!c.cap) return "capitalisation < 1 Md €";
  return "critère du screen non rempli";
}
function screenWhyIn(row) {
  return "6 critères OK" + (row && row.score != null ? " (score " + fmt1(row.score) + ")" : "");
}
function watchWhyIn(row) {
  if (!row) return "qualité premium";
  return "qualité premium, PER " + (row.per != null ? fmt1(row.per) : "?") + " > 25" +
    (row.zone != null ? " → zone " + fmt2(row.zone) + " €" : "");
}
function watchWhyOut(row) {
  if (!row) return "plus dans le périmètre coté";
  if (row.pea && row.pea.blocked) return "hors screener PEA : " + row.pea.reason;
  if (row.per != null && row.per <= 25) return "PER " + fmt1(row.per) + " ≤ 25 → cadre screen";
  if (row.per != null && row.per > 40) return "PER " + fmt1(row.per) + " > 40";
  if (row.roe != null && row.roe < 0.12) return "ROE " + fmt1(row.roe * 100) + " % < 12 %";
  if (row.de != null && row.de > 250) return "dette/CP " + fmt1(row.de) + " % > 250 %";
  if (row.dY != null && row.dY < 0.8) return "rendement " + fmt1(row.dY) + " % < 0,8 %";
  return "critère premium non rempli";
}

// comparaison statut enregistré ↔ appartenance du jour → événements + nouveau statut.
// `baseline` = premier passage : le statut se remplit SANS événement ni date « since »
// (les valeurs présentes au départ ne viennent pas d'entrer — pas d'historique fabriqué).
function diffLog(log, mem, dateStr, baseline) {
  var old = log.status || {};
  var status = {};
  var events = [];
  var keepSince = function (y, s) {
    return (old[y] && old[y].s === s && isStr(old[y].since)) ? old[y].since : (baseline ? null : dateStr);
  };
  Object.keys(mem.screen).forEach(function (y) {
    status[y] = { s: "screen", since: keepSince(y, "screen"), n: mem.screen[y].n, score: mem.screen[y].score != null ? mem.screen[y].score : null };
  });
  Object.keys(mem.watch).forEach(function (y) {
    status[y] = { s: "watch", since: keepSince(y, "watch"), n: mem.watch[y].n, score: mem.watch[y].score != null ? mem.watch[y].score : null };
  });
  if (baseline) return { events: events, status: status };
  // sorties (et transitions) : anciens membres qui ne sont plus là, ou qui ont changé de liste
  Object.keys(old).forEach(function (y) {
    var o = old[y], n = status[y];
    if (n && n.s === o.s) return;   // toujours là, même liste → rien
    var row = mem.eval[y] || null;
    var why;
    if (!n) why = (o.s === "screen") ? screenWhyOut(row) : watchWhyOut(row);
    else if (o.s === "screen") why = "PER " + (row && row.per != null ? fmt1(row.per) : "?") + " > 25 → watchlist premium";
    else why = "PER " + (row && row.per != null ? fmt1(row.per) : "?") + " ≤ 25 → cadre screen";
    events.push({ d: dateStr, t: o.n || y, y: y, list: o.s, type: "out", score: n ? (n.score != null ? n.score : null) : null, why: why });
  });
  // entrées (nouvelles venues, ou arrivées d'une autre liste)
  Object.keys(status).forEach(function (y) {
    var n = status[y], o = old[y];
    if (o && o.s === n.s) return;
    var row = (n.s === "screen") ? mem.screen[y] : mem.watch[y];
    events.push({ d: dateStr, t: n.n || y, y: y, list: n.s, type: "in", score: n.score != null ? n.score : null, why: (n.s === "screen") ? screenWhyIn(row) : watchWhyIn(row) });
  });
  return { events: events, status: status };
}

function applyDiff(log, diff, isoNow, dateStr) {
  return {
    updated: isoNow,
    lastEval: dateStr,
    status: diff.status,
    events: (log.events || []).concat(diff.events).slice(-MAX_EVENTS)
  };
}

// point d'entrée du pipeline : lit quotes.json, évalue le jour si nécessaire, écrit le journal.
// Renvoie { changed, events, baseline, reason } — ne JAMAIS faire échouer un relevé de cotes.
function updateFromQuotes(quotesPath, opts) {
  opts = opts || {};
  var quotes = JSON.parse(fs.readFileSync(quotesPath, "utf8"));
  var dateStr = String((quotes && quotes.updated) || "").slice(0, 10);
  if (!isDateStr(dateStr)) return { changed: false, events: [], baseline: false, reason: "relevé sans date exploitable" };
  var log = loadLog(opts.logPath);
  if (log.lastEval === dateStr) return { changed: false, events: [], baseline: false, reason: "évaluation du " + dateStr + " déjà faite (porte quotidienne)" };
  var mem = membershipOf(quotes);
  var baseline = !log.status || Object.keys(log.status).length === 0;
  var diff = diffLog(log, mem, dateStr, baseline);
  var out = applyDiff(log, diff, opts.now || new Date().toISOString(), dateStr);
  saveLog(out, opts.logPath);
  return { changed: true, events: baseline ? [] : diff.events, baseline: baseline, log: out };
}

// messages ntfy : ⬆️ entrée / ⬇️ sortie, raison chiffée, date
function eventsToMsgs(events) {
  return (events || []).map(function (e) {
    var where = (e.list === "screen") ? "au screen 🎯" : "en watchlist 👀";
    var verb = (e.type === "in") ? ("entre " + where) :
      ((e.list === "screen") ? "sort du screen 🎯" : "sort de la watchlist 👀");
    return (e.type === "in" ? "⬆️ " : "⬇️ ") + String(e.t || e.y) + " " + verb + " — " + String(e.why || "") +
      (e.score != null ? " · score " + fmt1(e.score) : "") + " (" + String(e.d) + ")";
  });
}

// fichier présent dès le premier run (le `git add screen-log.json` du workflow ne doit jamais
// tomber sur un pathspec manquant — même garde que targets-cache.json en v4.2.1)
function ensure(p) {
  var pp = p || logPath();
  if (!fs.existsSync(pp)) saveLog(emptyLog(), pp);
}

if (require.main === module) {
  var res = updateFromQuotes(path.join(__dirname, "..", "quotes.json"), {});
  if (res.changed && res.events.length) {
    console.log("[screen-log] " + res.events.length + " mouvement(s) :");
    eventsToMsgs(res.events).forEach(function (m) { console.log("  " + m); });
  } else if (res.changed && res.baseline) {
    console.log("[screen-log] baseline écrite (" + Object.keys(res.log.status).length + " valeurs au statut de départ, aucun événement fabriqué)");
  } else {
    console.log("[screen-log] rien à faire : " + (res.reason || "aucun changement"));
  }
}

module.exports = {
  logPath: logPath, emptyLog: emptyLog, loadLog: loadLog, saveLog: saveLog,
  membershipOf: membershipOf, diffLog: diffLog, applyDiff: applyDiff,
  updateFromQuotes: updateFromQuotes, eventsToMsgs: eventsToMsgs, ensure: ensure,
  MAX_EVENTS: MAX_EVENTS
};
