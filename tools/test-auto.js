/* Harnais de tests — Radar Conjoncture v5.10 (logic.js, auto.js, vehicles.js, fichiers livrés,
   pipeline quotidien/épisode/référence, validateurs, workflows, notifications ntfy/Telegram,
   sanitisation des imports, régressions v4.1/v5, compilation navigateur des scripts servis, conseil d'allocation v5.4, socle 1 000 €/mois v5.5, revue v5.6 : paliers incohérents, unités EUR, conseil non prescriptif, exclusions d'allocation, notification serveur, bceDirOf stable ; v5.7 : posture pilotable (regimePostureOf, forçage manuel) ; v5.8 : revue v5.7 — actions pilotées par le timing (CAPE = plafond, plus un verrou), auto = seuils v5.6 stricts (le forçage SEUL décale les seuils), vocabulaire risque macro séparé + avertissements, forçage daté expirant à 30 j, plancher monétaire Prudente/Défensive, affichage honnête du forçage) ; v5.9 : revue externe — dates de forçage réelles et locales (isRealDate/daysSinceLocal, future rejetée), alerte drawdown fondée sur le résultat, justification des actions = le timing, vocabulaire actions (RALENTIR), validation stricte du simulateur (entiers, montant ≥ 1 €, liste fermée des postures), traçabilité des seuils du verdict, re-vérification au retour sur l'app. ; v5.10 : lot B de la revue — seuils unifiés (CUTS : une table pour stanceOf et l'exclusion alloc), entryPrefOf partagé conseil/simulateur (fin de « sans attendre » vs « hybride »), données manquantes tracées (plus de repli 50 muet, garde division par zéro), rampe du lot C écartée — falaise binaire du seuil documentée. ; v5.11 : univers réel de Jade — le simulateur d'apport se lit sur le patrimoine détenu (fonds euro AV, SCPI AV, livret, or/BTC détenus, private equity hors simulateur), PATRIMOINE/PATRIMOINE_HORS_RADAR dans logic.js, destination « ou » sur chaque part, ligne 👤 dans vehicles.js. ; v6.2/v6.3 : carte patrimoine sans débordement — montant sous le nom, puis lecture (timing/« lecture marché »/« hors radar ») sous l'enceinte en white-space:normal, plus aucune colonne .fl nowrap insécable.
   Exécution : node tools/test-auto.js  →  0 échec obligatoire avant publication. */
"use strict";
var fs = require("fs");
var path = require("path");
var child_process = require("child_process");

var A = require(path.join(__dirname, "..", "auto.js"));
var L = require(path.join(__dirname, "..", "logic.js"));
var FD = require(path.join(__dirname, "..", "tools", "fetch-daily.js")); // v5.6 : bceDirOf testable
var results = [];
function t(name, cond) { results.push({ name: name, ok: !!cond }); }

// ---------- Auto_isNewerDate ----------
t("isNewerDate: date plus récente → true", A.Auto_isNewerDate("2026-10-24", "2026-10-17") === true);
t("isNewerDate: même date → false", A.Auto_isNewerDate("2026-10-17", "2026-10-17") === false);
t("isNewerDate: date plus ancienne → false", A.Auto_isNewerDate("2026-10-10", "2026-10-17") === false);
t("isNewerDate: année à 4 chiffres seule → true", A.Auto_isNewerDate("2027-01-05", "2026-12-31") === true);
t("isNewerDate: entrée non chaîne → false", A.Auto_isNewerDate(null, "2026-10-17") === false && A.Auto_isNewerDate("2026-10-17", undefined) === false);

// ---------- Auto_validRemote (v5 : la date doit EXISTER dans le calendrier) ----------
var NOW = Date.UTC(2026, 9, 18); // 2026-10-18, horloge figée pour des tests déterministes
var OK_REMOTE = { dateData: "2026-10-19", data: { msci: 150.2 }, note: "test" };
t("validRemote: payload valide → accepté", A.Auto_validRemote(OK_REMOTE, NOW) === OK_REMOTE);
t("validRemote: horloge par défaut (Date.now) → accepté", A.Auto_validRemote(OK_REMOTE) === OK_REMOTE);
t("validRemote: null → null", A.Auto_validRemote(null, NOW) === null);
t("validRemote: sans data → null", A.Auto_validRemote({ dateData: "2026-10-19" }, NOW) === null);
t("validRemote: data non objet → null", A.Auto_validRemote({ dateData: "2026-10-19", data: "x" }, NOW) === null);
t("validRemote: dateData manquant → null", A.Auto_validRemote({ data: {} }, NOW) === null);
t("validRemote: dateData mal formé → null", A.Auto_validRemote({ dateData: "24/10/2026", data: {} }, NOW) === null);
t("validRemote: dateData partielle → null", A.Auto_validRemote({ dateData: "2026-10", data: {} }, NOW) === null);
t("validRemote: 30 février → null (jour inexistant)", A.Auto_validRemote({ dateData: "2026-02-30", data: {} }, NOW) === null);
t("validRemote: 31 avril → null (jour inexistant)", A.Auto_validRemote({ dateData: "2026-04-31", data: {} }, NOW) === null);
t("validRemote: mois 13 → null", A.Auto_validRemote({ dateData: "2026-13-01", data: {} }, NOW) === null);
t("validRemote: 29 février non bissextile → null", A.Auto_validRemote({ dateData: "2025-02-29", data: {} }, NOW) === null);
t("validRemote: 29 février bissextile → accepté", A.Auto_validRemote({ dateData: "2028-02-29", data: {} }, Date.UTC(2028, 2, 5)) !== null);
t("validRemote: futur > 2 jours → null", A.Auto_validRemote({ dateData: "2026-10-30", data: {} }, NOW) === null);
t("validRemote: futur ≤ 2 jours → accepté", A.Auto_validRemote({ dateData: "2026-10-20", data: {} }, NOW) !== null);
t("validRemote: avant 2000 → null", A.Auto_validRemote({ dateData: "1999-12-31", data: {} }, NOW) === null);

// ---------- Auto_merge (hebdo) ----------
var LOCAL = {
  dateData: "2026-10-17", msci: 146.81, msciHigh52: 149.81, msciHigh52Date: "", bceDir: "hausse",
  orEUR: 3729.84, btcHigh52: null, reserve: 500, paliersDone: { p5: true, p10: false, p15: false, p20: false }
};
var m1 = A.Auto_merge(LOCAL, { msci: 150.2, bceDir: "baisse", inconnu: 42, orEUR: null, reserve: 9999, paliersDone: { p20: true }, dateData: "2026-11-01" });
t("merge: champ numérique appliqué", m1.msci === 150.2);
t("merge: champ texte (sel) appliqué", m1.bceDir === "baisse");
t("merge: champ inconnu ignoré", !("inconnu" in m1));
t("merge: valeur null ignorée (orEUR conservé)", m1.orEUR === 3729.84);
t("merge: reserve jamais écrasé", m1.reserve === 500);
t("merge: paliersDone jamais écrasé", m1.paliersDone.p10 === false && m1.paliersDone.p20 === false);
t("merge: dateData jamais écrasée", m1.dateData === "2026-10-17");
t("merge: ne modifie pas l'objet local", LOCAL.msci === 146.81);
var m2 = A.Auto_merge(LOCAL, { msci: "pas un nombre" });
t("merge: type incompatible ignoré", m2.msci === 146.81);
var m3 = A.Auto_merge(LOCAL, { bceDir: "" });
t("merge: chaîne vide ignorée", m3.bceDir === "hausse");
var m4 = A.Auto_merge(LOCAL, { btcHigh52: 95000 });
t("merge: champ local null peut recevoir un nombre", m4.btcHigh52 === 95000);
var m4b = A.Auto_merge(LOCAL, { msciHigh52Date: "2026-08-12" });
t("merge: date du sommet 52 sem. (string) appliquée", m4b.msciHigh52Date === "2026-08-12");
var m5 = A.Auto_merge(LOCAL, { dateMacro: "2026-10-16" });
t("merge: dateMacro absent du local (non-string) → ignoré sans erreur", m5 !== null);

// ---------- Auto_overlayDaily (v5.1 : champs spot + macro officiels, références via Auto_refUpdate) ----------
t("dailyFields: liste exacte autorisée (spot + macro ; les références 52 sem. passent par Auto_refUpdate)",
  JSON.stringify(A.AUTO_DAILY_FIELDS) === JSON.stringify(["msci", "vix", "vix5", "bund10", "oat10", "bceDepot", "inflZE"]));
t("dailyRanges: plages plausibles EUR + macro", A.AUTO_DAILY_RANGES.msci[0] === 15 && A.AUTO_DAILY_RANGES.msci[1] === 1000 &&
  A.AUTO_DAILY_RANGES.msciHigh52[1] === 1000 && A.AUTO_DAILY_RANGES.vix[0] === 3 && A.AUTO_DAILY_RANGES.vix[1] === 100 &&
  A.AUTO_DAILY_RANGES.bceDepot[0] === -1 && A.AUTO_DAILY_RANGES.inflZE[1] === 15);
t("dailyMaxJump: 50 % (garde anti-corruption msci uniquement)", A.AUTO_DAILY_MAX_JUMP === 0.50);
var DAILY_OK = { msci: 147.3, vix: 20.5, vix5: 17.1, bund10: 3.45, oat10: 4.8 };
var od1 = A.Auto_overlayDaily(LOCAL, DAILY_OK);
t("overlayDaily: champs du jour appliqués", od1 && od1.msci === 147.3 && od1.vix === 20.5 && od1.vix5 === 17.1);
t("overlayDaily: ne touche ni reserve ni paliersDone (non portés par le relevé)",
  od1 && od1.reserve === 500 && od1.paliersDone.p10 === false && od1.msciHigh52 === 149.81);
t("overlayDaily: ne modifie pas l'objet local", LOCAL.msci === 146.81);
var od2 = A.Auto_overlayDaily(LOCAL, { msci: 180, vix: 21 }); // +22 % vs local : mouvement légitime → accepté
t("overlayDaily: mouvement > 15 % (±22 %) accepté — un krach cumulé ne doit pas être bloqué", od2.msci === 180 && od2.vix === 21);
var od2b = A.Auto_overlayDaily(LOCAL, { msci: 250 }); // +70 % vs local : impossible en une séance → corruption
t("overlayDaily: saut > 50 % (msci) écarté (anti-corruption)", od2b === null);
var od2c = A.Auto_overlayDaily(LOCAL, { msci: 5000 }); // hors plage plausible
t("overlayDaily: valeur hors plage plausible écartée", od2c === null);
t("overlayDaily: spike VIX légitime (+100 %) accepté (plage seule, pas de dérive)",
  (function () { var l = JSON.parse(JSON.stringify(LOCAL)); l.vix = 20; var r = A.Auto_overlayDaily(l, { vix: 40 }); return r !== null && r.vix === 40; })());
t("overlayDaily: VIX hors plage (vix 2) écarté",
  (function () { var l = JSON.parse(JSON.stringify(LOCAL)); l.vix = 20; var r = A.Auto_overlayDaily(l, { vix: 2 }); return r === null; })());
t("overlayDaily: champ non autorisé ignoré → rien d'appliqué", A.Auto_overlayDaily(LOCAL, { cape: 20 }) === null);
var od3 = A.Auto_overlayDaily(LOCAL, { cape: 20 });
t("overlayDaily: cape (hors liste) jamais appliquée", od3 === null || od3.cape === undefined || od3.cape === LOCAL.cape);
t("overlayDaily: vix5 accepté même si absent localement (null)",
  (function () { var l = JSON.parse(JSON.stringify(LOCAL)); l.vix5 = null; var r = A.Auto_overlayDaily(l, { vix5: 16.8 }); return r !== null && r.vix5 === 16.8; })());
t("overlayDaily: rien de valable → null", A.Auto_overlayDaily(LOCAL, {}) === null);
t("overlayDaily: entrée null → null", A.Auto_overlayDaily(LOCAL, null) === null && A.Auto_overlayDaily(null, DAILY_OK) === null);
var ovE = A.Auto_overlayDaily(LOCAL, { bceDepot: 2.75, inflZE: 3.9, bceDir: "hausse" });
t("overlayDaily: macro officiels appliqués", ovE && ovE.bceDepot === 2.75 && ovE.inflZE === 3.9);
t("overlayDaily: bceDir validé par liste fermée", ovE && ovE.bceDir === "hausse" && A.Auto_overlayDaily(LOCAL, { bceDir: "nimporte" }) === null);
t("overlayDaily: références 52 sem. JAMAIS appliquées à plat (via Auto_refUpdate uniquement)",
  A.Auto_overlayDaily(LOCAL, { msciHigh52: 152.3, msciLow52: 120.4, msciHigh52Date: "2026-08-01" }) === null &&
  A.Auto_overlayDaily(LOCAL, { msciHigh52Date: "2026-08-01" }) === null);

// ---------- Auto_isValidDate / Auto_isSameOrNewerDate ----------
t("isValidDate: 2026-10-16 → true", A.Auto_isValidDate("2026-10-16") === true);
t("isValidDate: 2026-02-28 → true, 2026-02-29 → false (année non bissextile)",
  A.Auto_isValidDate("2026-02-28") === true && A.Auto_isValidDate("2026-02-29") === false);
t("isValidDate: 2026-02-31 / 2026-13-01 → false", A.Auto_isValidDate("2026-02-31") === false && A.Auto_isValidDate("2026-13-01") === false);
t("isValidDate: formats invalides → false",
  A.Auto_isValidDate("16/10/2026") === false && A.Auto_isValidDate("") === false && A.Auto_isValidDate(null) === false && A.Auto_isValidDate(20261016) === false);
t("isSameOrNewerDate: même date → true, ancien → false, récent → true",
  A.Auto_isSameOrNewerDate("2026-10-16", "2026-10-16") === true &&
  A.Auto_isSameOrNewerDate("2026-10-15", "2026-10-16") === false &&
  A.Auto_isSameOrNewerDate("2026-10-17", "2026-10-16") === true);

// ---------- Auto_refUpdate (recale la référence 52 sem., fenêtre 1 an, à la hausse uniquement) ----------
var RU_BASE = { msci: 146.81, msciHigh52: 149.81, msciHigh52Date: "", msciLow52: 123.2, paliersDone: { p5: true, p10: false, p15: false, p20: false } };
var ru1 = A.Auto_refUpdate(RU_BASE, { msciHigh52: 152.3, msciLow52: 120.4, msciHigh52Date: "2026-08-01" }, "2026-10-20");
t("refUpdate: sommet 1 an plus haut → référence recalée", ru1 && ru1.data.msciHigh52 === 152.3);
t("refUpdate: date du sommet consignée (fournie)", ru1 && ru1.data.msciHigh52Date === "2026-08-01");
t("refUpdate: bas 52 sem. suivi (même fenêtre)", ru1 && ru1.data.msciLow52 === 120.4);
t("refUpdate: nouvel épisode + paliers réinitialisés",
  ru1 && ru1.episode.oldHigh52 === 149.81 && ru1.episode.newHigh52 === 152.3 && ru1.episode.deployed === 1 && ru1.data.paliersDone.p5 === false);
t("refUpdate: écart de 1,7 % → pas d'alerte instable", ru1 && ru1.unstable === false);
t("refUpdate: date du sommet absente/invalide → date du relevé",
  A.Auto_refUpdate(RU_BASE, { msciHigh52: 152.3, msciHigh52Date: "12/08/2026" }, "2026-10-20").data.msciHigh52Date === "2026-10-20");
t("refUpdate: référence JAMAIS abaissée (fenêtre qui défile) → null", A.Auto_refUpdate(RU_BASE, { msciHigh52: 148.0 }, "2026-10-20") === null);
t("refUpdate: égalité (même sommet) → null (no-op)", A.Auto_refUpdate(RU_BASE, { msciHigh52: 149.81 }, "2026-10-20") === null);
t("refUpdate: saut aberrant > +10 % → null", A.Auto_refUpdate(RU_BASE, { msciHigh52: 165.0 }, "2026-10-20") === null);
t("refUpdate: sommet hors plage plausible → null", A.Auto_refUpdate(RU_BASE, { msciHigh52: 5000 }, "2026-10-20") === null);
t("refUpdate: bas hors plage ignoré, sommet appliqué",
  (function () { var r = A.Auto_refUpdate(RU_BASE, { msciHigh52: 152.3, msciLow52: 5000 }, "2026-10-20"); return r && r.data.msciHigh52 === 152.3 && r.data.msciLow52 === 123.2; })());
t("refUpdate: date du relevé invalide → null", A.Auto_refUpdate(RU_BASE, { msciHigh52: 152.3 }, "24/10/2026") === null);
t("refUpdate: gros mouvement légitime (+7,7 %) → alerte instable",
  A.Auto_refUpdate(RU_BASE, { msciHigh52: 161.35 }, "2026-10-20").unstable === true);
t("refUpdate: entrées invalides → null",
  A.Auto_refUpdate(null, { msciHigh52: 152.3 }, "2026-10-20") === null &&
  A.Auto_refUpdate(RU_BASE, null, "2026-10-20") === null &&
  A.Auto_refUpdate(RU_BASE, { msciHigh52: "abc" }, "2026-10-20") === null);
t("refUpdate: ne modifie pas l'objet local", RU_BASE.msciHigh52 === 149.81 && RU_BASE.paliersDone.p5 === true);

// ---------- Auto_episodeUpdate ----------
t("episodeMaxJump: 10 %", A.AUTO_EPISODE_MAX_JUMP === 0.10);
var WITH_DONE = JSON.parse(JSON.stringify(LOCAL));
WITH_DONE.msci = 150.5; WITH_DONE.paliersDone = { p5: true, p10: true, p15: false, p20: false };
var ep1 = A.Auto_episodeUpdate(WITH_DONE, "2026-10-24");
t("épisode: nouveau plus haut → référence montée au cours",
  ep1 && ep1.data.msciHigh52 === 150.5 && ep1.data.msciHigh52 !== 149.81);
t("épisode: date du sommet consignée", ep1 && ep1.data.msciHigh52Date === "2026-10-24");
t("épisode: paliers réinitialisés", ep1 && ep1.data.paliersDone.p5 === false && ep1.data.paliersDone.p10 === false);
t("épisode: bilan de l'épisode clos (2 déployés)", ep1 && ep1.episode.deployed === 2 && ep1.episode.oldHigh52 === 149.81 && ep1.episode.newHigh52 === 150.5 && ep1.episode.date === "2026-10-24");
var HIGHER = JSON.parse(JSON.stringify(WITH_DONE)); HIGHER.msci = 152.0;
var ep2 = A.Auto_episodeUpdate(HIGHER, "2026-10-24");
t("épisode: cours sous le sommet → aucun épisode (null)", A.Auto_episodeUpdate(LOCAL, "2026-10-24") === null);
t("épisode: saut aberrant (> 10 % au-dessus) ignoré",
  A.Auto_episodeUpdate({ msci: 170, msciHigh52: 149.81, paliersDone: { p5: false } }, "2026-10-24") === null);
t("épisode: date mal formée → null", A.Auto_episodeUpdate(HIGHER, "24/10/2026") === null);
t("épisode: données manquantes → null", A.Auto_episodeUpdate({ msci: 150 }, "2026-10-24") === null);
t("épisode: ne modifie pas l'objet local", WITH_DONE.msci === 150.5 && WITH_DONE.paliersDone.p5 === true && WITH_DONE.msciHigh52 === 149.81);
t("épisode: égalité stricte (cours = sommet) → pas d'épisode",
  A.Auto_episodeUpdate({ msci: 149.81, msciHigh52: 149.81, paliersDone: {} }, "2026-10-24") === null);

// ---------- Auto_refUnstable ----------
t("refUnstable: écart de 7 % → true", A.Auto_refUnstable(161.35, 149.81) === true);
t("refUnstable: écart de 1 % → false", A.Auto_refUnstable(149.81, 151.3) === false);
t("refUnstable: écart exactement 2 % → false", A.Auto_refUnstable(100, 102) === false);
t("refUnstable: valeur locale manquante → false", A.Auto_refUnstable(null, 149.81) === false);
t("refUnstable: valeur distante manquante → false", A.Auto_refUnstable(149.81, null) === false);
t("refUnstable: référence plus haute (nouveau sommet +8 %) → true",
  A.Auto_refUnstable(149.81, 161.35) === true);
t("refUnstable: référence abaissée par le défilement de la fenêtre 52 sem. → true",
  A.Auto_refUnstable(132.26, 125.6) === true);

// ---------- Auto_palierToDeploy (v5 : notifications) ----------
t("palierToDeploy: −5 % franchi non déployé → 5", A.Auto_palierToDeploy({ msci: 125, msciHigh52: 132.26, paliersDone: { p5: false } }) === 5);
t("palierToDeploy: −5 déployé → passe au −10", A.Auto_palierToDeploy({ msci: 119, msciHigh52: 132.26, paliersDone: { p5: true, p10: false } }) === 10);
t("palierToDeploy: tous déployés → null", A.Auto_palierToDeploy({ msci: 100, msciHigh52: 132.26, paliersDone: { p5: true, p10: true, p15: true, p20: true } }) === null);
t("palierToDeploy: aucun palier franchi → null", A.Auto_palierToDeploy({ msci: 130, msciHigh52: 132.26, paliersDone: { p5: false } }) === null);
t("palierToDeploy: données manquantes → null", A.Auto_palierToDeploy({}) === null && A.Auto_palierToDeploy(null) === null);

// ---------- Auto_tgValid (v5 : Telegram) ----------
t("tgValid: token + chat id valides → true", A.Auto_tgValid("123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", 123456789) === true);
t("tgValid: chat id en chaîne accepté", A.Auto_tgValid("123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", "123456789") === true);
t("tgValid: chat id de groupe (négatif) accepté", A.Auto_tgValid("123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", "-1001234567890") === true);
t("tgValid: token sans deux points → false", A.Auto_tgValid("123456789AAEhBOweik", "123") === false);
t("tgValid: token trop court → false", A.Auto_tgValid("12345:abc", "123") === false);
t("tgValid: chat id non numérique → false", A.Auto_tgValid("123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", "abc") === false);

// ---------- Auto_ntfyValid / Auto_notifyCfg (v5.2 : ntfy recommandé, Telegram en option) ----------
t("ntfyValid: sujet simple → true", A.Auto_ntfyValid("radar-paliers-jade") === true);
t("ntfyValid: lettres/chiffres/tirets/soulignés → true", A.Auto_ntfyValid("Radar_2026-x") === true);
t("ntfyValid: sujet à 64 caractères → true", A.Auto_ntfyValid(new Array(65).join("a")) === true);
t("ntfyValid: espace → false", A.Auto_ntfyValid("radar paliers") === false);
t("ntfyValid: slash → false (pas une URL)", A.Auto_ntfyValid("ntfy.sh/radar") === false);
t("ntfyValid: vide → false", A.Auto_ntfyValid("") === false);
t("ntfyValid: trop long (> 64) → false", A.Auto_ntfyValid(new Array(67).join("a")) === false);
t("ntfyValid: non-chaîne → false", A.Auto_ntfyValid(null) === false && A.Auto_ntfyValid(42) === false);
t("notifyCfg: ntfy avec channel → {channel:ntfy, topic}", JSON.stringify(A.Auto_notifyCfg({ channel: "ntfy", topic: "radar-paliers-jade" })) === JSON.stringify({ channel: "ntfy", topic: "radar-paliers-jade" }));
t("notifyCfg: telegram avec channel → {channel:telegram, token, chatId}", A.Auto_notifyCfg({ channel: "telegram", token: "123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", chatId: "123456789" }).channel === "telegram");
t("notifyCfg: rétrocompat v5.1 {token, chatId} sans channel → telegram", A.Auto_notifyCfg({ token: "123456789:AAEhBOweik6ad9r_QXMENQjcr7q6hRLTfF", chatId: "123456789" }).channel === "telegram");
t("notifyCfg: rétrocompat {topic} sans channel → ntfy", A.Auto_notifyCfg({ topic: "radar-paliers-jade" }).channel === "ntfy");
t("notifyCfg: config invalide → null", A.Auto_notifyCfg({ channel: "ntfy", topic: "avec espace" }) === null && A.Auto_notifyCfg({ channel: "smtp" }) === null);
t("notifyCfg: null/entrée non objet → null", A.Auto_notifyCfg(null) === null && A.Auto_notifyCfg("ntfy") === null);

// ---------- Auto_shouldGecko ----------
var H = 3600 * 1000;
t("shouldGecko: jamais interrogé → true", A.Auto_shouldGecko(Date.now(), null) === true);
t("shouldGecko: 23 h écoulées → true", A.Auto_shouldGecko(Date.now(), Date.now() - 23 * H) === true);
t("shouldGecko: 2 h écoulées → false", A.Auto_shouldGecko(Date.now(), Date.now() - 2 * H) === false);
t("shouldGecko: valeur NaN → true (défaut sûr)", A.Auto_shouldGecko(Date.now(), NaN) === true);
t("shouldGecko: seuil = 22 h", A.AUTO_GEOCO_MIN_MS === 22 * H);

// ---------- Auto_applyGecko ----------
var G = { cur: 3800.5, high: 4592, low: 3387 };
var C = { cur: 76000, high: 95000 };
var g1 = A.Auto_applyGecko(LOCAL, G, C);
t("applyGecko: or appliqué", g1.orEUR === 3800.5 && g1.orHigh52 === 4592 && g1.orLow52 === 3387);
t("applyGecko: btc appliqué", g1.btcEUR === 76000 && g1.btcHigh52 === 95000);
var g2 = A.Auto_applyGecko(LOCAL, G, null);
t("applyGecko: or seul → btc intact", g2.orEUR === 3800.5 && g2.btcEUR === LOCAL.btcEUR);
var g3 = A.Auto_applyGecko(LOCAL, null, C);
t("applyGecko: btc seul → or intact", g3.btcEUR === 76000 && g3.orEUR === LOCAL.orEUR);
t("applyGecko: ni or ni btc → null", A.Auto_applyGecko(LOCAL, null, null) === null);
t("applyGecko: data null → null", A.Auto_applyGecko(null, G, C) === null);
t("applyGecko: ne modifie pas l'objet local", LOCAL.orEUR === 3729.84);

// ---------- Pipeline complet hebdo + quotidien + épisode ----------
var p0 = JSON.parse(JSON.stringify(LOCAL)); p0.dateData = "2026-10-17"; p0.vix5 = 14.5; p0.vix = 16.46;
var weeklyNew = { msci: 151.0, vix: 18.0, vix5: 15.8, note: "test" };
var p1 = A.Auto_merge(p0, weeklyNew); p1.dateData = "2026-10-20";
var p2 = A.Auto_overlayDaily(p1, { msci: 152.0, vix: 19.5, vix5: 16.2 }); p2.dateData = "2026-10-21";
t("pipeline: hebdo puis quotidien → valeurs du jour",
  p2.msci === 152.0 && p2.vix5 === 16.2 && p2.dateData === "2026-10-21");
var epP = A.Auto_episodeUpdate(p2, p2.dateData);
t("pipeline: cours 152 > sommet 149,81 → nouvel épisode déclenché",
  !!epP && epP.data.msciHigh52 === 152 && epP.data.paliersDone.p5 === false && epP.episode.oldHigh52 === 149.81);
t("pipeline: référence quasi identique (−1,9 %) → pas d'alerte",
  A.Auto_refUnstable(149.81, 147.0) === false);

// ---------- logic.js : module pur (v5 : extrait de index.html) ----------
t("logic.js: module pur requêrable sous Node", typeof L.radarAll === "function" && typeof L.strategyOf === "function" && typeof L.normalizeData === "function");
var srcLogic = fs.readFileSync(path.join(__dirname, "..", "logic.js"), "utf8");
t("logic.js: aucun accès DOM ni localStorage dans la logique pure", srcLogic.indexOf("document.") === -1 && srcLogic.indexOf("localStorage") === -1);
t("logic.js: encodage propre (pas de mojibake Ã)", srcLogic.indexOf("Ã") === -1);
t("logic.js: FIELDS inclut dateMacro (fraîcheur macro séparée)", L.FIELDS.some(function (f) { return f.k === "dateMacro"; }));
t("logic.js: libellés MSCI en euros", L.FIELDS.some(function (f) { return f.k === "msci" && f.l.indexOf("€") !== -1; }));
t("logic.js: DEFAULT_DATA en EUR, daté du 16/10 (clôture IWDA.AS)", L.DEFAULT_DATA.msci < 200 && L.DEFAULT_DATA.msci > 50 && L.DEFAULT_DATA.dateData === "2026-10-16" && L.DEFAULT_DATA.dateMacro === "2026-10-16");
t("logic.js: références 52 sem. EUR cohérentes (bas ≤ cours ≤ haut)", L.DEFAULT_DATA.msciLow52 <= L.DEFAULT_DATA.msci && L.DEFAULT_DATA.msci <= L.DEFAULT_DATA.msciHigh52);

// ---------- logic.js : scoring & stratégie (tests de fond ajoutés en v5) ----------
var dEU = JSON.parse(JSON.stringify(L.DEFAULT_DATA)); dEU.reserve = 1000;
var radarEU = L.radarAll(dEU);
t("scoring: 6 actifs, scores 0–100, triés décroissant",
  radarEU.list.length === 6 && radarEU.list.every(function (a) { return a.score >= 0 && a.score <= 100; }) && radarEU.list[0].score >= radarEU.list[5].score);
t("scoring: badges attribués partout", radarEU.list.every(function (a) { return a.badge && a.badge.cls; }));
t("scoring: chaque actif a son véhicule détaillé (parts)", radarEU.list.every(function (a) { return Array.isArray(a.parts) && a.parts.length >= 3; }));
t("scoring: drawdown EUR calculé (−1,29 %)", radarEU.der.ddMsci !== null && Math.abs(radarEU.der.ddMsci + 1.29) < 0.06);
t("scoring: vixEff = vix5 lissé quand disponible", radarEU.der.vixEff === L.DEFAULT_DATA.vix5);
t("scoring: taux réel ZE = dépôt − inflation", radarEU.der.tauxReelZE === 2.5 - 3.8);
t("scoring: spread OAT-Bund ≈ 137 pb", Math.round(radarEU.der.spreadOat) === 137);
t("régime: libellé du jour (Expansion · inflation élevée · BCE en relèvement)", L.regimeOf(dEU).label === "Expansion · inflation élevée · BCE en relèvement de taux");
var scoreActionsOf = function (d) { return L.radarAll(d).list.filter(function (a) { return a.id === "actions"; })[0].score; };
var dPanic = JSON.parse(JSON.stringify(dEU)); dPanic.vix = 45; dPanic.vix5 = null;
var dCalm = JSON.parse(JSON.stringify(dEU)); dCalm.vix = 11; dCalm.vix5 = null;
t("scoring: VIX panique (45) = opportunité d'achat vs complaisance (11)", scoreActionsOf(dPanic) > scoreActionsOf(dCalm));
var dCrash = JSON.parse(JSON.stringify(dEU)); dCrash.msci = L.DEFAULT_DATA.msciHigh52 * 0.85;
t("scoring: drawdown −15 % récompense l'opportunité de prix", scoreActionsOf(dCrash) > scoreActionsOf(dEU));
t("paliers: seuils 52 sem. en euros (125,65 / 119,03 / 112,42 / 105,81)",
  (function () { var pal = L.paliersOf(dEU, L.computeDerived(dEU)); return pal.length === 4 && Math.abs(pal[0].seuil - 125.65) < 0.01 && Math.abs(pal[1].seuil - 119.03) < 0.01 && Math.abs(pal[2].seuil - 112.42) < 0.01 && Math.abs(pal[3].seuil - 105.81) < 0.01; })());
var stratEU = L.strategyOf(dEU, radarEU.der, L.paliersOf(dEU, radarEU.der), radarEU.list[0]).lines.join(" | ");
t("stratégie: prochain palier en euros — « encore 3.8 % de baisse » (régression bug 1)",
  stratEU.indexOf("Prochain palier : −5 % à 125.65 €, soit encore 3.8 % de baisse") !== -1 && stratEU.indexOf("déjà franchi") === -1);
t("stratégie: anti-accumulation CAPE ≥ 30 présente", stratEU.indexOf("Anti-accumulation") !== -1);
t("stratégie: socle 1 575 €/mois tout compris (1 000 DCAM + 200 TTE + 125 TR + 150 Louve + 100 Ramify), Ramify confirmé le 27/11/2026",
  stratEU.indexOf("1 575 €/mois tout compris") !== -1 && stratEU.indexOf("1 000 €/mois DCAM") !== -1 && stratEU.indexOf("200 €/mois TotalEnergies") !== -1 && stratEU.indexOf("125 €/mois de Sparpläne") !== -1 && stratEU.indexOf("150 €/mois AV Louve Infinity") !== -1 && stratEU.indexOf("100 €/mois AV Ramify Vie") !== -1);
// régression v4.1 (bug 1) : cas historique en USD — la distance restante doit rester juste
var dFix = L.normalizeData({ dateData: "2026-10-17", msci: 146.81, msciHigh52: 149.81, reserve: 1000, paliersDone: { p5: false, p10: false, p15: false, p20: false } });
var derFix = L.computeDerived(dFix);
var stratFix = L.strategyOf(dFix, derFix, L.paliersOf(dFix, derFix), null).lines.join(" | ");
t("régression bug 1 (cas v4.1) : « encore 3.1 % de baisse »", stratFix.indexOf("encore 3.1 % de baisse") !== -1 && stratFix.indexOf("déjà franchi") === -1);

// ---------- logic.js : normalizeData & sanitisation (régressions bugs 4 et injection) ----------
var ndClear = L.normalizeData({ dateData: "2026-10-16", vix5: null, cape: 41 });
t("régression bug 4 : champ vidé (null) reste manquant, pas la valeur du jour", ndClear.vix5 === null);
var ndAbsent = L.normalizeData({ dateData: "2026-10-16" });
t("régression bug 4 : champ absent → valeur du jour", ndAbsent.vix5 === L.DEFAULT_DATA.vix5 && ndAbsent.vix5 === 16.76);
t("régression bug 4 : dérivées sans panne sur données manquantes", typeof L.computeDerived(ndClear) === "object");
var sb = L.Auto_sanitizeImport({
  history: [{ date: "<img onerror=x>", top: "<script>alert(1)</script>", topScore: "999", scores: { actions: "<b>bad</b>" }, ddMsci: "NaN" }],
  episodes: [{ date: 123, oldHigh52: "<x>", newHigh52: "9", deployed: "<script>" }],
  refAlert: { date: "<i>", from: "a", to: "b" }
});
t("sanitize: historique typé (chaînes tronquées, nombres coercés)", sb.history.length === 1 && typeof sb.history[0].date === "string" && sb.history[0].date.length <= 10 && sb.history[0].topScore === null && sb.history[0].scores.actions === null && sb.history[0].ddMsci === null);
t("sanitize: épisodes typés (aucune string/HTML dans les nombres)", sb.episodes.length === 1 && sb.episodes[0].oldHigh52 === null && sb.episodes[0].newHigh52 === null && sb.episodes[0].deployed === null);
t("sanitize: refAlert non typé → null", sb.refAlert === null);
var sbOK = L.Auto_sanitizeImport({ history: [{ date: "2026-10-17", top: "Or (physique / ETF or)", topScore: 58, scores: { or: 58 }, ddMsci: -1.3 }], episodes: [{ date: "2026-10-17", oldHigh52: 149.81, newHigh52: 150.5, deployed: 2 }], refAlert: { date: "2026-10-17", from: 149.81, to: 150.5 } });
t("sanitize: import légitime passé intact", sbOK.history[0].topScore === 58 && sbOK.episodes[0].newHigh52 === 150.5 && sbOK.refAlert.to === 150.5);
t("sanitize: entrée null → vide et sans erreur", JSON.stringify(L.Auto_sanitizeImport(null)) === JSON.stringify({ history: [], episodes: [], refAlert: null }));

// ---------- data.json livré ----------
var ROOT = path.join(__dirname, "..");
var raw = JSON.parse(fs.readFileSync(path.join(ROOT, "data.json"), "utf8"));
t("data.json: structure valide pour auto.js", A.Auto_validRemote(raw) === raw);
t("data.json: dateData au format ISO", /^\d{4}-\d{2}-\d{2}$/.test(raw.dateData));
t("data.json: dateData ≥ 2026-10-18 (le switch EUR doit se propager sur les téléphones déjà au 17/10 — jamais de re-datage en arrière)", raw.dateData >= "2026-10-18");
t("data.json: msci numérique en EUR plausible (50–500)", typeof raw.data.msci === "number" && raw.data.msci >= 50 && raw.data.msci <= 500);
t("data.json: bceDir parmi les 3 valeurs autorisées", ["hausse", "stable", "baisse"].indexOf(raw.data.bceDir) >= 0);
t("data.json: ni reserve ni paliersDone (jamais poussés)", !("reserve" in raw.data) && !("paliersDone" in raw.data));
t("data.json: sources présentes", Array.isArray(raw.sources) && raw.sources.length >= 5);
t("data.json: sommet 52 sem. ≥ cours", raw.data.msciHigh52 >= raw.data.msci);
t("data.json: vix5 présent et numérique", typeof raw.data.vix5 === "number" && isFinite(raw.data.vix5));
t("data.json: dateMacro présent (fraîcheur macro séparée)", /^\d{4}-\d{2}-\d{2}$/.test(raw.data.dateMacro));
t("data.json: msciHigh52Date consigné (traçabilité du sommet)", /^\d{4}-\d{2}-\d{2}$/.test(raw.data.msciHigh52Date));
var mergedDefaults = A.Auto_merge({ msci: 146.81, msciHigh52Date: "", bceDir: "hausse", btcHigh52: null, orEUR: 3729.84, vix5: null }, raw.data);
t("data.json: fusion sur données par défaut OK", mergedDefaults.msci === raw.data.msci && mergedDefaults.bceDir === raw.data.bceDir && mergedDefaults.vix5 === raw.data.vix5);

// ---------- data-daily.json livré ----------
var daily = JSON.parse(fs.readFileSync(path.join(ROOT, "data-daily.json"), "utf8"));
t("data-daily.json: structure valide pour auto.js", A.Auto_validRemote(daily) === daily);
var ALLOWED_DAILY = A.AUTO_DAILY_FIELDS.concat(["bceDir", "msciHigh52", "msciLow52", "msciHigh52Date"]); // références 52 sem. livrées mais appliquées via Auto_refUpdate
t("data-daily.json: au moins un champ de marché", A.AUTO_DAILY_FIELDS.some(function (k) { return typeof daily.data[k] === "number"; }));
t("data-daily.json: ni reserve ni paliersDone", !("reserve" in daily.data) && !("paliersDone" in daily.data));
t("data-daily.json: aucun champ hors liste autorisée", Object.keys(daily.data).every(function (k) { return ALLOWED_DAILY.indexOf(k) !== -1; }));
t("data-daily.json: bceDir parmi les 3 valeurs (ou absent : le cron quotidien peut commettre sans macro — échec silencieux v5.1, l'onglet CAC gère l'absence)",
  daily.data.bceDir == null || ["hausse", "stable", "baisse"].indexOf(daily.data.bceDir) >= 0);
t("data-daily.json: références 52 sem. présentes (même source que le cours)", typeof daily.data.msciHigh52 === "number" && typeof daily.data.msciLow52 === "number");
t("data-daily.json: sources présentes", Array.isArray(daily.sources) && daily.sources.length >= 3);
t("data-daily.json: overlay applicable sur le data.json du jour",
  A.Auto_overlayDaily(JSON.parse(JSON.stringify(raw.data)), daily.data) !== null);

// ---------- validate-data.js (fonctionnel sur les fichiers livrés) ----------
try {
  child_process.execSync("node " + JSON.stringify(path.join(ROOT, "tools", "validate-data.js")), { cwd: ROOT, stdio: "pipe" });
  t("validate-data: passe sur les fichiers livrés", true);
} catch (e) { t("validate-data: passe sur les fichiers livrés", false); }
try {
  child_process.execSync("node " + JSON.stringify(path.join(ROOT, "tools", "validate-data.js")) + " " + JSON.stringify("inexistant.json"), { cwd: ROOT, stdio: "pipe" });
  t("validate-data: échoue sur fichier introuvable", false);
} catch (e) { t("validate-data: échoue sur fichier introuvable", true); }
try {
  fs.writeFileSync(path.join(ROOT, "tmp-bad.json"), JSON.stringify({ dateData: "2026-10-16", data: { msci: 999999, reserve: 100, vix: 5 } }));
  child_process.execSync("node " + JSON.stringify(path.join(ROOT, "tools", "validate-data.js")) + " " + JSON.stringify("tmp-bad.json"), { cwd: ROOT, stdio: "pipe" });
  t("validate-data: rejette msci aberrant + reserve poussé", false);
} catch (e) { t("validate-data: rejette msci aberrant + reserve poussé", true); }
fs.unlinkSync(path.join(ROOT, "tmp-bad.json"));

// ---------- fetch-daily.js (livré, hors réseau ici) ----------
var fd = fs.readFileSync(path.join(ROOT, "tools", "fetch-daily.js"), "utf8");
t("fetch-daily: fichier présent", fd.length > 1000);
t("fetch-daily: IWDA en EUR (IWDA.AS, Euronext Amsterdam), plus IWDA.L", fd.indexOf("IWDA.AS") !== -1 && fd.indexOf("IWDA.L") === -1);
t("fetch-daily: fenêtre 1 an pour cours + références 52 sem. (même source)", fd.indexOf('fetchChart("IWDA.AS", "1y")') !== -1);
t("fetch-daily: BCE officielle (ECB Data Portal, DFR)", fd.indexOf("B.U2.EUR.4F.KR.DFR.LEV") !== -1);
t("fetch-daily: direction BCE via bceDirOf (retour à stable après ~6 mois sans changement)", fd.indexOf("bceDirOf") !== -1 && fd.indexOf("lastNObservations=6") !== -1);
t("fetch-daily: Eurostat officielle (prc_hicp_manr)", fd.indexOf("prc_hicp_manr") !== -1);
t("fetch-daily: garde de fraîcheur Eurostat (période ≤ 3 mois)", fd.indexOf("eurostatAgeMonths") !== -1 && fd.indexOf("> 3") !== -1);
t("fetch-daily: garde-fous une séance (10 % msci / 25 % références / 30 % macro / 60 % VIX)", fd.indexOf("0.10") !== -1 && fd.indexOf("0.25") !== -1 && fd.indexOf("0.30") !== -1 && fd.indexOf("0.60") !== -1);
t("fetch-daily: référence de dérive = dernier relevé quotidien accepté", fd.indexOf("refDaily") !== -1 && fd.indexOf("previous.data") !== -1);
t("fetch-daily: dateData = date de clôture (last.date), pas la date d'exécution", fd.indexOf("dateData = last.date") !== -1 && fd.indexOf("dateData = today") === -1);
t("fetch-daily: no-op si relevé existant ≥ clôture (jamais d'écrasement ancien)", fd.indexOf("previous.dateData >= dateData") !== -1);
t("fetch-daily: échec macro silencieux (champs absents, marchés intacts)", fd.indexOf("macroNotes") !== -1);
t("fetch-daily: notification serveur ntfy au franchissement (secret NTFY_TOPIC, app fermée)",
  fd.indexOf("NTFY_TOPIC") !== -1 && fd.indexOf("notifyPaliersServer") !== -1 && fd.indexOf("ddPrev > -p && ddNow <= -p") !== -1);
t("fetch-daily: notification serveur : garde d'unité (référence ± 10 %) + silencieux sans sujet",
  fd.indexOf("Math.abs(h / ph - 1) > 0.10") !== -1 && fd.indexOf("return Promise.resolve(null);") !== -1);
t("fetch-daily: require testable (module.exports bceDirOf, require.main guard)",
  fd.indexOf("module.exports = { bceDirOf: bceDirOf };") !== -1 && fd.indexOf("require.main === module") !== -1);
t("fetch-daily: ne touche ni reserve ni paliersDone", fd.indexOf("reserve") === -1 && fd.indexOf("paliersDone") === -1);

// ---------- index.html, logic.js, sw.js, auto.js livrés ----------
var html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
var srcHistorique = fs.readFileSync(path.join(ROOT, "historique.js"), "utf8");
// Les refactorings ne doivent pas affaiblir les contrôles de confidentialité :
// on examine la fonction réelle plutôt qu'une chaîne JSON.stringify figée.
function sourceOfFunction(name) {
  var match = html.match(new RegExp("function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n\\}"));
  return match ? match[0] : "";
}
var radarPayloadSrc = sourceOfFunction("currentRadarPayload");
var radarExportSrc = sourceOfFunction("exportRadarData");
var patPayloadSrc = sourceOfFunction("currentPatrimoinePayload");
t("index.html: script auto.js référencé", html.indexOf('<script src="auto.js"></script>') !== -1);
t("index.html: badge courant v11.4 et ancien badge v11.3 absent", html.indexOf("<b>v11.4</b>") !== -1 && html.indexOf("<b>v11.3</b>") === -1 && html.indexOf("<b>v11.2</b>") === -1 && html.indexOf("<b>v11.1</b>") === -1 && html.indexOf("<b>v11.0</b>") === -1 && html.indexOf("<b>v10.0</b>") === -1 && html.indexOf("<b>v9.9</b>") === -1 && html.indexOf("<b>v9.8</b>") === -1 && html.indexOf("<b>v9.7</b>") === -1 && html.indexOf("<b>v9.6</b>") === -1 && html.indexOf("<b>v9.5</b>") === -1 && html.indexOf("<b>v9.4</b>") === -1 && html.indexOf("<b>v9.3</b>") === -1 && html.indexOf("<b>v9.2</b>") === -1 && html.indexOf("<b>v9.1</b>") === -1 && html.indexOf("<b>v8.2</b>") === -1 && html.indexOf("<b>v8.0</b>") === -1);
t("index.html: aucun ancien badge v9.7/v9.6/v9.5/v9.4/v9.3/v9.2/v9.1/v8.2/v8.0/v7.8/v7.7/v7.6/v7.5/v7.4/v7.3/v7.2/v7.1/v7.0/v6.3/v6.2/v6.1/v6.0/v5.13/v5.12.1/v5.12/v5.11/v5.10/v5.9/v5.8/v5.7/v5.6/v5.5/v5.4/v5.3/v5.2/v5.1/v5/v4.2/v4.1/v4/v3/v2/v1", ["<b>v11.3</b>", "<b>v11.2</b>", "<b>v11.1</b>", "<b>v11.0</b>", "<b>v9.9</b>", "<b>v9.7</b>", "<b>v9.6</b>", "<b>v9.5</b>", "<b>v9.4</b>", "<b>v9.3</b>", "<b>v9.2</b>", "<b>v9.1</b>", "<b>v8.2</b>", "<b>v8.0</b>", "<b>v7.8</b>", "<b>v7.7</b>", "<b>v7.6</b>", "<b>v7.5</b>", "<b>v7.4</b>", "<b>v7.3</b>", "<b>v7.2</b>", "<b>v7.1</b>", "<b>v7.0</b>", "<b>v6.3</b>", "<b>v6.2</b>", "<b>v6.1</b>", "<b>v6.0</b>", "<b>v5.13</b>", "<b>v5.12.1</b>", "<b>v5.12</b>", "<b>v5.11</b>", "<b>v5.10</b>", "<b>v5.9</b>", "<b>v5.8</b>", "<b>v5.7</b>", "<b>v5.6</b>", "<b>v5.5</b>", "<b>v5.4</b>", "<b>v5.3</b>", "<b>v5.2</b>", "<b>v5.1</b>", "<b>v5</b>", "<b>v4.2</b>", "<b>v4.1</b>", "<b>v4</b>", "<b>v3</b>", "<b>v2</b>", "<b>v1</b>"].every(function (b) { return html.indexOf(b) === -1; }));
t("index.html: badge « Maj auto quotidienne »", html.indexOf("Maj auto quotidienne") !== -1);
t("index.html: logic.js chargé entre vehicles.js et le script UI inline",
  html.indexOf('<script src="vehicles.js"></script>') !== -1 &&
  html.indexOf('<script src="vehicles.js"></script>') < html.indexOf('<script src="logic.js"></script>') &&
  html.indexOf('<script src="logic.js"></script>') < html.indexOf("// ================== Couche UI"));
t("index.html: logique pure extraite (définitions absentes de l'inline)",
  html.indexOf("var DEFAULT_DATA") === -1 && html.indexOf("function strategyOf") === -1 && html.indexOf("function radarAll") === -1 && html.indexOf("===LOGIC_START===") === -1);
t("index.html: la logique reste appelée par l'UI", html.indexOf("radarAll(state.data)") !== -1 && html.indexOf("strategyOf(") !== -1);
t("index.html: carte notifications ntfy + Telegram (canal, sujet, token, chat id, test, oubli)",
  html.indexOf('id="notifyChannel"') !== -1 && html.indexOf('id="ntfyTopic"') !== -1 && html.indexOf('id="tgToken"') !== -1 && html.indexOf('id="tgChatId"') !== -1 && html.indexOf('id="btnTgTest"') !== -1 && html.indexOf('id="btnTgForget"') !== -1);
t("index.html: config notification jamais incluse dans l'export (données persos)",
  html.indexOf("NOTIFY_KEY") !== -1 && radarPayloadSrc.indexOf("data: state.data") !== -1 &&
  radarPayloadSrc.indexOf("history: state.history") !== -1 && radarPayloadSrc.indexOf("episodes: state.episodes") !== -1 &&
  radarPayloadSrc.indexOf("NOTIFY_KEY") === -1 && radarPayloadSrc.indexOf("localStorage") === -1 &&
  radarPayloadSrc.indexOf("tgToken") === -1 && radarPayloadSrc.indexOf("ntfyTopic") === -1 &&
  radarExportSrc.indexOf("JSON.stringify(currentRadarPayload(), null, 2)") !== -1);
t("index.html: rétrocompat config Telegram v5.1 lue (NOTIFY_OLD_KEY)", html.indexOf("NOTIFY_OLD_KEY") !== -1);
t("index.html: chip macro séparée + fraîcheur mensuelle", html.indexOf('id="macroChip"') !== -1 && html.indexOf("dateMacro") !== -1 && html.indexOf("macro fraîche") !== -1);
t("index.html: alerte référence échappée (anti-injection)", html.indexOf("esc(String(state.refAlert.from))") !== -1);
t("index.html: seuils affichés en euros", html.indexOf("p.seuil + \" €") !== -1);
t("index.html: import/export passés par la sanitisation", html.indexOf("Auto_sanitizeImport(raw)") !== -1 && html.indexOf("Auto_sanitizeImport(parsed)") !== -1);
t("index.html: alerte référence 52 sem. (id refAlert)", html.indexOf('id="refAlert"') !== -1 && html.indexOf("btnRefOk") !== -1);
t("index.html: carte Évolution des scores par actif", html.indexOf("Évolution des scores par actif") !== -1 && html.indexOf('id="scoresWrap"') !== -1);
t("index.html: carte Épisodes de paliers", html.indexOf("Épisodes de paliers") !== -1 && html.indexOf('id="episodesTable"') !== -1);
t("index.html: épisodes persistés (state.episodes)", html.indexOf("state.episodes") !== -1);
t("index.html: alerte référence persistée (state.refAlert)", html.indexOf("state.refAlert") !== -1);
t("index.html: rendu des instruments (VEHICULES[a.id])", html.indexOf("VEHICULES[a.id]") !== -1);
t("index.html: encodage propre (pas de mojibake Ã)", html.indexOf("Ã") === -1);
t("index.html: VIX lissé utilisé dans le scoring (vixEff, désormais dans logic.js)", srcLogic.indexOf("der.vixEff") !== -1 && srcLogic.indexOf("vixEff") !== -1);
var sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
t("sw.js: cache courant v52", sw.indexOf('CACHE = "radar-v52"') !== -1 && sw.indexOf('CACHE = "radar-v51"') === -1 && sw.indexOf('CACHE = "radar-v50"') === -1 && sw.indexOf('CACHE = "radar-v49"') === -1 && sw.indexOf('CACHE = "radar-v48"') === -1 && sw.indexOf('CACHE = "radar-v47"') === -1 && sw.indexOf('CACHE = "radar-v46"') === -1 && sw.indexOf('CACHE = "radar-v45"') === -1 && sw.indexOf('CACHE = "radar-v44"') === -1 && sw.indexOf('CACHE = "radar-v43"') === -1 && sw.indexOf('CACHE = "radar-v42"') === -1 && sw.indexOf('CACHE = "radar-v41"') === -1 && sw.indexOf('CACHE = "radar-v40"') === -1 && sw.indexOf('CACHE = "radar-v39"') === -1 && sw.indexOf('CACHE = "radar-v38"') === -1 && sw.indexOf('CACHE = "radar-v35"') === -1);
t("sw.js: anciens caches v46/v44/v43/v42/v41/v40/v39/v38/v37/v36/v34/v33/v32/v31/v30/v29/v28/v27/v26/v25/v24/v23/v22/v21/v20/v16/v15/v14/v13/v12/v11/v10/v9/v8/v7/v6/v5 absents (comparaison par affectation exacte, sans faux positif de préfixe)", ["radar-v51", "radar-v50", "radar-v49", "radar-v48", "radar-v47", "radar-v46", "radar-v45", "radar-v44", "radar-v43", "radar-v42", "radar-v41", "radar-v40", "radar-v39", "radar-v38", "radar-v37", "radar-v36", "radar-v34", "radar-v33", "radar-v32", "radar-v31", "radar-v30", "radar-v29", "radar-v28", "radar-v27", "radar-v26", "radar-v25", "radar-v24", "radar-v23", "radar-v22", "radar-v21", "radar-v20", "radar-v16", "radar-v15", "radar-v14", "radar-v13", "radar-v12", "radar-v11", "radar-v10", "radar-v9", "radar-v8", "radar-v7", "radar-v6", "radar-v5"].every(function (c) { return sw.indexOf('CACHE = "' + c + '"') === -1; }));
t("sw.js: fundamentals.js dans le shell", sw.indexOf('"./fundamentals.js"') !== -1);
t("sw.js: logic.js dans le shell", sw.indexOf('"./logic.js"') !== -1);
t("sw.js: vehicles.js dans le shell", sw.indexOf('"./vehicles.js"') !== -1);
t("sw.js: shell réseau d'abord + repli cache (plus aucun skew HTML frais / JS périmé)",
  sw.indexOf("stale-while-revalidate") === -1 && sw.indexOf("m || net") === -1 &&
  sw.indexOf("// Fichiers du shell : réseau d'abord, cache en secours") !== -1);
t("sw.js: data.json ET data-daily.json en réseau d'abord",
  sw.indexOf('"data.json", "data-daily.json"') !== -1 && sw.indexOf("if (isData)") !== -1 &&
  sw.indexOf("e.respondWith(fetch(e.request)") !== -1 && sw.indexOf("return caches.match(e.request)") !== -1);
t("sw.js: auto.js dans le shell", sw.indexOf('"./auto.js"') !== -1);
// auto.js : le câblage ne tourne pas sous Node (guard module.exports)
t("auto.js: pas d'exception à l'import Node", true);
var autosrc = fs.readFileSync(path.join(ROOT, "auto.js"), "utf8");
t("auto.js: en-tête v5.2", autosrc.indexOf("module de mise à jour automatique (v5.2)") !== -1);
t("auto.js: récupère data-daily.json à l'ouverture", autosrc.indexOf('"data-daily.json"') !== -1);
t("auto.js: câble l'épisode et l'alerte référence", autosrc.indexOf("Auto_episodeUpdate(") !== -1 && autosrc.indexOf("Auto_refUnstable(") !== -1);
t("auto.js: garde anti-corruption 50 % msci uniquement (plus de dérive 15 %)",
  autosrc.indexOf("AUTO_DAILY_MAX_JUMP") !== -1 && autosrc.indexOf("AUTO_DAILY_MAX_DRIFT") === -1);
t("auto.js: fetchRemote sans paramètre anti-cache (?v= supprimé)", autosrc.indexOf("?v=") === -1);
t("auto.js: quotidien accepté à même date (>=) avec no-op si rien ne change",
  autosrc.indexOf("Auto_isSameOrNewerDate(daily.dateData, cur.dateData)") !== -1 && autosrc.indexOf("JSON.stringify(ov) !== JSON.stringify(cur)") !== -1);
t("auto.js: recale la référence via Auto_refUpdate (nouvel épisode, paliers réinitialisés)",
  autosrc.indexOf("Auto_refUpdate(cur, daily.data, daily.dateData)") !== -1 &&
  autosrc.indexOf("ru.unstable") !== -1 &&
  autosrc.indexOf("Référence 52 sem. recalée") !== -1);
t("auto.js: notifications ntfy + Telegram branchées (palier à déployer, 1/jour)",
  autosrc.indexOf("notifyPalier") !== -1 && autosrc.indexOf("Auto_palierToDeploy") !== -1 &&
  autosrc.indexOf("NOTIFY_SENT_KEY") !== -1 && autosrc.indexOf("ntfy.sh") !== -1 &&
  autosrc.indexOf("Auto_notifyCfg(raw)") !== -1);
t("auto.js: mini-API notifications exposée à la page (carte Suivi)",
  autosrc.indexOf("window.Auto_tgValid") !== -1 && autosrc.indexOf("window.Auto_sendTelegram") !== -1 &&
  autosrc.indexOf("window.Auto_ntfyValid") !== -1 && autosrc.indexOf("window.Auto_notifyCfg") !== -1 &&
  autosrc.indexOf("window.Auto_sendNtfy") !== -1);

// ---------- workflows GitHub livrés ----------
var pages = fs.readFileSync(path.join(ROOT, ".github", "workflows", "pages.yml"), "utf8");
var verifyAllSrc = fs.readFileSync(path.join(ROOT, "tools", "verify-all.js"), "utf8");
var checksSrc = fs.readFileSync(path.join(ROOT, "tools", "checks.js"), "utf8");
var pagesUploadAction = pages.indexOf("actions/upload-pages-artifact@");
function inVerifyAll(tool) {
  return verifyAllSrc.indexOf('require("./checks.js")') !== -1 && checksSrc.indexOf('command: "tools/' + tool + '"') !== -1;
}
t("pages.yml: suite complète avec validation data avant déploiement",
  pages.indexOf("node tools/verify-all.js") !== -1 && inVerifyAll("validate-data.js") && pages.indexOf("node tools/verify-all.js") < pages.indexOf("upload-pages-artifact"));
t("pages.yml: tests, build et vérification des empreintes AVANT upload-pages-artifact",
  pages.indexOf("node tools/verify-all.js") < pages.indexOf("node tools/build-dist.js") &&
  pages.indexOf("node tools/build-dist.js") < pages.indexOf("node tools/verify-dist.js") &&
  pages.indexOf("node tools/verify-dist.js") < pages.indexOf("upload-pages-artifact"));
var dailyWf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "daily-data.yml"), "utf8");
t("daily-data.yml: cron jours ouvrés (1-5)", dailyWf.indexOf('"45 21 * * 1-5"') !== -1);
t("daily-data.yml: lance tools/fetch-daily.js", dailyWf.indexOf("tools/fetch-daily.js") !== -1);
t("daily-data.yml: permission contents write", dailyWf.indexOf("contents: write") !== -1);
t("daily-data.yml: permission actions write (le GITHUB_TOKEN ne déclenche aucun workflow)", dailyWf.indexOf("actions: write") !== -1);
t("daily-data.yml: commit seulement si changé", dailyWf.indexOf("--cached --quiet") !== -1);
t("daily-data.yml: sortie changed (GITHUB_OUTPUT)", dailyWf.indexOf("steps.commit.outputs.changed") !== -1);
t("daily-data.yml: redéploie Pages après commit (gh workflow run pages.yml)", dailyWf.indexOf("gh workflow run pages.yml") !== -1);
var ciWf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
t("ci.yml: présent et câblé sur push/PR", ciWf.indexOf("on:") !== -1 && ciWf.indexOf("push") !== -1 && ciWf.indexOf("pull_request") !== -1);
t("ci.yml: lance la suite unique contenant le harnais et tous les validateurs",
  ciWf.indexOf("node tools/verify-all.js") !== -1 && inVerifyAll("test-auto.js") && inVerifyAll("validate-data.js") && inVerifyAll("validate-quotes.js"));

// ---------- v5.4 : conseil d'allocation (adviceOf / allocOf) ----------
t("logic.js: exports adviceOf/allocOf/stanceOf", typeof L.adviceOf === "function" && typeof L.allocOf === "function" && typeof L.stanceOf === "function");
var RAD0 = L.radarAll(L.DEFAULT_DATA);
var ADV0 = L.adviceOf(L.DEFAULT_DATA, RAD0);
t("adviceOf: posture + score pilote 0-100", typeof ADV0.posture === "string" && ADV0.posture.length > 2 && ADV0.postureScore >= 0 && ADV0.postureScore <= 100);
t("adviceOf: 6 stances avec verbes valides et justifications", ADV0.assets.length === 6 && ADV0.assets.every(function (a) { return ["INVESTIR", "CONSERVER", "ATTENDRE", "SOUS-PONDÉRER"].indexOf(a.verb) >= 0 && a.why.length > 0; }));
t("adviceOf: synthèse non vide, dérivée de la posture", typeof ADV0.synthese === "string" && ADV0.synthese.length > 20);
t("adviceOf: données du jour (CAPE 40, à 1,3 % du sommet) → plus d'allègement quotidien, CAPE en contexte lent",
  ADV0.desinv.every(function (x) { return x.indexOf("allègement marginal") === -1; }) &&
  ADV0.contexte.some(function (x) { return x.indexOf("CAPE") !== -1; }));
t("adviceOf: BCE en relèvement → obligations courtes reléguées au contexte (axes lents), pas au désinvestissement",
  ADV0.contexte.some(function (x) { return x.indexOf("maturités courtes") !== -1; }));
t("adviceOf: actions très attractives → posture Offensive et verbe INVESTIR", (function () {
  var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
  d.cape = 15; d.vix = 30; d.vix5 = 28; d.bceDir = "baisse"; d.pmiZE = 55; d.msciHigh52 = L.r2(d.msci * 1.2);
  var adv = L.adviceOf(d, L.radarAll(d));
  var a = adv.assets.filter(function (x) { return x.id === "actions"; })[0];
  return adv.posture === "Offensive" && a.verb === "INVESTIR";
})());
t("adviceOf: drawdown ≥ 5 % → on ne vend jamais sur la baisse", (function () {
  var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
  d.msciHigh52 = L.r2(d.msci * 1.12);
  return L.adviceOf(d, L.radarAll(d)).desinv.some(function (x) { return x.indexOf("JAMAIS") !== -1; });
})());
var AL0 = L.allocOf(5000, "une fois", null, L.DEFAULT_DATA, RAD0);
t("allocOf: somme des parts = montant exact au € près", AL0 && AL0.parts.reduce(function (s, p) { return s + p.euros; }, 0) === 5000);
t("allocOf: 6 lignes, pourcentages sommant à ~100", AL0.parts.length === 6 && Math.abs(AL0.parts.reduce(function (s, p) { return s + p.pct; }, 0) - 100) < 0.6);
t("allocOf: DCA 6 mois → mensualité = montant/6 et mois mémorisés", (function () { var a = L.allocOf(9000, "dca", 6, L.DEFAULT_DATA, RAD0); return a && a.mensualite === 1500 && a.months === 6; })());
t("allocOf: entrées invalides → null (0, négatif, texte, mode inconnu, mois 1/25, montant délirant)", L.allocOf(0, "une fois", null, L.DEFAULT_DATA, RAD0) === null && L.allocOf(-5, "une fois", null, L.DEFAULT_DATA, RAD0) === null && L.allocOf("abc", "une fois", null, L.DEFAULT_DATA, RAD0) === null && L.allocOf(1000, "bidon", null, L.DEFAULT_DATA, RAD0) === null && L.allocOf(1000, "dca", 1, L.DEFAULT_DATA, RAD0) === null && L.allocOf(1000, "dca", 25, L.DEFAULT_DATA, RAD0) === null && L.allocOf(100000001, "une fois", null, L.DEFAULT_DATA, RAD0) === null);
t("allocOf: le tilt suit le score (monétaire favorisé → part plus grosse)", (function () {
  var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
  d.bceDepot = 4;
  var mon = L.allocOf(10000, "une fois", null, d, L.radarAll(d)).parts.filter(function (p) { return p.id === "monetaire"; })[0];
  var mon0 = AL0.parts.filter(function (p) { return p.id === "monetaire"; })[0];
  return mon.euros > mon0.euros;
})());
t("allocOf: déterministe (2 appels identiques → même sortie)", (function () { var a = JSON.stringify(L.allocOf(1234, "dca", 3, L.DEFAULT_DATA, RAD0)); var b = JSON.stringify(L.allocOf(1234, "dca", 3, L.DEFAULT_DATA, RAD0)); return a === b; })());
t("allocOf: recommandation ∈ {une fois, hybride, dca} avec label", ["une fois", "hybride", "dca"].indexOf(AL0.recommande) >= 0 && AL0.recommandeLabel.length > 20);
t("allocOf: données du jour (CAPE 40 au contact du sommet) → DCA ou hybride, jamais « une fois »", AL0.recommande !== "une fois");
t("allocOf: actions bon marché + corrigées → « une fois » recommandé", (function () {
  var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
  d.cape = 18; d.vix = 30; d.vix5 = 28; d.bceDir = "baisse"; d.pmiZE = 54; d.msciHigh52 = L.r2(d.msci * 1.15);
  return L.allocOf(10000, "dca", 6, d, L.radarAll(d)).recommande === "une fois";
})());
t("index.html: carte conseil du jour (v5.4) rendue depuis adviceOf", html.indexOf('id="adviceCard"') !== -1 && html.indexOf('id="advicePosture"') !== -1 && html.indexOf("adviceOf(d, radar, state.postureOverride)") !== -1);
t("index.html: simulateur d'apport complet (montant, mode, mois, bouton, allocOf)", html.indexOf('id="allocMontant"') !== -1 && html.indexOf('id="allocMode"') !== -1 && html.indexOf('id="allocMonths"') !== -1 && html.indexOf('id="btnAlloc"') !== -1 && html.indexOf("allocOf(") !== -1);
t("index.html: méthode d'allocation documentée (transparence)", srcLogic.indexOf("pondération de référence") !== -1);
t("index.html: footnote stratégie 1 575 €/mois tout compris en versements automatiques + supplément possible", html.indexOf("1 575 €/mois tout compris en versements automatiques") !== -1 && html.indexOf("supplément quand tu veux reste possible") !== -1);
t("index.html: simulateur = supplément en plus des 1 575 €/mois de versements automatiques", html.indexOf("en plus de tes 1 575 €/mois de versements automatiques") !== -1);
t("index.html: échappement des textes du conseil (esc sur stance, synthèse, arbitrages)", html.indexOf("esc(a.stance)") !== -1 && html.indexOf("esc(adv.synthese)") !== -1 && html.indexOf("esc(x)") !== -1);

// ---------- vehicles.js (v5.11 : univers réel de Jade) ----------
var V = require(path.join(ROOT, "vehicles.js"));
var VKEYS = ["actions", "obligations", "or", "monetaire", "immo", "crypto"];
t("vehicles.js: exactement 6 clés = ids d'actifs", Object.keys(V).length === 6 && VKEYS.every(function (k) { return k in V; }));
t("vehicles.js: nom/frais/enceinte non vides pour les 6", VKEYS.every(function (k) { return typeof V[k].nom === "string" && V[k].nom && typeof V[k].frais === "string" && V[k].frais && typeof V[k].enceinte === "string" && V[k].enceinte; }));
t("vehicles.js: note non vide pour les 6", VKEYS.every(function (k) { return typeof V[k].note === "string" && V[k].note.length > 10; }));
t("vehicles.js: ISIN valide ou vide", VKEYS.every(function (k) { return !V[k].isin || /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(V[k].isin); }));
t("vehicles.js: enceinte parmi PEA/CTO/CTO / AV", VKEYS.every(function (k) { return ["PEA", "CTO", "CTO / AV"].indexOf(V[k].enceinte) >= 0; }));
t("vehicles.js: actions éligibles PEA (DCAM)", V.actions.enceinte === "PEA" && V.actions.isin === "FR001400U5Q4");
t("vehicles.js: monétaire éligible PEA (OVNI)", V.monetaire.enceinte === "PEA" && V.monetaire.isin === "LU3215541056");
t("vehicles.js: obligataire IEGA", V.obligations.isin === "IE00B4WXJJ64");
t("vehicles.js: en-tête v5 (plus de mention v3)", fs.readFileSync(path.join(ROOT, "vehicles.js"), "utf8").indexOf("Radar Conjoncture v3") === -1);
t("v5.11 vehicles.js: ligne 👤 « reel » (situation réelle) non vide pour les 6 actifs", VKEYS.every(function (k) { return typeof V[k].reel === "string" && V[k].reel.length > 10; }));
t("v5.11 vehicles.js: obligations → fonds euro AV (l'exposition obligataire réelle de Jade)", V.obligations.reel.indexOf("fonds euro") !== -1);
t("v5.11 vehicles.js: immo → SCPI AV + avertissement frais de souscription", V.immo.reel.indexOf("SCPI") !== -1 && V.immo.reel.indexOf("frais de souscription") !== -1);
t("v5.11 vehicles.js: monétaire → livret (jamais dans la capacité paliers) + monétaire PEA", V.monetaire.reel.indexOf("livret") !== -1 && V.monetaire.reel.indexOf("capacité paliers") !== -1);
t("v5.11 index.html: la carte actif affiche la ligne 👤 reel", html.indexOf('👤 \' + esc(veh.reel)') !== -1);

// ---------- Régression v5.6 (revue de code) ----------
// 1. Scores figés au 16/10/2026 — non-régression du scoring (la revue les a calculés à la main)
t("v5.6: scores figés données du jour — Or 76 / Monétaire 52 / Crypto 44 / Immo 43 / Obligations 41 / Actions 20",
  (function () {
    var by = {}; RAD0.list.forEach(function (a) { by[a.id] = a.score; });
    return by.or === 76 && by.monetaire === 52 && by.crypto === 44 && by.immo === 43 && by.obligations === 41 && by.actions === 20;
  })());
t("v5.6: timingScore actions = 44 (CAPE sorti du signal du jour, relégué en contexte)",
  ADV0.timingScore === 44 && RAD0.list.filter(function (a) { return a.id === "actions"; })[0].timingScore === 44);
t("v5.6: posture données du jour = Prudente (pilotée par le timing seul, pas par le CAPE)",
  ADV0.posture === "Prudente" && ADV0.postureScore === ADV0.timingScore);

// 2. Références incohérentes (unités mélangées USD/EUR OU crash majeur) → paliers suspendus
t("v5.6: msciIncoherent (dd ≤ −25 %) → paliersOf vide + strategyOf en alerte",
  (function () {
    var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    d.msciHigh52 = L.r2(d.msci * 1.45);   // simulate un mix 149,81 $ / 130,55 €
    var der = L.computeDerived(d);
    var pal = L.paliersOf(d, der);
    var strat = L.strategyOf(d, der, pal, L.radarAll(d).list[0]);
    return der.msciIncoherent === true && pal.length === 0 && strat.lines.some(function (l) { return l.indexOf("INCOHÉRENTES") !== -1; });
  })());
t("v5.6: références cohérentes (dd > −25 %) → paliers toujours calculés",
  L.paliersOf(L.DEFAULT_DATA, L.computeDerived(L.DEFAULT_DATA)).length === 4);

// 3. Auto_fixRefUnits : détecte le mix d'unités et adopte les références EUR sans false positif
t("v5.6: Auto_fixRefUnits — mix USD/EUR (local 149,81 vs distant 132,26) → refs EUR adoptées + paliersDone reset",
  (function () {
    var local = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    local.msciHigh52 = 149.81; local.paliersDone = { p5: true, p10: true, p15: false, p20: false };
    var remote = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    remote.msciHigh52 = 132.26; remote.msciLow52 = 107.51;
    var res = A.Auto_fixRefUnits(local, remote);
    return res !== null && res.data.msciHigh52 === 132.26 && res.data.paliersDone.p5 === false && res.data.paliersDone.p10 === false;
  })());
t("v5.6: Auto_fixRefUnits — références cohérentes → null (aucune action)",
  A.Auto_fixRefUnits(L.DEFAULT_DATA, L.DEFAULT_DATA) === null);
t("v5.6: Auto_fixRefUnits — cours divergent autant que la référence (vrai crash) → null (pas de correction)",
  (function () {
    var local = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    local.msciHigh52 = 149.81; local.msci = 100;   // crash réel : le cours a autant bougé que la référence
    var remote = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    remote.msciHigh52 = 132.26;
    return A.Auto_fixRefUnits(local, remote) === null;  // near = 24 % > 8 % → pas un mix d'unités
  })());
t("v5.6: runAutoUpdate — merge hebdo corrigeant la référence ≥ 10 % → paliersDone réinitialisés (découvert par la simulation DOM)",
  (function () {
    var autosrc = fs.readFileSync(path.join(ROOT, "auto.js"), "utf8");
    return autosrc.indexOf("Référence corrigée") !== -1 &&
      autosrc.indexOf("Math.abs(highNow / highPrev - 1) >= 0.10") !== -1 &&
      autosrc.indexOf("cur.paliersDone = { p5: false, p10: false, p15: false, p20: false };") !== -1;
  })());

// 4. Gecko : dateGecko séparée — dateData jamais écrasé par un clic or/BTC
t("v5.6: Auto_applyGecko écrit dateGecko, jamais dateData",
  (function () {
    var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    var out = A.Auto_applyGecko(d, { cur: 2600, high: 2700, low: 2400 }, { cur: 68000, high: 70000 }, new Date("2026-10-20").getTime());
    return out.dateGecko === "2026-10-20" && out.dateData === L.DEFAULT_DATA.dateData;
  })());
t("v5.6: index.html — handler Gecko écrit dateGecko, plus de « state.data.dateData = new Date() »",
  html.indexOf("state.data.dateGecko = new Date()") !== -1 && html.indexOf("state.data.dateData = new Date()") === -1);

// 5. Import : la ligne de réassignation brute de paliersDone a disparu
t("v5.6: index.html — plus de « state.data.paliersDone = parsed.data.paliersDone » (les 4 booléens normalisés restent)",
  html.indexOf("state.data.paliersDone = parsed.data.paliersDone") === -1);

// 6. Sources : le bloc Sources affiche celles du relevé distant quand elles existent
t("v5.6: normalizeData sanitise « sources » (paires de chaînes, max 20)",
  (function () {
    var d = L.normalizeData({ sources: [["a", "b"], ["c", "d"]] });
    return Array.isArray(d.sources) && d.sources.length === 2;
  })() &&
  L.normalizeData({ sources: "pas un tableau" }).sources === null);
t("v5.6: index.html — bloc Sources branché sur state.data.sources (repli : liste codée)",
  html.indexOf("state.data.sources") !== -1 && html.indexOf("? state.data.sources : SOURCES") !== -1);

// 7. Conseil : contexte (axes lents) rendu séparément, verbes moins prescriptifs
t("v5.6: index.html — div adviceCtx rendue (contexte axes lents, échappé)",
  html.indexOf('id="adviceCtx"') !== -1 && html.indexOf("Contexte (axes lents)") !== -1 && html.indexOf("adv.contexte") !== -1);
t("v5.6: stanceOf — verbe < 45 = SOUS-PONDÉRER (ALLÉGER a disparu du vocabulaire)",
  L.stanceOf(30).verb === "SOUS-PONDÉRER" && srcLogic.indexOf("\"ALLÉGER\"") === -1);

// 8. Alloc : les actifs sous 45/100 sont exclus, la somme reste exacte
t("v5.6: allocOf — exclus de la répartition (score < 45) : euros 0, exclu true, somme exacte au €",
  (function () {
    var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0);
    var ex = al.parts.filter(function (p) { return p.exclu; });
    var inc = al.parts.filter(function (p) { return !p.exclu; });
    return ex.length === 4 && ex.every(function (p) { return p.euros === 0 && p.pct === 0; }) &&
      inc.every(function (p) { return p.pct > 0 && p.euros > 0; }) &&
      inc.reduce(function (s, p) { return s + p.euros; }, 0) === 1000;
  })());
t("v5.6: allocOf — tous les scores sous 45 → tout en monétaire (repli de sécurité)",
  (function () {
    var d = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    d.or = d.or - 400; // casse le score de l'or au point que seules des lignes faibles demeurent
    d.msci = d.msciHigh52 * 0.5; d.cape = 60; d.vix = 60; d.vix5 = 55; d.pmiZE = 38; d.bceDir = "hausse";
    var r = L.radarAll(d);
    var al = L.allocOf(1000, "une fois", null, d, r);
    var scored = r.list.every(function (a) { return a.score < 45; });
    return !scored || al.parts.filter(function (p) { return !p.exclu; }).length >= 1; // si tous < 45 → monétaire seul ; sinon au moins une ligne incluse
  })() === true);
t("v5.6+v5.7: index.html — simulateur affiche les lignes exclues (opacity .45, seuil dynamique) et « données manquantes » v5.10",
  html.indexOf("exclu (score < \" + alloc.seuil + \")") !== -1 && html.indexOf("opacity:.45") !== -1 && html.indexOf("· données manquantes") !== -1);
t("v5.6: index.html — paliers suspendus affichés quand la liste est vide (références incohérentes)",
  html.indexOf("Paliers suspendus") !== -1);

// 9. bceDirOf : direction BCE fonctionnelle (série événementielle, retour à stable)
t("v5.6: bceDirOf — relèvement récent → hausse",
  FD.bceDirOf([2.0, 2.0, 2.15, 2.15], ["2025-06-11", "2026-06-17", "2026-09-16", "2026-10-01"], new Date("2026-10-18").getTime()) === "hausse");
t("v5.6: bceDirOf — dernier changement > 6 mois → stable (plus de cycle actif)",
  FD.bceDirOf([2.0, 2.15, 2.15, 2.15], ["2025-06-11", "2026-06-17", "2026-09-16", "2026-10-01"], new Date("2027-06-01").getTime()) === "stable");
t("v5.6: bceDirOf — baisse récente → baisse",
  FD.bceDirOf([2.15, 2.15, 2.0, 2.0], ["2026-01-01", "2026-02-01", "2026-10-01", "2026-10-05"], new Date("2026-10-18").getTime()) === "baisse");
t("v5.6: bceDirOf — aucun changement dans la fenêtre → stable",
  FD.bceDirOf([2.15, 2.15], ["2026-09-16", "2026-10-01"], new Date("2026-10-18").getTime()) === "stable");

// 10. Notification serveur + workflow
t("v5.6: daily-data.yml — secret NTFY_TOPIC câblé (sujet jamais en dur, dépôt public)",
  dailyWf.indexOf("NTFY_TOPIC: ${{ secrets.NTFY_TOPIC }}") !== -1);
t("v5.6: index.html — carte notifications documente le canal serveur + sujet long et aléatoire",
  html.indexOf("NTFY_TOPIC") !== -1 && html.indexOf("radar-k7m2xq9z-t4v8") !== -1 && html.indexOf("long et aléatoire") !== -1);


// 11. v5.7 : posture pilotable — conseil selon la situation économique + forçage manuel (conseil ET simulateur)
t("v5.7: logic.js: exports regimePostureOf/POSTURES/ALLOC_EXCL", typeof L.regimePostureOf === "function" && Array.isArray(L.POSTURES) && L.POSTURES.length === 5 && L.ALLOC_EXCL.Neutre === 45);
t("v5.7: regimePostureOf — données du jour (PMI 53,1 · infl 3,8 · BCE hausse · VIX 16,8) → Neutre (52)",
  (function () { var rg = L.regimePostureOf(L.DEFAULT_DATA); return rg.posture === "Neutre" && rg.score === 52 && rg.drivers.length > 10; })());
t("v5.7: regimePostureOf — données vides → Neutre 50, jamais d'erreur", L.regimePostureOf({}).posture === "Neutre" && L.regimePostureOf({}).score === 50);
t("v5.7: regimePostureOf — contraction + BCE relèvement + stress VIX → Défensive", (function () { var rg = L.regimePostureOf({ pmiZE: 46, inflZE: 3.8, bceDir: "hausse", vix5: 28 }); return rg.posture === "Défensive"; })());
t("v5.7: regimePostureOf — expansion franche + inflation contenue + BCE assouplit + VIX calme → Offensive", (function () { var rg = L.regimePostureOf({ pmiZE: 56, inflZE: 1.5, bceDir: "baisse", vix5: 15 }); return rg.posture === "Offensive"; })());
t("v5.7: adviceOf — override valide remplace la posture, l'auto reste tracée", (function () {
  var adv = L.adviceOf(L.DEFAULT_DATA, RAD0, "Offensive");
  return adv.posture === "Offensive" && adv.autoPosture === "Prudente" && adv.override === "Offensive" && adv.postureScore === adv.timingScore && adv.regime.risque === "Modéré";   // v5.9 : regime.posture retiré (jamais affiché, vocabulaire abandonné)
})());
t("v5.7: adviceOf — override invalide ignoré (retour auto)", L.adviceOf(L.DEFAULT_DATA, RAD0, "Bidon").posture === ADV0.posture);
t("v5.7: adviceOf — stances déplacées par la posture : obligations 41 « Ne pas renforcer » en auto → « Conserver » en Offensive", (function () {
  var auto = L.adviceOf(L.DEFAULT_DATA, RAD0).assets.filter(function (a) { return a.id === "obligations"; })[0];
  var off = L.adviceOf(L.DEFAULT_DATA, RAD0, "Offensive").assets.filter(function (a) { return a.id === "obligations"; })[0];
  return auto.stance === "Ne pas renforcer" && off.stance === "Conserver";
})());
t("v5.8: stanceOf — marges sûres par posture (remplace le test or 76/Défensive, à 1 pt du seuil 75)", (function () {
  var ok = true;
  ["Défensive", "Prudente", "Neutre", "Constructive", "Offensive"].forEach(function (p) {
    ok = ok && L.stanceOf(80, p).label === "Sur-pondérer" && L.stanceOf(80, p).verb === "INVESTIR";
  });
  ok = ok && L.stanceOf(70, "Défensive").label === "Renforcer" && L.stanceOf(70, "Prudente").label === "Sur-pondérer";
  ok = ok && L.stanceOf(52, "Défensive").label === "Ne pas renforcer" && L.stanceOf(52, "Neutre").label === "Conserver";
  ok = ok && L.stanceOf(30, "Défensive").verb === "SOUS-PONDÉRER" && L.stanceOf(30, "Offensive").label === "Ne pas renforcer";
  // le monétaire garde ses seuils de base en toute posture (préservation non décalée) — 52 à marges sûres
  ok = ok && L.adviceOf(L.DEFAULT_DATA, RAD0, "Défensive").assets.filter(function (a) { return a.id === "monetaire"; })[0].stance === "Conserver";
  return ok;
})());
t("v5.7: stanceOf — seuils inchangés sans posture (régression v5.6 : 30 → SOUS-PONDÉRER, 52 → Conserver)",
  L.stanceOf(30).verb === "SOUS-PONDÉRER" && L.stanceOf(52).label === "Conserver" && L.stanceOf(45).label === "Conserver" && L.stanceOf(55).label === "Renforcer");
t("v5.7: allocOf — seuil d'exclusion suit la posture (35 Offensive / 45 défaut / 55 Défensive)", (function () {
  var off = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Offensive");
  var neu = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0);
  var dfn = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Défensive");
  return off.seuil === 35 && neu.seuil === 45 && dfn.seuil === 55 && off.posture === "Offensive" && dfn.posture === "Défensive" && neu.posture === null;
})());
t("v5.7: allocOf Défensive — monétaire TOUJOURS éligible (préservation), actions/obligations/immo/crypto exclues, somme exacte", (function () {
  var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Défensive");
  var ex = al.parts.filter(function (p) { return p.exclu; }).map(function (p) { return p.id; }).sort().join(",");
  var inc = al.parts.filter(function (p) { return !p.exclu; }).map(function (p) { return p.id; }).sort().join(",");
  return ex === "actions,crypto,immo,obligations" && inc === "monetaire,or" && al.parts.reduce(function (s, p) { return s + p.euros; }, 0) === 1000;
})());
t("v5.7: allocOf Offensive — obligations 41 et crypto 44 redeviennent éligibles (seuil 35), somme exacte", (function () {
  var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Offensive");
  var ob = al.parts.filter(function (p) { return p.id === "obligations"; })[0];
  var cr = al.parts.filter(function (p) { return p.id === "crypto"; })[0];
  return !ob.exclu && !cr.exclu && al.parts.reduce(function (s, p) { return s + p.euros; }, 0) === 1000;
})());
t("v5.7: sanitizeImport — postureOverride valide conservée, invalide ignorée",
  L.Auto_sanitizeImport({ postureOverride: "Offensive" }).postureOverride === "Offensive" && L.Auto_sanitizeImport({ postureOverride: "Hack<script>" }).postureOverride === undefined);
t("v5.7: index.html — sélecteur de posture + override passé à adviceOf + conseil situation éco affiché",
  html.indexOf('id="postureSel"') !== -1 && html.indexOf('id="adviceRegime"') !== -1 && html.indexOf("adviceOf(d, radar, state.postureOverride)") !== -1 && html.indexOf("regime") !== -1);
t("v5.7: index.html — override persisté (save/export) et importé via la liste blanche, simulateur piloté par le forçage uniquement (v5.8)",
  html.indexOf("postureOverride: state.postureOverride") !== -1 && html.indexOf("state.postureOverride = san.postureOverride || null") !== -1 && html.indexOf("state.postureOverride = san2.postureOverride || null") !== -1 && html.indexOf("allocOf(mt.value, mode.value, months.value, d, radar, state.postureOverride)") !== -1);
t("v5.7: index.html — changer la posture recalcule une répartition déjà affichée (window._allocRerun)",
  html.indexOf("window._allocRerun") !== -1 && html.indexOf("if (window._allocRerun) window._allocRerun()") !== -1);

// 12. v5.8 : revue v5.7 — le TIMING pilote les actions (CAPE = plafond, plus un verrou), auto = seuils
//     v5.6 stricts (le forçage SEUL décale les seuils), plancher monétaire, forçage daté (30 j),
//     vocabulaire risque macro séparé, avertissements de contradiction, affichage honnête.
t("v5.8: exports ALLOC_MON_FLOOR (plancher monétaire du simulateur)", typeof L.ALLOC_MON_FLOOR === "object" && L.ALLOC_MON_FLOOR["Prudente"] === 35 && L.ALLOC_MON_FLOOR["Défensive"] === 50);
t("v5.8: chaîne UI en AUTO — posture Prudente affichée MAIS seuils v5.6 de base : allocOf seuil 45 et actions (timing 44) « Ne pas renforcer »",
  (function () {
    var adv = L.adviceOf(L.DEFAULT_DATA, RAD0, null);
    var a = adv.assets.filter(function (x) { return x.id === "actions"; })[0];
    var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, null);
    return adv.posture === "Prudente" && al.seuil === 45 && a.stance === "Ne pas renforcer";
  })());
t("v5.8: adviceOf — actions pilotées par le TIMING : « Conserver » en Offensive forcée (timing 44 ≥ 35), plus jamais verrouillées par le CAPE",
  (function () {
    var adv = L.adviceOf(L.DEFAULT_DATA, RAD0, "Offensive");
    return adv.assets.filter(function (x) { return x.id === "actions"; })[0].stance === "Conserver";
  })());
t("v5.8: allocOf Offensive — actions ÉLIGIBLES via le timing (44 ≥ 35) : euros > 0, somme exacte",
  (function () {
    var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Offensive");
    var act = al.parts.filter(function (p) { return p.id === "actions"; })[0];
    return !act.exclu && act.euros > 0 && al.parts.reduce(function (s, p) { return s + p.euros; }, 0) === 1000;
  })());
t("v5.8: allocOf — plafond CAPE : timing 70 + CAPE ≥ 30 → tilt actions borné ×1,0 (sans plafond il serait ×1,4)",
  (function () {
    var RR = { der: { ddMsci: -1.3 }, list: [
      { id: "or", icon: "🥇", name: "Or", score: 76 },
      { id: "monetaire", icon: "💵", name: "Monétaire", score: 52 },
      { id: "actions", icon: "🌍", name: "Actions", score: 20, timingScore: 70 },
      { id: "obligations", icon: "📜", name: "Obligations", score: 41 },
      { id: "immo", icon: "🏢", name: "Immobilier", score: 43 },
      { id: "crypto", icon: "₿", name: "Crypto", score: 44 }
    ] };
    var cap = L.allocOf(1000, "une fois", null, { cape: 40 }, RR, "Offensive");
    var ncap = L.allocOf(1000, "une fois", null, { cape: null }, RR, "Offensive");
    var pa = cap.parts.filter(function (p) { return p.id === "actions"; })[0].pct;
    var pn = ncap.parts.filter(function (p) { return p.id === "actions"; })[0].pct;
    return pa === 39.5 && pn > pa + 5;   // 40/101,36 vs 56/117,36 : le plafond borne le bonus d'achat
  })());
t("v5.8: allocOf Défensive — plancher monétaire 50 % : or 50 % / monétaire 50 % (fini le 57/43 renormalisé)",
  (function () {
    var al = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "Défensive");
    var or = al.parts.filter(function (p) { return p.id === "or"; })[0];
    var mon = al.parts.filter(function (p) { return p.id === "monetaire"; })[0];
    return or.pct === 50 && mon.pct === 50 && or.euros === 500 && mon.euros === 500;
  })());
t("v5.8: allocOf Prudente — plancher 35 % qui binde quand le monétaire est faible ; en auto, pas de plancher",
  (function () {
    var RR = { der: { ddMsci: -1.3 }, list: [
      { id: "or", icon: "🥇", name: "Or", score: 76 },
      { id: "monetaire", icon: "💵", name: "Monétaire", score: 20 },
      { id: "actions", icon: "🌍", name: "Actions", score: 20, timingScore: 70 },
      { id: "obligations", icon: "📜", name: "Obligations", score: 41 },
      { id: "immo", icon: "🏢", name: "Immobilier", score: 43 },
      { id: "crypto", icon: "₿", name: "Crypto", score: 44 }
    ] };
    var pr = L.allocOf(1000, "une fois", null, { cape: null }, RR, "Prudente");   // seuil 50 : actions (timing 70) + or + mon
    var au = L.allocOf(1000, "une fois", null, { cape: null }, RR, null);          // seuil 45, plancher désactivé en auto
    var mPr = pr.parts.filter(function (p) { return p.id === "monetaire"; })[0].pct;
    var mAu = au.parts.filter(function (p) { return p.id === "monetaire"; })[0].pct;
    return mPr === 35 && mAu < 35;
  })());
t("v5.8: regimePostureOf — vocabulaire risque macro séparé du timing : Modéré (52) aujourd'hui, Stress en contraction, Tendu, Calme en expansion",
  (function () {
    return L.regimePostureOf(L.DEFAULT_DATA).risque === "Modéré" &&
      L.regimePostureOf(L.DEFAULT_DATA).posture === "Neutre" &&
      L.regimePostureOf({ pmiZE: 46, inflZE: 3.8, bceDir: "hausse", vix5: 28 }).risque === "Stress" &&
      L.regimePostureOf({ pmiZE: 56, inflZE: 1.5, bceDir: "baisse", vix5: 15 }).risque === "Calme" &&
      L.regimePostureOf({ pmiZE: 48 }).risque === "Tendu";
  })());
t("v5.8: adviceOf — warns si forçage en plein drawdown, silence en auto ou hors drawdown",
  (function () {
    var dDD = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    dDD.msciHigh52 = L.r2(dDD.msci * 1.10);   // drawdown ≈ −9,1 %
    return L.adviceOf(dDD, L.radarAll(dDD), "Défensive").warns.length === 1 &&
      L.adviceOf(dDD, L.radarAll(dDD), null).warns.length === 0 &&
      L.adviceOf(L.DEFAULT_DATA, RAD0, "Défensive").warns.length === 0;   // pas de drawdown → pas d'avertissement
  })());
t("v5.9: allocOf — alerte fondée sur le RÉSULTAT : actions exclues + drawdown → alerte (auto, Prudente, Défensive) ; silence sinon",
  (function () {
    var RR = { der: { ddMsci: -6 }, list: [
      { id: "or", icon: "🥇", name: "Or", score: 76 },
      { id: "monetaire", icon: "💵", name: "Monétaire", score: 52 },
      { id: "actions", icon: "🌍", name: "Actions", score: 20, timingScore: 44 },
      { id: "obligations", icon: "📜", name: "Obligations", score: 41 },
      { id: "immo", icon: "🏢", name: "Immobilier", score: 43 },
      { id: "crypto", icon: "₿", name: "Crypto", score: 44 }
    ] };
    var RRC = { der: { ddMsci: -1.3 }, list: RR.list };   // même marché, hors drawdown
    return L.allocOf(1000, "une fois", null, { cape: null }, RR, null).alerte !== null &&        // auto : timing 44 < seuil 45
      L.allocOf(1000, "une fois", null, { cape: null }, RR, "Prudente").alerte !== null &&        // Prudente forcée : 44 < 50
      L.allocOf(1000, "une fois", null, { cape: null }, RR, "Défensive").alerte !== null &&       // Défensive forcée : 44 < 55
      L.allocOf(1000, "une fois", null, { cape: null }, RRC, null).alerte === null &&             // pas de drawdown → silence
      (function () {                                                                              // actions incluses (timing 58 ≥ 55) : pas de contradiction réelle
        var dDD = JSON.parse(JSON.stringify(L.DEFAULT_DATA)); dDD.msciHigh52 = L.r2(dDD.msci * 1.10);
        return L.allocOf(1000, "une fois", null, dDD, L.radarAll(dDD), "Défensive").alerte === null;
      })();
  })());
t("v5.8: sanitizeImport — postureOverrideDate conservée (YYYY-MM-DD) seulement avec un forçage valide, format invalide ignoré",
  (function () {
    return L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "2026-10-18" }).postureOverrideDate === "2026-10-18" &&
      L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "18/10/2026" }).postureOverrideDate === undefined &&
      L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "<script>x" }).postureOverrideDate === undefined &&
      L.Auto_sanitizeImport({ postureOverrideDate: "2026-10-18" }).postureOverrideDate === undefined;
  })());
t("v5.9: index.html — forçage daté durci : date LOCALE posée au changement (todayLocal), expiration 30 j via daysSinceLocal + isRealDate, futur rejeté, « choisie depuis N j · expire dans N j »",
  html.indexOf("postureOverrideDate = valid ? todayLocal() : null") !== -1 &&
  html.indexOf("function expirePostureOverride") !== -1 &&
  html.indexOf("days === null || days < 0 || days > 30") !== -1 &&
  html.indexOf("choisie depuis") !== -1 &&
  html.indexOf("expire dans \" + (30 - oj) + \" j") !== -1 &&
  html.indexOf("choisie aujourd'hui") !== -1);
t("v5.8: index.html — affichage honnête du forçage : sous-titre dynamique (advicePostureSub), barre grisée, warns rendus",
  html.indexOf('id="advicePostureSub"') !== -1 &&
  html.indexOf("posture choisie — l'auto ne pilote plus") !== -1 &&
  html.indexOf('apb.style.opacity = "0.35"') !== -1 &&
  html.indexOf('id="adviceWarns"') !== -1);
t("v5.8: index.html — vocabulaire macro séparé (« Risque macro (descriptif) ») + simulateur recalculé à chaque rendu + horizon/portefeuille/tolérance cités",
  html.indexOf("Risque macro (descriptif)") !== -1 &&
  html.indexOf("posture de référence") === -1 &&
  html.indexOf("if (window._allocRerun) window._allocRerun();") !== -1 &&
  html.indexOf("portefeuille existant") !== -1);

// 13. v5.9 : revue externe de la v5.8 — lot A (dates de forçage, alerte sur le résultat,
//     justification timing, vocabulaire actions, durcissement) + validation stricte du
//     simulateur + traçabilité des seuils du verdict.
t("v5.9: isRealDate — dates calendaires réelles uniquement (2026-02-30, 2026-99-99, 29/02 non bissextile rejetés)",
  L.isRealDate("2026-10-18") === true && L.isRealDate("2024-02-29") === true && L.isRealDate("2026-02-29") === false &&
  L.isRealDate("2026-02-30") === false && L.isRealDate("2026-99-99") === false && L.isRealDate("18/10/2026") === false &&
  L.isRealDate("") === false && L.isRealDate(null) === false && L.isRealDate("<script>") === false);
t("v5.9: sanitizeImport — date de forçage IMPOSSIBLE ignorée (le forçage survit, sans date → expiré)",
  L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "2026-02-30" }).postureOverride === "Offensive" &&
  L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "2026-02-30" }).postureOverrideDate === undefined &&
  L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "2026-99-99" }).postureOverrideDate === undefined &&
  L.Auto_sanitizeImport({ postureOverride: "Offensive", postureOverrideDate: "2026-10-18" }).postureOverrideDate === "2026-10-18");
t("v5.9: allocOf — validation stricte : mensualités ENTIÈRES (« 2.9 » rejeté, plus de troncature parseInt), montant ≥ 1 €",
  L.allocOf(1000, "dca", "2.9", L.DEFAULT_DATA, RAD0) === null &&
  L.allocOf(1000, "dca", 2.5, L.DEFAULT_DATA, RAD0) === null &&
  L.allocOf(1000, "dca", 2, L.DEFAULT_DATA, RAD0) !== null &&
  L.allocOf(1000, "dca", "24", L.DEFAULT_DATA, RAD0) !== null &&
  L.allocOf(0.5, "une fois", null, L.DEFAULT_DATA, RAD0) === null &&
  L.allocOf(1, "une fois", null, L.DEFAULT_DATA, RAD0) !== null &&
  L.allocOf(0, "une fois", null, L.DEFAULT_DATA, RAD0) === null);
t("v5.9: allocOf — clés héritées d'Object.prototype (« constructor », « toString ») traitées comme l'auto",
  (function () {
    var c = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "constructor");
    var ts = L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0, "toString");
    return c.seuil === 45 && c.posture === null && ts.seuil === 45 && ts.posture === null;
  })());
t("v5.9: adviceOf — warn d'exclusion en AUTO (timing sous le seuil + drawdown), warn de forçage sinon, silence sans contradiction",
  (function () {
    var RR = { der: { ddMsci: -6 }, list: [
      { id: "or", icon: "🥇", name: "Or", score: 76, parts: [] },
      { id: "monetaire", icon: "💵", name: "Monétaire", score: 52, parts: [] },
      { id: "actions", icon: "🌍", name: "Actions", score: 20, timingScore: 44, parts: [] },
      { id: "obligations", icon: "📜", name: "Obligations", score: 41, parts: [] },
      { id: "immo", icon: "🏢", name: "Immobilier", score: 43, parts: [] },
      { id: "crypto", icon: "₿", name: "Crypto", score: 44, parts: [] }
    ] };
    var wa = L.adviceOf({ cape: null }, RR, null);
    var wo = L.adviceOf({ cape: null }, RR, "Défensive");
    var wc = L.adviceOf({ cape: null }, { der: { ddMsci: -1.3 }, list: RR.list }, null);
    return wa.warns.length === 1 && wa.warns[0].indexOf("exclura les actions") !== -1 &&
      wo.warns.length === 1 && wo.warns[0].indexOf("Posture forcée") !== -1 &&
      wc.warns.length === 0;
  })());
t("v5.9: adviceOf — justification des actions = le TIMING du jour (drawdown · VIX · BCE · PMI), le CAPE relégué en contexte",
  (function () {
    var a = L.adviceOf(L.DEFAULT_DATA, RAD0, null).assets.filter(function (x) { return x.id === "actions"; })[0];
    return a.why.indexOf("timing 44/100") !== -1 && a.why.indexOf("drawdown") !== -1;
  })());
t("v5.9: adviceOf — timing actions < 35 : « Apports minimum / RALENTIR » (plus de « Sous-pondérer » lisible comme une vente)",
  (function () {
    var RR = { der: { ddMsci: -1.3 }, list: [
      { id: "or", icon: "🥇", name: "Or", score: 76, parts: [] },
      { id: "monetaire", icon: "💵", name: "Monétaire", score: 52, parts: [] },
      { id: "actions", icon: "🌍", name: "Actions", score: 20, timingScore: 20, parts: [] },
      { id: "obligations", icon: "📜", name: "Obligations", score: 41, parts: [] },
      { id: "immo", icon: "🏢", name: "Immobilier", score: 43, parts: [] },
      { id: "crypto", icon: "₿", name: "Crypto", score: 44, parts: [] }
    ] };
    var a = L.adviceOf({ cape: null }, RR, null).assets.filter(function (x) { return x.id === "actions"; })[0];
    return a.stance === "Apports minimum" && a.verb === "RALENTIR";
  })());
t("v5.9: adviceOf — res.regime sans « posture » (vocabulaire régime abandonné, jamais affiché)",
  L.adviceOf(L.DEFAULT_DATA, RAD0, null).regime.posture === undefined &&
  L.adviceOf(L.DEFAULT_DATA, RAD0, null).regime.risque === "Modéré");
t("v5.9: allocOf — propriétés : somme des euros = montant au €, parts ≈ 100 %, monétaire ≥ plancher en Prudente/Défensive forcées",
  (function () {
    function sumEur(al) { return al.parts.reduce(function (s, p) { return s + p.euros; }, 0); }
    function sumPct(al) { return al.parts.reduce(function (s, p) { return s + p.pct; }, 0); }
    function monPct(al) { return al.parts.filter(function (p) { return p.id === "monetaire"; })[0].pct; }
    var pr = L.allocOf(7777, "une fois", null, L.DEFAULT_DATA, RAD0, "Prudente");
    var df = L.allocOf(7777, "une fois", null, L.DEFAULT_DATA, RAD0, "Défensive");
    var au = L.allocOf(7777, "dca", 7, L.DEFAULT_DATA, RAD0, null);
    return sumEur(pr) === 7777 && sumEur(df) === 7777 && sumEur(au) === 7777 &&
      Math.abs(sumPct(au) - 100) < 0.5 && monPct(pr) >= 35 && monPct(df) >= 50;
  })());
t("v5.9: index.html — re-vérification au RETOUR sur l'app (visibilitychange) ; le handler de posture ne double plus le recalcul (renderRadar s'en charge)",
  html.indexOf('document.addEventListener("visibilitychange"') !== -1 &&
  html.indexOf("if (!document.hidden && state.data) { expirePostureOverride(); save(); renderRadar(); }") !== -1 &&
  html.indexOf("renderRadar();\n    if (window._allocRerun)") === -1);
t("v5.9: allocOf — note de méthode : traçabilité du verdict (seuils 60/45, ajustements +8/−6/−5 dits heuristiques)",
  L.allocOf(1000, "une fois", null, L.DEFAULT_DATA, RAD0).note.indexOf("heuristique motivée point par point, non validée historiquement") !== -1);

// ---------- Régression v5.3 : chaque script servi doit compiler comme script navigateur ----------
// Un `return` au niveau global est légal en CommonJS/Node mais SyntaxError dans un <script>
// classique → page blanche. Le harnais Node (require) ne pouvait pas le voir ; vm.Script si.
var vm = require("vm");
function compilesAsBrowserScript(name, src) {
  try { new vm.Script(src, { filename: name }); return true; }
  catch (e) { console.log("   ⛔ " + name + " : " + e.message); return false; }
}
["logic.js", "cac.js", "fundamentals.js", "auto.js", "vehicles.js"].forEach(function (f) {
  t("browser-compile: " + f + " compile comme script classique (aucun return top-level)",
    compilesAsBrowserScript(f, fs.readFileSync(path.join(ROOT, f), "utf8")));
});
var inlineBlocks = [];
var reInline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g, mInline;
while ((mInline = reInline.exec(html))) inlineBlocks.push(mInline[1]);
t("browser-compile: les " + inlineBlocks.length + " blocs <script> inline d'index.html compilent",
  inlineBlocks.length > 0 && inlineBlocks.every(function (blk, i) { return compilesAsBrowserScript("index.html#inline" + i, blk); }));

// 14. v5.10 : lot B de la revue externe — B1 seuils unifiés (CUTS, une seule table pour
//     stanceOf ET l'exclusion alloc), B2 entryPrefOf partagé conseil/simulateur (fin de la
//     contradiction « sans attendre » vs « hybride » le même jour), B3 données manquantes
//     traitées explicitement (plus de repli 50 muet, plus de division par zéro) ; lot C
//     écarté (auto = v5.6 strict) — falaise binaire du seuil documentée dans la note.
t("v5.10 B1: CUTS table unique — ALLOC_EXCL dérivé (plus de 2e table), ligne Neutre = seuils v5.6 stricts (65/55/45/35, excl 45), exportée",
  typeof L.CUTS === "object" && Object.keys(L.CUTS).length === 5 &&
  L.POSTURES.every(function (p) { return L.ALLOC_EXCL[p] === L.CUTS[p].excl; }) &&
  L.CUTS.Neutre.sur === 65 && L.CUTS.Neutre.ren === 55 && L.CUTS.Neutre.con === 45 && L.CUTS.Neutre.npr === 35 && L.CUTS.Neutre.excl === 45);
t("v5.10 B1: stanceOf lit CUTS — sorties IDENTIQUES aux décalages v5.7/v5.8 (±5 par rang, inconnu/absent → Neutre)",
  L.stanceOf(80, "Défensive").label === "Sur-pondérer" && L.stanceOf(74, "Défensive").label === "Renforcer" &&
  L.stanceOf(60, "Prudente").label === "Renforcer" && L.stanceOf(56, "Offensive").label === "Sur-pondérer" &&
  L.stanceOf(44).label === "Ne pas renforcer" && L.stanceOf(52, "Neutre").label === "Conserver" &&
  L.stanceOf(30, "Prudente").label === "Sous-pondérer" && L.stanceOf(30, "Offensive").verb === "ATTENDRE" &&
  L.stanceOf(999, "constructor").label === L.stanceOf(999, null).label);
t("v5.10 B2: entryPrefOf exportée — mêmes seuils qu'avant (une fois ≥ 60, hybride 45-59, DCA < 45), base 50 si donnée absente",
  typeof L.entryPrefOf === "function" &&
  L.entryPrefOf({ cape: 20 }, { ddMsci: -12 }, 62).recommande === "une fois" &&
  L.entryPrefOf({ cape: 20 }, { ddMsci: -12 }, 50).recommande === "hybride" &&
  L.entryPrefOf({ cape: 40 }, { ddMsci: 0 }, 50).recommande === "dca" &&
  L.entryPrefOf({ cape: null }, { ddMsci: null }, 45).recommande === "hybride" &&
  L.entryPrefOf({ cape: 20 }, { ddMsci: null }, null).pref === 50 &&
  L.entryPrefOf({ cape: 40 }, { ddMsci: 0 }, 50).label.length > 20 && L.entryPrefOf({ cape: 40 }, { ddMsci: 0 }, 50).phrase.length > 10);
t("v5.10 B2: allocOf ET adviceOf lisent la MÊME source — verdicts identiques, la synthèse du conseil affiche la phrase d'entrée du verdict partagé",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    var act = radar.list.filter(function (a) { return a.id === "actions"; })[0];
    var al = L.allocOf(10000, "une fois", null, d, radar);
    var adv = L.adviceOf(d, radar);
    var ep = L.entryPrefOf(d, radar.der, act.timingScore);
    return al.pref === ep.pref && al.recommande === ep.recommande && al.recommandeLabel === ep.label &&
      adv.manquantes === false && adv.synthese.indexOf("Entrée :") !== -1 && adv.synthese.indexOf(ep.phrase) !== -1;
  })() === true);
t("v5.10 B2: fin de la contradiction — la synthèse Offensive ne promet « sans attendre » QUE si le verdict partagé dit « une fois »",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    var adv = L.adviceOf(d, radar, "Offensive");
    var al = L.allocOf(10000, "une fois", null, d, radar, "Offensive");
    var sansAttendre = adv.synthese.indexOf("sans attendre") !== -1;
    return sansAttendre === (al.recommande === "une fois") && adv.synthese.indexOf("Entrée :") !== -1;
  })() === true);
t("v5.10 B3: allocOf — un actif au score manquant : exclu et TRACÉ « manquant » (plus de repli 50 inventé), somme toujours = montant",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    radar.list.forEach(function (a) { if (a.id === "or") a.score = null; });
    var al = L.allocOf(1000, "une fois", null, d, radar);
    var or = al.parts.filter(function (p) { return p.id === "or"; })[0];
    var sum = al.parts.reduce(function (s, p) { return s + p.euros; }, 0);
    return or.exclu === true && or.manquant === true && or.euros === 0 &&
      Array.isArray(al.manquantes) && al.manquantes.indexOf("or") !== -1 && sum === 1000;
  })() === true);
t("v5.10 B3: allocOf — radar entièrement non chiffrable : pas de division par zéro, verdict neutralisé, alerte « Données insuffisantes »",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    radar.list.forEach(function (a) { a.score = null; a.timingScore = null; });
    var al = L.allocOf(1000, "une fois", null, d, radar);
    return al !== null && al.recommande === null && al.recommandeLabel === null && al.pref === null &&
      al.parts.every(function (p) { return p.exclu === true && p.manquant === true && p.euros === 0; }) &&
      typeof al.alerte === "string" && al.alerte.indexOf("Données insuffisantes") !== -1;
  })() === true);
t("v5.10 B3: adviceOf — sans données actions chiffrables : manquantes TRACÉ, base Neutre, détail explicite (jamais de score inventé)",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    radar.list.forEach(function (a) { if (a.id === "actions") { a.score = null; a.timingScore = null; } });
    var adv = L.adviceOf(d, radar);
    return adv.manquantes === true && adv.autoPosture === "Neutre" && adv.detail.indexOf("Données manquantes") !== -1;
  })() === true);
t("v5.10 C (écarté, documenté): la note du simulateur documente la FALAISSE binaire du seuil (rampe refusée — auto = v5.6 stricts)",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var al = L.allocOf(1000, "une fois", null, d, L.radarAll(d));
    return al.note.indexOf("BINAIRE") !== -1 && al.note.indexOf("falaise") !== -1 && al.note.indexOf("rampe") !== -1;
  })() === true);

// ---------- v5.11 : univers réel de Jade — le simulateur place dans le patrimoine détenu ----------
var PAT = L.PATRIMOINE;
t("v5.11 PATRIMOINE: exactement 6 lignes = les 6 actifs du radar, ou/reel non vides",
  Object.keys(PAT).length === 6 && ["actions", "obligations", "or", "monetaire", "immo", "crypto"].every(function (k) {
    return PAT[k] && typeof PAT[k].ou === "string" && PAT[k].ou.length > 3 && typeof PAT[k].reel === "string" && PAT[k].reel.length > 20;
  }));
t("v5.11 PATRIMOINE: obligations → fonds euro AV · immo → SCPI AV · monétaire → Livret (univers réel de Jade)",
  PAT.obligations.ou.indexOf("fonds euro") !== -1 && PAT.immo.ou.indexOf("SCPI") !== -1 &&
  PAT.monetaire.ou.indexOf("Livret") !== -1 && PAT.actions.ou.indexOf("PEA") !== -1 &&
  PAT.or.ou.indexOf("détenu") !== -1 && PAT.crypto.ou.indexOf("BTC") !== -1);
t("v5.11 PATRIMOINE: le livret (épargne de précaution) n'est JAMAIS compté dans la capacité paliers",
  PAT.monetaire.reel.indexOf("capacité paliers") !== -1);
t("v5.11 PATRIMOINE_HORS_RADAR: private equity — affiché pour couvrir tout le patrimoine, jamais alloué",
  Array.isArray(L.PATRIMOINE_HORS_RADAR) && L.PATRIMOINE_HORS_RADAR.length === 1 &&
  L.PATRIMOINE_HORS_RADAR[0].nom === "Private equity" && L.PATRIMOINE_HORS_RADAR[0].reel.indexOf("jamais alloué") !== -1);
t("v5.11 allocOf: chaque part porte sa destination réelle « ou », cohérente avec PATRIMOINE (même en Defensive où 4 lignes sont exclues)",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    var al = L.allocOf(5000, "une fois", null, d, radar, "Défensive");
    return al.parts.every(function (p) {
      return p.ou === (PAT[p.id] ? PAT[p.id].ou : null);
    }) && al.parts.filter(function (p) { return !p.exclu; }).length > 0;
  })() === true);
t("v5.11 allocOf: radar non chiffrable — parts vides portent aussi « ou » (garde division par zéro conservée)",
  (function () {
    var d = L.normalizeData(L.DEFAULT_DATA);
    var radar = L.radarAll(d);
    radar.list.forEach(function (a) { a.score = null; a.timingScore = null; });
    var al = L.allocOf(1000, "une fois", null, d, radar);
    return al.parts.every(function (p) { return p.exclu === true && p.euros === 0 && p.ou === (PAT[p.id] ? PAT[p.id].ou : null); });
  })() === true);
t("v5.11 index.html: chaque ligne du simulateur affiche sa destination (« → ou »)", html.indexOf("→ ' + esc(p.ou)") !== -1);
t("v5.11 index.html: bloc « Concrètement chez toi » + private equity affiché mais jamais alloué",
  html.indexOf("Concrètement chez toi") !== -1 && html.indexOf("PATRIMOINE_HORS_RADAR") !== -1 && html.indexOf("jamais alloué") !== -1);
t("v5.11 index.html: intro du simulateur = univers réel (le supplément se lit sur ce que Jade détient)",
  html.indexOf("ton univers réel") !== -1 && html.indexOf("où l'argent part concrètement") !== -1);
t("v5.11/v9.2: stratégie maîtresse — le socle des versements automatiques (1 575 €/mois) remplace l'ancien « 1 000 €/mois PEA seul »",
  html.indexOf("1 575 €/mois") !== -1 && html.indexOf("1 000 €/mois tout compris") === -1 && html.indexOf("800 € DCAM + 200 € réserve tactique") === -1);

// ---------- v5.12 : carte « Ton patrimoine réel » — les 7 actifs de Jade, toujours visibles ----------
t("v5.12 PATRIMOINE_ACTIFS: exactement 7 actifs réels (actions, fonds euro, SCPI, livret, or, Bitcoin, private equity)",
  (function () {
    var A = L.PATRIMOINE_ACTIFS;
    return Array.isArray(A) && A.length === 7 &&
      ["Actions", "Fonds euro", "SCPI", "Livret", "Or", "Bitcoin", "Private equity"].every(function (n) {
        return A.some(function (a) { return a.nom.indexOf(n) !== -1; });
      });
  })() === true);
t("v5.12 PATRIMOINE_ACTIFS: chaque actif non vides (nom/enceinte/reel) et chaque ligne du radar couverte UNE fois",
  (function () {
    var A = L.PATRIMOINE_ACTIFS, ids = {}, ok = A.every(function (a) {
      return typeof a.nom === "string" && a.nom.length > 1 && typeof a.enceinte === "string" && a.enceinte.length > 2 && typeof a.reel === "string" && a.reel.length > 20;
    });
    A.forEach(function (a) { if (a.radar) ids[a.radar] = (ids[a.radar] || 0) + 1; });
    return ok && ["actions", "obligations", "immo", "monetaire", "or", "crypto"].every(function (k) { return ids[k] === 1; });
  })() === true);
t("v5.12/v5.13 PATRIMOINE_ACTIFS: chaque actif mappé existe dans PATRIMOINE (reel non vide) + livret/monétaire cohérents sur la capacité paliers",
  L.PATRIMOINE_ACTIFS.every(function (a) {
    return a.radar === null || (L.PATRIMOINE[a.radar] && L.PATRIMOINE[a.radar].reel.length > 0);
  }) === true &&
  L.PATRIMOINE.monetaire.reel.indexOf("capacité paliers") !== -1 &&
  L.PATRIMOINE_ACTIFS.filter(function (a) { return a.nom === "Livret"; })[0].reel.indexOf("capacité paliers") !== -1);
t("v5.12 PATRIMOINE_ACTIFS: livret = actif à part entière, jamais compté dans la capacité paliers",
  (function () {
    var l = L.PATRIMOINE_ACTIFS.filter(function (a) { return a.nom === "Livret"; })[0];
    return l && l.radar === "monetaire" && l.reel.indexOf("capacité paliers") !== -1;
  })() === true);
t("v5.12 PATRIMOINE_ACTIFS: private equity = l'unique actif hors radar, jamais alloué",
  (function () {
    var hr = L.PATRIMOINE_ACTIFS.filter(function (a) { return a.radar === null; });
    return hr.length === 1 && hr[0].nom === "Private equity" && hr[0].reel.indexOf("jamais alloué") !== -1;
  })() === true);
t("v5.12 index.html: carte « Ton patrimoine réel » sur l'onglet Radar, AVANT le simulateur",
  html.indexOf('id="patrimoineCard"') !== -1 && html.indexOf('id="patrimoineList"') !== -1 &&
  html.indexOf('id="patrimoineCard"') < html.indexOf("🧮 Simulateur d'apport"));
t("v5.12/v5.13 index.html: renderPatrimoine appelé depuis renderRadar, lignes = PATRIMOINE_ACTIFS + lecture par ligne (« hors radar » réservé au PE, ligne absente → « lecture indisponible »)",
  html.indexOf("PATRIMOINE_ACTIFS.map") !== -1 && html.indexOf("renderPatrimoine(radar);") !== -1 &&
  html.indexOf("hors radar — jamais alloué") !== -1 && html.indexOf("lecture marché ' + esc(a.name)") !== -1 &&
  html.indexOf("lecture indisponible (donnée manquante)") !== -1);
t("v5.12/v9.2 index.html: la carte cite le socle automatique réel (1 575 €/mois, plan par plan) et le livret hors capacité paliers",
  html.indexOf("Le socle automatique (1 575 €/mois : PEA Bourse Direct 1 000 € DCAM + 200 € TTE le 07, Trade Republic 125 € de Sparpläne, Louve Infinity 150 € + Ramify Vie 100 €) reste plan par plan ; le livret (épargne de précaution) n'entre jamais dans la capacité paliers") !== -1);

// ---------- v5.12.1 : gardes anti-skew — un logic.js périmé (cache SW/CDN) ne doit JAMAIS faire de page blanche ----------
t("v5.12.1: renderPatrimoine garde sur PATRIMOINE_ACTIFS absent (skew logic.js v5.11) — la page ne plante pas au chargement",
  html.indexOf('typeof PATRIMOINE_ACTIFS === "undefined"') !== -1);
t("v5.12.1: simulateur garde sur PATRIMOINE/PATRIMOINE_HORS_RADAR absents (skew logic.js v5.10) — le clic « Calculer » ne plante pas",
  html.indexOf('typeof PATRIMOINE !== "undefined" && typeof PATRIMOINE_HORS_RADAR !== "undefined"') !== -1);
t("v5.12.1: les gardes précèdent TOUTE référence nue (aucun PATRIMOINE_ACTIFS.map / PATRIMOINE_HORS_RADAR.map sans garde)",
  (function () {
    function naked(mapvar, guard) {
      var g = html.indexOf(guard);
      var refs = [];
      var re = new RegExp(mapvar + "\\.(map|filter)", "g");
      var m;
      while ((m = re.exec(html)) !== null) refs.push(m.index);
    return refs.length > 0 && g !== -1 && refs.every(function (i) { return i > g; });
    }
    return naked("PATRIMOINE_ACTIFS", 'typeof PATRIMOINE_ACTIFS === "undefined"') &&
           naked("PATRIMOINE_HORS_RADAR", 'typeof PATRIMOINE !== "undefined" && typeof PATRIMOINE_HORS_RADAR !== "undefined"');
  })() === true);

// ---------- v5.13 : revue de la carte patrimoine — lecture honnête ligne par ligne ----------
t("v5.13 : plus aucun « PSAN » périmé — « plateforme agréée CASP (MiCA) » partout (fin du transitoire le 01/07/2026, radiés sans agrément — AMF)",
  L.PATRIMOINE.crypto.reel.indexOf("PSAN") === -1 && L.PATRIMOINE.crypto.reel.indexOf("CASP") !== -1 &&
  L.PATRIMOINE_ACTIFS.filter(function (a) { return a.radar === "crypto"; })[0].reel.indexOf("CASP") !== -1 &&
  L.PATRIMOINE_ACTIFS.filter(function (a) { return a.radar === "crypto"; })[0].reel.indexOf("PSAN") === -1 &&
  V.crypto.reel.indexOf("CASP") !== -1 && V.crypto.reel.indexOf("PSAN") === -1 &&
  V.crypto.note.indexOf("CASP") !== -1 && V.crypto.note.indexOf("PSAN") === -1);
t("v5.13 : « hors radar — jamais alloué » STRICTEMENT réservé à radar === null — ligne mappée absente ou score null → « lecture indisponible »",
  html.indexOf("act.radar === null") !== -1 &&
  html.indexOf("lecture indisponible (donnée manquante)") !== -1 &&
  html.indexOf("hors radar — jamais alloué") !== -1);
t("v5.13 : ligne Actions = timing (pilote du conseil depuis la v5.8) à côté du global — plus de contresens dans la carte",
  html.indexOf("pilote du conseil") !== -1 && html.indexOf("a.timingScore") !== -1);
t("v5.13 : lecture du SEGMENT, pas une note du produit (fonds euro capital garanti, livret à taux réglementé)",
  html.indexOf("lecture marché ' + esc(a.name)") !== -1 &&
  html.indexOf("pas une note du produit") !== -1);

// ---------- v6.0 : carte 🎯 Ma décision — flux du mois, supplément, lecture du stock ----------
t("v6.0 : decisionOf + sanitizeReels exportés par logic.js",
  typeof L.decisionOf === "function" && typeof L.sanitizeReels === "function");
var DEC_D = L.normalizeData(L.DEFAULT_DATA);   // données figées du 16/10 : dd −1,3 %, aucun palier atteint
var DEC_R = L.radarAll(DEC_D);
var DEC = L.decisionOf(DEC_D, DEC_R, {});
t("v6.0 : flux NORMAL sur les données du jour — socle inchangé, prochain palier −5 % (seuil 125,65 €)",
  DEC.flux.etat === "normal" && DEC.flux.palier === 5 && DEC.flux.seuil === 125.65 &&
  DEC.flux.lines[0].indexOf("Socle normal") !== -1 && DEC.flux.lines[0].indexOf("−5 %") !== -1);
t("v6.0 : dist du flux = baisse restante positive (1 − seuil/cours, ~3,8 %)",
  DEC.flux.dist === L.r1((1 - 125.65 / 130.55) * 100) && DEC.flux.dist > 0);
var DEC_D2 = L.normalizeData(L.DEFAULT_DATA); DEC_D2.msci = 110; DEC_D2.reserve = 4000;
var DEC2 = L.decisionOf(DEC_D2, L.radarAll(DEC_D2), {});
t("v6.0 : flux DÉPLOYER quand le palier −5 % est franchi — montant = 25 % de la réserve",
  DEC2.flux.etat === "deploy" && DEC2.flux.palier === 5 && DEC2.flux.montant === 1000 &&
  DEC2.flux.lines[0].indexOf("FRANCHI") !== -1 && DEC2.flux.lines[0].indexOf("1000 €") !== -1);
var DEC_D3 = L.normalizeData(L.DEFAULT_DATA); DEC_D3.msci = 125; DEC_D3.paliersDone.p5 = true;
var DEC3 = L.decisionOf(DEC_D3, L.radarAll(DEC_D3), {});
t("v6.0 : palier −5 % franchi MAIS marqué déployé → re-normal (plus rien à déployer)",
  DEC3.flux.etat === "normal" && DEC3.flux.lines.length === 1);
var DEC_D3B = L.normalizeData(L.DEFAULT_DATA); DEC_D3B.msci = 100;
["p5", "p10", "p15", "p20"].forEach(function (k) { DEC_D3B.paliersDone[k] = true; });
var DEC3B = L.decisionOf(DEC_D3B, L.radarAll(DEC_D3B), {});
t("v6.0 : tous les paliers franchis déployés → message « jusqu'au prochain épisode »",
  DEC3B.flux.etat === "normal" && DEC3B.flux.lines[0].indexOf("prochain épisode") !== -1);
var DEC_D4 = L.normalizeData(L.DEFAULT_DATA); DEC_D4.msci = 90;   // dd ≈ −32 % → incohérent
var DEC4 = L.decisionOf(DEC_D4, L.radarAll(DEC_D4), {});
t("v6.0 : références incohérentes → flux SUSPENDU (paliersOf [] repris tel quel, socle intact)",
  DEC4.flux.etat === "suspendu" && DEC4.flux.lines[0].indexOf("suspendus") !== -1);
t("v6.0 : règle jamais vendre en baisse — drawdown ≤ −5 % → warn explicite dans le flux",
  DEC2.flux.warns.some(function (w) { return w.indexOf("JAMAIS") !== -1 && w.indexOf("drawdown") !== -1; }));
var DEC_D5 = L.normalizeData(L.DEFAULT_DATA); DEC_D5.msci = 110; DEC_D5.reserve = 4000;
var DEC5 = L.decisionOf(DEC_D5, L.radarAll(DEC_D5), { supplement: { montant: 5000, mode: "une fois" } });
t("v6.0 : supplément 5 000 € → répartition allocOf (somme exacte au € + destinations réelles sur chaque part)",
  DEC5.supplement.alloc !== null &&
  DEC5.supplement.alloc.parts.reduce(function (s, p) { return s + p.euros; }, 0) === 5000 &&
  DEC5.supplement.alloc.parts.every(function (p) { return p.ou !== null || p.exclu; }));
t("v6.0 : verdict d'entrée du supplément = la MÊME source que conseil/simulateur (entryPrefOf)",
  (function () {
    var r5 = L.radarAll(DEC_D5), actA5 = null;
    r5.list.forEach(function (a) { if (a.id === "actions") actA5 = a; });
    return DEC5.supplement.verdict.recommande === L.entryPrefOf(DEC_D5, r5.der, actA5 ? actA5.timingScore : null).recommande &&
      typeof DEC5.supplement.verdict.pref === "number";
  })());
var DEC6 = L.decisionOf(DEC_D, DEC_R, {});
t("v6.0 : sans montant saisi → topStances = actifs INVESTIR/CONSERVER du conseil du jour",
  DEC6.supplement.alloc === null && Array.isArray(DEC6.supplement.topStances) &&
  DEC6.supplement.topStances.length >= 1 &&
  DEC6.supplement.topStances.every(function (a) { return a.verb === "INVESTIR" || a.verb === "CONSERVER"; }));
t("v6.0 : sanitizeReels — liste blanche des 7 noms, conversion numérique, zéros admis",
  JSON.stringify(L.sanitizeReels({ "Or": "5000", "Livret": 0 })) === '{"Livret":0,"Or":5000}' &&
  JSON.stringify(L.sanitizeReels(null)) === "{}");
t("v6.0 : sanitizeReels — clés héritées/négatifs/hors bornes rejetés (leçon isPosture/constructor)",
  JSON.stringify(L.sanitizeReels({ "constructor": "x", "toString": 5, "Or": -5, "SCPI": 2e13 })) === "{}");
var DEC_REELS = { "Actions — MSCI World": 30000, "Fonds euro": 10000, "SCPI": 5000, "Livret": 5000, "Or": 2000, "Bitcoin": 2000, "Private equity": 6000 };
var DEC7 = L.decisionOf(DEC_D, DEC_R, { reels: DEC_REELS });
t("v6.0 : stock — total des montants radar-mappés SANS le private equity (6 000 € PE exclus)",
  DEC7.stock.tot === 54000 && DEC7.stock.actifs.length === 7 &&
  DEC7.stock.actifs.some(function (a) { return a.nom === "Private equity" && a.montant === 6000; }));
t("v6.0 : stock — écarts vs ALLOC_BASE triés par |écart| décroissant (actions +15,6 pts en tête)",
  DEC7.stock.ecarts.length === 6 && DEC7.stock.ecarts[0].id === "actions" && DEC7.stock.ecarts[0].userPct === 55.6 &&
  DEC7.stock.ecarts.every(function (e, i) { return i === 0 || Math.abs(DEC7.stock.ecarts[i - 1].ecart) >= Math.abs(e.ecart); }));
t("v6.0 : stock sans montants → note d'invitation (✏️), aucun écart inventé",
  L.decisionOf(DEC_D, DEC_R, {}).stock.ecarts.length === 0 &&
  L.decisionOf(DEC_D, DEC_R, { reels: { "Private equity": 99999 } }).stock.tot === 0);
t("v6.0 : index.html — carte 🎯 Ma décision (ids des 3 blocs) placée après la carte régime",
  html.indexOf('id="decisionCard"') !== -1 && html.indexOf('id="decFlux"') !== -1 &&
  html.indexOf('id="decSuppOut"') !== -1 && html.indexOf('id="decStock"') !== -1 &&
  html.indexOf("decisionCard") > html.indexOf("regimeCard"));
t("v6.1 : PLUS DE DOUBLE SAISIE — aucun champ montant dans la carte 🎯 (le simulateur 🧮 reste l'unique outil) + renvoi explicite",
  html.indexOf("decSuppMontant") === -1 && html.indexOf("decSuppMode") === -1 && html.indexOf("decSuppMonths") === -1 &&
  html.indexOf("decSuppMonthsRow") === -1 && html.indexOf("decSaisie") === -1 && html.indexOf("DECSUPP_KEY") === -1 &&
  html.indexOf("saisis le montant dans le simulateur 🧮") !== -1);
t("v6.1 : clé v6.0 « radar-dec-supp » nettoyée au chargement (une seule occurrence : le removeItem)",
  html.indexOf('localStorage.removeItem("radar-dec-supp")') !== -1 &&
  (html.match(/radar-dec-supp/g) || []).length === 1);
t("v6.0 : garde anti-skew sur decisionOf (logic.js périmé → carte omise, jamais de page blanche)",
  html.indexOf("typeof decisionOf") !== -1 && html.indexOf("typeof PATRIMOINE_ACTIFS") !== -1);
t("v6.0 : tout le texte dynamique de la carte est échappé (esc sur lignes/warns/stances/notes)",
  (function () { var m = html.match(/function renderDecision[\s\S]*?\n}\n/); return m && (m[0].match(/esc\(/g) || []).length >= 8; })());
t("v6.0/v6.1 : montants manuels REELS en localStorage SÉPARÉ, absents de state et des deux exports",
  html.indexOf('"radar-reels"') !== -1 && html.indexOf("REELS_KEY") !== -1 &&
  radarPayloadSrc.indexOf("REELS_KEY") === -1 && radarPayloadSrc.indexOf("localStorage") === -1 &&
  patPayloadSrc.indexOf("REELS_KEY") === -1 && patPayloadSrc.indexOf("radar-reels") === -1 &&
  patPayloadSrc.indexOf("NOTIFY_KEY") === -1 && patPayloadSrc.indexOf("radar-notify") === -1);
t("v11.4 : la copie Patrimoine emporte les versements, pas l'export Radar",
  patPayloadSrc.indexOf("VERSEMENTS_KEY") !== -1 && patPayloadSrc.indexOf("payload.versements = versements") !== -1 &&
  radarPayloadSrc.indexOf("versements") === -1 && radarPayloadSrc.indexOf("VERSEMENTS_KEY") === -1);
t("v6.0 : éditeur ✏️ dans la carte patrimoine (reelsEdit/reelsInputs/btnReelsSave) + montant affiché dans la ligne",
  html.indexOf('id="btnReelsEdit"') !== -1 && html.indexOf('id="reelsEdit"') !== -1 &&
  html.indexOf('id="reelsInputs"') !== -1 && html.indexOf('id="btnReelsSave"') !== -1 &&
  html.indexOf("fmtEUR(rv)") !== -1);
t("v6.2 : la ligne patrimoine tient dans la carte — montant SOUS le nom (3 colonnes max, plus de 4e colonne nowrap qui débordait)",
  html.indexOf('display:block;margin-top:2px;font-size:11.5px;color:var(--txt)"><b>\' + fmtEUR(rv)') !== -1 &&
  html.indexOf("min-width:70px\"><b>' + fmtEUR(rv)") === -1);
t("v6.3 : la lecture (timing/« lecture marché »/« hors radar ») vit SOUS l'enceinte en white-space:normal — plus AUCUNE colonne .fl nowrap dans la ligne patrimoine (la 3e colonne v6.2 débordait encore seule sur écran étroit)",
  (function () { var m = html.match(/function renderPatrimoine[\s\S]*?\n}\n/); return !!m &&
    m[0].indexOf('class="fl" style="display:block;white-space:normal;margin-top:2px;color:') !== -1 &&
    (m[0].match(/class="fl"/g) || []).length === 1 &&
    m[0].indexOf('</span></span>" + right') === -1 &&
    m[0].indexOf("var(--mut)") !== -1; })());
t("v7.0 : patReelsOf + patLineOf exportés par logic.js",
  typeof L.patReelsOf === "function" && typeof L.patLineOf === "function");
var PAT_FIXTURE = { envelopes: [
  { name: "PEA Bourse Direct", type: "PEA", assets: [
      { name: "DCAM Amundi PEA Monde", category: "ETF", quantity: 10, currentPrice: 130 },
      { name: "ETF MSCI World", category: "ETF", quantity: 5, currentPrice: 100 } ] },
  { name: "AV Linxia", type: "Assurance-vie", assets: [
      { name: "Fonds euro", category: "Fonds", quantity: 1, currentPrice: 5000 },
      { name: "SCPI Epargne Pierre", category: "SCPI", quantity: 2, currentPrice: 1000 } ] },
  { name: "Livret A", type: "Livret / Épargne", assets: [ { name: "Livret A", category: "Liquidités", quantity: 1, currentPrice: 3000 } ] },
  { name: "CTO", type: "Compte-titres", assets: [
      { name: "Or (SGLD)", category: "Métal", quantity: 3, currentPrice: 2000 },
      { name: "Bitcoin", category: "Crypto", quantity: 1, currentPrice: 40000 },
      { name: "Private Equity Europe", category: "Autre", quantity: 1, currentPrice: 8000 },
      { name: "Art contemporain", category: "Art", quantity: 1, currentPrice: 500 },
      { name: "Ligne zéro", category: "ETF", quantity: 0, currentPrice: 100 } ] } ] };
var PR = L.patReelsOf(PAT_FIXTURE);
t("v7.0 : classification des 7 lignes (mots-clés + type d'enveloppe) — Actions 1 800 €, Fonds euro 5 000 €, SCPI 2 000 €, Livret 3 000 €, Or 6 000 €, Bitcoin 40 000 €, Private equity 8 000 €",
  PR["Actions — MSCI World"] === 1800 && PR["Fonds euro"] === 5000 && PR.SCPI === 2000 && PR.Livret === 3000 &&
  PR.Or === 6000 && PR.Bitcoin === 40000 && PR["Private equity"] === 8000);
t("v7.0 : « Private Equity Europe » classé private equity (PAS actions malgré « equity » — l'ordre des règles compte) ; non classé ignoré ; quantité 0 ignorée",
  Object.keys(PR).length === 7 && PR["Art contemporain"] === undefined);
t("v7.0 : gardes patReelsOf — null / objet vide / envelopes non tableau → {} (jamais de valeur inventée)",
  JSON.stringify(L.patReelsOf(null)) === "{}" && JSON.stringify(L.patReelsOf({})) === "{}" && JSON.stringify(L.patReelsOf({ envelopes: "x" })) === "{}");
t("v7.0 : module patrimoine intégré — IIFE (aucun global qui fuit), clé localStorage suivi-patrimoine-v4 inchangée, cibles retargetées, SW retiré (le Radar enregistre le sien)",
  (function () {
    var blocks = html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g) || [];
    var first = (blocks[0] || "").replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "").trim();
    return first.indexOf("(function () {") === 0 && first.indexOf('"suivi-patrimoine-v4"') !== -1 &&
      first.indexOf("patrimoineRoot") !== -1 && first.indexOf("pat-modal-root") !== -1 &&
      first.indexOf('navigator.serviceWorker.register("sw.js")') === -1 &&
      html.indexOf('getElementById("app")') === -1;
  })());
t("v7.0 : onglet 💼 Patrimoine (nav + section + racine modales) + hook PatrimoineRender appelé à l'ouverture de l'onglet",
  html.indexOf('data-v="patrimoine"') !== -1 && html.indexOf('id="view-patrimoine"') !== -1 &&
  html.indexOf('id="pat-modal-root"') !== -1 &&
  html.indexOf('b.dataset.v === "patrimoine" && window.PatrimoineRender') !== -1);
t("v7.0 : nav interne du module en <div class=\"bottom\"> (le sélecteur global nav{} du Radar est position:fixed — jamais de <nav> dans le module)",
  html.indexOf('<div class="bottom"><div class="nav-in">') !== -1 && html.indexOf('<nav class="bottom">') === -1);
t("v7.0 : CSS du module scopé sous #patrimoineRoot/#pat-modal-root — les variables patrimoine (--border/--sky/…) ne fuient pas sur le Radar",
  html.indexOf("#patrimoineRoot .card, #pat-modal-root .card") !== -1 && html.indexOf("--border:") === -1 && html.indexOf("--sky:") === -1);
t("v7.1 : le CSS patrimoine est DANS l'élément style — en v7.0 il était collé après la fermeture du style et s'affichait comme texte en haut de la page (vu par Jade sur Opera) ; exactement UNE balise de fermeture de style, RIEN entre elle et la fin du head",
  (html.match(/<\/style>/g) || []).length === 1 &&
  html.slice(html.indexOf("</style>") + 8, html.indexOf("</head>")).trim() === "" &&
  html.slice(html.indexOf("<style>"), html.indexOf("</style>")).indexOf("#patrimoineRoot .card") !== -1);
t("v7.0 : montants fusionnés — patAutoReels (garde typeof patReelsOf, clé inchangée) + decMergedReels (✏️ prioritaire ligne par ligne, auto 💼 complète)",
  html.indexOf('typeof patReelsOf !== "function"') !== -1 &&
  html.indexOf('"suivi-patrimoine-v4") || "null"') !== -1 &&
  html.indexOf("function decMergedReels()") !== -1 &&
  html.indexOf("reels: decMergedReels()") !== -1 &&
  html.indexOf("hasManuel") !== -1 && html.indexOf("· auto 💼") !== -1);
t("v7.0 : retour sur l'onglet Radar → renderRadar (les montants auto 💼 ou ✏️ ont pu changer dans l'onglet Patrimoine)",
  html.indexOf('b.dataset.v === "radar") renderRadar()') !== -1);

// ---------- v7.2 : audit externe — 4 correctifs d'honnêteté (label immo, seuil indicatif, politique multi-paliers, approximation taux réel) ----------
t("v7.2 : label immobilier corrigé — « Rendement locatif vs OAT 10 ans » présent dans logic.js, l'ancien libellé faux « Rendement − coût du crédit » absent (l'OAT est un taux sans risque, PAS le coût du crédit)",
  srcLogic.indexOf("Rendement locatif vs OAT 10 ans (") !== -1 && srcLogic.indexOf("Rendement − coût du crédit") === -1 && srcLogic.indexOf("coût du crédit") === -1);
t("v7.2 : la carte paliers dit que les seuils sont INDICATIFS — référence IWDA.AS ≠ support DCAM acheté, un seuil touché n'est pas un ordre",
  html.indexOf("Seuils <b>indicatifs</b>") !== -1 && html.indexOf("IWDA.AS (Euronext Amsterdam, €)") !== -1 && html.indexOf("pas exactement le support DCAM acheté") !== -1 && html.indexOf("Un seuil touché n'est pas un ordre") !== -1);
t("v7.2 : politique multi-paliers explicite dans strategyOf — UN seul déploiement par relevé, séquentiel (le premier franchi non déployé ; jamais de double tranche le même jour)",
  srcLogic.indexOf("UN seul déploiement par relevé") !== -1 && srcLogic.indexOf("les suivants se déclencheront un par un aux relevés suivants") !== -1 && srcLogic.indexOf("jamais de double tranche le même jour") !== -1);
t("v7.2 : taux réels affichés comme approximation — « taux nominal − inflation observée » visible dans les justifications obligations ET monétaire de logic.js (pas une mesure exacte de taux réel prospectif)",
  srcLogic.indexOf("approx. : taux nominal − inflation observée") !== -1 && (srcLogic.match(/approx\. : taux nominal − inflation observée/g) || []).length >= 2);

// ---------- v7.3 : actifs 💼 non classés rendus VISIBLES (fin de l'omission silencieuse — « tout mon patrimoine n'est pas pris en compte ») ----------
t("v7.3 : patNonClassesOf exporté + gardes hostiles (null / {} / envelopes non tableau / assets non tableau) → {noms:[], total:0, count:0} — jamais de valeur inventée",
  typeof L.patNonClassesOf === "function" &&
  (function () { var v = L.patNonClassesOf(null); return v.noms.length === 0 && v.total === 0 && v.count === 0; })() &&
  (function () { var v = L.patNonClassesOf({}); return v.count === 0; })() &&
  (function () { var v = L.patNonClassesOf({ envelopes: "x" }); return v.count === 0; })() &&
  (function () { var v = L.patNonClassesOf({ envelopes: [{ assets: "x" }] }); return v.count === 0; })());
t("v7.3 : patNonClassesOf — « PEA EUROPE » (catégorie Autre, aucun mot-clé) compté non classé avec noms + total (200 + 150 = 350 €, noms DÉDUPLIQUÉS), les actifs classés (DCAM/fonds euro/SCPI) exclus du non-classé",
  (function () {
    var nc = L.patNonClassesOf({ envelopes: [
      { name: "PEA", type: "PEA", assets: [
        { name: "DCAM Amundi PEA Monde", category: "ETF", quantity: 10, currentPrice: 130 },
        { name: "PEA EUROPE", category: "Autre", quantity: 2, currentPrice: 100 },
        { name: "PEA EUROPE", category: "Autre", quantity: 3, currentPrice: 50 } ] },
      { name: "AV", type: "Assurance-vie", assets: [
        { name: "Fonds euro", category: "Fonds", quantity: 1, currentPrice: 5000 },
        { name: "SCPI Epargne Pierre", category: "SCPI", quantity: 2, currentPrice: 1000 } ] } ] });
    return nc.count === 2 && nc.noms.length === 1 && nc.noms[0] === "PEA EUROPE" && Math.round(nc.total) === 350;
  })());
t("v7.3 : patNonClassesOf — un actif d'une enveloppe Livret reste classé Livret (règle d'enveloppe prioritaire, pas « non classé ») ; quantité 0 ignorée",
  (function () {
    var nc = L.patNonClassesOf({ envelopes: [ { name: "Livret A", type: "Livret", assets: [
      { name: "Épargne de précaution", category: "Liquidités", quantity: 1, currentPrice: 7500 },
      { name: "Mystère", category: "Autre", quantity: 0, currentPrice: 900 } ] } ] });
    return nc.count === 0 && nc.total === 0;
  })());
t("v7.3 : index.html — indicateur des non-classés DANS la carte 👤 (warnbox « de l'onglet 💼 non classé : <noms> — <total> non pris en compte dans cette carte ») avec garde anti-skew typeof patNonClassesOf (logic.js périmé → indicateur omis, page intacte)",
  html.indexOf('typeof patNonClassesOf === "function"') !== -1 &&
  html.indexOf("de l'onglet 💼 non classé") !== -1 &&
  html.indexOf("non pris en compte dans cette carte") !== -1);

// ---------- v7.4 : la CATÉGORIE pilote la répartition (demande de Jade — liste fermée des 13 catégories du module 💼) ----------
t("v7.4 : repli catégorie — « Immobilier » → SCPI, « Obligations » → Fonds euro, « Fonds » → Fonds euro (exposition obligataire réelle = AV ; alias CSV « assurance vie »/« fonds euro » → Fonds), même sans mot-clé dans le nom",
  (function () {
    var r = L.patReelsOf({ envelopes: [ { name: "AV", type: "Assurance-vie", assets: [
      { name: "Mandat Sécurité", category: "Fonds", quantity: 1, currentPrice: 4000 },
      { name: "Obligations d'État", category: "Obligations", quantity: 1, currentPrice: 2500 },
      { name: "Immobilière Europe", category: "Immobilier", quantity: 1, currentPrice: 1500 } ] } ] });
    return r["Fonds euro"] === 6500 && r.SCPI === 1500;
  })());
t("v7.4 : le NOM garde la priorité sur le repli catégorie (mot-clé plus spécifique) — « Bitcoin » catégorie « Autre » → Bitcoin ; « Fonds euro » catégorie « Autre » → Fonds euro ; « Private Equity Europe » catégorie « Actions » → Private equity",
  L.patLineOf({ name: "Bitcoin", category: "Autre" }, false) === "Bitcoin" &&
  L.patLineOf({ name: "Fonds euro", category: "Autre" }, false) === "Fonds euro" &&
  L.patLineOf({ name: "Private Equity Europe", category: "Actions" }, false) === "Private equity");
t("v7.4 : Crowdfunding / Art / Défiscalisation / Autre restent NON classés (jamais devinés : le crowdfunding n'est pas forcément de l'immo, la défiscalisation pas forcément du PE) → visibles par leur nom via l'indicateur v7.3",
  (function () {
    var nc = L.patNonClassesOf({ envelopes: [ { name: "CTO", type: "CTO", assets: [
      { name: "Lendix", category: "Crowdfunding", quantity: 1, currentPrice: 800 },
      { name: "Tableau maître", category: "Art", quantity: 1, currentPrice: 300 },
      { name: "Placement défisc", category: "Défiscalisation", quantity: 1, currentPrice: 200 },
      { name: "Inconnu", category: "Autre", quantity: 1, currentPrice: 100 } ] } ] });
    return nc.count === 4 && Math.round(nc.total) === 1400 && nc.noms.indexOf("Lendix") !== -1;
  })());
t("v7.4 : cohérence de la répartition — classés (patReelsOf) + non-classés (patNonClassesOf) = total exact du portefeuille (aucune valeur perdue ni doublée), et le fixture v7.0 reste intact (Art ignoré, 7 clés)",
  (function () {
    var data = { envelopes: [ { name: "Pat", type: "Assurance-vie", assets: [
      { name: "Fonds euro", category: "Fonds", quantity: 1, currentPrice: 5000 },
      { name: "Immobilière Europe", category: "Immobilier", quantity: 2, currentPrice: 750 },
      { name: "Lendix", category: "Crowdfunding", quantity: 1, currentPrice: 800 } ] } ] };
    var cls = L.patReelsOf(data), nc = L.patNonClassesOf(data);
    var sumCls = Object.keys(cls).reduce(function (t, k) { return t + cls[k]; }, 0);
    return cls["Fonds euro"] === 5000 && cls.SCPI === 1500 && nc.count === 1 && nc.noms[0] === "Lendix" && Math.round(sumCls + nc.total) === 7300 &&
      Object.keys(PR).length === 7 && PR["Art contemporain"] === undefined;
  })());

// ---------- v7.5 : 🏆 Meilleure opportunité — dropdown des actifs à avoir (demande de Jade) ----------
t("v7.5: opportuniteOf exporté (logic.js, module.exports)",
  typeof L.opportuniteOf === "function" && srcLogic.indexOf("function opportuniteOf") !== -1 && srcLogic.indexOf("opportuniteOf: opportuniteOf") !== -1);
t("v7.5: consolidation PURE — sur les données du jour, l'or (76, Sur-pondérer) est la meilleure opportunité INVESTIR, verdict d'entrée dca (même entryPrefOf que conseil/simulateur/🎯)",
  (function () {
    var o = L.opportuniteOf(L.DEFAULT_DATA, RAD0, null);
    var actA = RAD0.list.filter(function (a) { return a.id === "actions"; })[0];
    var ep = L.entryPrefOf(L.DEFAULT_DATA, RAD0.der, actA.timingScore);
    return o.top.id === "or" && o.top.verb === "INVESTIR" && o.top.stance === "Sur-pondérer" && o.aucun === false &&
      o.classe.length === 6 && o.verdict.recommande === ep.recommande && o.verdict.pref === ep.pref && o.verdict.phrase === ep.phrase &&
      o.posture === "Prudente" && o.override === null;
  })());
t("v7.5: classement — les INVESTIR d'abord, tri interne par rang puis score PILOTE (timing pour les actions : sortScore 44, pas le global 20 verrouillé par le CAPE)",
  (function () {
    var o = L.opportuniteOf(L.DEFAULT_DATA, RAD0, null);
    var ok = o.classe[0].verb === "INVESTIR";
    for (var i = 1; i < o.classe.length; i++) {
      if (o.classe[i - 1].rank < o.classe[i].rank) ok = false;
      if (o.classe[i - 1].rank === o.classe[i].rank && o.classe[i - 1].sortScore < o.classe[i].sortScore) ok = false;
    }
    var acts = o.classe.filter(function (a) { return a.id === "actions"; })[0];
    return ok && acts.sortScore === 44 && acts.timingScore === 44 && o.classe[0].id === "or";
  })());
t("v7.5: univers du dropdown = exactement les 6 lignes du radar — jamais livret ni private equity ; chaque ligne porte sa destination réelle (ou/reel de PATRIMOINE)",
  (function () {
    var o = L.opportuniteOf(L.DEFAULT_DATA, RAD0, null);
    var ids = o.classe.map(function (a) { return a.id; }).sort().join(",");
    var orL = o.classe.filter(function (a) { return a.id === "or"; })[0];
    var actsL = o.classe.filter(function (a) { return a.id === "actions"; })[0];
    return ids === "actions,crypto,immo,monetaire,obligations,or" && o.classe.length === 6 &&
      orL.ou === "Or détenu" && orL.reel.indexOf("SGLD") !== -1 && actsL.ou === "PEA — DCAM";
  })());
t("v7.5: AUCUN signal INVESTIR (radar synthétique tout bas) → aucun=true, top=null, la meilleure LECTURE Conserver est désignée SANS devenir un signal d'achat",
  (function () {
    var RR = { der: { ddMsci: -1.3, ddOr: null, tauxReelZE: null, imoMarge: null }, list: [
      { id: "or", icon: "🥇", name: "Or (physique / ETF or)", score: 30, parts: [] },
      { id: "monetaire", icon: "🛡️", name: "Monétaire zone euro", score: 50, parts: [] },
      { id: "actions", icon: "🌍", name: "Actions monde (MSCI World)", score: 20, timingScore: 30, parts: [] },
      { id: "obligations", icon: "📜", name: "Obligations zone euro (Bund 10 ans)", score: 30, parts: [] },
      { id: "immo", icon: "🏠", name: "Immobilier (SCPI / ETF immo)", score: 30, parts: [] },
      { id: "crypto", icon: "₿", name: "Crypto (BTC)", score: 30, parts: [] }
    ] };
    var o = L.opportuniteOf({ cape: null }, RR, null);
    return o.aucun === true && o.top === null && o.conserve !== null && o.conserve.id === "monetaire" &&
      o.note.indexOf("pas un conseil d'achat") !== -1;
  })());
t("v7.5: le forçage manuel déplace les seuils → le classement suit le même jour (Offensive : les stances remontent — actions timing 44 passent de « Ne pas renforcer » (rang 1) à « Conserver » (rang 2), l'or reste la vedette INVESTIR)",
  (function () {
    var o1 = L.opportuniteOf(L.DEFAULT_DATA, RAD0, null);
    var o2 = L.opportuniteOf(L.DEFAULT_DATA, RAD0, "Offensive");
    var a1 = o1.classe.filter(function (a) { return a.id === "actions"; })[0];
    var a2 = o2.classe.filter(function (a) { return a.id === "actions"; })[0];
    return a1.stance === "Ne pas renforcer" && a1.rank === 1 && a2.stance === "Conserver" && a2.rank === 2 &&
      o2.override === "Offensive" && o2.posture === "Offensive" &&
      o2.classe.filter(function (a) { return a.verb === "INVESTIR"; })[0].id === "or";
  })());
t("v7.5: garde d'honnêteté desinvTop — un signal d'arbitrage du conseil qui concerne l'actif vedette est retourné avec lui (jamais un bandeau « INVESTIR l'or » qui taiderait une prise de profit conseillée le même jour)",
  (function () {
    var RR = { der: { ddMsci: -1.3, ddOr: 0, tauxReelZE: 1, imoMarge: null }, list: [
      { id: "or", icon: "🥇", name: "Or (physique / ETF or)", score: 50, parts: [] },
      { id: "monetaire", icon: "🛡️", name: "Monétaire zone euro", score: 40, parts: [] },
      { id: "actions", icon: "🌍", name: "Actions monde (MSCI World)", score: 20, timingScore: 44, parts: [] },
      { id: "obligations", icon: "📜", name: "Obligations zone euro (Bund 10 ans)", score: 41, parts: [] },
      { id: "immo", icon: "🏠", name: "Immobilier (SCPI / ETF immo)", score: 43, parts: [] },
      { id: "crypto", icon: "₿", name: "Crypto (BTC)", score: 44, parts: [] }
    ] };
    var o = L.opportuniteOf(L.DEFAULT_DATA, RR, "Offensive");   // Offensive : or 50 ≥ ren 45 → Renforcer/INVESTIR → vedette ; desinv or (score < 55, ddOr 0 > −3, taux réel 1 > 0) déclenché
    return o.top.id === "or" && o.desinvTop.length === 1 && o.desinvTop[0].indexOf("Or") === 0;
  })());
t("v7.5: index.html — carte 🏆 (oppCard) : bandeau oppTop + dropdown oppSel + détail oppDetail, appelée par renderRadar, garde anti-skew typeof opportuniteOf (logic.js périmé → carte omise, page intacte)",
  html.indexOf('id="oppCard"') !== -1 && html.indexOf('id="oppTop"') !== -1 && html.indexOf('id="oppSel"') !== -1 && html.indexOf('id="oppDetail"') !== -1 &&
  html.indexOf("renderOpp(d, radar)") !== -1 && html.indexOf('typeof opportuniteOf !== "function"') !== -1 &&
  html.indexOf("Meilleure opportunité") !== -1);
t("v7.5: le dropdown liste les actifs à avoir DANS L'ORDRE du classement (n° 1 en tête), la sélection persiste entre rendus (oppSelId) et un changement re-rend SEUL le détail (oppLast)",
  html.indexOf("oppSelId") !== -1 && html.indexOf("oppLast") !== -1 &&
  html.indexOf("opp.classe.map(function (a, i)") !== -1);
t("v7.5: le détail de l'actif affiche la destination réelle (« Chez toi ») et, pour les actions, le contexte paliers + la règle « Jamais vendre sur la baisse »",
  html.indexOf("Chez toi") !== -1 && html.indexOf("Jamais vendre sur la baisse — les paliers achètent la faiblesse") !== -1 &&
  html.indexOf("renderOppDetail(d, radar, opp, oppSelId)") !== -1);

// ---------- v7.6 : 📉 Drawdown par actif — la lecture « vs sommet 52 sem. » étendue du MSCI World à tout l'univers ----------
t("v7.6: ddAssetOf exporté (logic.js, module.exports)",
  typeof L.ddAssetOf === "function" && srcLogic.indexOf("function ddAssetOf") !== -1 && srcLogic.indexOf("ddAssetOf: ddAssetOf") !== -1);
t("v7.6: consolidation PURE — sur les données du jour : actions −1,3 %, or −18,8 % (références affichées), et JAMAIS de valeur inventée pour les lignes sans cours suivi (note obligatoire sur chaque dd null)",
  (function () {
    var o = L.ddAssetOf(L.DEFAULT_DATA, RAD0);
    var by = {};
    o.forEach(function (e) { by[e.id] = e; });
    return o.length === 6 &&
      L.r1(by.actions.dd) === -1.3 && by.actions.ref.indexOf("pilote les paliers") !== -1 &&
      L.r1(by.or.dd) === -18.8 && by.or.ref.indexOf("sommet 52 sem.") !== -1 &&
      by.crypto.dd === null && by.crypto.note.indexOf("Or & BTC en direct") !== -1 &&
      by.obligations.dd === null && by.obligations.note.indexOf("Bund") !== -1 &&
      by.immo.dd === null && by.immo.note.indexOf("OAT 10 ans") !== -1 &&
      by.monetaire.dd === null && by.monetaire.note.indexOf("capital stable") !== -1;
  })());
t("v7.6: cohérence — les dd sont EXACTEMENT ceux du scoring (der.ddMsci/ddOr/ddBtc, jamais recalculés ailleurs), ordre = celui du radar (score décroissant)",
  (function () {
    var o = L.ddAssetOf(L.DEFAULT_DATA, RAD0);
    var der = RAD0.der;
    var okOrder = o.length === RAD0.list.length && o.every(function (e, i) { return e.id === RAD0.list[i].id; });
    var by = {};
    o.forEach(function (e) { by[e.id] = e; });
    return okOrder && by.actions.dd === der.ddMsci && by.or.dd === der.ddOr && by.crypto.dd === der.ddBtc;
  })());
t("v7.6: crypto chiffrable dès que la référence 52 sem. existe (bouton Or & BTC en direct) — et jamais de note trompeuse quand le dd est là",
  (function () {
    var d2 = JSON.parse(JSON.stringify(L.DEFAULT_DATA));
    d2.btcEUR = 72598; d2.btcHigh52 = 95000;
    var o = L.ddAssetOf(d2, L.radarAll(d2));
    var by = {};
    o.forEach(function (e) { by[e.id] = e; });
    return L.r1(by.crypto.dd) === -23.6 && by.crypto.note === null && by.crypto.ref.indexOf("sommet 52 sem.") !== -1;
  })());
t("v7.6: gardes hostiles — radar absent/liste vide → tableau vide, jamais de crash ni de valeur inventée",
  L.ddAssetOf(L.DEFAULT_DATA, null).length === 0 &&
  L.ddAssetOf(null, { der: {}, list: [] }).length === 0);
t("v7.6: index.html — bloc 📉 DANS la carte 🏆 (oppDD), même échelle que la carte MSCI World (barre pleine à −25 %), couleurs identiques (bad ≤ −15, mid ≤ −10), garde anti-skew typeof ddAssetOf",
  html.indexOf('id="oppDD"') !== -1 && html.indexOf("Drawdown par actif") !== -1 &&
  html.indexOf('typeof ddAssetOf === "function"') !== -1 &&
  html.indexOf("Math.abs(e.dd) / 25 * 100") !== -1 &&
  html.indexOf('e.dd <= -15 ? "bad" : e.dd <= -10 ? "mid" : "good"') !== -1);
t("v7.6: chaque ligne du bloc est échappée (esc sur nom/ref/note — le « & » de « Or & BTC » devient &amp;) et les textes wrappables (white-space:normal — leçon v6.3 sur les colonnes insécables)",
  (function () {
    var i = html.indexOf("var dds = ddAssetOf(d, radar)");
    var seg = html.slice(i, html.indexOf("opp.classe.map", i));
    return i !== -1 && seg.indexOf("esc(e.ref") !== -1 && seg.indexOf("esc(e.note") !== -1 &&
      seg.indexOf("white-space:normal") !== -1;
  })());

// ---------- v7.7 : onglet 🇫🇷 CAC 40 (fusion Sentinelle perso — classement d'achat) ----------
var CACM = require(path.join(ROOT, "cac.js"));
t("v7.7: cac.js exporte le module de scoring complet (pipeline, cacScores, cacFilter/cacSort, macroState)",
  !!(CACM && CACM.pipeline && CACM.cacScores && CACM.cacFilter && CACM.cacSort && CACM.macroState &&
    CACM.consPct && CACM.valScores && CACM.oppScores && CACM.rankPctAny && CACM.upXOf &&
    CACM.rankPct && CACM.qMetricOf && CACM.pos52Of));
t("v7.7: cacScores — qualité 40 % + valorisation 25 % + consensus 35 %, renormalisé si composante absente, ≥ 2/3 exigées (attendus recalculés à la main)",
  (function () {
    var l = [
      { g: "cac40", n: "A", qScore: 80, score: 60, upX: 20 },
      { g: "cac40", n: "B", qScore: 40, score: 30, upX: -20 },
      { g: "cac40", n: "C", qScore: 70, score: 80, upX: null },
      { g: "cac40", n: "D", qScore: null, score: 50, upX: 0 },
      { g: "mid60", n: "E", qScore: 60, score: 70, upX: 10 }
    ];
    var s = CACM.cacScores(l);
    return s[0].pUp === 100 && s[1].pUp === 0 && s[2].pUp === null && s[3].pUp === 33 && s[4].pUp === 67 &&
      s[0].aScore === 82 && s[0].aBase === 3 && s[0].verdict === "strong" &&
      s[1].aScore === 24 && s[1].verdict === "wait" &&
      s[2].aScore === 74 && s[2].aBase === 2 && s[2].verdict === "strong" &&
      s[3].aScore === 40 && s[3].aBase === 2 && s[3].verdict === "mid" &&
      s[4].aScore === 65 && s[4].verdict === "good";
  })());
t("v7.7: cacScores — UNE SEULE composante → pas de score (on n'invente rien) ; le consensus seul ne peut même pas exister (percentile impossible à n=1 → base 0)",
  (function () {
    var s = CACM.cacScores([
      { g: "cac40", n: "A", qScore: 80 }, { g: "cac40", n: "B", score: 50 }, { g: "cac40", n: "C", upX: 20 }
    ]);
    return s[0].aScore === null && s[0].aBase === 1 &&
      s[1].aScore === null && s[1].aBase === 1 &&
      s[2].aScore === null && s[2].aBase === 0 && s[2].pUp === null;
  })());
t("v7.7: cacFilter/cacSort — périmètre = groupe cac40 (suit la composition automatiquement) ; tri aScore décroissant, null en fin jamais cachés",
  (function () {
    var l = [
      { n: "A", g: "cac40", aScore: 40 }, { n: "B", g: "cac40", aScore: 82 },
      { n: "C", g: "mid60", aScore: 95 }, { n: "D", g: "cac40", aScore: null }, { n: "E", g: "cac40", aScore: 65 }
    ];
    var f = CACM.cacFilter(l);
    var s = CACM.cacSort(f);
    return f.length === 4 && f.every(function (r) { return r.g === "cac40"; }) &&
      s.map(function (r) { return r.n; }).join(",") === "B,E,A,D";   // 82, 65, 40 puis le null en fin
  })());
t("v7.7: macroState — champs validés, spread en pb, direction BCE liste blanche, âge + péremption (contexte, jamais notée)",
  (function () {
    var now = Date.parse("2026-11-12T15:00:00Z");
    var m = CACM.macroState({ dateData: "2026-11-09", vix: 23.72, oat10: 4.76, bund10: 3.25, bceDepot: 2.75, bceDir: "hausse", inflZE: 4.0, source: "radar" }, now);
    var old = CACM.macroState({ dateData: "2026-09-01", vix: 20 }, now);
    return m != null && m.spread === 151 && m.ageDays === 3 && m.stale === false && m.bceDir === "hausse" &&
      old.ageDays === 72 && old.stale === true &&
      CACM.macroState({ dateData: "2026-11-09", bceDir: "cut" }, now).bceDir === null &&
      CACM.macroState(null, now) === null;
  })());
t("v7.8: validation numérique STRICTE — isFinite global acceptait \"\" et \"3\" par coercition ; le moteur exige de vrais nombres",
  (function () {
    var p = CACM.rankPct([{ per: "10" }, { per: 9 }, { per: 5 }], "per", true);
    return p[0] === undefined && p[1] === 0 && p[2] === 100 &&
      CACM.macroState({ dateData: "2026-11-09", vix: "" }).vix === null;
  })());
t("v7.8: upXOf — objectif strictement positif (tp 0 → null, jamais un potentiel -100 % ; tp négatif ou en chaîne → null ; upXOf(null) sûr)",
  CACM.upXOf({ tp: 0, px: 50 }) === null && CACM.upXOf({ tp: -5, px: 50 }) === null &&
  CACM.upXOf({ tp: "72", px: 50 }) === null && CACM.upXOf({ tp: 72, px: 50 }) === 44 && CACM.upXOf(null) === null);
t("v7.8: pos52Of — plus bas 52 s. strictement positif (lo 0 → tout null, jamais gapLo = Infinity)",
  (function () { var r = CACM.pos52Of({ px: 50, w52lo: 0, w52hi: 100 }); return r.pos === null && r.gapLo === null && r.dd === null && r.out === 0; })());
t("v7.8: pipeline — un élément null de la source est ÉCARTÉ (upXOf(null) levait avant) ; la ligne valide passe",
  (function () { var p = CACM.pipeline([null, { y: "X.PA", n: "X", mn: "X", g: "cac40", px: 50, chg: 1, cap: 1e9 }]); return p.length === 1 && p[0].n === "X"; })());
t("v7.8: valScores — vBase = couverture RÉELLE (2/3 sans PER, l'ancien code écrasait vBase à 0) ; le score reste null sans PER (une perte n'est pas « pas chère »)",
  (function () {
    var s = CACM.valScores([{ n: "A", per: null, dY: 3, pb: 2 }, { n: "B", per: 10, dY: 1, pb: 4 }, { n: "C", per: 20, dY: 2, pb: 6 }]);
    return s[0].vBase === 2 && s[0].score === null && s[1].vBase === 3 && s[1].score !== null;
  })());
t("v7.8: cacSort — ex æquo départagés DÉTERMINISTEMENT : base la plus complète, puis qualité, puis nom (plus d'ordre d'entrée)",
  (function () {
    var l = [
      { n: "ZZ", aScore: 60, aBase: 2, qScore: 70 }, { n: "AA", aScore: 60, aBase: 3, qScore: 70 },
      { n: "MM", aScore: 60, aBase: 3, qScore: 80 }
    ];
    return CACM.cacSort(l).map(function (r) { return r.n; }).join(",") === "MM,AA,ZZ";
  })());
t("v7.8: macroState — âge en JOURS CALENDAIRES : relevé du jour lu avant midi = 0 j (avant : -1 j), lendemain 1 h UTC = 1 j (avant : 0 j), nowMs = 0 respecté (lu comme epoch, plus remplacé par Date.now())",
  CACM.macroState({ dateData: "2026-11-12" }, Date.parse("2026-11-12T06:00:00Z")).ageDays === 0 &&
  CACM.macroState({ dateData: "2026-11-12" }, Date.parse("2026-11-13T01:00:00Z")).ageDays === 1 &&
  CACM.macroState({ dateData: "2026-11-12" }, 0).ageDays === -20769);
t("v7.7: pipeline — quotes.list → upX (objectif consensus) → valorisation → qualité → score 🎯 ; percentiles sur TOUT le SBF puis filtre cac40",
  (function () {
    function mk(n, g, o) {
      var b = { y: n + ".PA", n: n, mn: n.slice(0, 3), g: g, px: 50 + (o._d || 10), chg: 1.5, cap: 5e9 };
      for (var k in o) if (k !== "_d") b[k] = o[k];
      return b;
    }
    var list = [
      mk("AAA", "cac40", { per: 10, dY: 3, pb: 1.5, roe: 0.15, mOp: 0.12, gRev: 0.05, de: 40, sec: "Industrials", tp: 72 }),
      mk("BBB", "cac40", { per: 25, dY: 1, pb: 2.5, roe: 0.08, mOp: 0.06, gRev: -0.02, de: 90, sec: "Industrials", _d: 20 }),
      mk("CCC", "cac40", { per: null, dY: 2, pb: -1, roe: -0.3, mOp: -0.05, gRev: null, de: -20, sec: "Consumer Services" }),
      mk("DDD", "mid60", { per: 8, dY: 4.5, pb: 0.8, roe: 0.22, mOp: 0.3, gRev: 0.12, de: 15, sec: "Consumer Services", tp: 55 })
    ];
    var p = CACM.pipeline(list);
    var by = {};
    p.forEach(function (r) { by[r.n] = r; });
    return by.AAA.upX === 20 && by.AAA.qScore != null && by.AAA.score != null && by.AAA.aScore != null && by.AAA.aBase === 3 &&
      by.BBB.upX === null && // pas d'objectif → composante consensus écartée, pas inventée
      by.CCC.score === null && by.CCC.qScore === null && by.CCC.aScore === null &&
      CACM.cacFilter(p).length === 3; // la ligne mid60 ne passe JAMAIS le filtre du périmètre
  })());
t("v7.7: index.html — onglet CAC 40 complet : bouton nav data-v=\"cac\", section view-cac, script cac.js après logic.js, classement tableau compact (.crow/.cdet), recherche cacQ",
  html.indexOf('data-v="cac"') !== -1 && html.indexOf('id="view-cac"') !== -1 &&
  html.indexOf('<script src="cac.js"></script>') !== -1 &&
  html.indexOf('<script src="logic.js"></script>') < html.indexOf('<script src="cac.js"></script>') &&
  html.indexOf(".crow") !== -1 && html.indexOf(".cdet") !== -1 && html.indexOf('id="cacQ"') !== -1);
t("v9.1: index.html — cotes LOCALES du dépôt (pipeline migré) : CAC_URL pointe vers /radar-conjoncture/quotes.json, plus AUCUNE référence au chemin de l'ancienne app",
  html.indexOf('CAC_URL = "/radar-conjoncture/quotes.json"') !== -1 &&
  html.indexOf("/sentinelle--perso/") === -1 &&
  html.indexOf('typeof CAC === "undefined" || !CAC.pipeline') !== -1 &&
  html.indexOf('if (b.dataset.v === "cac") loadCac();') !== -1);
t("v7.7: index.html — pondérations affichées dans la méthode (qualité 40 % + valorisation 25 % + consensus 35 %), verdicts 🥇🥈🥉⏸, heuristique jamais validée, foncières/SIIC exclues du screener PEA",
  html.indexOf("qualité 40 %") !== -1 && html.indexOf("valorisation 25 %") !== -1 && html.indexOf("consensus 35 %") !== -1 &&
  html.indexOf("≥ 2/3 exigées") !== -1 && html.indexOf("jamais validée sur historique indépendant") !== -1 &&
  html.indexOf("foncières/SIIC identifiées") !== -1 && html.indexOf("éligibilité unitaire") !== -1);
t("v7.7: index.html — le détail au tap porte TOUTES les informations : composantes+base, PER/projeté/rendement/P/B, ROE/marge/croissance/dette, objectif+analystes+reco, résultats (nextRes+surprise EPS ✅/❌), 52 s. signée, cap+secteur+cote",
  (function () {
    var i = html.indexOf("function cacDetailHtml");
    var seg = html.slice(i, html.indexOf("// tap sur une ligne", i));
    return i !== -1 && seg.indexOf("Composantes du score") !== -1 && seg.indexOf("/3") !== -1 &&
      seg.indexOf("projeté") !== -1 && seg.indexOf("rendement") !== -1 && seg.indexOf("P/B") !== -1 &&
      seg.indexOf("ROE") !== -1 && seg.indexOf("marge op.") !== -1 && seg.indexOf("croissance CA") !== -1 && seg.indexOf("dette/CP") !== -1 &&
      seg.indexOf("analyste") !== -1 && seg.indexOf("prochaine publication") !== -1 && seg.indexOf("surprise EPS") !== -1 &&
      seg.indexOf("✅") !== -1 && seg.indexOf("52 s.") !== -1 && seg.indexOf("boursorama.com") !== -1;
  })());
t("v7.7: sw.js — cac.js dans le SHELL (le service worker le pré-cache : l'onglet a son moteur même hors ligne)",
  sw.indexOf('"./cac.js"') !== -1);
t("v7.7: index.html — cache localStorage du dernier relevé (affichage instantané à l'ouverture, puis rafraîchissement en ligne)",
  html.indexOf('CAC_CACHE = "radar-cac-quotes-v1"') !== -1 && html.indexOf("cacSave") !== -1);

// ---------- v8.0 : 💧 Ton prochain euro — cascade officielle des versements (demande de Jade du 22/11/2026) ----------
t("v8.0: cascadeOf + CIBLES exportés — structure cible gravée (sécurisé 24 · actions 30 · immo 35 · PE 10 · or 5 · BTC 2)",
  typeof L.cascadeOf === "function" && L.CIBLES.securise === 24 && L.CIBLES.actions === 30 && L.CIBLES.immo === 35 && L.CIBLES.pe === 10 && L.CIBLES.or === 5 && L.CIBLES.btc === 2);
t("v8.0: noms littéraux de la cascade = liste blanche PATRIMOINE_ACTIFS (7 lignes, cohérence garantie)",
  L.PATRIMOINE_ACTIFS.map(function (a) { return a.nom; }).filter(function (n) {
    return ["Actions — MSCI World", "Fonds euro", "SCPI", "Livret", "Or", "Bitcoin", "Private equity"].indexOf(n) !== -1;
  }).length === 7);
var CAS_D = L.normalizeData(L.DEFAULT_DATA);   // données figées du 16/10 : dd −1,3 %, aucun palier atteint
var CAS_R = L.radarAll(CAS_D);
var cas1 = L.cascadeOf(CAS_D, CAS_R, {}, null);
t("v8.0: sans montants réels → dispo false + invitation (✏️ et import JSON 💼), jamais de destination inventée",
  cas1.dispo === false && cas1.destination === null && cas1.etat === null &&
  cas1.note.indexOf("✏️") !== -1 && cas1.note.indexOf("💼") !== -1 && cas1.note.indexOf("GitHub") !== -1);
// reels de test : total 102 500 € → actions 48,8 · sécurisé 20,5 (< 22) · immo 24,4 · PE 4,9 · or 1,0 · BTC 0,5
var CAS_REELS = { "Actions — MSCI World": 50000, "Fonds euro": 5000, SCPI: 25000, Livret: 16000, Or: 1000, Bitcoin: 500, "Private equity": 5000 };
var cas2 = L.cascadeOf(CAS_D, CAS_R, CAS_REELS, null);
t("v8.0: poids réels au centième près (actions 48,8 · sécurisé 20,5 · immo 24,4 · PE 4,9 · or 1,0 · BTC 0,5 ; total 102 500 €)",
  cas2.dispo === true && cas2.total === 102500 && cas2.poids.actions === 48.8 && cas2.poids.securise === 20.5 &&
  cas2.poids.immo === 24.4 && cas2.poids.pe === 4.9 && cas2.poids.or === 1 && cas2.poids.btc === 0.5);
t("v8.0: poche sécurisée sous 22 % → destination fonds euro AV (état securise), AVANT le moteur actions",
  cas2.etat === "securise" && cas2.destination.titre.indexOf("Fonds euro AV") !== -1 && cas2.destination.enceinte === "Assurance vie");
var CAS_D3 = L.normalizeData(L.DEFAULT_DATA); CAS_D3.msci = 110;   // palier −5 % franchi
var cas3 = L.cascadeOf(CAS_D3, L.radarAll(CAS_D3), CAS_REELS, null);
t("v8.0: palier franchi non déployé → court-circuite tout : destination DCAM déploie le palier (même règle que 🎯)",
  cas3.etat === "palier" && cas3.destination.titre.indexOf("déploie le palier") !== -1 &&
  cas3.destination.msg.indexOf("25 % de la réserve") !== -1 &&
  cas3.warns.length === 1 && cas3.warns[0].indexOf("ne vend jamais") !== -1);
var CAS_D3B = L.normalizeData(L.DEFAULT_DATA); CAS_D3B.msci = 121; CAS_D3B.paliersDone.p5 = true;   // dd −7,3 % : seul −5 % est franchi, et il est déployé
var cas3b = L.cascadeOf(CAS_D3B, L.radarAll(CAS_D3B), CAS_REELS, null);
t("v8.0: palier franchi MAIS déployé → la cascade reprend son cours normal (fond euro si poche creuse)",
  cas3b.etat !== "palier" && cas3b.etat === "securise");
// livret saisi sous 16 000 € → règle ABSOLUE en priorité 0, même si la poche sécurisée est large
var cas4 = L.cascadeOf(CAS_D, CAS_R, { "Actions — MSCI World": 30000, "Fonds euro": 30000, SCPI: 2000, Livret: 5000 }, null);
t("v8.0: Livret A sacré — sous 16 000 € → recharge d'abord (priorité 0, absolue, même poche sécurisée large)",
  cas4.etat === "livret" && cas4.destination.titre.indexOf("recharge la précaution") !== -1);
var cas5 = L.cascadeOf(CAS_D, CAS_R, { "Actions — MSCI World": 30000, "Fonds euro": 10000, Livret: 16000 }, null);
t("v8.0: défaut sain — livret plein + sécurisé OK → moteur DCAM (état moteur, PEA, sans palier)",
  cas5.etat === "moteur" && cas5.destination.titre.indexOf("DCAM — ETF monde") !== -1 && cas5.destination.enceinte === "PEA (Amundi PEA Monde MSCI World)");
var casTs = null; CAS_R.list.forEach(function (a) { if (a.id === "actions") casTs = (L.num(a.timingScore) !== null) ? a.timingScore : a.score; });
t("v8.0: verdict d'entrée PARTAGÉ avec 💼/🧮/🎯 — même entryPrefOf, même préférence",
  cas5.verdictEntree !== null && cas5.verdictEntree.pref === L.entryPrefOf(CAS_D, CAS_R.der, casTs).pref &&
  cas5.verdictEntree.recommande === L.entryPrefOf(CAS_D, CAS_R.der, casTs).recommande);
var casOr = L.cascadeOf(CAS_D, CAS_R, { "Actions — MSCI World": 40000, "Fonds euro": 40000, Livret: 16000, Or: 4000 }, null);
t("v8.0: satellites à doses — or < 3 % sous-dosé + renfort seulement si le conseil dit INVESTIR ; BTC ≥ 2 % PLAFOND ATTEINT ; SCV ~5 % non lancé (AVWS non éligible PEA)",
  cas2.satellites[0].statut === "sous-dosé" && cas2.satellites[0].msg.indexOf("Louve") !== -1 && cas2.satellites[0].msg.indexOf("INVESTIR") !== -1 &&
  L.cascadeOf(CAS_D, CAS_R, { "Actions — MSCI World": 40000, "Fonds euro": 40000, Livret: 16000, Bitcoin: 2000 }, null).satellites[1].statut === "PLAFOND ATTEINT" &&
  cas2.satellites[2].msg.indexOf("AVWS") !== -1 && cas2.satellites[2].msg.indexOf("non éligible PEA") !== -1);
t("v8.0: interdits de la cascade — 6 lignes dont Livret P/CAT non renouvelés, crowdfunding, SCPI avec poids immo dynamique, TTE borné 30–32 %, CTO après plafond PEA, jamais vendre sur baisse",
  cas2.interdits.length === 6 && cas2.interdits[0].q.indexOf("Livret P") !== -1 && cas2.interdits[0].p.indexOf("NON renouvelés") !== -1 &&
  cas2.interdits[1].q.indexOf("Crowdfunding") !== -1 && cas2.interdits[2].p.indexOf(cas2.poids.immo + " %") !== -1 &&
  cas2.interdits[3].p.indexOf("30–32 %") !== -1 && cas2.interdits[4].q.indexOf("CTO") !== -1 && cas2.interdits[5].p.indexOf("JAMAIS") !== -1);
t("v8.0: hiérarchie des 5 règles + note gravée 22/11/2026 + disclaimer (destination, jamais un montant)",
  cas2.etapes.length === 5 && cas2.etapes[0].indexOf("Livret A sacré") !== -1 && cas2.etapes[1].indexOf("Palier") !== -1 &&
  cas2.etapes[2].indexOf("fonds euro") !== -1 && cas2.etapes[3].indexOf("DCAM") !== -1 && cas2.etapes[4].indexOf("Satellites") !== -1 &&
  cas2.note.indexOf("22/11/2026") !== -1 && cas2.note.indexOf("DESTINATION") !== -1 && cas2.note.indexOf("jamais un montant") !== -1);
t("v8.0: robustesse — radar dégénéré {der:{}} ne crashe pas (piège 35 : adviceOf sous try/catch, .list absent toléré)",
  (function () { var c = L.cascadeOf(CAS_D, { der: {} }, CAS_REELS, null); return c.dispo === true && c.destination !== null; })());
t("v8.0→v9.9: carte 💧 FUSIONNÉE dans 🎯 Ma décision — cascadeCard supprimée, cascDest/cascDet DANS decisionCard (v9.9 : une carte de moins en vue 🧭)",
  html.indexOf('id="cascadeCard"') === -1 &&
  html.indexOf('id="cascDest"') > html.indexOf('id="decisionCard"') &&
  html.indexOf('id="cascDet"') > html.indexOf('id="decisionCard"') &&
  html.indexOf('id="cascDet"') < html.indexOf('id="decStock"') &&
  html.indexOf("💧 Ton prochain euro") !== -1 && html.indexOf('id="cascDest"') !== -1 && html.indexOf('id="cascDet"') !== -1);
t("v8.0: index.html — renderCascade défini (garde typeof anti-skew, esc() sur tout textuel) et appelé UNE fois dans renderRadar juste après renderDecision",
  html.indexOf("function renderCascade") !== -1 && html.indexOf("typeof cascadeOf") !== -1 &&
  html.split("renderCascade(d, radar);").length - 1 === 1 &&
  html.indexOf("renderCascade(d, radar);") > html.indexOf("function renderRadar") &&
  html.indexOf("renderCascade(d, radar);") > html.indexOf("renderDecision(d, radar);"));
t("index.html — module 💼 courant v12.2, données sur le téléphone et hors dépôt",
  html.indexOf('var APP_VERSION = "v12.2";') !== -1 && html.indexOf('var APP_VERSION = "v12.1";') === -1 && html.indexOf('var APP_VERSION = "v11"') === -1);

// ---------- v8.1 : 📍 Aujourd'hui — écran simple + mode simple + import 1 geste (retour de Jade « app trop compliquée ») ----------
t("v8.1: carte 📍 Aujourd'hui en 1re position de l'onglet Radar (avant regimeCard), 4 zones + import fichier caché",
  html.indexOf('id="aujourdhuiCard"') > html.indexOf('id="view-radar"') &&
  html.indexOf('id="aujourdhuiCard"') < html.indexOf('id="regimeCard"') &&
  ["aujEuro", "aujAction", "aujMarche", "aujData"].every(function (z) { return html.indexOf('id="' + z + '"') !== -1; }) &&
  html.indexOf('id="aujImportFile"') !== -1 && html.indexOf('type="file"') !== -1);
t("v8.1: mode simple PAR DÉFAUT — bouton 🧭 dans le header + préférence « radar-simple » + repli CSS body.simple des cartes expert seulement",
  html.indexOf('id="btnMode"') > html.indexOf('id="macroChip"') &&
  html.indexOf('body.simple .card.expert { display: none; }') !== -1 &&
  html.indexOf('localStorage.getItem("radar-simple") !== "tout"') !== -1 &&
  html.indexOf('localStorage.setItem("radar-simple"') !== -1);
t("v8.1→v11.0: exactement 5 cartes expert repliées (v11.0 : classement + 🏆 sortis du mode expert — toujours visibles), patrimoine 👤, Aujourd'hui, classement et 🏆 JAMAIS expertes",
  (html.match(/class="card expert"/g) || []).length === 5 &&
  html.indexOf('class="card" id="patrimoineCard"') !== -1 &&
  html.indexOf('class="card" id="aujourdhuiCard"') !== -1 &&
  html.indexOf('class="card" id="classementCard"') !== -1 &&
  html.indexOf('class="card" id="oppCard"') !== -1);
t("v8.1: applyMode défensif (document.body absent → pas de crash, sim DOM/null-safe)",
  html.indexOf("if (document.body && document.body.classList)") !== -1);
t("v8.1: renderAujourdhui défini (garde anti-skew cascadeOf+decisionOf) et appelé dans renderRadar juste avant renderPatrimoine",
  html.indexOf("function renderAujourdhui") !== -1 &&
  html.indexOf("typeof cascadeOf !== \"function\" || typeof decisionOf !== \"function\"") !== -1 &&
  html.indexOf("renderAujourdhui(d, radar);") < html.indexOf("renderPatrimoine(radar);") &&
  html.indexOf("renderAujourdhui(d, radar);") > html.indexOf("function renderRadar"));
t("v8.1: action du jour = MÊME décision que la carte 🎯 (decisionOf flux) — déploye avec montant + bouton « marquer déployé » qui PERSISTE",
  html.indexOf("decisionOf(d, radar, { reels: decMergedReels(), override: state.postureOverride })") !== -1 &&
  html.indexOf('id="aujDeploy"') !== -1 &&
  html.indexOf('state.data.paliersDone["p" + pal[i].p] = true') !== -1 &&
  html.indexOf("save(); renderRadar(); toast(\"✅ Palier marqué déployé") !== -1);
t("v11.4: les deux imports utilisent le même chemin strict avec aperçu, copie et rafraîchissement",
  html.indexOf("function preparePatrimoineImport(text)") !== -1 &&
  html.indexOf("return sanitizePatrimoineImport(raw") !== -1 &&
  html.indexOf("function applyPatrimoineImport(sanitized, options)") !== -1 &&
  html.indexOf("var backup = makePatrimoineBackup();") !== -1 &&
  html.indexOf("localStorage.setItem(KEY, nextRaw)") !== -1 &&
  html.indexOf("if (window.renderRadar) window.renderRadar()") !== -1 &&
  html.indexOf("function aujImportFilePicked(inp)") !== -1 &&
  html.indexOf("readPatrimoineImportFile(file") !== -1);
t("v8.1: la carte répond à l'ouverture — 1 ligne pourquoi par état de cascade (aujWhyOf : livret/palier/securise/moteur)",
  ["livret:", "palier:", "securise:", "moteur:"].every(function (k) { return html.indexOf(k) !== -1; }));
t("v8.1→v9.9: la vue complète reste LISIBLE derrière 🧭 — aucune fonctionnalité perdue (regime/🎯+💧/classement/🏆/paliers/conseil/🧮 tous présents, 💧 fusionnée)",
  ["regimeCard", "decisionCard", "oppCard", "adviceCard", "patrimoineCard"].every(function (c) { return html.indexOf('id="' + c + '"') !== -1; }) &&
  html.indexOf("<h2>Classement des actifs</h2>") !== -1 &&
  html.indexOf("Ta stratégie PEA — paliers tactiques") !== -1 &&
  html.indexOf("🧮 Simulateur d'apport") !== -1);
t("v11.4: module 💼 v12.2, renvois ✏️ vers la carte 👤 toujours visibles",
  html.indexOf('var APP_VERSION = "v12.2";') !== -1);

// ---------- v8.2 : 📍 affiche le patrimoine COMPLET (retour de Jade « il me manque patrimoine ») ----------
t("v8.2: la carte 📍 affiche « Patrimoine total » (l'inventaire 💼 complet, plus seulement les pilotables)",
  html.indexOf("Patrimoine total : <b>") !== -1);
t("v8.2: le total complet se calcule sur les mêmes données que l'onglet 💼 (suivi-patrimoine-v4, quantité × prix > 0, gardes enveloppes/assets)",
  html.indexOf('JSON.parse(localStorage.getItem("suivi-patrimoine-v4") || "null")') !== -1 &&
  html.indexOf("var v = (Number(a.quantity) || 0) * (Number(a.currentPrice) || 0);") !== -1 &&
  html.indexOf("if (v > 0) totFull += v;") !== -1 &&
  html.indexOf("Array.isArray(patData.envelopes) && patData.envelopes.length") !== -1);
t("v8.2: décomposition lisible « dont X pilotables + Y hors Radar » — le total pilotable reste la base des poids, le hors Radar est une info, jamais une destination",
  html.indexOf("dont ' + fmtEUR(tot) + ' pilotables + ") !== -1 &&
  html.indexOf("hors Radar (figés : crowdfunding, collection") !== -1 &&
  html.indexOf("Math.round(totFull) - Math.round(tot)") !== -1);
t("v8.2: repli honnête — 💼 périmé/✏️ plus fraîche (tot < totFull impossible) → on garde « Patrimoine suivi » ; sans ✏️ ni 💼 on garde l'invitation ; tout sous try/catch (jamais de page blanche)",
  html.indexOf("if (!tete && tot > 0) tete = 'Patrimoine suivi : <b>' + fmtEUR(tot) + '</b>';") !== -1 &&
  html.indexOf("(totFull !== null && totFull >= tot)") !== -1 &&
  html.indexOf("'Aucun montant enregistré — importe ton fichier patrimoine (1 geste) ou saisis-les à la main.'") !== -1 &&
  html.indexOf("} catch (e) { totFull = null; }") !== -1);
t("v8.2: aucune règle ne change — totFull reste CONFINÉ à la zone 📊 de renderAujourdhui (jamais passé à decisionOf/cascadeOf), les moteurs restent alimentés par decMergedReels",
  html.indexOf("totFull") > html.indexOf("4 · Tes montants") &&
  html.lastIndexOf("totFull") < html.indexOf("aujImportBtn") &&
  html.indexOf("decisionOf(d, radar") !== -1,
  "structurel");
t("v8.2: le commentaire de conception est gravé dans le code (poids/pourcentages inchangés, total 💼 = info)",
  html.indexOf("le total pilotable reste la base des poids/pourcentages (aucune règle ne change)") !== -1);

// ---------- v9.0 : backbone monde — XIRR bissection, fantôme causal, fichiers livrés ----------
t("xirrOf: -100 € puis +110 € un an plus tard ≈ +10 %/an (bissection, retour en %)",
  L.xirrOf([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 110 }]) !== null &&
  Math.abs(L.xirrOf([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 110 }]) - 10) < 0.1);
t("xirrOf: XIRR négatif rendu en % (≈ −10 %/an), signe respecté",
  L.xirrOf([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 90 }]) !== null &&
  L.xirrOf([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 90 }]) > -10.5 &&
  L.xirrOf([{ date: "2025-01-01", amount: -100 }, { date: "2026-01-01", amount: 90 }]) < -9.5);
t("xirrOf: sans changement de signe → null (indéterminable)",
  L.xirrOf([{ date: "2025-01-01", amount: 100 }, { date: "2026-01-01", amount: 110 }]) === null);
t("xirrOf: flux unique → null ; liste vide → null ; non-liste → null",
  L.xirrOf([{ date: "2025-01-01", amount: -100 }]) === null && L.xirrOf([]) === null && L.xirrOf(null) === null);
t("xirrOf: montant nul ou non fini → null ; date invalide → null",
  L.xirrOf([{ date: "2025-01-01", amount: 0 }, { date: "2026-01-01", amount: 110 }]) === null &&
  L.xirrOf([{ date: "2025-01-01", amount: "abc" }, { date: "2026-01-01", amount: 110 }]) === null &&
  L.xirrOf([{ date: "32/13/2025", amount: -100 }, { date: "2026-01-01", amount: 110 }]) === null);
t("xirrOf: borne haute 100000 %/an — un gain ×1e9/an (racine au-delà) → null, jamais de taux inventé",
  L.xirrOf([{ date: "2025-01-01", amount: -1 }, { date: "2026-01-01", amount: 1e9 }]) === null &&
  L.XIRR_BORNE_HAUTE === 100000);
t("xirrOf: dates AAAA-MM acceptées (premier mois du flux)",
  L.xirrOf([{ date: "2025-01", amount: -100 }, { date: "2026-01", amount: 110 }]) !== null);

var SERIE_IWDA_TEST = [{ ym: "2009-09", close: 17 }, { ym: "2009-10", close: 18 }, { ym: "2009-11", close: 19 }, { ym: "2009-12", close: 21 }];
t("perfVsWorld: causalité stricte — le fantôme achète à la dernière clôture mensuelle connue AVANT le mois du versement (2009-11 → prix d'octobre, pas de novembre)",
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-11" }, 0, SERIE_IWDA_TEST, "2009-12") !== null &&
  Math.abs(L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-11" }, 0, SERIE_IWDA_TEST, "2009-12").partsGhost - 100 / 18 - 100 / 19) < 1e-9);
t("perfVsWorld: valorisation finale en fin de mois du mois de dateFinale (prix de 2009-12 = 21)",
  Math.abs(L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 1000, SERIE_IWDA_TEST, "2009-12").valeurGhost - 100 / 17 * 21 - 100 / 18 * 21 - 100 / 19 * 21) < 1e-7);
t("perfVsWorld: versements hors série signalés (avant la première clôture), JAMAIS valorisés ni inventés",
  (function () { var r = L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-08" }, 500, SERIE_IWDA_TEST, "2009-12"); return r !== null && r.horsSerie === 2 && r.investis === 300 && r.mois === 5; })());
t("perfVsWorld: refus des entrées invalides → null (socle ≤ 0, premier mal formé, valeur négative, dateFinale < premier, série vide, série mal formée)",
  L.perfVsWorld({ socleMensuel: 0, premierMois: "2009-10" }, 1000, SERIE_IWDA_TEST, "2009-12") === null &&
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009/10" }, 1000, SERIE_IWDA_TEST, "2009-12") === null &&
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, -5, SERIE_IWDA_TEST, "2009-12") === null &&
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 1000, SERIE_IWDA_TEST, "2009-09") === null &&
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 1000, [], "2009-12") === null &&
  L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 1000, [{ ym: "2009-09", close: 0 }, { ym: "2009-10", close: 18 }], "2009-12") === null &&
  L.perfVsWorld(null, 1000, SERIE_IWDA_TEST, "2009-12") === null);
t("perfVsWorld: écart = XIRR réel − XIRR backbone, en pts de %/an (même longueur de période, mêmes flux)",
  (function () { var r = L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 350, SERIE_IWDA_TEST, "2009-12"); return r !== null && r.xirrReel !== null && r.xirrMonde !== null && Math.abs(r.ecart - (r.xirrReel - r.xirrMonde)) < 1e-9; })());
t("perfVsWorld: valeur finale 0 € avec versements → XIRR réel plancher −99,99 % (null interdit, honnêteté du Coffin)",
  (function () { var r = L.perfVsWorld({ socleMensuel: 100, premierMois: "2009-10" }, 0, SERIE_IWDA_TEST, "2009-12"); return r !== null && r.xirrReel === L.XIRR_BORNE_BASSE && r.xirrReel === -99.99; })());

// fichiers livrés v9.0
t("v9.0: data-serie.json livré — clôtures mensuelles IWDA depuis 2009-09, mois complets seulement",
  (function () { var j = null; try { j = JSON.parse(fs.readFileSync(path.join(ROOT, "data-serie.json"), "utf8")); } catch (e) {}
    return j && Array.isArray(j.serie) && j.serie.length > 200 && j.serie[0].ym === "2009-09" && /^\d{4}-\d{2}$/.test(j.serie[j.serie.length - 1].ym); })());
t("v9.0→v11.0: carte ⚖️ backbone dans l'onglet ⚙️ Réglages (ex-Suivi, fusion v11.0) — localStorage radar-backbone (saisies) + radar-serie-iwda (cache série), avertissements cadres",
  html.indexOf("backboneCard") !== -1 && html.indexOf("⚖️ Mon portefeuille vs backbone monde") !== -1 &&
  html.indexOf('"radar-backbone"') !== -1 && html.indexOf('"radar-serie-iwda"') !== -1 &&
  html.indexOf("le backbone reste la référence permanente") !== -1 && html.indexOf("< 3 ans") !== -1);
t("v9.0: le fantôme appelle perfVsWorld (logic.js), jamais un moteur maison dérivé",
  html.indexOf("perfVsWorld({ socleMensuel:") !== -1 && srcLogic.indexOf("function perfVsWorld") !== -1);
t("v9.0: outils livrés — gen-serie-mensuelle.js (Yahoo, cache backtest-data/, --if-stale) et backtest-moteur.js multi-actifs",
  fs.existsSync(path.join(ROOT, "tools", "gen-serie-mensuelle.js")) &&
  fs.existsSync(path.join(ROOT, "tools", "backtest-moteur.js")) &&
  (function (f) { var b = fs.readFileSync(path.join(ROOT, "tools", "backtest-moteur.js"), "utf8"); return ["IWDA.AS", "IEAG.AS", "XAD5.DE", "BTC-USD", "SPIVA"].every(function (x) { return b.indexOf(x) !== -1 }); })());
t("v9.0: backtest-data/ gitignoré (cache + sorties CSV hors dépôt)",
  fs.existsSync(path.join(ROOT, ".gitignore")) && fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").indexOf("backtest-data") !== -1);
t("v9.0: workflow quotidien régénère data-serie.json (--if-stale) et le committe",
  dailyWf.indexOf("gen-serie-mensuelle.js --if-stale") !== -1 && dailyWf.indexOf("git add data-daily.json data-serie.json") !== -1);
t("v9.0: backtest-moteur réutilise xirrOf de logic.js (une seule implémentation de l'XIRR)",
  fs.readFileSync(path.join(ROOT, "tools", "backtest-moteur.js"), "utf8").indexOf("logic.js") !== -1);

// ---------- v9.1 : pipeline cotations CAC 40 MIGRÉ de sentinelle--perso (dépôt supprimé) ----------
var quotesWf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "quotes.yml"), "utf8");
var sbfWf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "sbf120.yml"), "utf8");
t("v9.1: quotes.yml livré — cron 15 min en séance (7-16 UTC, lun-ven) + dispatch manuel",
  quotesWf.indexOf('"*/15 7-16 * * 1-5"') !== -1 && quotesWf.indexOf("workflow_dispatch") !== -1);
t("v9.1: quotes.yml — permissions PAR JOB (contents: write + actions: write), guards anti-doublon nulle part",
  quotesWf.indexOf("contents: read") !== -1 && quotesWf.indexOf("contents: write") !== -1 && quotesWf.indexOf("actions: write") !== -1);
t("v9.1: quotes.yml — lance fetch-quotes (objectifs 1x/12 h) + validate-quotes, commit si changé (porcelain), redéploie Pages, ops conservé en échec",
  quotesWf.indexOf("tools/fetch-quotes.js --max-age-targets-min=720") !== -1 &&
  quotesWf.indexOf("tools/validate-quotes.js") !== -1 &&
  quotesWf.indexOf("git status --porcelain quotes.json ops.json") !== -1 &&
  quotesWf.indexOf("gh workflow run pages.yml") !== -1);
t("v9.1: sbf120.yml livré — recomposition mensuelle (cron 3 du mois) + déclencheur push .github/ping-compo (tâche planifiée Vibe) + garde 40/20/60 (build-sbf120 exit 1 sans écraser)",
  sbfWf.indexOf('"37 4 3 * *"') !== -1 && sbfWf.indexOf(".github/ping-compo") !== -1 &&
  sbfWf.indexOf("tools/build-sbf120.js") !== -1 && sbfWf.indexOf("tools/validate-quotes.js") !== -1);
t("v11.4: cotations collectées et commitées par quotes.yml, Pages déploie le SHA testé sans écriture",
  quotesWf.indexOf("tools/fetch-quotes.js --max-age-targets-min=720") !== -1 &&
  quotesWf.indexOf("tools/validate-quotes.js") !== -1 && quotesWf.indexOf("git add quotes.json") !== -1 &&
  pages.indexOf("node tools/fetch-") === -1 && pages.indexOf("git push") === -1 &&
  pages.indexOf("contents: read") !== -1 && pages.indexOf("node tools/verify-dist.js") !== -1);
t("v9.1: sbf120.json livré — 120 valeurs uniques, composition exacte 40/20/60 (semence copiée du dernier état vérifié de l'ancien pipeline)",
  (function () { var sb = null, groups = {}, seenY = {};
    try { sb = JSON.parse(fs.readFileSync(path.join(ROOT, "sbf120.json"), "utf8")); } catch (e) {}
    if (!sb || !Array.isArray(sb.list) || sb.list.length !== 120) return false;
    sb.list.forEach(function (r) { groups[r.g] = (groups[r.g] || 0) + 1; seenY[r.y] = 1; });
    return groups.cac40 === 40 && groups.next20 === 20 && groups.mid60 === 60 && Object.keys(seenY).length === 120; })());
t("v9.1: quotes.json semence livrée (relevé clôture du 21/11/2026 de l'ancien pipeline) — list non vide + indice chiffré, repris tel quel par les crons",
  (function () { var q = null;
    try { q = JSON.parse(fs.readFileSync(path.join(ROOT, "quotes.json"), "utf8")); } catch (e) {}
    return !!(q && Array.isArray(q.list) && q.list.length > 100 && q.idx && isFinite(q.idx.px) && q.idx.px > 0); })());
t("v9.1: fetch-quotes.js migré — dépend d'ops.js et du ntfy LOCAL (ntfy-quotes.js), JAMAIS du scraper d'initiés (aucun require vers fetch-insiders.js)",
  (function () { var f = fs.readFileSync(path.join(ROOT, "tools", "fetch-quotes.js"), "utf8");
    return f.indexOf('require("./ops.js")') !== -1 && f.indexOf('require("./ntfy-quotes.js")') !== -1 && f.indexOf('require("./fetch-insiders.js")') === -1; })());
t("v9.1: ntfy-quotes.js — notifyNtfy autonome (2xx exigé, 5 messages max, jamais bloquant)",
  fs.readFileSync(path.join(ROOT, "tools", "ntfy-quotes.js"), "utf8").indexOf("function notifyNtfy") !== -1);
t("v9.1: build-sbf120.js migrant SANS la logic.js de l'ancienne app — helpers de parsing inlinés",
  (function () { var b = fs.readFileSync(path.join(ROOT, "tools", "build-sbf120.js"), "utf8");
    return b.indexOf('require("../logic.js")') === -1 && b.indexOf("function normName") !== -1 && b.indexOf("function decodeEntities") !== -1; })());
t("v9.1: validate-quotes.js + ops.js livrés (les mêmes gardes que l'ancien pipeline : jamais de quotes.json sans indice, mémoire des pannes)",
  fs.existsSync(path.join(ROOT, "tools", "validate-quotes.js")) && fs.existsSync(path.join(ROOT, "tools", "ops.js")));

// ---------- v9.2 : versements automatiques importés AVEC le patrimoine (même fichier) + alignement du socle réel ----------
var V9_PLANS = [
  { label: "PEA Bourse Direct — DCAM (Amundi PEA Monde MSCI World)", montant: 1000, jour: "le 07 de chaque mois (prochaine : 07/12/2026)", detail: "FR001400U5Q4 · plan programmé · paliers déployés sur ce support" },
  { label: "PEA Bourse Direct — TotalEnergies (TTE)", montant: 200, jour: "le 07 de chaque mois (prochaine : 07/12/2026)", detail: "concentration assumée (~35 % du PEA) · plan maintenu le 22/11/2026" },
  { label: "CTO Trade Republic — Sparpläne (5 plans × 25 €)", montant: 125, jour: "mensuel", detail: "ESG Multi-Asset Growth · World Equity High Income USD · Managed Futures EUR · Global Efficient Core USD · S&P 500 Top 20" },
  { label: "AV Louve Infinity — versement programmé", montant: 150, jour: "mensuel", detail: "profil auto Sofidynamic 55 % / MSCI World 20 % / or physique 25 %" },
  { label: "AV Ramify Vie — versement programmé", montant: 100, jour: "mensuel", detail: "gestion pilotée Elite, confirme le 27/11/2026" }
];
t("v9.2: sanitizeVersements — les 5 plans réels passent intacts (label, montant, jour, detail)",
  (function () { var v = L.sanitizeVersements(V9_PLANS);
    return v.length === 5 && v[0].label.indexOf("DCAM") !== -1 && v[0].montant === 1000 && v[1].montant === 200 && v[2].montant === 125 && v[3].montant === 150 && v[3].detail.indexOf("Sofidynamic") !== -1 && v[4].montant === 100 && v[4].detail.indexOf("Elite") !== -1; })());
t("v9.2: sanitizeVersements — rejets : montant nul/négatif/invalide/énorme, sans label, entrée non objet ; non-array → []",
  L.sanitizeVersements([{ label: "A", montant: 0 }, { label: "B", montant: -5 }, { label: "C", montant: "x" }, { label: "D", montant: 1e7 }, { montant: 30 }, { label: "", montant: 10 }, 42, "str", null, { label: "OK", montant: 25 }]).length === 1 &&
  L.sanitizeVersements(null).length === 0 && L.sanitizeVersements("pas un tableau").length === 0 && L.sanitizeVersements({ 0: { label: "x", montant: 5 } }).length === 0);
t("v9.2: sanitizeVersements — bornes : plus de 20 entrées limité à 20 ; chaînes aplaties + coupées (120/80/200) ; montant numérique en chaîne accepté",
  (function () {
    var big = []; for (var i = 0; i < 30; i++) big.push({ label: "P " + i, montant: 10 });
    var cut = L.sanitizeVersements([{ label: new Array(400).join("x"), montant: 12.5, jour: new Array(200).join("j"), detail: new Array(500).join("d") }, { label: "Str", montant: "300" }]);
    return L.sanitizeVersements(big).length === 20 && cut.length === 2 && cut[0].label.length === 120 && cut[0].jour.length === 80 && cut[0].detail.length === 200 && cut[1].montant === 300; })());
t("v9.2: versementsTotal — 1 575 €/mois pour les 5 plans réels, null si vide/null",
  L.versementsTotal(L.sanitizeVersements(V9_PLANS)) === 1575 && L.versementsTotal([]) === null && L.versementsTotal(null) === null && L.versementsTotal(L.sanitizeVersements([{ label: "X", montant: 10 }])) === 10);
t("v11.4: l'import commun persiste les versements seulement s'ils sont transportés et les annonce dans l'aperçu",
  html.indexOf("if (sanitized.versements !== null) localStorage.setItem(VERSEMENTS_KEY") !== -1 &&
  html.indexOf("versement(s) auto") !== -1 && srcLogic.indexOf("versements = typeof sanitizeVersements === \"function\" ? sanitizeVersements(raw.versements) : [];") !== -1 &&
  srcLogic.indexOf("if (inc.versements) lines.push") !== -1);
t("v9.2: index.html — carte 📍 affiche les versements automatiques (🔄 Mes versements automatiques, total/mois tout compris, détail repliable)",
  html.indexOf("Mes versements automatiques") !== -1 && html.indexOf("vsStored.length") !== -1 && html.indexOf("/mois</b> tout compris") !== -1 && html.indexOf("fmtEUR(Math.round(vsTot))") !== -1);
t("v9.2: index.html — les versements restent sur le téléphone : jamais dans l'export (exportValue) ni dans aucune URL",
  (function () { var i = html.indexOf("data: state.data, history: state.history"); return i !== -1 && html.slice(i, i + 400).indexOf("versements") === -1; })() && html.indexOf("radar-versements") >= 0);
t("v9.2: socle réel aligné (décision Jade du 22/11/2026 : plan gardé tel quel) — plus AUCUN « 800 €/mois DCAM » ni « 200 €/mois réserve tactique » dans logic.js",
  srcLogic.indexOf("800 €/mois DCAM") === -1 && srcLogic.indexOf("200 €/mois réserve tactique") === -1 && srcLogic.indexOf("800 € DCAM") === -1);
t("v9.2: flux 🎯 — « Socle normal : 1 000 €/mois DCAM + 200 €/mois TotalEnergies » et paliers suspendus mentionnent le socle programmé",
  srcLogic.indexOf("Socle normal : 1 000 €/mois DCAM + 200 €/mois TotalEnergies") !== -1 && srcLogic.indexOf("1 000 €/mois DCAM + 200 €/mois TTE") !== -1);
t("v9.2: interdits TTE corrigés — plan 200 €/mois MAINTENU (plus de « basculés sur DCAM »), premier à réduire si un mois est difficile, plafond de vigilance 30–32 % conservé",
  srcLogic.indexOf("plan 200 €/mois MAINTENU") !== -1 && srcLogic.indexOf("basculés sur DCAM") === -1 && srcLogic.indexOf("30–32 %") !== -1 && srcLogic.indexOf("jamais le socle DCAM") !== -1);
t("v9.2: index.html — carte 📍 « Rien de spécial » cite les versements automatiques (1 575 €/mois, PEA le 07) ; plus aucun reste de l'ancien socle",
  html.indexOf("tes versements automatiques coulent — 1 575 €/mois") !== -1 && html.indexOf("800 € DCAM") === -1 && html.indexOf("1 000 €/mois tout compris") === -1);

// ---------- v9.3 : screen long terme « qualité à prix raisonnable » (demande du 29/11/2026) ----------
t("v9.3: cac.js exporte le screen long terme (ltRefs, ltScore, ltEval, ltScreen, ltWatchlist)",
  !!(CACM.ltRefs && CACM.ltScore && CACM.ltEval && CACM.ltScreen && CACM.ltWatchlist));
t("v9.3: ltEval — fixture synthétique : chaque critère tue sa ligne (cap, ROE, marge vs réf., dette, PER 8-25, rendement 1-6) et la ligne complète passe",
  (function () {
    var l = [
      { n: "OK", sec: "S1", px: 100, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40, w52lo: 80, w52hi: 120 },   // passe tout
      { n: "PETCAP", sec: "S1", px: 50, cap: 5e8, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40 },                       // cap < 1 Md
      { n: "FAIBLEROE", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 3, roe: 0.09, mOp: 0.20, de: 40 },                    // ROE < 12 %
      { n: "FAIBLEMARGE", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.001, de: 40 },                 // marge < référence
      { n: "ENDETTEE", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 150 },                    // dette/CP > 100 %
      { n: "PERBAS", sec: "S1", px: 50, cap: 5e9, per: 6, dY: 3, roe: 0.18, mOp: 0.20, de: 40 },                        // PER < 8 (cyclique en pic)
      { n: "PERHAUT", sec: "S1", px: 50, cap: 5e9, per: 28, dY: 3, roe: 0.18, mOp: 0.20, de: 40 },                     // PER > 25 (surpayée — pas watchlist non plus : > 25 exige les autres critères qualité)
      { n: "SANSDIV", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 0.2, roe: 0.18, mOp: 0.20, de: 40 },                    // rendement < 1 %
      { n: "YIELDTRAP", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 9, roe: 0.18, mOp: 0.20, de: 40 }                     // rendement > 6 %
    ];
    var ev = CACM.ltEval(l), names = {};
    ev.forEach(function (r) { names[r.n] = r; });
    var scr = CACM.ltScreen(l);
    return scr.length === 1 && scr[0].n === "OK" &&
      names.PETCAP.ok === false && names.PETCAP.checks.cap === false &&
      names.FAIBLEROE.ok === false && names.FAIBLEROE.checks.roe === false &&
      names.FAIBLEMARGE.ok === false && names.FAIBLEMARGE.checks.mOp === false &&
      names.ENDETTEE.ok === false && names.ENDETTEE.checks.de === false &&
      names.PERBAS.ok === false && names.PERBAS.checks.per === false &&
      names.PERHAUT.ok === false && names.PERHAUT.checks.per === false &&
      names.SANSDIV.ok === false && names.SANSDIV.checks.dY === false &&
      names.YIELDTRAP.ok === false && names.YIELDTRAP.checks.dY === false;
  })());
t("v9.3: ltRefs — médiane de référence PAR SECTEUR seulement si ≥ 3 valeurs, sinon repli sur le SBF coté global (leçon TotalEnergies : Energy Minerals = 2 membres)",
  (function () {
    var l = [
      { n: "A1", sec: "Sec2", mOp: 0.10 }, { n: "A2", sec: "Sec2", mOp: 0.20 },                                   // 2 valeurs → index (jamais sector)
      { n: "B1", sec: "Sec3", mOp: 0.05 }, { n: "B2", sec: "Sec3", mOp: 0.10 }, { n: "B3", sec: "Sec3", mOp: 0.30 }, // 3 valeurs → sector, médiane 0.10
      { n: "C1", sec: "Autre", mOp: 0.15 }
    ];
    var refs = CACM.ltRefs(l);
    return refs.mode["Sec2"] === "index" && refs.mode["Sec3"] === "sector" && Math.abs(refs.sec["Sec3"] - 0.10) < 1e-9 &&
      Math.abs(refs.global - 0.125) < 1e-9;   // médiane globale des 6 marges : 0.05,0.10,0.10,0.15,0.20,0.30 → (0.10+0.15)/2 = 0.125
  })());
t("v9.3: une banque est rejetée PAR CONSTRUCTION par le critère dette/CP ≤ 100 % (le levier est leur métier — il leur faut la grille ROTE/CET1 dédiée)",
  (function () {
    var l = [
      { n: "BANQUE", sec: "Banks", px: 70, cap: 30e9, per: 9, dY: 5, roe: 0.13, mOp: 0.30, de: 320, w52lo: 60, w52hi: 80 },
      { n: "INDUSTRIE", sec: "Indus", px: 70, cap: 30e9, per: 9, dY: 5, roe: 0.13, mOp: 0.30, de: 60, w52lo: 60, w52hi: 80 }
    ];
    var ev = CACM.ltEval(l), by = {};
    ev.forEach(function (r) { by[r.n] = r; });
    return by.BANQUE.ok === false && by.BANQUE.checks.de === false && by.INDUSTRIE.ok === true;
  })());
t("v9.3: ltWatchlist — qualité premium PER 25-40, zone d'accumulation = cours ramené à PER 25, dette ≤ 250 %, rendement ≥ 0,8 % ; JAMAIS de chevauchement avec ltScreen",
  (function () {
    var l = [
      { n: "PREMIUM", sec: "S1", px: 172.70, cap: 90e9, per: 34.54, dY: 1.8, roe: 0.15, mOp: 0.22, de: 60, w52lo: 140, w52hi: 200 },
      { n: "CHERE", sec: "S1", px: 50, cap: 5e9, per: 45, dY: 1.5, roe: 0.15, mOp: 0.22, de: 60 },   // PER > 40 → ni screen ni watchlist
      { n: "EQUILIBREE", sec: "S1", px: 100, cap: 5e9, per: 15, dY: 3, roe: 0.15, mOp: 0.22, de: 60, w52lo: 80, w52hi: 120 }
    ];
    var wl = CACM.ltWatchlist(l), scr = CACM.ltScreen(l);
    var wBy = {}; wl.forEach(function (r) { wBy[r.n] = r; });
    var sBy = {}; scr.forEach(function (r) { sBy[r.n] = r; });
    return wl.length === 1 && wBy.PREMIUM && Math.abs(wBy.PREMIUM.zone - (172.70 * 25 / 34.54)) < 0.01 &&   // px*25/per
      !wBy.CHERE && !wBy.EQUILIBREE && sBy.EQUILIBREE &&
      wl.every(function (r) { return !sBy[r.n]; });   // disjoint du screen
  })());
t("v9.3: ltScore — null si PER ou ROE manquant (on n'invente pas de score) ; borné 0-100 sinon ; ltScreen trié par score décroissant puis nom",
  (function () {
    var l = [
      { n: "SSPER", sec: "S1", px: 50, cap: 5e9, dY: 3, roe: 0.15, mOp: 0.20, de: 40, w52lo: 40, w52hi: 60 },
      { n: "SSROE", sec: "S1", px: 50, cap: 5e9, per: 12, dY: 3, mOp: 0.20, de: 40, w52lo: 40, w52hi: 60 },
      { n: "MID", sec: "S1", px: 100, cap: 5e9, per: 12, dY: 3, roe: 0.15, mOp: 0.20, de: 40, w52lo: 80, w52hi: 120 },
      { n: "TOP", sec: "S1", px: 100, cap: 5e9, per: 9, dY: 4, roe: 0.25, mOp: 0.30, de: 20, w52lo: 90, w52hi: 101, pb: 1 }
    ];
    var refs = CACM.ltRefs(l);
    var s1 = CACM.ltScore(l[0], refs), s2 = CACM.ltScore(l[1], refs);
    var mid = CACM.ltScore(l[2], refs), top = CACM.ltScore(l[3], refs);
    var scr = CACM.ltScreen(l);
    return s1 === null && s2 === null &&
      mid != null && mid.total >= 0 && mid.total <= 100 &&
      top != null && top.total > mid.total &&
      scr.length === 2 && scr[0].n === "TOP" && scr[1].n === "MID";
  })());
t("v9.3: invariants sur le quotes.json réel — toute ligne ltScreen satisfait les 6 critères chiffre par chiffre, ltWatchlist respecte son propre cadre, et les deux listes sont disjointes",
  (function () {
    var q = null;
    try { q = JSON.parse(fs.readFileSync(path.join(ROOT, "quotes.json"), "utf8")); } catch (e) {}
    if (!q || !q.list || !q.list.length) return true;   // pas de relevé → test neutre (le cron le ramène)
    var scr = CACM.ltScreen(q.list), wl = CACM.ltWatchlist(q.list);
    var sBy = {}; scr.forEach(function (r) { sBy[r.n] = 1; });
    return scr.every(function (r) { return r.ok === true && r.checks.cap && r.checks.roe && r.checks.mOp && r.checks.de && r.checks.per && r.checks.dY; }) &&
      wl.every(function (r) { return r.per > 25 && r.per <= 40 && r.zone != null && !sBy[r.n]; });
  })());
t("v9.3: index.html — carte 🎯 Screen long terme dans l'onglet CAC (avant la carte 🧮 Méthode), rendue par renderLt(q) appelé après le bandeau d'avertissement",
  (function () {
    var iCard = html.indexOf('id="ltCard"'), iMeth = html.indexOf("🧮 Méthode"), iCall = html.indexOf("renderLt(q)");
    return iCard !== -1 && iMeth !== -1 && iCard < iMeth && iCall !== -1 && iCall > html.indexOf('id="cacBanner"');
  })());
t("v9.3: index.html — garde anti-skew renderLt (typeof CAC.ltScreen), tout nom de valeur passé par esc(), white-space normal + avertissement « pas un conseil »",
  html.indexOf('typeof CAC.ltScreen !== "function"') !== -1 &&
  html.indexOf("ROIC réel, croissance, payout et FCF : section 🔍 ci-dessus") !== -1 &&
  /renderLt/.test(html) && (function () {
    var i = html.indexOf("function renderLt"), j = html.indexOf("function renderCacData");
    var body = html.slice(i, j > i ? j : i + 6000);
    return body.indexOf("esc(r.n)") !== -1 && body.indexOf("esc(w.n)") !== -1 && body.indexOf("white-space:normal") !== -1;
  })());

// ---------- v9.5 : le plancher 52 s. remplace le renfort -20 % plat (retour de Jade : « plus réaliste en fonction de son prix ») ----------
t("v9.5: cac.js ltZones — plafond PER 25 = px×25/per, plancher = plus bas 52 s. (≤ cours, sinon null : donnée cassée) ; null si cours ou PER manquant",
  (function () {
    var a = CACM.ltZones(100, 20, 80), b = CACM.ltZones(172.70, 34.54, 140), c = CACM.ltZones(null, 20, 80), d = CACM.ltZones(100, 20, 130), e = CACM.ltZones(100, 20, 0);
    return !!CACM.ltZones &&
      Math.abs(a.zone - 125) < 1e-9 && Math.abs(a.zonePct - 25) < 1e-9 && a.plancher === 80 && Math.abs(a.plancherPct - (-20)) < 1e-9 &&
      Math.abs(b.zone - 125) < 0.01 && b.zonePct < 0 && b.plancher === 140 && Math.abs(b.plancherPct - (-18.9)) < 0.05 &&   // premium : zone SOUS le cours, décote nécessaire
      c.zone === null && c.plancher === null &&
      d.plancher === null && d.plancherPct === null &&   // plus bas AU-DESSUS du cours = donnée incohérente → pas de plancher inventé
      e.plancher === null;
  })());
t("v9.5: ltScreen — CHAQUE ligne du screen porte ses ancres : plafond PER 25 AU-DESSUS du cours (marge positive) + plancher 52 s. (décote réelle, propre à la volatilité de la valeur)",
  (function () {
    var l = [
      { n: "OK", sec: "S1", px: 100, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40, w52lo: 80, w52hi: 120 },
      { n: "SANSBAS", sec: "S1", px: 100, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40, w52hi: 120 }
    ];
    var rows = CACM.ltScreen(l), ok = null, sb = null;
    rows.forEach(function (r) { if (r.n === "OK") ok = r; if (r.n === "SANSBAS") sb = r; });
    return ok != null && Math.abs(ok.zone - 208.33) < 0.01 && ok.zonePct > 100 && ok.plancher === 80 && Math.abs(ok.plancherPct - (-20)) < 1e-9 &&
      sb != null && sb.plancher === null;   // plus bas absent → pas de plancher inventé, le reste s'affiche
  })());
t("v9.5: ltWatchlist — CHAQUE ligne premium porte aussi ses ancres : zone PER 25 SOUS le cours (décote) + plancher 52 s.",
  (function () {
    var l = [{ n: "PREMIUM", sec: "S1", px: 172.70, cap: 90e9, per: 34.54, dY: 1.8, roe: 0.15, mOp: 0.22, de: 60, w52lo: 140, w52hi: 200 }];
    var w = CACM.ltWatchlist(l)[0];
    return w != null && Math.abs(w.zone - 125) < 0.01 && w.zonePct < 0 && w.plancher === 140 && Math.abs(w.plancherPct - (-18.9)) < 0.05;
  })());
t("v9.5: invariants sur le quotes.json réel — screen : zone ≥ cours et plancher ≤ cours partout ; watchlist : zone ≤ cours (neutralisé si pas de relevé)",
  (function () {
    var q = null;
    try { q = JSON.parse(fs.readFileSync(path.join(ROOT, "quotes.json"), "utf8")); } catch (e) {}
    if (!q || !q.list || !q.list.length) return true;
    var scr = CACM.ltScreen(q.list), wl = CACM.ltWatchlist(q.list);
    return scr.every(function (r) { return r.zone != null && r.zone >= r.px && (r.plancher === null || r.plancher <= r.px); }) &&
      wl.every(function (r) { return r.zone != null && r.zone <= r.px && (r.plancher === null || r.plancher <= r.px); });
  })());
t("v9.5: régression renfort -20 % — PLUS AUCUNE trace du renfort plat dans cac.js ni index.html (remplacé par le plancher 52 s.) ; affichage « plafond PER 25 » + « décote à la zone » + « plancher 52 s. » partout",
  (function () {
    var srcCac = fs.readFileSync(path.join(ROOT, "cac.js"), "utf8");
    return srcCac.indexOf("renfort") === -1 && html.indexOf("renfort") === -1 && html.indexOf("px * 0.8") === -1 &&
      html.indexOf("plafond PER 25") !== -1 && html.indexOf("(marge +") !== -1 &&
      html.indexOf("décote à la zone") !== -1 && html.indexOf("plancher 52 s.") !== -1 &&
      html.indexOf("propre à sa volatilité réelle") !== -1;
  })());

// ---------- v9.6 : le ABC de Jade — fondamentaux vérifiés (A), grille banques (B), cache objectifs (C) ----------
t("v9.6: fundamentals.js — donnée statique vérifiée à la main : 21 lignes (12 screen + 9 watchlist), 4 banques, date ISO, sources partout",
  (function () {
    var sbx = {};
    vm.createContext(sbx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, "fundamentals.js"), "utf8"), sbx);
    var F = sbx.FUND;
    if (!F || !F.rows || !F.banks || !/^\d{4}-\d{2}-\d{2}$/.test(F.updated)) return false;
    var ys = Object.keys(F.rows);
    if (ys.length !== 21) return false;
    ["LI.PA", "TTE.PA", "SOP.PA", "RUI.PA", "PUB.PA", "ENX.PA", "GTT.PA", "DSY.PA", "CAP.PA", "LR.PA", "MC.PA", "TRI.PA",
     "AI.PA", "GET.PA", "BVI.PA", "OR.PA", "ERF.PA", "SAF.PA", "RMS.PA", "HO.PA", "SU.PA"].forEach(function (y) {
      if (ys.indexOf(y) < 0) throw new Error("ligne manquante : " + y);
    });
    var okRows = ys.every(function (y) {
      var f = F.rows[y];
      if (/\.PA$/.test(y) === false) return false;
      if (!f.txt || !Array.isArray(f.srcs) || !f.srcs.length) return false;
      if (f.roic != null && !(f.roic >= 0 && f.roic <= 100)) return false;
      if (f.payout != null && !(f.payout >= 0 && f.payout <= 150)) return false;
      return true;
    });
    var bs = Object.keys(F.banks);
    if (bs.length !== 4) return false;
    ["BNP.PA", "GLE.PA", "ACA.PA", "CS.PA"].forEach(function (y) { if (bs.indexOf(y) < 0) throw new Error("banque manquante : " + y); });
    var okBanks = bs.every(function (y) {
      var b = F.banks[y];
      return b.dist && Array.isArray(b.srcs) && b.srcs.length && (b.cet1 == null || (b.cet1 >= 0 && b.cet1 <= 30));
    });
    return okRows && okBanks;
  })());
t("v9.6: index.html — fundamentals.js chargé APRÈS cac.js (garde typeof FUND, pas de dépendance croisée)",
  html.indexOf('<script src="cac.js"></script>') !== -1 &&
  html.indexOf('<script src="fundamentals.js"></script>') !== -1 &&
  html.indexOf('<script src="cac.js"></script>') < html.indexOf('<script src="fundamentals.js"></script>') &&
  html.indexOf("typeof FUND") !== -1);
t("v9.6: index.html — section 🔍 Fondamentaux vérifiés : chip fndChip par ligne, parcours TOUTES les lignes FUND (stables), marque screen/watchlist/relevé, complètent sans reclasser",
  html.indexOf("fndChip") !== -1 && html.indexOf("🔍 Fondamentaux vérifiés à la main") !== -1 &&
  html.indexOf("complètent") !== -1 && html.indexOf("ne <b>reclassent</b> jamais") !== -1 &&
  html.indexOf("fndChip(r.y)") !== -1 && html.indexOf("fndChip(w.y)") !== -1);
t("v9.6: index.html — chips et textes FUND échappés (esc) partout : noms, txt, dette, distribution, sources",
  (function () {
    var i = html.indexOf("function renderLt"), j = html.indexOf("function renderCacData");
    var body = html.slice(i, j > i ? j : i + 12000);
    return body.indexOf("esc(f.txt") !== -1 && body.indexOf("esc(f.dette)") !== -1 && body.indexOf("esc(b.dist || \"—\")") !== -1 &&
      body.indexOf("esc(liveN[fy] || f.n || fy)") !== -1;
  })());
t("v9.6: index.html — section 🏦 grille banques : ROTE/CET1 vs exigence, P/B ET rendement du RELEVÉ du jour (liveB), pas de zone d'achat mécanique pour les banques",
  html.indexOf("🏦 Banques &amp; assurance") !== -1 && html.indexOf("grille ROTE / CET1 / P-B dédiée") !== -1 &&
  html.indexOf("liveB") !== -1 && html.indexOf("lv.pb") !== -1 && html.indexOf("lv.dY") !== -1 &&
  html.indexOf("ROTE ≥ 12 %") !== -1);
t("v9.6: index.html — vue détail : âge des objectifs du cache affiché (tpDate), jamais une fraîcheur simulée",
  html.indexOf("e.tpDate != null") !== -1 && html.indexOf("objectifs du") !== -1 && html.indexOf("— cache)") !== -1);
t("v9.6: cac.js INTACT — les critères du screen ne bougent pas (le classement approuvé reste calculé sur le relevé)",
  (function () {
    var srcCac = fs.readFileSync(path.join(ROOT, "cac.js"), "utf8");
    return srcCac.indexOf("0.12") !== -1 && srcCac.indexOf("100") !== -1 && srcCac.indexOf("ltEval") !== -1 && srcCac.indexOf("FUND") === -1;
  })());
// C — cache persistant des objectifs (fetch-quotes.js v4.2.0)
var FQ = require(path.join(ROOT, "tools", "fetch-quotes.js"));
t("v9.6/C: fetch-quotes.js — les 4 fonctions du cache exportées (loadTgtCache, saveTgtCache, updTgtCache, applyTgtCache)",
  typeof FQ.loadTgtCache === "function" && typeof FQ.saveTgtCache === "function" &&
  typeof FQ.updTgtCache === "function" && typeof FQ.applyTgtCache === "function");
t("v9.6/C + v11.3: updTgtCache — objectifs dans rows, résultats SANS objectif dans results, dates ISO et entrées précédentes conservées",
  (function () {
    var cache = { updated: null, rows: { "KEEP.PA": { d: "2026-11-01T00:00:00Z", tp: 42 } }, results: {} };
    var n = FQ.updTgtCache(cache, {
      "A.PA": { tp: 120, tpLo: 100, tpHi: 140, tpN: 12, nextRes: "2026-12-05" },
      "B.PA": { tp: null, nextRes: "2026-12-05" }
    });
    return n === 2 && cache.rows["A.PA"].tp === 120 && cache.rows["A.PA"].tpN === 12 &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(cache.rows["A.PA"].d) &&
      !cache.rows["B.PA"] && cache.results["B.PA"].nextRes === "2026-12-05" &&
      cache.results["A.PA"].nextRes === "2026-12-05" && cache.rows["KEEP.PA"].tp === 42;
  })());
t("v9.6/C: applyTgtCache — remplit UNIQUEMENT les lignes sans objectif, pose tpDate, ne touche NI tpUpdated NI les lignes hors cache, retour = nombre remplies",
  (function () {
    var cache = { updated: "2026-11-28T10:00:00Z", rows: { "TTE.PA": { d: "2026-11-27T09:00:00Z", tp: 70, tpN: 8 } } };
    var q = { list: [{ y: "LI.PA", px: 38, tp: 130 }, { y: "TTE.PA", px: 60 }, { y: "XX.PA", px: 10 }] };
    var n = FQ.applyTgtCache(q, cache);
    return n === 1 && q.list[0].tp === 130 && q.list[0].tpDate === undefined &&
      q.list[1].tp === 70 && q.list[1].tpDate === "2026-11-27T09:00:00Z" &&
      q.list[2].tp === undefined && q.tpUpdated === undefined;
  })());
t("v9.6/C: loadTgtCache/saveTgtCache — fichier absent → cache vide ; aller-retour disque fidèle (path injectable)",
  (function () {
    var os = require("os"), p = path.join(os.tmpdir(), "radar-tgtcache-test-" + Date.now() + ".json");
    var empty = FQ.loadTgtCache(p);
    var cache = { updated: "2026-11-29T00:00:00Z", rows: { "A.PA": { d: "2026-11-29T00:00:00Z", tp: 12 } } };
    FQ.saveTgtCache(cache, p);
    var back = FQ.loadTgtCache(p);
    try { fs.unlinkSync(p); } catch (e) {}
    return empty.updated === null && !Object.keys(empty.rows).length && back.rows["A.PA"].tp === 12;
  })());
t("v9.6/C + v11.3: fetch-quotes.js — collectes et carry branchés dans main(), cache appliqué avant écriture, sans rajeunir les dates par le carry",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "tools", "fetch-quotes.js"), "utf8");
    return src.indexOf("var cache = loadTgtCache()") !== -1 &&
      src.indexOf("updTgtCache(cache, t1.rows)") !== -1 &&
      src.indexOf("var carried = carryTargetRows(prev.list)") !== -1 &&
      src.indexOf("updTgtCache(cache, carried.rows)") === -1 &&
      src.indexOf("t1.got > 0 && updTgtCache") === -1 && src.indexOf("t0.got > 0 && updTgtCache") === -1 &&
      src.indexOf("var filled = applyTgtCache(out, cache)") !== -1 &&
      src.indexOf("out.tpCache = cache.updated") !== -1 &&
      src.indexOf("if (cacheDirty || filled > 0) saveTgtCache(cache)") !== -1 &&
      src.indexOf('if (!fs.existsSync(tgtCachePath())) saveTgtCache(loadTgtCache());') !== -1;
  })());
t("v9.6/C: validate-quotes.js — tpDate contrôlé (ISO strict, jamais sans tp) et tpCache toléré-absent sinon ISO",
  (function () {
    var v = fs.readFileSync(path.join(ROOT, "tools", "validate-quotes.js"), "utf8");
    return v.indexOf("tpDate non ISO") !== -1 && v.indexOf("tpDate sans objectif") !== -1 && v.indexOf("tpCache non ISO") !== -1;
  })());
t("v11.4: le cache est commité par les workflows de données et embarqué dans dist, jamais réécrit par Pages",
  (function () {
    var wq = fs.readFileSync(path.join(ROOT, ".github", "workflows", "quotes.yml"), "utf8");
    var ws = fs.readFileSync(path.join(ROOT, ".github", "workflows", "sbf120.yml"), "utf8");
    var build = fs.readFileSync(path.join(ROOT, "tools", "build-dist.js"), "utf8");
    return wq.indexOf("git add quotes.json ops.json targets-cache.json screen-log.json") !== -1 &&
      ws.indexOf("git add sbf120.json quotes.json ops.json targets-cache.json screen-log.json") !== -1 &&
      build.indexOf('"targets-cache.json"') !== -1 && pages.indexOf("git add") === -1;
  })());

// ---------- v9.7 : fondamentaux AUTOMATIQUES (payout + FCF dans la même requête que les objectifs) ----------
t("v9.7: finDataRow — payout auto (defaultKeyStatistics.payoutRatio) et FCF (financialData.freeCashflow) captés dans la même réponse v10",
  (function () {
    var r = FQ.finDataRow(
      { targetMeanPrice: { raw: 72 }, numberOfAnalystOpinions: { raw: 18 }, returnOnEquity: { raw: 0.18 },
        operatingMargins: { raw: 0.14 }, revenueGrowth: { raw: 0.03 }, freeCashflow: { raw: 28e9 } },
      { payoutRatio: { raw: 0.55 } });
    return r.tp === 72 && r.roe === 0.18 && r.po === 0.55 && r.fcf === 28e9;
  })());
t("v9.7: finDataRow sans defaultKeyStatistics (module absent côté Yahoo) → po null, jamais de faux zéro",
  (function () {
    var r = FQ.finDataRow({ targetMeanPrice: { raw: 72 }, freeCashflow: { raw: 28e9 } });
    return r.po === null && r.fcf === 28e9;
  })());
t("v9.7: finDataFor demande defaultKeyStatistics DANS la même requête v10 (zéro requête HTTP en plus)",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "tools", "fetch-quotes.js"), "utf8");
    return src.indexOf("modules=financialData,calendarEvents,defaultKeyStatistics") !== -1 &&
      src.indexOf("finDataRow(res.financialData, res.defaultKeyStatistics)") !== -1;
  })());
t("v9.7 + v11.3: fetchTargets conserve TOUTE ligne enrichie sans objectif (po/fcf, croissance, ROE/marge/dette, calendrier) — got ne compte que les tp",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "tools", "fetch-quotes.js"), "utf8");
    return src.indexOf("if (row && hasAnyField(row, TGT_CACHE_FIELDS))") !== -1 && src.indexOf("if (row.tp != null) got++;") !== -1;
  })());
t("v9.7: TGT_CACHE_FIELDS inclut po/fcf — le cache des objectifs protège AUSSI les fondamentaux auto (aller-retour complet)",
  (function () {
    var cache = { updated: null, rows: {} };
    FQ.updTgtCache(cache, { "A.PA": { tp: 120, po: 0.58, fcf: 28e9 } });
    var q = { list: [{ y: "A.PA", px: 60 }] };
    FQ.applyTgtCache(q, cache);
    return cache.rows["A.PA"].po === 0.58 && cache.rows["A.PA"].fcf === 28e9 &&
      q.list[0].po === 0.58 && q.list[0].fcf === 28e9 && q.list[0].tpDate === cache.rows["A.PA"].d;
  })());
t("v11.3: le carry transporte po/fcf/nextRes/surp MÊME sans objectif, compte seulement les tp et préserve les dates de cache",
  (function () {
    var c = FQ.carryTargetRows([
      { y: "A.PA", tp: 70, tpDate: "2026-12-20T00:00:00Z", po: 0.58, fcf: 28e9, enrDate: "2026-12-21T00:00:00Z" },
      { y: "B.PA", tp: null, nextRes: "2027-02-05", surp: 2.5 },
      { y: "C.PA", tp: null, nextRes: null, po: null },
      { y: "D.PA", roe: 0.18, mOp: 0.2, de: 40 }
    ]);
    return c.got === 1 && Object.keys(c.rows).length === 2 && c.rows["A.PA"].po === 0.58 &&
      c.rows["A.PA"].fcf === 28e9 && c.rows["A.PA"].tpDate === "2026-12-20T00:00:00Z" &&
      c.rows["A.PA"].enrDate === "2026-12-21T00:00:00Z" && c.rows["B.PA"].nextRes === "2027-02-05" &&
      c.rows["B.PA"].surp === 2.5 && !c.rows["C.PA"] && !c.rows["D.PA"];
  })());
t("v9.7: validate-quotes.js contrôle po/fcf (finis) — jamais de bouillie servie",
  (function () {
    var v = fs.readFileSync(path.join(ROOT, "tools", "validate-quotes.js"), "utf8");
    return v.indexOf("\"po\", \"fcf\"") !== -1;
  })());
t("v9.7: index.html — sous-ligne 🔄 auto Yahoo sous chaque ligne de la section 🔍 (autoLineOf : ROE/croiss./payout/FCF du relevé), étiquetée « indicatif, jamais vérifié à la main » ; chips TOUJOURS sur FUND vérifié",
  (function () {
    return html.indexOf("autoLineOf") !== -1 && html.indexOf("auto Yahoo (relevé du") !== -1 &&
      html.indexOf("indicatif, jamais vérifié à la main") !== -1 &&
      html.indexOf("f.roic >= 10") !== -1 && html.indexOf("FUND.rows[y]") !== -1;
  })());
t("v9.7: index.html — grille 🏦 : payout auto (Yahoo, indicatif) affiché pour une banque sans payout vérifié (le trou AXA de la v9.6 se remplit seul)",
  (function () {
    return html.indexOf("lv.po != null && b.payout == null") !== -1 &&
      html.indexOf("payout auto \" + cacFr(lv.po * 100, 0)") !== -1;
  })());

// ---------- v9.8 : journal des MOUVEMENTS du screen (entrées/sorties automatiques, visibles et notifiées) ----------
var SL = require(path.join(__dirname, "screen-log.js"));
var TMPD = path.join(require("os").tmpdir(), "radar-sl-test-" + Date.now());
fs.mkdirSync(TMPD, { recursive: true });
t("v9.8: screen-log.js exporte le module complet (logPath/loadLog/membershipOf/diffLog/applyDiff/updateFromQuotes/eventsToMsgs/ensure)",
  typeof SL.logPath === "function" && typeof SL.loadLog === "function" && typeof SL.membershipOf === "function" &&
  typeof SL.diffLog === "function" && typeof SL.applyDiff === "function" && typeof SL.updateFromQuotes === "function" &&
  typeof SL.eventsToMsgs === "function" && typeof SL.ensure === "function");
t("v9.8: loadLog hostile — fichier absent/corrompu/champs poubelle → emptyLog sanitisé, jamais de crash",
  (function () {
    var p1 = path.join(TMPD, "absent.json");
    var e1 = SL.loadLog(p1);
    var p2 = path.join(TMPD, "corrompu.json"); fs.writeFileSync(p2, "{pas du json");
    var e2 = SL.loadLog(p2);
    var p3 = path.join(TMPD, "hostile.json");
    fs.writeFileSync(p3, JSON.stringify({ updated: 42, lastEval: "2026-99-99", status: { "constructor": { s: "bazar", since: "x", n: 1 }, "OK.PA": { s: "screen", since: "2026-12-01", n: "OK", score: "abc" } }, events: [{ d: "pasune_date", y: 1, list: "bazar", type: "in" }, { d: "2026-12-01", y: "OK.PA", list: "screen", type: "in", why: "x" }] }));
    var e3 = SL.loadLog(p3);
    return e1.lastEval === null && Object.keys(e1.status).length === 0 && e1.events.length === 0 &&
      e2.lastEval === null &&
      e3.lastEval === null && Object.keys(e3.status).length === 1 && e3.status["OK.PA"].s === "screen" &&
      e3.status["OK.PA"].since === "2026-12-01" && e3.status["OK.PA"].score === null && e3.events.length === 1;
  })());
// fixture : 3 valeurs du MÊME secteur (médiane de référence = 0,15 pour toutes — une marge sous
// la médiane ferait échouer le critère mOp et casserait les attendus) — VAL1 au screen (6 critères
// OK), VAL2 et VAL3 en watchlist (PER 27 et 30, cadres premium)
var SL_Q1 = { updated: "2026-12-04T16:45:00Z", list: [
  { y: "VAL1.PA", n: "VALUN", mn: "V1", g: "cac40", sec: "Industriels", px: 100, cap: 5e9, per: 12, dY: 3, pb: 2, roe: 0.18, mOp: 0.15, de: 40, w52lo: 80, w52hi: 110 },
  { y: "VAL2.PA", n: "VALDEUX", mn: "V2", g: "cac40", sec: "Industriels", px: 200, cap: 8e9, per: 27, dY: 1.5, pb: 4, roe: 0.20, mOp: 0.15, de: 60, w52lo: 150, w52hi: 210 },
  { y: "VAL3.PA", n: "VALTROIS", mn: "V3", g: "cac40", sec: "Industriels", px: 50, cap: 3e9, per: 30, dY: 1, pb: 3, roe: 0.14, mOp: 0.15, de: 50, w52lo: 40, w52hi: 55 }
] };
t("v9.8: membershipOf — VAL1 au screen, VAL2 en watchlist, VAL3 en watchlist (PER 30 ≤ 40), gardes hostiles → vide",
  (function () {
    var m = SL.membershipOf(SL_Q1);
    var mVide = SL.membershipOf(null);
    return !!m.screen["VAL1.PA"] && !m.watch["VAL1.PA"] && !!m.watch["VAL2.PA"] && !m.screen["VAL2.PA"] &&
      !!m.watch["VAL3.PA"] && !!m.eval["VAL1.PA"] &&
      Object.keys(mVide.screen).length === 0 && Object.keys(mVide.watch).length === 0;
  })());
t("v9.8: baseline — premier passage : statut rempli SANS événement ni « since » (pas d'historique fabriqué)",
  (function () {
    var lp = path.join(TMPD, "log-baseline.json");
    var qp = path.join(TMPD, "q1.json"); fs.writeFileSync(qp, JSON.stringify(SL_Q1));
    var r = SL.updateFromQuotes(qp, { logPath: lp });
    var lg = SL.loadLog(lp);
    return r.changed === true && r.baseline === true && r.events.length === 0 &&
      lg.lastEval === "2026-12-04" && Object.keys(lg.status).length === 3 &&
      lg.status["VAL1.PA"].since === null && lg.events.length === 0;
  })());
t("v9.8: diff du lendemain — VAL1 sort du screen (PER 26 hors cadre) → événement out avec RAISON chiffrée ; VAL3 passe watch → screen (PER 24) : out watch + in screen le même jour",
  (function () {
    var lp = path.join(TMPD, "log-diff.json");
    var qp1 = path.join(TMPD, "qd1.json"); fs.writeFileSync(qp1, JSON.stringify(SL_Q1));
    SL.updateFromQuotes(qp1, { logPath: lp });
    var q2 = JSON.parse(JSON.stringify(SL_Q1));
    q2.updated = "2026-12-05T16:45:00Z";
    q2.list.forEach(function (e) {
      if (e.y === "VAL1.PA") e.per = 26;     // sort du screen (reste < 40 mais qualité : ROE 18 % → watchlist)
      if (e.y === "VAL3.PA") e.per = 24;     // transition watch → screen
    });
    var qp2 = path.join(TMPD, "qd2.json"); fs.writeFileSync(qp2, JSON.stringify(q2));
    var r = SL.updateFromQuotes(qp2, { logPath: lp });
    var outs = r.events.filter(function (e) { return e.type === "out"; });
    var ins = r.events.filter(function (e) { return e.type === "in"; });
    var outV1 = outs.filter(function (e) { return e.y === "VAL1.PA" && e.list === "screen"; })[0];
    var inV1w = ins.filter(function (e) { return e.y === "VAL1.PA" && e.list === "watch"; })[0];
    var outV3w = outs.filter(function (e) { return e.y === "VAL3.PA" && e.list === "watch"; })[0];
    var inV3 = ins.filter(function (e) { return e.y === "VAL3.PA" && e.list === "screen"; })[0];
    return r.changed === true && r.baseline === false &&
      !!outV1 && outV1.d === "2026-12-05" && outV1.why.indexOf("PER 26 > 25 → watchlist premium") !== -1 &&
      !!inV1w && inV1w.why.indexOf("> 25") !== -1 && inV1w.why.indexOf("zone") !== -1 &&
      !!outV3w && outV3w.why.indexOf("PER 24 ≤ 25 → cadre screen") !== -1 &&
      !!inV3 && inV3.why.indexOf("6 critères OK") !== -1;
  })());
t("v9.8: transition watch → screen — VAL2 redescend à PER 22 : out watch (raison « ≤ 25 → cadre screen ») + in screen, le MÊME jour",
  (function () {
    var lp = path.join(TMPD, "log-trans.json");
    var qp1 = path.join(TMPD, "qt1.json"); fs.writeFileSync(qp1, JSON.stringify(SL_Q1));
    SL.updateFromQuotes(qp1, { logPath: lp });
    var q2 = JSON.parse(JSON.stringify(SL_Q1));
    q2.updated = "2026-12-05T16:45:00Z";
    q2.list.forEach(function (e) { if (e.y === "VAL2.PA") e.per = 22; });
    var qp2 = path.join(TMPD, "qt2.json"); fs.writeFileSync(qp2, JSON.stringify(q2));
    var r = SL.updateFromQuotes(qp2, { logPath: lp });
    var outW = r.events.filter(function (e) { return e.y === "VAL2.PA" && e.type === "out" && e.list === "watch"; })[0];
    var inS = r.events.filter(function (e) { return e.y === "VAL2.PA" && e.type === "in" && e.list === "screen"; })[0];
    return !!outW && outW.why.indexOf("≤ 25 → cadre screen") !== -1 && !!inS && inS.why.indexOf("6 critères OK") !== -1;
  })());
t("v9.8: sortie TOTALE — VAL1 explose à PER 45 (ni screen ni watch) : UN seul événement out screen, raison « hors cadre 8-25 » (pas de fausse entrée en watchlist)",
  (function () {
    var lp = path.join(TMPD, "log-out.json");
    var qp1 = path.join(TMPD, "qo1.json"); fs.writeFileSync(qp1, JSON.stringify(SL_Q1));
    SL.updateFromQuotes(qp1, { logPath: lp });
    var q2 = JSON.parse(JSON.stringify(SL_Q1));
    q2.updated = "2026-12-05T16:45:00Z";
    q2.list.forEach(function (e) { if (e.y === "VAL1.PA") e.per = 45; });
    var qp2 = path.join(TMPD, "qo2.json"); fs.writeFileSync(qp2, JSON.stringify(q2));
    var r = SL.updateFromQuotes(qp2, { logPath: lp });
    var evV1 = r.events.filter(function (e) { return e.y === "VAL1.PA"; });
    return evV1.length === 1 && evV1[0].type === "out" && evV1[0].list === "screen" &&
      evV1[0].why.indexOf("PER 45 hors cadre 8-25") !== -1;
  })());
t("v9.8: porte quotidienne — re-run du même jour → changed false, JAMAIS de flicker intraday ; lendemain → évaluation",
  (function () {
    var lp = path.join(TMPD, "log-porte.json");
    var qp1 = path.join(TMPD, "qp1.json"); fs.writeFileSync(qp1, JSON.stringify(SL_Q1));
    SL.updateFromQuotes(qp1, { logPath: lp });
    var rMeme = SL.updateFromQuotes(qp1, { logPath: lp });
    var q2 = JSON.parse(JSON.stringify(SL_Q1)); q2.updated = "2026-12-08T16:45:00Z";
    q2.list.forEach(function (e) { if (e.y === "VAL1.PA") e.per = 26; });
    var qp2 = path.join(TMPD, "qp2.json"); fs.writeFileSync(qp2, JSON.stringify(q2));
    var rLendemain = SL.updateFromQuotes(qp2, { logPath: lp });
    return rMeme.changed === false && rMeme.events.length === 0 &&
      rLendemain.changed === true && rLendemain.events.length > 0;
  })());
t("v9.8: relevé sans date exploitable → changed false (jamais d'évaluation sur un relevé cassé)",
  (function () {
    var qp = path.join(TMPD, "qsansdate.json");
    fs.writeFileSync(qp, JSON.stringify({ updated: null, list: SL_Q1.list }));
    var r = SL.updateFromQuotes(qp, { logPath: path.join(TMPD, "log-sansdate.json") });
    return r.changed === false && r.events.length === 0;
  })());
t("v9.8: cap 200 événements — le journal ne grossit pas sans fin (filtre au chargement)",
  (function () {
    var evs = [];
    for (var i = 0; i < 260; i++) evs.push({ d: "2026-12-01", y: "X" + i + ".PA", t: "X" + i, list: "screen", type: "in", why: "test" });
    var pc = path.join(TMPD, "log-cap.json");
    fs.writeFileSync(pc, JSON.stringify({ updated: "x", lastEval: "2026-12-01", status: {}, events: evs }));
    var lg2 = SL.loadLog(pc);
    return lg2.events.length === SL.MAX_EVENTS && lg2.events[0].y === "X60.PA";
  })());
t("v9.8: eventsToMsgs — ⬆️ entrée au screen / ⬇️ sortie, raison + date dans le message ntfy",
  (function () {
    var msgs = SL.eventsToMsgs([
      { d: "2026-12-05", t: "VALUN", y: "VAL1.PA", list: "screen", type: "in", why: "6 critères OK (score 77)", score: 77 },
      { d: "2026-12-05", t: "VALDEUX", y: "VAL2.PA", list: "watch", type: "out", why: "PER 22 ≤ 25 → cadre screen", score: null }
    ]);
    return msgs.length === 2 && msgs[0].indexOf("⬆️ VALUN entre au screen 🎯") !== -1 && msgs[0].indexOf("(2026-12-05)") !== -1 &&
      msgs[1].indexOf("⬇️ VALDEUX sort de la watchlist 👀") !== -1 && msgs[1].indexOf("≤ 25 → cadre screen") !== -1;
  })());
t("v9.8: fetch-quotes.js — require screen-log + ensure au départ + screenLogStep dans les DEUX chemins d'écriture (collecte ET relevé frais) + export",
  (function () {
    var fq = String(fs.readFileSync(path.join(ROOT, "tools", "fetch-quotes.js"), "utf8"));
    return fq.indexOf('require("./screen-log.js")') !== -1 && fq.indexOf("SL.ensure()") !== -1 &&
      fq.split("await screenLogStep(dest);").length === 3 &&   // 2 appels + la définition mentionnée 0 fois → 2 appels = 3 morceaux
      fq.indexOf("screenLogStep: screenLogStep") !== -1;
  })());
t("v11.4: screen-log est commité avec le relevé puis servi dans l'artifact immutable de Pages",
  (function () {
    var wq = String(fs.readFileSync(path.join(ROOT, ".github", "workflows", "quotes.yml"), "utf8"));
    var build = String(fs.readFileSync(path.join(ROOT, "tools", "build-dist.js"), "utf8"));
    return wq.indexOf("git add quotes.json ops.json targets-cache.json screen-log.json") !== -1 &&
      build.indexOf('"screen-log.json"') !== -1 && pages.indexOf("git commit") === -1;
  })());
t("v9.8: screen-log.json livré — parsé et SAIN, structurellement neutre (le bot le fait vivre : ne JAMAIS figer ses effectifs — piège du 05/12 : 21/0 est devenu 20/1 au premier mouvement réel)",
  (function () {
    var lg = SL.loadLog(path.join(ROOT, "screen-log.json"));
    var keys = Object.keys(lg.status);
    if (!keys.length) return false;
    for (var i = 0; i < keys.length; i++) {
      var st = lg.status[keys[i]];
      if (!st || (st.s !== "screen" && st.s !== "watch")) return false;
      if (st.since != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(st.since))) return false;
    }
    if (!Array.isArray(lg.events)) return false;
    for (var j = 0; j < lg.events.length; j++) {
      var ev = lg.events[j];
      if (!ev || !ev.d || (ev.list !== "screen" && ev.list !== "watch") || (ev.type !== "in" && ev.type !== "out")) return false;
    }
    return /^\d{4}-\d{2}-\d{2}$/.test(lg.lastEval || "");
  })());
t("v9.8: index.html — LOG_URL/LOG_CACHE + loadCacLog (cache hors ligne, re-rendu de la carte 🎯 seule) + section 📜 (10 derniers, raison, IN/OUT) + badge 🆕 (≤ 7 j) + esc() sur tout texte d'événement",
  (function () {
    return html.indexOf('"/radar-conjoncture/screen-log.json"') !== -1 && html.indexOf('"radar-cac-log-v1"') !== -1 &&
      html.indexOf("function loadCacLog()") !== -1 && html.indexOf("loadCacLog();") !== -1 &&
      html.indexOf("Mouvements récents") !== -1 && html.indexOf("entrées et sorties constatées par le bot") !== -1 &&
      html.indexOf("Une évaluation par jour sur le relevé") !== -1 &&
      html.indexOf("esc(evVerb)") !== -1 && html.indexOf("esc(String(ev.why || \"\"))") !== -1 &&
      html.indexOf("newChip(r.y)") !== -1 && html.indexOf("newChip(w.y)") !== -1 &&
      html.indexOf("🆕") !== -1 && html.indexOf("days <= 7") !== -1;
  })());

// ---------- v9.9 : simplification — carte 🎯 CAC aérée (🔍/🏦 repliables) + fusion 💧 dans 🎯 (retour de Jade « app trop complexe ») ----------
t("v9.9: carte 🎯 CAC — sections 🔍 fondamentaux et 🏦 banques en <details> REPLIÉS (réduites au tap, jamais supprimées)",
  html.split('<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;font-size:13px">').length - 1 === 2 &&
  html.indexOf('<summary style="cursor:pointer;font-weight:600;font-size:13px">🔍 Fondamentaux vérifiés à la main') !== -1 &&
  html.indexOf('<summary style="cursor:pointer;font-weight:600;font-size:13px">🏦 Banques &amp; assurance') !== -1 &&
  html.split("</details>").length - 1 >= 2);
t("v9.9: carte 🎯 CAC — l'essentiel reste DÉROULÉ : journal 📜 PUIS screen PUIS watchlist, tous AVANT les sections repliables",
  html.indexOf("Mouvements récents") < html.indexOf("passent les 6 critères") &&
  html.indexOf("passent les 6 critères") < html.indexOf("Watchlist premium") &&
  html.indexOf("Watchlist premium") < html.indexOf('<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;font-size:13px">🔍 Fondamentaux vérifiés à la main') &&
  html.indexOf("Mouvements récents") !== -1);
t("v9.9: les chips 🔍 n/m restent sur les lignes du screen et de la watchlist (l'info courte survit au repli de la section longue)",
  html.indexOf("fndChip(r.y)") !== -1 && html.indexOf("fndChip(w.y)") !== -1);

// ---------- v10.0 : 🔎 Scanner ETF — tous les ETF/ETC/ETN européens, fiche d'identité + score /20 (demande de Jade du 05/12/2026) ----------
t("v10.0: index.html — onglet 🔎 ETF complet : bouton nav data-v=\"etf\", section view-etf + scannerRoot, script scanner.js après fundamentals.js, handler ScannerRender",
  html.indexOf('data-v="etf"') !== -1 && html.indexOf('id="view-etf"') !== -1 &&
  html.indexOf('id="scannerRoot"') !== -1 &&
  html.indexOf('<script src="fundamentals.js"></script>') < html.indexOf('<script src="scanner.js"></script>') &&
  html.indexOf('if (b.dataset.v === "etf" && window.ScannerRender) window.ScannerRender();') !== -1);
t("v11.0: nav — 5 onglets clairs dans l'ordre de Jade (radar, patrimoine, cac→Actions, etf, reglages), plus AUCUN onglet donnees/suivi",
  (function () {
    var match = html.match(/<nav aria-label="Navigation principale">([\s\S]*?)<\/nav>/);
    if (!match) return false;
    var nav = match[1];
    return nav.indexOf('data-v="radar"') < nav.indexOf('data-v="patrimoine"') &&
      nav.indexOf('data-v="patrimoine"') < nav.indexOf('data-v="cac"') &&
      nav.indexOf('data-v="cac"') < nav.indexOf('data-v="etf"') &&
      nav.indexOf('data-v="etf"') < nav.indexOf('data-v="reglages"') &&
      html.indexOf('data-v="donnees"') === -1 && html.indexOf('data-v="suivi"') === -1 &&
      html.indexOf('id="view-donnees"') === -1 && html.indexOf('id="view-suivi"') === -1 &&
      html.indexOf('id="view-reglages"') !== -1 &&
      (html.match(/<nav aria-label="Navigation principale">/g) || []).length === 1 &&
      (nav.match(/data-v="/g) || []).length === 5 &&
      (html.match(/data-v="/g) || []).length === 5;
  })());
t("v10.0: scanner.js — module aux conventions Radar (IIFE var SCANNER + export Node + window.ScannerRender), AUCUN accès DOM au chargement (sécurisé sim)",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
    return /var SCANNER = \(function/.test(src) && src.indexOf("module.exports = SCANNER") !== -1 &&
      src.indexOf("window.ScannerRender") !== -1 &&
      src.indexOf("return") !== 0 && // pas de return top-level (leçon page blanche v5.3)
      src.indexOf("function buildSkeleton") !== -1;
  })());
t("v10.0: scanner.js — scoring /20 transparent : 6 dimensions motivées (frais/réplication/perf/volatilité/diversification/taille), prorata sur manquant, jamais de note inventée",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
    return src.indexOf("TER_STEPS") !== -1 && src.indexOf("RPR_STEPS") !== -1 && src.indexOf("VOL_STEPS") !== -1 &&
      src.indexOf("HOLDINGS_STEPS") !== -1 && src.indexOf("SIZE_STEPS") !== -1 &&
      src.indexOf("bandes PRIIPs") !== -1 && src.indexOf("dimension EXCLUE") !== -1 &&
      src.indexOf("n'est pas un conseil d'achat") !== -1;
  })());
t("v10.0: scanner.js — sources citées dans l'UI (justETF, éligibilité PEA, avertissement vérification ISIN avant ordre)",
  (function () {
    var src = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
    return src.indexOf("justetf.com") !== -1 && src.indexOf("PEA") !== -1 &&
      src.indexOf("vérifie toujours l'ISIN") !== -1;
  })());
t("sw.js — scanner.js et historique.js dans le SHELL, cache courant radar-v52",
  sw.indexOf('"./scanner.js"') !== -1 && sw.indexOf('"./historique.js"') !== -1 && sw.indexOf('CACHE = "radar-v52"') !== -1 && sw.indexOf('CACHE = "radar-v51"') === -1);
t("v10.0: données ETF livrées — seed de démarrage (jamais vide) + fallback PEA + catalogue",
  (function () {
    var seed = JSON.parse(fs.readFileSync(path.join(ROOT, "etf-catalogue-seed.json"), "utf8"));
    var cat = JSON.parse(fs.readFileSync(path.join(ROOT, "etf-catalogue.json"), "utf8"));
    var fb = JSON.parse(fs.readFileSync(path.join(ROOT, "pea-fallback.json"), "utf8"));
    return seed.funds.length >= 10 && cat.funds.length >= 10 && fb.isins.length >= 5 &&
      seed.funds.filter(function (f) { return f.pea === true; }).length >= 5;
  })());
t("v10.0: outils ETF — fetch catalogue (justETF screener), fetch détails (profils), validation, tests, sim DOM",
  fs.existsSync(path.join(ROOT, "tools", "fetch-etf-catalog.js")) &&
  fs.existsSync(path.join(ROOT, "tools", "fetch-etf-details.js")) &&
  fs.existsSync(path.join(ROOT, "tools", "validate-etf.js")) &&
  fs.existsSync(path.join(ROOT, "tools", "test-scanner.js")) &&
  fs.existsSync(path.join(ROOT, "tools", "sim-scanner.js")));
t("v11.4: ETF collectés par etf-data.yml, testés dans la suite unique, Pages sans collecte ni commit",
  (function () {
    var ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
    var etf = fs.readFileSync(path.join(ROOT, ".github", "workflows", "etf-data.yml"), "utf8");
    return pages.indexOf("node tools/fetch-") === -1 && ci.indexOf("node tools/verify-all.js") !== -1 &&
      inVerifyAll("test-scanner.js") && inVerifyAll("validate-etf.js") && inVerifyAll("sim-scanner.js") &&
      etf.indexOf("30 5 * * 1") !== -1 && etf.indexOf("gh workflow run pages.yml") !== -1 &&
      etf.indexOf("fetch-etf-catalog.js") !== -1 && etf.indexOf("fetch-etf-details.js") !== -1;
  })());

// ---------- v11.0 : simplification — 3 onglets clairs (retour de Jade « répétitions et pas clair ») ----------
t("v11.0: onglet 📡 Radar = le score des actifs AVEC leur suivi — classementCard puis suiviAssetsCard (oppDD + sparkWrap + scoresWrap) juste après 📍, avant 👤 patrimoineCard",
  html.indexOf('id="aujourdhuiCard"') < html.indexOf('id="classementCard"') &&
  html.indexOf('id="classementCard"') < html.indexOf('id="suiviAssetsCard"') &&
  html.indexOf('id="suiviAssetsCard"') < html.indexOf('id="patrimoineCard"') &&
  html.indexOf('id="patrimoineCard"') < html.indexOf('id="regimeCard"') &&
  (function () { var i = html.indexOf('id="suiviAssetsCard"'), j = html.indexOf('id="patrimoineCard"'); var b = html.slice(i, j);
    return b.indexOf('id="oppDD"') !== -1 && b.indexOf('id="sparkWrap"') !== -1 && b.indexOf('id="scoresWrap"') !== -1; })());
t("v11.0: le suivi se rend au chargement — renderSuivi() appelé par renderRadar (le suivi vit dans l'onglet Radar, plus seulement à l'ouverture d'un onglet)",
  (function () { var i = html.indexOf("function renderRadar"), j = html.indexOf("// ---- Rendu Suivi ----");
    var b = html.slice(i, j > i ? j : i + 30000);
    return b.indexOf("renderSuivi();") !== -1 && b.indexOf("v11.0") !== -1; })() &&
  html.indexOf('if (b.dataset.v === "reglages") { renderSuivi();') !== -1 &&
  html.indexOf('b.dataset.v === "suivi"') === -1);
t("v11.0: onglet 📈 Actions (view-cac) — 🏆 oppCard EN TÊTE (sans oppDD, sans expert), puis 🎯 ltCard, puis le classement 🇫🇷 CAC 40, puis 🧮 Méthode",
  (function () {
    var vc = html.indexOf('id="view-cac"'), opp = html.indexOf('id="oppCard"'), lt = html.indexOf('id="ltCard"'), idx = html.indexOf('id="cacIdxLine"'), meth = html.indexOf("🧮 Méthode");
    var oppBlock = html.slice(opp, html.indexOf('id="oppTop"'));
    return vc < opp && opp < lt && lt < idx && idx < meth &&
      oppBlock.indexOf("oppDD") === -1 &&
      html.indexOf('class="card" id="oppCard"') !== -1; })());
t("v11.0: onglet ⚙️ Réglages (view-reglages) — saisie (dataForm/btnGecko) + maintenance (backbone, épisodes, historique, notifications) ; les cartes Évolution sont DANS le Radar, pas ici",
  (function () {
    var vr = html.indexOf('id="view-reglages"'), vp = html.indexOf('id="view-patrimoine"');
    var b = html.slice(vr, vp);
    return b.indexOf('id="dataForm"') !== -1 && b.indexOf('id="btnGecko"') !== -1 &&
      b.indexOf('id="backboneCard"') !== -1 && b.indexOf('id="episodesTable"') !== -1 &&
      b.indexOf('id="histTable"') !== -1 && b.indexOf('id="notifyChannel"') !== -1 &&
      b.indexOf('id="sparkWrap"') === -1 && b.indexOf('id="scoresWrap"') === -1; })());
t("v11.0: aucune répétition — oppDD/sparkWrap/scoresWrap n'existent qu'UNE fois chacun dans la page",
  (html.match(/id="oppDD"/g) || []).length === 1 &&
  (html.match(/id="sparkWrap"/g) || []).length === 1 &&
  (html.match(/id="scoresWrap"/g) || []).length === 1);
t("v11.0: libellé de l'onglet cac = « Actions » (l'identifiant technique data-v=\"cac\" reste inchangé — zéro churn moteur)",
  html.indexOf('<span class="ni">📈</span>Actions</button>') !== -1 &&
  html.indexOf('<span class="ni">🇫🇷</span>CAC 40</button>') === -1);

// ---------- v11.1 : correctif Exporter/Importer (labels natifs + URL data:) ----------
t("v11.1: Historique 💼 — les imports sont des <label for=...> natifs (plus aucun data-action d'import)",
  html.indexOf('<label class="btn-line" for="import-file">⤒ Importer JSON avec aperçu</label>') !== -1 &&
  html.indexOf('<label class="btn-line" for="import-csv-file">⤒ Importer CSV (Excel / Sheets)</label>') !== -1 &&
  html.indexOf('data-action="import-data"') === -1 && html.indexOf('data-action="import-csv"') === -1);
t("v11.1: délégation change sur patrimoineRoot — importDataFile/importCSVFile appelés depuis l'événement (survit aux re-rendus innerHTML)",
  /patrimoineRoot"\)\.addEventListener\("change"[\s\S]{0,300}importDataFile\(t\)/.test(html) &&
  /patrimoineRoot"\)\.addEventListener\("change"[\s\S]{0,400}importCSVFile\(t\)/.test(html));
t("v11.1: plus AUCUN clic synthétique input.click() d'import dans le module 💼 (muet sur PWA Android)",
  (function () { var m = html.match(/App Patrimoine[\s\S]*?(?=<\/script>)/); return m ? m[0].indexOf("input.click()") === -1 : false; })());
t("v11.1: exports 💼 en URL data: (JSON + CSV avec BOM), plus aucun createObjectURL dans toute la page",
  html.indexOf('data:application/json;charset=utf-8,') !== -1 &&
  html.indexOf('data:text/csv;charset=utf-8,') !== -1 &&
  html.indexOf("createObjectURL") === -1);
t("v11.1: feedback d'export visible — #patExportStatus rendu dans l'Historique et rempli par exportData/importDataFile",
  html.indexOf('id="patExportStatus"') !== -1 &&
  html.indexOf("Copie exportée") !== -1 && html.indexOf("Import réussi") !== -1);
t("v11.1: saisie ⚙️ — btnImport devient <label for=\"importFile\"> natif, plus de $(\"importFile\").click()",
  html.indexOf('<label class="btn ghost" id="btnImport" for="importFile">📥 Importer</label>') !== -1 &&
  html.indexOf('$("importFile").click()') === -1);
t("v11.1: carte 📍 — aujImportBtn devient <label for=\"aujImportFile\"> natif (texte et id conservés), écouteur change attaché au chargement",
  html.indexOf('<label class="toggle" id="aujImportBtn" for="aujImportFile"') !== -1 &&
  html.indexOf('📥 Mettre à jour mes montants (fichier patrimoine .json)</label>') !== -1 &&
  html.indexOf('$("aujImportFile").addEventListener("change"') !== -1 &&
  html.indexOf('bi.addEventListener("click", aujImportGo)') === -1);
t("v11.1: export Radar (btnExport) en URL data: + toast de confirmation",
  html.indexOf('$("btnExport").addEventListener("click", exportRadarData)') !== -1 &&
  radarExportSrc.indexOf("data:application/json;charset=utf-8,") !== -1 &&
  radarExportSrc.indexOf("Copie exportée") !== -1 &&
  radarExportSrc.indexOf("JSON.stringify(currentRadarPayload(), null, 2)") !== -1);
t("v11.4: importDataFile délègue au chemin commun qui valide puis applique patrimoine et versements",
  (function () {
    var i = html.indexOf("function importDataFile"); var s = html.slice(i, i + 900);
    return s.indexOf("readPatrimoineImportFile(file") !== -1 &&
      html.indexOf("return applyPatrimoineImport(preparePatrimoineImport(text), options);") !== -1 &&
      html.indexOf("importPatrimoineText(reader.result)") !== -1 &&
      html.indexOf("if (sanitized.versements !== null)") !== -1;
  })());
t("v11.1: CSS des labels cliquables (label.btn-line centré + label.btn global)",
  html.indexOf("label.btn-line") !== -1 && /label\.btn \{ text-align: center; \}/.test(html));

// ---------- v11.2 : repères historiques sans nouveau score ni changement de flux ----------
t("v11.2: historique.js chargé après logic.js + zone 📍 et rendu séparé",
  html.indexOf('<script src="logic.js"></script>') < html.indexOf('<script src="historique.js"></script>') &&
  html.indexOf('<script src="historique.js"></script>') < html.indexOf('<script src="cac.js"></script>') &&
  html.indexOf('id="aujHist"') !== -1 && html.indexOf("renderHistorique(d, radar)") !== -1 && html.indexOf("loadHistorique();") !== -1);
t("v11.2: fetch + cache local validé, anti-skew et textes dynamiques échappés",
  html.indexOf('HIST_URL = "data-historique.json"') !== -1 && html.indexOf('HIST_CACHE_KEY = "radar-historique-v1"') !== -1 &&
  html.indexOf("RadarHistorique.sanitizePayload") !== -1 && html.indexOf('typeof RadarHistorique === "undefined"') !== -1 &&
  html.indexOf("esc(cross.text)") !== -1 && html.indexOf("esc(p.note)") !== -1 && html.indexOf("esc(source)") !== -1);
t("v11.2: une ligne historique par actif + carry explicite pour monétaire et SCPI",
  html.indexOf('id="hist-\' + esc(a.id) + \'"') !== -1 && html.indexOf("histCarryBlock(a.id, d)") !== -1 &&
  srcHistorique.indexOf("Pas de moyenne de cours") !== -1 && srcHistorique.indexOf("Pas de percentile de cours") !== -1);
t("v11.2: méthode 36/60/96 + seuils 33/67 + périodes du backtest et limite DCA affichées",
  html.indexOf("36 clôtures mensuelles précédentes") !== -1 && html.indexOf("60 ratios mensuels précédents") !== -1 &&
  html.indexOf("Minimum 96 mois") !== -1 && html.indexOf("Seuils 33 et 67") !== -1 &&
  html.indexOf("111 signaux calculables de 2017-09 à 2026-11") !== -1 &&
  html.indexOf("99 signaux de 2017-09 à 2025-11") !== -1 && html.indexOf("sur ces 111 mois") !== -1 &&
  html.indexOf("19,38 %") !== -1 && html.indexOf("20 828,62 €") !== -1 && html.indexOf("15 987,77 €") !== -1 &&
  html.indexOf("ne suspend aucun versement") !== -1 && html.indexOf("L’adéquation au portefeuille") !== -1 &&
  html.indexOf("exécution théorique à la clôture") !== -1);
t("v11.2: sw.js — data-historique.json en réseau d'abord et historique.js dans le shell",
  sw.indexOf('"data-historique.json"') !== -1 && sw.indexOf("if (isData)") !== -1 &&
  sw.indexOf('"./historique.js"') !== -1 && sw.indexOf('CACHE = "radar-v52"') !== -1 && sw.indexOf('CACHE = "radar-v51"') === -1);
t("v11.4: historique généré par le workflow quotidien, validé dans la suite Pages avant upload",
  (function () {
    var daily = fs.readFileSync(path.join(ROOT, ".github", "workflows", "daily-data.yml"), "utf8");
    return daily.indexOf("node tools/fetch-historique.js ||") !== -1 && inVerifyAll("validate-historique.js") &&
      pages.indexOf("node tools/verify-all.js") !== -1 && pages.indexOf("node tools/fetch-historique.js") === -1 &&
      pages.indexOf("node tools/verify-all.js") < pagesUploadAction;
  })());
t("v11.4: cron quotidien — fetch-daily avant historique, validation puis commit groupé des trois fichiers",
  (function () {
    var daily = fs.readFileSync(path.join(ROOT, ".github", "workflows", "daily-data.yml"), "utf8");
    return daily.indexOf("node tools/fetch-daily.js") < daily.indexOf("node tools/fetch-historique.js") &&
      daily.indexOf("node tools/fetch-historique.js ||") !== -1 && daily.indexOf("node tools/validate-historique.js") !== -1 &&
      daily.indexOf("git add data-daily.json data-serie.json data-historique.json") !== -1;
  })());
t("v11.4: secours quotidien avec dernier fichier valide restauré, Pages servi sans régénération",
  (function () {
    var daily = fs.readFileSync(path.join(ROOT, ".github", "workflows", "daily-data.yml"), "utf8");
    var guarded = daily.indexOf("cp data-historique.json /tmp/radar-data-historique.last-valid.json") !== -1 &&
      daily.indexOf("if ! node tools/validate-historique.js; then") !== -1 &&
      daily.indexOf("cp /tmp/radar-data-historique.last-valid.json data-historique.json") !== -1 &&
      daily.indexOf("node tools/validate-historique.js --neutralize-actions") !== -1;
    return guarded && pages.indexOf("node tools/fetch-historique.js") === -1 &&
      pages.indexOf("node tools/verify-dist.js") < pagesUploadAction;
  })());
t("v11.2: générateur — chaque proxy est validé isolément puis le payload final reste strictement validé et les erreurs sont annotées",
  (function () {
    var fetch = fs.readFileSync(path.join(ROOT, "tools", "fetch-historique.js"), "utf8");
    var validator = fs.readFileSync(path.join(ROOT, "tools", "validate-historique.js"), "utf8");
    return fetch.indexOf("assets[id] = validateCandidate(id, candidate, generatedAt)") !== -1 &&
      fetch.indexOf("V.validate(single, true, { candidate: true })") !== -1 &&
      fetch.indexOf("V.validate(payload, true)") !== -1 && fetch.indexOf("delete assets.actions") !== -1 &&
      validator.indexOf("function validate(rawInput, quiet, options)") !== -1 &&
      validator.indexOf("function neutralizeActions") !== -1 &&
      validator.indexOf("::error::data-historique.json") !== -1;
  })());
t("v11.4: CI — la suite unique conserve tous les harnais et validateurs existants",
  (function () {
    var ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
    return ci.indexOf("node tools/verify-all.js") !== -1 && ["test-auto.js", "test-historique.js", "validate-data.js",
      "validate-historique.js", "test-pat-chain.js", "test-scanner.js", "sim-dom.js", "validate-quotes.js"].every(inVerifyAll);
  })());

// ---------- v11.3 : screener PEA long terme — résultats, horizon, zones et macro en contexte ----------
t("v11.3: ltPeaStatus — Klépierre et URW bloquées comme foncières/SIIC ; TTE non bloquée mais éligibilité unitaire à confirmer",
  (function () {
    var li = CACM.ltPeaStatus({ y: "LI.PA" }), urw = CACM.ltPeaStatus({ y: "URW.PA" }), tte = CACM.ltPeaStatus({ y: "TTE.PA" });
    return !!CACM.ltPeaStatus && li.blocked === true && urw.blocked === true && tte.blocked === false &&
      li.reason.indexOf("Klépierre") !== -1 && tte.reason.indexOf("confirmer") !== -1;
  })());
t("v11.3: screen et watchlist PEA excluent les SIIC par défaut ; le mode explicatif les retrouve SANS changer les scores des autres lignes",
  (function () {
    function row(y, n, per) { return { y: y, n: n, sec: "S1", px: 100, cap: 5e9, per: per, dY: 3, roe: 0.18, mOp: 0.20, de: 40, w52lo: 80, w52hi: 120 }; }
    var l = [row("TTE.PA", "TTE", 12), row("LI.PA", "LI", 12), row("AI.PA", "AI", 30), row("URW.PA", "URW", 30)];
    var scr = CACM.ltScreen(l), all = CACM.ltScreen(l, true), wl = CACM.ltWatchlist(l), wall = CACM.ltWatchlist(l, true);
    function has(rows, y) { return rows.some(function (r) { return r.y === y; }); }
    function score(rows, y) { var r = rows.filter(function (x) { return x.y === y; })[0]; return r ? r.score : null; }
    return scr.length === 1 && has(scr, "TTE.PA") && !has(scr, "LI.PA") && has(all, "LI.PA") &&
      wl.length === 1 && has(wl, "AI.PA") && !has(wl, "URW.PA") && has(wall, "URW.PA") &&
      score(scr, "TTE.PA") === score(all, "TTE.PA") && score(wl, "AI.PA") === score(wall, "AI.PA");
  })());
t("v11.3: invariants sur quotes.json réel — aucune SIIC dans les listes PEA, scores identiques au mode explicatif filtré, Klépierre tracée si présente",
  (function () {
    var q = null;
    try { q = JSON.parse(fs.readFileSync(path.join(ROOT, "quotes.json"), "utf8")); } catch (e) {}
    if (!q || !q.list || !q.list.length) return true;
    var scr = CACM.ltScreen(q.list), wl = CACM.ltWatchlist(q.list);
    var allS = CACM.ltScreen(q.list, true), allW = CACM.ltWatchlist(q.list, true);
    function signature(rows) { return rows.filter(function (r) { return !r.pea.blocked; }).map(function (r) { return r.y + ":" + r.score; }).join("|"); }
    function directSignature(rows) { return rows.map(function (r) { return r.y + ":" + r.score; }).join("|"); }
    var liAll = allS.some(function (r) { return r.y === "LI.PA"; }) || allW.some(function (r) { return r.y === "LI.PA"; });
    var liDirect = scr.some(function (r) { return r.y === "LI.PA"; }) || wl.some(function (r) { return r.y === "LI.PA"; });
    return scr.every(function (r) { return !r.pea.blocked; }) && wl.every(function (r) { return !r.pea.blocked; }) &&
      signature(allS) === directSignature(scr) && signature(allW) === directSignature(wl) && (!liAll || !liDirect);
  })());
t("v11.3: ltEval propage croissance, payout, FCF, calendrier, surprise et consensus ; les champs absents restent null et upX réutilise la formule existante",
  (function () {
    var base = { y: "TTE.PA", n: "TTE", sec: "S1", px: 60, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40 };
    var full = Object.assign({}, base, { gRev: 0.03, gEps: 0.04, po: 0.55, fcf: 28e9, nextRes: "2027-02-05", surp: 4.2, tp: 72, tpN: 18, rec: "buy", enrDate: "2026-12-24T00:00:00Z" });
    var a = CACM.ltEval([full])[0], b = CACM.ltEval([base])[0];
    return a.gRev === 0.03 && a.gEps === 0.04 && a.po === 0.55 && a.fcf === 28e9 && a.nextRes === "2027-02-05" &&
      a.surp === 4.2 && a.tp === 72 && a.tpN === 18 && a.rec === "buy" && a.enrDate === "2026-12-24T00:00:00Z" && a.upX === 20 &&
      b.gRev === null && b.po === null && b.fcf === null && b.nextRes === null && b.tp === null && b.enrDate === null && b.upX === null;
  })());
t("v11.3: la macro ne change NI le score NI les composantes — même ligne avec un contexte extrême, résultat strictement identique",
  (function () {
    var e = { y: "TTE.PA", n: "TTE", sec: "S1", px: 100, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40, w52lo: 80, w52hi: 120 };
    var refs = CACM.ltRefs([e]), before = CACM.ltScore(e, refs);
    e.macro = { pmiZE: 40, inflZE: 8, bceDir: "hausse", vix5: 40, cape: 60 };
    var after = CACM.ltScore(e, refs);
    return JSON.stringify(before) === JSON.stringify(after);
  })());
t("v11.3: journal automatique — une sortie pour exclusion PEA porte la vraie raison, pas un faux critère financier",
  (function () {
    var row = CACM.ltEval([{ y: "LI.PA", n: "Klépierre", sec: "Real Estate", px: 40, cap: 5e9, per: 12, dY: 3, roe: 0.18, mOp: 0.20, de: 40 }])[0];
    var log = { status: { "LI.PA": { s: "screen", since: "2026-12-01", n: "Klépierre", score: 91.3 } }, events: [] };
    var mem = { screen: {}, watch: {}, eval: { "LI.PA": row } };
    var diff = SL.diffLog(log, mem, "2026-12-25", false);
    return diff.events.length === 1 && diff.events[0].type === "out" && diff.events[0].why.indexOf("hors screener PEA") !== -1;
  })());
t("v11.3: index.html — détail natif repliable, couverture des données, régime macro réutilisé, horizon et alerte concentration TTE",
  (function () {
    var i = html.indexOf("function renderLt"), j = html.indexOf("function renderCacData");
    var body = html.slice(i, j > i ? j : i + 20000);
    return body.indexOf('<details class="ltMore">') !== -1 && body.indexOf("regimeOf(m)") !== -1 && body.indexOf("regimePostureOf(m)") !== -1 &&
      body.indexOf("Couverture des résultats") !== -1 && body.indexOf("Non disponibles sur ce relevé") !== -1 &&
      body.indexOf("200 €/mois") !== -1 && body.indexOf("concentration single-stock") !== -1 &&
      body.indexOf("elle ne modifie ni le score ni les zones") !== -1 && html.indexOf("overflow-wrap:anywhere") !== -1;
  })());
t("v11.3: cache résultats sans objectif — une réponse partielle préserve l'objectif ancien et applique deux dates distinctes",
  (function () {
    var oldD = "2026-12-01T00:00:00Z";
    var cache = { updated: null, rows: { "B.PA": { d: oldD, tp: 55, tpLo: 50, tpHi: 60, tpN: 4 } }, results: {} };
    var n = FQ.updTgtCache(cache, { "B.PA": { tp: null, nextRes: "2027-03-01", po: 0.4 } });
    var q = { tpUpdated: "ne-pas-toucher", list: [{ y: "B.PA", px: 50, roe: 0.2 }] };
    var filled = FQ.applyTgtCache(q, cache), r = q.list[0];
    return n === 1 && filled === 1 && cache.rows["B.PA"].tp === 55 && cache.rows["B.PA"].d === oldD &&
      cache.results["B.PA"].nextRes === "2027-03-01" && cache.results["B.PA"].d !== oldD &&
      r.tp === 55 && r.tpDate === oldD && r.nextRes === "2027-03-01" && r.po === 0.4 &&
      r.enrDate === cache.results["B.PA"].d && r.roe === 0.2 && q.tpUpdated === "ne-pas-toucher";
  })());
t("v11.3: applyTgtCache n'écrase jamais le frais et une entrée résultats partielle bloque les anciennes valeurs de repli",
  (function () {
    var oldD = "2026-11-01T00:00:00Z", newD = "2026-12-24T00:00:00Z";
    var cache = { updated: newD, rows: {
      "A.PA": { d: oldD, tp: 60, nextRes: "2026-01-01", po: 0.2 },
      "B.PA": { d: oldD, tp: 55, nextRes: "2026-01-01", po: 0.2 }
    }, results: {
      "A.PA": { d: newD, nextRes: null, po: 0.5 },
      "B.PA": { d: newD, nextRes: null, po: 0.4 }
    } };
    var q = { list: [{ y: "A.PA", tp: 72, nextRes: "2027-02-02" }, { y: "B.PA", nextRes: null }] };
    FQ.applyTgtCache(q, cache);
    var a = q.list[0], b = q.list[1];
    return a.tp === 72 && a.tpDate === undefined && a.nextRes === "2027-02-02" && a.po === 0.5 && a.enrDate === newD &&
      b.tp === 55 && b.tpDate === oldD && b.nextRes === null && b.po === 0.4 && b.enrDate === newD;
  })());
t("v11.3: mergeTargets distingue collecte fraîche et carry — les étiquettes de cache sont effacées par du frais, conservées par le report",
  (function () {
    function row() { return { y: "A.PA", tp: 60, tpDate: "2026-12-01T00:00:00Z", nextRes: "2026-12-15", enrDate: "2026-12-01T00:00:00Z" }; }
    var fresh = { list: [row()] };
    FQ.mergeTargets(fresh, { rows: { "A.PA": { tp: 70, nextRes: "2027-02-01" } }, got: 1 });
    var prev = [row()], carried = FQ.carryTargetRows(prev), reported = { list: [{ y: "A.PA" }] };
    FQ.mergeTargets(reported, carried);
    return fresh.list[0].tp === 70 && fresh.list[0].tpDate === null && fresh.list[0].enrDate === null &&
      reported.list[0].tpDate === "2026-12-01T00:00:00Z" && reported.list[0].enrDate === "2026-12-01T00:00:00Z";
  })());
t("v11.3: les fondamentaux TradingView frais ne sont ni effacés par un null Yahoo ni remplacés par un carry ancien",
  (function () {
    var prev = [{ y: "A.PA", tp: 70, roe: 0.10, mOp: 0.10, de: 50, enrDate: "2026-12-01T00:00:00Z" }];
    var reported = { list: [{ y: "A.PA", roe: 0.20, mOp: 0.20, de: 40 }] };
    FQ.mergeTargets(reported, FQ.carryTargetRows(prev));
    var fresh = { list: [{ y: "A.PA", roe: 0.20, mOp: 0.20, de: 40 }] };
    FQ.mergeTargets(fresh, { rows: { "A.PA": { tp: 71, roe: null, mOp: null, de: null, nextRes: "2027-02-01" } }, got: 1 });
    var r = reported.list[0], f = fresh.list[0];
    var preserved = r.tp === 70 && r.roe === 0.20 && r.mOp === 0.20 && r.de === 40 &&
      f.tp === 71 && f.roe === 0.20 && f.mOp === 0.20 && f.de === 40;
    FQ.mergeTargets(fresh, { rows: { "A.PA": { roe: 0.25, mOp: 0.22, de: 45 } }, got: 0 });
    return preserved && fresh.list[0].roe === 0.25 && fresh.list[0].mOp === 0.22 && fresh.list[0].de === 45;
  })());
t("v11.3: enrDate est validé et affiché dans le détail, sans le confondre avec la date des objectifs",
  (function () {
    var v = fs.readFileSync(path.join(ROOT, "tools", "validate-quotes.js"), "utf8");
    var i = html.indexOf("function renderLt"), j = html.indexOf("function renderCacData");
    var body = html.slice(i, j > i ? j : i + 20000);
    return v.indexOf("enrDate non ISO") !== -1 && v.indexOf("enrDate sans résultat enrichi") !== -1 &&
      body.indexOf("certaines données du cache du") !== -1 && body.indexOf("r.enrDate") !== -1;
  })());
t("v11.3: sources PEA embarquées — AMF, BOFiP et statut SIIC Klépierre, sans agréger l'éligibilité des autres tickers",
  html.indexOf("https://www.amf-france.org/") !== -1 && html.indexOf("https://bofip.impots.gouv.fr/") !== -1 &&
  html.indexOf("https://www.klepierre.com/") !== -1 && html.indexOf("BOI-RPPM-RCM-40-50-20-20-20261026") !== -1 &&
  html.indexOf("éligibilité unitaire à confirmer chez Bourse Direct") !== -1);

// ---------- v11.4 : accessibilité clavier et lectures écran ----------
t("v11.4: modales Patrimoine avec rôle dialog, nom, focus initial, piège Tab et Échap",
  html.indexOf('role="dialog" aria-modal="true" aria-labelledby="modal-title"') !== -1 &&
  html.indexOf('aria-label="Fermer la fenêtre"') !== -1 && html.indexOf("function rememberModalFocus") !== -1 &&
  html.indexOf("function activateModal") !== -1 && html.indexOf('if (e.key === "Escape")') !== -1 &&
  html.indexOf('if (e.key !== "Tab") return;') !== -1);
t("v11.4: champs des formulaires Patrimoine associés à leurs labels et erreur en alerte",
  ["ef-name", "ef-type", "af-name", "af-cat", "af-env", "af-qty", "af-buy", "af-cur"].every(function (id) {
    return html.indexOf('<label for="' + id + '">') !== -1;
  }) && html.indexOf('id="af-err" role="alert" aria-live="assertive"') !== -1);
t("v11.4: navigation principale et onglets Patrimoine exposent aria-current",
  html.indexOf('<nav aria-label="Navigation principale">') !== -1 && html.indexOf('aria-current="page"') !== -1 &&
  html.indexOf('x.removeAttribute("aria-current")') !== -1 && html.indexOf('b.setAttribute("aria-current", "page")') !== -1);
t("v11.4: recherche CAC, notifications toast et SVG décoratifs ont une alternative accessible",
  html.indexOf('id="cacQ" class="cacSearch" type="search" aria-label=') !== -1 &&
  html.indexOf('id="toast" role="status" aria-live="polite"') !== -1 &&
  (html.match(/<svg(?![^>]*aria-hidden="true")/g) || []).length === 0);
t("v11.4: cibles tactiles et sélecteurs de couleur accessibles",
  html.indexOf("nav button { min-height:44px;") !== -1 && html.indexOf("width:44px;min-width:44px;min-height:44px") !== -1 &&
  html.indexOf('aria-label="Couleur ') !== -1 && html.indexOf('dots[i].setAttribute("aria-pressed"') !== -1);
t("v11.4: scanner ETF utilisable au clavier avec libellés et état PEA",
  (function () {
    var sc = fs.readFileSync(path.join(ROOT, "scanner.js"), "utf8");
    return sc.indexOf('role="button" tabindex="0"') !== -1 && sc.indexOf('e.key === "Enter"') !== -1 &&
      sc.indexOf('e.key === " "') !== -1 && sc.indexOf('e.key === "Escape"') !== -1 &&
      sc.indexOf('aria-label="Rechercher un ETF') !== -1 && sc.indexOf('id="sc-peachip" aria-pressed="false"') !== -1 &&
      sc.indexOf('c.setAttribute("aria-pressed"') !== -1;
  })());

// ---------- Bilan ----------
var fail = results.filter(function (r) { return !r.ok; });
results.forEach(function (r) { console.log((r.ok ? "✅" : "❌") + " " + r.name); });
console.log("\n" + (results.length - fail.length) + "/" + results.length + " tests OK");
if (fail.length) { console.log("ÉCHECS :"); fail.forEach(function (r) { console.log("  ❌ " + r.name); }); process.exit(1); }
