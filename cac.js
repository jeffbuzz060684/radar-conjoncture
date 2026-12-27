// Radar Conjoncture — v7.8 : moteur du classement 🇫🇷 CAC 40 (onglet fusion Sentinelle perso).
// v7.8 (revue du 10/11/2026) : correctifs techniques UNIQUEMENT (isNum strict, vBase, pos52Of
// lo>0, upX tp>0, âge macro en jours calendaires, pipeline anti-null, départage des ex æquo)
// — méthode et pondérations INCHANGÉES.
// Porté À L'IDENTIQUE de Sentinelle perso logic.js v4.1.0 (revu champ par champ) : les briques
// de scoring déjà validées par les revues de Jade (v4.0.5-v4.0.12) ne se réécrivent pas.
// Le classement d'achat compose : qualité 40 % (ROE/marge/croissance/dette, par secteur) +
// valorisation 25 % (PER/rendement/P/B vs pairs) + consensus 35 % (percentile du potentiel
// vs objectif moyen — entré dans le score à la demande expresse de Jade pour CE classement).
// Les percentiles sont calculés sur TOUT le SBF coté (base stable, plus de pairs = rang plus
// stable), le filtre cac40 vient APRÈS : le périmètre suit la composition automatiquement.
// Composantes manquantes → poids RENORMALISÉS (base affichée) ; ≥ 2/3 EXIGÉES, sinon pas
// d'avis. La macro vit dans le bandeau 🌍 (macroState : contexte, jamais notée).
// Heuristique de tri jamais validée sur historique : pas un conseil.
"use strict";
var CAC = (function () {

  // v7.8 (revue du 10/11/2026) : validation numérique STRICTE du moteur. L'ancien
  // `isFinite(v)` global convertit avant de tester — isFinite("") et isFinite(true)
  // valent true, et des valeurs en texte se comparaient alphabétiquement ("10" < "9").
  // Le moteur exige désormais de VRAIS nombres : typeof v === "number" && isFinite(v).
  function isNum(v) { return typeof v === "number" && isFinite(v); }

  // Couverture des cotations : ok=true signifie seulement que la collecte a dépassé son seuil
  // technique. Il ne prouve ni l'union exacte avec le SBF 120 ni la fraîcheur de chaque ligne.
  // La composition de référence peut être fournie par sbf120.json ou par quotes.universe.
  function quoteCoverage(q, sbf) {
    q = q && typeof q === "object" ? q : {};
    var ref = sbf && Array.isArray(sbf.list) ? sbf.list.map(function (r) { return r && r.y; })
      : (Array.isArray(q.universe) ? q.universe : null);
    var compositionVerified = !!(sbf && Array.isArray(sbf.list));
    var expected = [], expectedSeen = {}, referenceDuplicates = [];
    (ref || []).forEach(function (y) {
      if (typeof y !== "string" || !y) return;
      if (expectedSeen[y]) { referenceDuplicates.push(y); return; }
      expectedSeen[y] = true; expected.push(y);
    });
    var list = Array.isArray(q.list) ? q.list : [];
    var declaredMissing = Array.isArray(q.missing) ? q.missing : [];
    var listedSeen = {}, missingSeen = {}, duplicates = [], missingDuplicates = [];
    var listed = [], quoted = 0, timestamped = 0;
    list.forEach(function (r) {
      var y = r && r.y;
      if (typeof y !== "string" || !y) return;
      if (listedSeen[y]) { duplicates.push(y); return; }
      listedSeen[y] = true; listed.push(y);
      if (isNum(r.px) && r.px > 0) quoted++;
      if (isNum(r.t) && r.t > 0) timestamped++;
    });
    declaredMissing.forEach(function (y) {
      if (typeof y !== "string" || !y) return;
      if (missingSeen[y]) { missingDuplicates.push(y); return; }
      missingSeen[y] = true;
    });
    var overlap = listed.filter(function (y) { return !!missingSeen[y]; });
    var unexpected = listed.filter(function (y) { return ref && !expectedSeen[y]; });
    var unexpectedMissing = Object.keys(missingSeen).filter(function (y) { return ref && !expectedSeen[y]; });
    var unaccounted = expected.filter(function (y) { return !listedSeen[y] && !missingSeen[y]; });
    var actualMissing = expected.filter(function (y) { return !listedSeen[y]; });
    var unionExact = !!ref && referenceDuplicates.length === 0 && duplicates.length === 0 &&
      missingDuplicates.length === 0 && overlap.length === 0 && unexpected.length === 0 &&
      unexpectedMissing.length === 0 && unaccounted.length === 0 &&
      listed.length + Object.keys(missingSeen).length === expected.length;
    var source = String(q.source || "");
    var idxName = q.idx && q.idx.name ? String(q.idx.name) : "";
    var mode = /TradingView/i.test(source) || /repli/i.test(idxName) ? "secours"
      : (/Yahoo/i.test(source) ? "principal" : "inconnu");
    var coverageStatus = ref && unionExact && expected.length > 0 && quoted === expected.length ? "complet" : "partiel";
    var status = mode === "secours" ? "secours" : coverageStatus;
    var timestampMissing = Math.max(0, listed.length - timestamped);
    return {
      status: status, coverageStatus: coverageStatus, mode: mode,
      expected: ref ? expected.length : null, listed: listed.length, quoted: quoted,
      missing: actualMissing.length, declaredMissing: Object.keys(missingSeen).length,
      coveragePct: ref && expected.length ? Math.round(quoted / expected.length * 1000) / 10 : null,
      compositionVerified: compositionVerified, referenceProvided: !!ref, unionExact: unionExact,
      referenceDuplicates: referenceDuplicates, duplicates: duplicates, missingDuplicates: missingDuplicates,
      overlap: overlap, unexpected: unexpected, unexpectedMissing: unexpectedMissing,
      unaccounted: unaccounted, actualMissingTickers: actualMissing,
      timestamped: timestamped, timestampMissing: timestampMissing,
      okConflict: q.ok === true && coverageStatus !== "complet"
    };
  }

  // percentile d'une métrique (rankPct de Sentinelle) : exclut les non positifs sauf dY,
  // ex æquo → RANG MOYEN, une seule valeur = pas de comparaison → percentile ABSENT.
  function rankPct(list, field, lowerIsBetter) {
    var idx = {}, n = 0;   // v7.8 : « vals » était un reste mort jamais lu (revue du 10/11)
    for (var i = 0; i < list.length; i++) {
      var v = list[i][field];
      if (v == null || !isNum(v)) continue;
      if (field !== "dY" && v <= 0) continue;
      idx[i] = v; n++;
    }
    var pcts = {};
    for (var a in idx) {
      if (!Object.prototype.hasOwnProperty.call(idx, a)) continue;
      if (n < 2) continue;
      var less = 0, tied = 0;
      for (var b in idx) {
        if (!Object.prototype.hasOwnProperty.call(idx, b) || b === a) continue;
        if (lowerIsBetter ? (idx[b] > idx[a]) : (idx[b] < idx[a])) less++;
        else if (idx[b] === idx[a]) tied++;
      }
      pcts[a] = Math.round(((less + tied / 2) / (n - 1)) * 100);
    }
    return pcts;
  }

  // percentile générique (rankPctAny de Sentinelle) : TOUTE valeur finie participe —
  // une croissance à -3 % est un fait, pas une absence. Ex æquo → rang moyen.
  function rankPctAny(list, field, lowerIsBetter) {
    var vals = {}, n = 0;
    for (var i = 0; i < list.length; i++) {
      var v = list[i][field];
      if (v == null || !isNum(v)) continue;
      vals[i] = v; n++;
    }
    var pcts = {};
    for (var a in vals) {
      if (!Object.prototype.hasOwnProperty.call(vals, a)) continue;
      var beaten = 0, tied = 0;
      for (var b in vals) {
        if (!Object.prototype.hasOwnProperty.call(vals, b) || b === a) continue;
        if (lowerIsBetter ? (vals[b] > vals[a]) : (vals[b] < vals[a])) beaten++;
        else if (vals[b] === vals[a]) tied++;
      }
      pcts[a] = n > 1 ? Math.round(((beaten + tied / 2) / (n - 1)) * 100) : undefined;
    }
    return pcts;
  }

  // garde-fous financiers avant percentile qualité (qMetricOf de Sentinelle) : capitaux
  // propres négatifs (P/B ≤ 0) → ROE et D/E non mesurables ; marges/croissances négatives
  // restent des faits et participent (au bas du classement).
  function qMetricOf(e) {
    var bad = (e.pb != null && isNum(e.pb) && e.pb <= 0);
    return {
      roe: (!bad && e.roe != null && isNum(e.roe)) ? e.roe : null,
      mOp: (e.mOp != null && isNum(e.mOp)) ? e.mOp : null,
      gRev: (e.gRev != null && isNum(e.gRev)) ? e.gRev : null,
      de: (!bad && e.de != null && isNum(e.de) && e.de >= 0) ? e.de : null
    };
  }

  // position dans la fourchette 52 s. : 0 = au plus bas, 100 = au plus haut (bornée),
  // écarts SIGNÉS au plus bas/plus haut, cours hors bornes signalé (jamais confondu).
  function pos52Of(e) {
    var lo = e.w52lo, hi = e.w52hi, px = e.px;
    if (lo == null || hi == null || !(hi > lo) || !(lo > 0) || !(px > 0)) return { pos: null, gapLo: null, dd: null, out: 0 };   // v7.8 : lo > 0 — un plus bas à 0 donnait gapLo = Infinity
    var pos = Math.max(0, Math.min(100, ((px - lo) / (hi - lo)) * 100));
    var out = px < lo ? -1 : (px > hi ? 1 : 0);
    return { pos: Math.round(pos), gapLo: Math.round((px / lo - 1) * 1000) / 10, dd: Math.round((px / hi - 1) * 1000) / 10, out: out };
  }

  // score 📐 valorisation (valScores de Sentinelle) : pPer/pDY/pPb/score/vBase/vMode sur une
  // copie de chaque ligne ; percentiles PAR SECTEUR quand ≥ 8 pairs et ≥ 5 observations
  // valides de la métrique dans le pool, sinon vs indice ; score null sans PER exploitable.
  function valScores(list) {
    var W = { per: 0.5, dY: 0.3, pb: 0.2 };
    var MIN_SEC = 8, MIN_MET = 5;
    var bySec = {};
    for (var i = 0; i < list.length; i++) {
      var sec = (typeof list[i].sec === "string" && list[i].sec) ? list[i].sec : null;
      if (sec) (bySec[sec] = bySec[sec] || []).push(i);
    }
    var METS = [["per", "pPer", true], ["dY", "pDY", false], ["pb", "pPb", true]];
    var res = [];
    for (var r0 = 0; r0 < list.length; r0++) res[r0] = { pPer: null, pDY: null, pPb: null, mPer: "index", mDY: "index", mPb: "index" };
    var full = { pPer: rankPct(list, "per", true), pDY: rankPct(list, "dY", false), pPb: rankPct(list, "pb", true) };
    for (var i1 = 0; i1 < list.length; i1++) {
      res[i1].pPer = full.pPer[i1] != null ? full.pPer[i1] : null;
      res[i1].pDY = full.pDY[i1] != null ? full.pDY[i1] : null;
      res[i1].pPb = full.pPb[i1] != null ? full.pPb[i1] : null;
    }
    function validCount(sub, field) {
      var n = 0;
      for (var k = 0; k < sub.length; k++) {
        var v = sub[k][field];
        if (v == null || !isNum(v)) continue;
        if (field !== "dY" && v <= 0) continue;
        n++;
      }
      return n;
    }
    for (var s2 in bySec) {
      if (!Object.prototype.hasOwnProperty.call(bySec, s2)) continue;
      if (bySec[s2].length < MIN_SEC) continue;
      var sub = bySec[s2].map(function (j) { return list[j]; });
      METS.forEach(function (m) {
        if (validCount(sub, m[0]) < MIN_MET) return;
        var p = rankPct(sub, m[0], m[2]);
        bySec[s2].forEach(function (j, k) {
          if (p[k] != null) { res[j][m[1]] = p[k]; res[j]["m" + m[1].slice(1)] = "sector"; }
        });
      });
    }
    return list.map(function (e, i) {
      var s = 0, w = 0;
      var p = res[i];
      if (p.pPer != null) { s += W.per * p.pPer; w += W.per; }
      if (p.pDY != null) { s += W.dY * p.pDY; w += W.dY; }
      if (p.pPb != null) { s += W.pb * p.pPb; w += W.pb; }
      var o = {};
      for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k];
      o.pPer = p.pPer != null ? p.pPer : null;
      o.pDY = p.pDY != null ? p.pDY : null;
      o.pPb = p.pPb != null ? p.pPb : null;
      o.score = (p.pPer != null && w > 0) ? Math.round(s / w) : null;
      o.vBase = (p.pPer != null ? 1 : 0) + (p.pDY != null ? 1 : 0) + (p.pPb != null ? 1 : 0);   // v7.8 (revue du 10/11) : vBase compte les métriques DISPONIBLES même sans PER — le score reste null sans PER (une perte n'est pas « pas chère »), seule la couverture affichée est corrigée
      var modes = [];
      if (p.pPer != null) modes.push(p.mPer);
      if (p.pDY != null) modes.push(p.mDY);
      if (p.pPb != null) modes.push(p.mPb);
      o.vMode = modes.length === 0 ? "index"
        : (modes.every(function (m) { return m === "sector"; }) ? "sector"
        : (modes.every(function (m) { return m === "index"; }) ? "index" : "mix"));
      return o;
    });
  }

  // score 🧪 qualité + étiquettes (oppScores de Sentinelle) : ROE 35 % + marge op. 25 % +
  // croissance CA 20 % + dette/CP 20 %, PAR SECTEUR (≥ 8 pairs, ≥ 5 observations valides,
  // repli vs indice) ; ≥ 3/4 métriques EXIGÉES ; earnWarn (PER projeté au-dessus du passé) ;
  // pos52/gapLo/dd52/out52 = INFO, hors score ; oScore = composite 💎 57/43.
  function oppScores(list) {
    var W = { roe: 0.35, mOp: 0.25, gRev: 0.2, de: 0.2 };
    var MIN_SEC = 8;
    var MIN_MET = 5;
    var clean = list.map(qMetricOf);
    var bySec = {};
    for (var i = 0; i < list.length; i++) {
      var sec = (typeof list[i].sec === "string" && list[i].sec) ? list[i].sec : null;
      if (!sec) continue;
      (bySec[sec] = bySec[sec] || []).push(i);
    }
    var groups = [];
    for (var s in bySec) {
      if (!Object.prototype.hasOwnProperty.call(bySec, s) || bySec[s].length < MIN_SEC) continue;
      groups.push(bySec[s]);
    }
    function secPct(field, lowerIsBetter, modeOut) {
      var out = {};
      var full = rankPctAny(clean, field, lowerIsBetter);
      for (var j = 0; j < list.length; j++) { out[j] = full[j] != null ? full[j] : null; if (modeOut) modeOut[j] = "index"; }
      groups.forEach(function (g) {
        var sub = g.map(function (j) { return clean[j]; });
        var n = 0;
        for (var k = 0; k < sub.length; k++) if (sub[k][field] != null) n++;
        if (n < MIN_MET) return;
        var p = rankPctAny(sub, field, lowerIsBetter);
        g.forEach(function (j, k) {
          out[j] = p[k] != null ? p[k] : null;
          if (modeOut && p[k] != null) modeOut[j] = "sector";
        });
      });
      return out;
    }
    var mRoe = {}, mOp = {}, mRev = {}, mDe = {};
    var pRoe = secPct("roe", false, mRoe), pOp = secPct("mOp", false, mOp),
        pRev = secPct("gRev", false, mRev), pDe = secPct("de", true, mDe);
    return list.map(function (e, i) {
      var o = {};
      for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k];
      var s = 0, w = 0;
      if (pRoe[i] != null) { s += W.roe * pRoe[i]; w += W.roe; }
      if (pOp[i] != null) { s += W.mOp * pOp[i]; w += W.mOp; }
      if (pRev[i] != null) { s += W.gRev * pRev[i]; w += W.gRev; }
      if (pDe[i] != null) { s += W.de * pDe[i]; w += W.de; }
      var used = (pRoe[i] != null ? 1 : 0) + (pOp[i] != null ? 1 : 0) + (pRev[i] != null ? 1 : 0) + (pDe[i] != null ? 1 : 0);
      o.pRoe = pRoe[i] != null ? pRoe[i] : null;
      o.pOp = pOp[i] != null ? pOp[i] : null;
      o.pRev = pRev[i] != null ? pRev[i] : null;
      o.pDe = pDe[i] != null ? pDe[i] : null;
      o.qBase = used;
      var qModes = [];
      if (pRoe[i] != null) qModes.push(mRoe[i]);
      if (pOp[i] != null) qModes.push(mOp[i]);
      if (pRev[i] != null) qModes.push(mRev[i]);
      if (pDe[i] != null) qModes.push(mDe[i]);
      o.qMode = qModes.length === 0 ? "index"
        : (qModes.every(function (m) { return m === "sector"; }) ? "sector"
        : (qModes.every(function (m) { return m === "index"; }) ? "index" : "mix"));
      o.qScore = (used >= 3 && w > 0) ? Math.round(s / w) : null;
      o.earnWarn = (e.fper != null && e.per != null && e.fper > e.per) ? true : undefined;
      var p52 = pos52Of(e);
      o.pos52 = p52.pos; o.gapLo = p52.gapLo; o.dd52 = p52.dd;
      o.out52 = p52.out || 0;
      o.oScore = (o.qScore != null && e.score != null) ? Math.round(0.57 * o.qScore + 0.43 * e.score) : null;
      return o;
    });
  }

  // potentiel vs objectif de consensus (upX de Sentinelle) : écart SIGNÉ au cours, en %
  // (arrondi au dixième) ; pas d'objectif ou pas de cours → null, on n'invente rien.
  function upXOf(e) {
    // v7.8 (revue du 10/11) : objectif strictement positif — une cible à 0 donnait un
    // potentiel absurde de -100 %, une cible négative entrait aussi dans le rang.
    return (e != null && e.tp != null && e.tp > 0 && e.px > 0 && isNum(e.tp) && isNum(e.px)) ? Math.round((e.tp / e.px - 1) * 1000) / 10 : null;
  }

  // percentile du potentiel consensus (upX) sur la base fournie — higherIsBetter, ex æquo rang moyen
  function consPct(list) {
    return rankPctAny(list, "upX", false);
  }

  // score 🎯 d'achat CAC 40 (cacScores de Sentinelle) : pUp (percentile consensus), aScore
  // (qualité 40 % + valorisation 25 % + consensus 35 %, RENORMALISÉ sur les composantes
  // disponibles), aBase (nb de composantes utilisées, affiché), verdict 🥇≥70 / 🥈55-69 /
  // 🥉40-54 / ⏸<40. ≥ 2/3 composantes EXIGÉES : une seule = pas d'avis.
  function cacScores(list) {
    var W = { q: 0.40, v: 0.25, c: 0.35 };
    var pUp = consPct(list);
    return list.map(function (e, i) {
      var o = {};
      for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k];
      o.pUp = pUp[i] != null ? pUp[i] : null;
      var s = 0, w = 0, base = 0;
      if (o.qScore != null) { s += W.q * o.qScore; w += W.q; base++; }
      if (o.score != null) { s += W.v * o.score; w += W.v; base++; }
      if (o.pUp != null) { s += W.c * o.pUp; w += W.c; base++; }
      o.aBase = base;
      o.aScore = (base >= 2 && w > 0) ? Math.round(s / w) : null;
      o.verdict = o.aScore == null ? null
        : (o.aScore >= 70 ? "strong" : (o.aScore >= 55 ? "good" : (o.aScore >= 40 ? "mid" : "wait")));
      return o;
    });
  }

  // le groupe « cac40 » de la composition : LA source de vérité du périmètre — reconstruit
  // chaque mois par le pipeline sbf120.yml (Wikipédia FR), l'onglet suit l'indice MÊME quand
  // il change de composition.
  function cacFilter(list) {
    return (list || []).filter(function (e) { return e && e.g === "cac40"; });
  }

  // tri du classement d'achat : aScore décroissant, les scores null (composantes
  // insuffisantes) restent en fin de liste — jamais cachés.
  function cacSort(list) {
    return list.slice().sort(function (a, b) {
      var va = a.aScore, vb = b.aScore;
      var na = va == null || !isNum(va), nb = vb == null || !isNum(vb);
      if (na && nb) return cacTie(a, b);
      if (na) return 1;
      if (nb) return -1;
      if (vb - va !== 0) return vb - va;
      return cacTie(a, b);
    });
  }

  // v7.8 (revue du 10/11) : les scores sont des ENTIERS → ex æquo fréquents ; l'ancien tri
  // laissait l'ORDRE D'ENTRÉE décider. Départage déterministe : base la plus complète d'abord
  // (aBase décroissant), puis qualité (qScore décroissant, nulls en fin), puis nom (comparaison
  // directe sur points de code — reproductible partout, sans dépendre de l'ICU de l'hôte).
  function cacTie(a, b) {
    var ba = a.aBase || 0, bb = b.aBase || 0;
    if (ba !== bb) return bb - ba;
    var qa = a.qScore, qb = b.qScore;
    var nqa = qa == null || !isNum(qa), nqb = qb == null || !isNum(qb);
    if (nqa && nqb) return cacNameCmp(a, b);
    if (nqa) return 1;
    if (nqb) return -1;
    if (qb - qa !== 0) return qb - qa;
    return cacNameCmp(a, b);
  }
  function cacNameCmp(a, b) {
    var x = String(a.n || ""), y = String(b.n || "");
    return x < y ? -1 : (x > y ? 1 : 0);
  }

  // macro du Radar Conjoncture (relevés publics data.json hebdo + data-daily.json) → état
  // affichable : champs validés, spread OAT-Bund en pb, direction BCE en liste blanche,
  // âge en jours, péremption > 10 j. CONTEXTE affiché (bandeau 🌍), jamais noté.
  function macroState(m, nowMs) {
    if (!m || typeof m !== "object") return null;
    var out = { dateData: m.dateData || null, dateMacro: m.dateMacro || null, src: m.source || null };
    ["vix", "vix5", "bund10", "oat10", "bceDepot", "inflZE", "pmiZE", "cape"].forEach(function (k) {
      out[k] = (m[k] != null && isNum(m[k])) ? m[k] : null;
    });
    out.bceDir = ["hausse", "baisse", "stable"].indexOf(m.bceDir) >= 0 ? m.bceDir : null;
    out.spread = (out.oat10 != null && out.bund10 != null) ? Math.round((out.oat10 - out.bund10) * 100) : null;
    var age = null;
    if (out.dateData && /^\d{4}-\d{2}-\d{2}$/.test(out.dateData)) {
      // v7.8 (revue du 10/11) : âge en JOURS CALENDAIRES. L'ancrage à midi UTC affichait
      // -1 j pour un relevé du jour lu avant midi, et `nowMs || Date.now()` écrasait un
      // nowMs légitimement égal à 0 (0 est une valeur, pas un « absent »).
      var t = Date.parse(out.dateData + "T00:00:00Z");
      if (isNum(t)) {
        var now2 = (nowMs != null) ? nowMs : Date.now();
        var nd = new Date(now2);
        var today = Date.UTC(nd.getUTCFullYear(), nd.getUTCMonth(), nd.getUTCDate());
        age = Math.round((today - t) / 86400000);
      }
    }
    out.ageDays = age;
    out.stale = age != null && age > 10;
    return out;
  }

  // pipeline complet du classement : quotes.list → upX (objectif consensus) → valorisation
  // → qualité → score 🎯. Les percentiles sont calculés sur TOUT le SBF coté (base stable —
  // plus de pairs, rang plus stable qu'un percentile sur 40 valeurs seules), le filtre
  // cac40 vient APRÈS : le périmètre suit la composition automatiquement.
  function pipeline(list) {
    // v7.8 (revue du 10/11) : un élément null de la source ne fait plus CRASHER le
    // pipeline (upXOf(null) levait) — il est écarté, comme le fait déjà cacFilter.
    var base = (list || []).filter(function (e) { return e != null && typeof e === "object"; }).map(function (e) {
      var o = {};
      for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k)) o[k] = e[k];
      o.upX = upXOf(e);
      return o;
    });
    return cacScores(oppScores(valScores(base)));
  }

  // ============ v9.3 : screen long terme — « qualité à prix raisonnable » (demande du 29/11/2026) ============
  // Critères validés en conversation, chiffre par chiffre. 6 critères TESTABLES sur les champs
  // du relevé : cap ≥ 1 Md € · ROE ≥ 12 % (PROXY du ROIC ≥ 10 % — le ROIC n'est pas dans le
  // relevé) · marge op. ≥ médiane de référence · dette/CP ≤ 100 % (les banques/assurances sont
  // écartées PAR CONSTRUCTION : le levier est leur métier — il leur faut la grille ROTE/CET1
  // dédiée, pas celle-là) · PER entre 8 et 25 (double encadrement : < 8 = cyclique en pic de
  // résultat, > 25 = croissance surpayée) · rendement entre 1 et 6 % (0 = pas un dividende,
  // > 6 % = zone yield trap).
  // Médiane de référence (ltRefs) : médiane DU SECTEUR si ≥ 3 valeurs le composent (une
  // médiane à 2 valeurs = moyenne de deux chiffres, statistiquement vide — leçon
  // TotalEnergies du 29/11 : Energy Minerals n'a que 2 membres), sinon médiane GLOBALE du
  // SBF coté. NOTE : le pipeline de scoring 🎯 utilise MIN_SEC = 8 pour des PERCENTILES
  // (l'instabilité d'un rang sur petit pool) ; ici un SEUIL se compare à une référence :
  // 3 suffisent pour une médiane, 2 ne suffisent pas.
  // ROIC réel, croissance CA 3 ans, payout et FCF ne sont PAS mesurables dans quotes.json →
  // la carte renvoie les finalistes vers la vérification manuelle (rapports annuels).
  // Score d'opportunité /100 (heuristique de tri JAMAIS validée sur historique — pas un
  // conseil) : qualité 40 (ROE 20 + marge vs référence 20) + prix 35 (earnings yield 20 +
  // P/B 15) + momentum 25 (position dans la fourchette 52 s. — George & Hwang : le signal
  // se lit au PLUS HAUT ; le point bas reste une INFO, jamais un bonus).
  function ltMedOf(arr) {
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  }

  function ltRefs(list) {
    var bySec = {}, glob = [];
    for (var i = 0; i < (list || []).length; i++) {
      var e = list[i];
      if (!e || typeof e !== "object") continue;
      var q = qMetricOf(e);
      if (q.mOp == null) continue;
      var sec = (e.sec != null) ? String(e.sec) : "";
      if (!Object.prototype.hasOwnProperty.call(bySec, sec)) bySec[sec] = [];
      bySec[sec].push(q.mOp);
      glob.push(q.mOp);
    }
    var refs = { sec: {}, mode: {}, global: glob.length ? ltMedOf(glob) : null };
    for (var s in bySec) {
      if (!Object.prototype.hasOwnProperty.call(bySec, s)) continue;
      refs.sec[s] = ltMedOf(bySec[s]);
      refs.mode[s] = bySec[s].length >= 3 ? "sector" : "index";
    }
    return refs;
  }

  function ltRefFor(e, refs) {
    var sec = (e && e.sec != null) ? String(e.sec) : "";
    if (refs.mode[sec] === "sector") return refs.sec[sec];
    return refs.global;
  }

  // score d'opportunité 0-100 ; null si pas chiffrable honnêtement (PER ou ROE manquant)
  function ltScore(e, refs) {
    if (!e || typeof e !== "object") return null;
    var q = qMetricOf(e);
    if (!isNum(e.per) || e.per <= 0 || q.roe == null || q.mOp == null) return null;
    var ref = ltRefFor(e, refs);
    if (ref == null || ref <= 0) return null;
    var p = pos52Of(e);
    var qPts = Math.min(q.roe / 0.25, 1) * 20 + Math.min(q.mOp / (ref * 2), 1) * 20;
    var eyPts = Math.min((1 / e.per) / 0.10, 1) * 20;
    var pbPts = (isNum(e.pb) && e.pb > 0) ? Math.min(2 / e.pb, 1) * 15 : 0;
    var mPts = (p.pos != null) ? (p.pos / 100) * 25 : 0;
    return {
      total: Math.round((qPts + eyPts + pbPts + mPts) * 10) / 10,
      q: Math.round(qPts), p: Math.round(eyPts + pbPts), m: Math.round(mPts),
      pos52: p.pos, ref: Math.round(ref * 1000) / 10,
      mode: refs.mode[(e.sec != null) ? String(e.sec) : ""] || "index"
    };
  }

  // v11.3 : périmètre PEA du screener. Les foncières/SIIC identifiées sont retirées des
  // listes, sans modifier les références sectorielles ni les scores des autres valeurs.
  // Pour les autres lignes, l'éligibilité unitaire reste À CONFIRMER chez le courtier :
  // le ticker seul ne suffit pas à certifier la fiscalité de l'émetteur.
  var LT_PEA_SIIC = {
    "URW.PA": "Unibail-Rodamco-Westfield",
    "LI.PA": "Klépierre",
    "COV.PA": "Covivio",
    "GFC.PA": "Gecina",
    "ICAD.PA": "Icade",
    "MERY.PA": "Mercialys",
    "CARM.PA": "Carmila",
    "ALT.PA": "Altarea",
    "ARG.PA": "Argan"
  };
  function ltPeaStatus(e) {
    var y = (e && typeof e.y === "string") ? e.y.toUpperCase() : "";
    var blocked = Object.prototype.hasOwnProperty.call(LT_PEA_SIIC, y);
    return {
      blocked: blocked,
      reason: blocked ? ("Foncière/SIIC identifiée (" + LT_PEA_SIIC[y] + ")") :
        "Éligibilité PEA unitaire à confirmer chez le courtier"
    };
  }

  // v11.3 : résultats et consensus disponibles sur le relevé. Les champs absents restent
  // null : l'UI les signale, elle ne les transforme jamais en zéro ni en estimation.
  function ltExtra(e) {
    function num(k) { return isNum(e[k]) ? e[k] : null; }
    function txt(k) { return (typeof e[k] === "string" && e[k]) ? e[k] : null; }
    return {
      w52hi: num("w52hi"), fper: num("fper"),
      gRev: num("gRev"), gEps: num("gEps"), po: num("po"), fcf: num("fcf"),
      nextRes: txt("nextRes"), surp: num("surp"),
      tp: num("tp"), tpLo: num("tpLo"), tpHi: num("tpHi"), tpN: num("tpN"),
      tpDate: txt("tpDate"), enrDate: txt("enrDate"), rec: txt("rec"), upX: upXOf(e)
    };
  }
  function ltWithExtra(row, e) {
    var x = ltExtra(e);
    for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k)) row[k] = x[k];
    return row;
  }

  // évaluation de TOUTE la liste : chaque ligne porte ses 6 critères (ok/échec) + le score
  function ltEval(list) {
    var refs = ltRefs(list), out = [];
    for (var i = 0; i < (list || []).length; i++) {
      var e = list[i];
      if (!e || typeof e !== "object") continue;
      var q = qMetricOf(e);
      var ref = ltRefFor(e, refs);
      var sc = ltScore(e, refs);
      out.push(ltWithExtra({
        n: e.n, mn: e.mn, y: e.y, g: e.g, sec: e.sec, px: e.px, cap: e.cap, w52lo: e.w52lo,   // v9.6 : y (ticker) voyage avec la ligne — identité pour les fondamentaux vérifiés
        per: (isNum(e.per) && e.per > 0) ? e.per : null,
        dY: isNum(e.dY) ? e.dY : null,
        pb: (isNum(e.pb) && e.pb > 0) ? e.pb : null,
        roe: q.roe, mOp: q.mOp, de: q.de, pea: ltPeaStatus(e),
        checks: {
          cap: isNum(e.cap) && e.cap >= 1e9,
          roe: q.roe != null && q.roe >= 0.12,
          mOp: q.mOp != null && ref != null && q.mOp >= ref,
          de: q.de != null && q.de <= 100,
          per: isNum(e.per) && e.per >= 8 && e.per <= 25,
          dY: isNum(e.dY) && e.dY >= 1 && e.dY <= 6
        },
        ok: false, score: sc ? sc.total : null, sc: sc
      }, e));
    }
    for (var j = 0; j < out.length; j++) {
      var c = out[j].checks;
      out[j].ok = c.cap && c.roe && c.mOp && c.de && c.per && c.dY;
    }
    return out;
  }

  // le screen : les lignes qui passent les 6 critères, triées par score d'opportunité desc
  // v9.5 : ancres de prix communes à TOUTES les lignes (screen + watchlist) :
  //  - zone  = plafond PER 25 : le cours auquel la valeur atteint la borne HAUTE du cadre
  //    (pour une ligne du screen, cours < zone → marge de sécurité ; pour une ligne premium,
  //    cours > zone → décote nécessaire pour RENTRER dans le cadre) ;
  //  - zonePct = écart signé du cours à ce plafond, en % ;
  //  - plancher = PLUS BAS 52 SEMAINES : le prix où le marché a déjà accepté cette valeur dans
  //    l'année (v9.5 : remplace la décote plate de -20 %, qui ignorait la volatilité propre de
  //    chaque valeur — Rubis -15 % vs Sopra -44 % ; plancherPct = décote réelle du cours).
  //    Null si le plus bas est absent/incohérent (0, ou au-dessus du cours = donnée cassée).
  // Prix indicatifs, trailing (le PER bouge avec le cours et les résultats).
  function ltZones(px, per, w52lo) {
    if (!isNum(px) || !(px > 0) || !isNum(per) || !(per > 0)) return { zone: null, zonePct: null, plancher: null, plancherPct: null };
    var z = Math.round(px * 25 / per * 100) / 100;
    var pl = (isNum(w52lo) && w52lo > 0 && w52lo <= px) ? Math.round(w52lo * 100) / 100 : null;
    return {
      zone: z,
      zonePct: Math.round((z / px - 1) * 1000) / 10,
      plancher: pl,
      plancherPct: pl != null ? Math.round((pl / px - 1) * 1000) / 10 : null
    };
  }

  function ltScreen(list, includePeaExcluded) {
    // Le second argument sert UNIQUEMENT à expliquer les exclusions dans l'UI. Par défaut,
    // le screener PEA et le journal automatique excluent les foncières/SIIC identifiées.
    var rows = ltEval(list).filter(function (r) { return r.ok && (includePeaExcluded === true || !r.pea.blocked); });
    for (var i = 0; i < rows.length; i++) {
      var zz = ltZones(rows[i].px, rows[i].per, rows[i].w52lo);   // v9.5 : plafond PER 25 + plancher 52 s. sur CHAQUE ligne
      rows[i].zone = zz.zone; rows[i].zonePct = zz.zonePct;
      rows[i].plancher = zz.plancher; rows[i].plancherPct = zz.plancherPct;
    }
    rows.sort(function (a, b) {
      var d = (b.score != null ? b.score : -1) - (a.score != null ? a.score : -1);
      if (d !== 0) return d;
      var an = String(a.n || ""), bn = String(b.n || "");
      return an < bn ? -1 : (an > bn ? 1 : 0);
    });
    return rows;
  }

  // watchlist qualité premium : même qualité (ROE ≥ 12 %, marge vs référence, dette ≤ 250 %,
  // rendement ≥ 0,8 %) mais PER > 25 (≤ 40) → PAS un achat au prix du marché : zone
  // d'accumulation à PER 25 (prix indicatif, trailing). Ex. type : Air Liquide, Hermès, Safran.
  function ltWatchlist(list, includePeaExcluded) {
    var refs = ltRefs(list), rows = [];
    for (var i = 0; i < (list || []).length; i++) {
      var e = list[i];
      if (!e || typeof e !== "object") continue;
      var pea = ltPeaStatus(e);
      if (pea.blocked && includePeaExcluded !== true) continue;
      var q = qMetricOf(e);
      if (!isNum(e.cap) || e.cap < 1e9) continue;
      if (q.roe == null || q.roe < 0.12) continue;
      var ref = ltRefFor(e, refs);
      if (q.mOp == null || ref == null || q.mOp < ref) continue;
      if (q.de == null || q.de > 250) continue;
      if (!isNum(e.per) || e.per <= 25 || e.per > 40) continue;
      if (!isNum(e.dY) || e.dY < 0.8) continue;
      rows.push(ltWithExtra({
        n: e.n, mn: e.mn, y: e.y, g: e.g, sec: e.sec, px: e.px, per: e.per, dY: e.dY, roe: q.roe, mOp: q.mOp, de: q.de, w52lo: e.w52lo,   // v9.6 : y (ticker) voyage avec la ligne
        pea: pea,
        zone: (isNum(e.px) && e.px > 0) ? Math.round(e.px * 25 / e.per * 100) / 100 : null,
        zonePct: null, plancher: null, plancherPct: null,   // v9.5 : remplis juste après (plafond PER 25 + plancher 52 s.)
        score: null
      }, e));
    }
    for (var j = 0; j < rows.length; j++) {
      var zz = ltZones(rows[j].px, rows[j].per, rows[j].w52lo);   // v9.5 : plafond PER 25 + plancher 52 s. sur CHAQUE ligne
      rows[j].zonePct = zz.zonePct; rows[j].plancher = zz.plancher; rows[j].plancherPct = zz.plancherPct;
      var sc = ltScore(list.filter(function (e) { return e && e.n === rows[j].n; })[0] || null, refs);
      rows[j].score = sc ? sc.total : null;
      rows[j].sc = sc;   // v11.3 : composantes visibles dans le détail, sans nouveau calcul
    }
    rows.sort(function (a, b) { return (b.score != null ? b.score : -1) - (a.score != null ? a.score : -1); });
    return rows;
  }

  return {
    rankPct: rankPct, rankPctAny: rankPctAny, qMetricOf: qMetricOf, pos52Of: pos52Of,
    quoteCoverage: quoteCoverage,
    valScores: valScores, oppScores: oppScores, upXOf: upXOf, consPct: consPct,
    cacScores: cacScores, cacFilter: cacFilter, cacSort: cacSort, macroState: macroState,
    pipeline: pipeline, ltRefs: ltRefs, ltScore: ltScore, ltEval: ltEval,
    ltScreen: ltScreen, ltWatchlist: ltWatchlist, ltZones: ltZones, ltPeaStatus: ltPeaStatus
  };
})();
if (typeof module !== "undefined" && module.exports) { module.exports = CAC; }
