/* Scanner ETF — fetch du catalogue complet depuis le screener justETF.
 * 1 GET (compteur wicket) + 3 POST (stratégies) + 9 POST (types ETF/ETC/ETN)
 * + 3 POST (filtre PEA) → etf-catalogue.json (racine)
 * Endpoint documenté par les projets open source justetf-scraping / etf-data.
 * Sortie : exit 0 si au moins une stratégie a réussi, exit 1 sinon (le
 * workflow continue alors sur le catalogue déjà en place / le seed).
 * Usage : node tools/fetch-catalog.js [--dry] */
"use strict";
const fs = require("fs");
const path = require("path");

const UA = "My User Agent 1.0"; // justETF bloque l'UA par défaut des clients HTTP
const BASE_URL = "https://www.justetf.com/en/search.html";
const PATTERN = /(\d)-1\.0-container-tabsContentContainer-tabsContentRepeater-1-container-content-etfsTablePanel&search=ETFS&_wicket=1/;
const STRATEGIES = ["epg-longOnly", "epg-activeEtfs", "epg-shortAndLeveraged"];
const STRATEGY_LABELS = {
  "epg-longOnly": "Long-only",
  "epg-activeEtfs": "Actif",
  "epg-shortAndLeveraged": "Short & Levier"
};
const INSTRUMENTS = ["ETF", "ETC", "ETN"];
const OUT = path.join(__dirname, "..", "etf-catalogue.json");
const PEA_FALLBACK = path.join(__dirname, "..", "pea-fallback.json");

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchWithRetry(url, opts, tries) {
  tries = tries || 3;
  let lastErr = null;
  for (let i = 0; i < tries; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 45000);
      const res = await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
      clearTimeout(t);
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res;
    } catch (e) {
      lastErr = e;
      if (i < tries - 1) await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

async function getCounter() {
  const res = await fetchWithRetry(BASE_URL + "?search=ETFS", { headers: { "User-Agent": UA } });
  const html = await res.text();
  const m = PATTERN.exec(html);
  return m ? parseInt(m[1], 10) : 0;
}

async function postScreener(counter, etfsParams) {
  const url = BASE_URL + "?" + counter +
    "-1.0-container-tabsContentContainer-tabsContentRepeater-1-container-content-etfsTablePanel=&search=ETFS&_wicket=1";
  const body = new URLSearchParams({
    draw: "1", start: "0", length: "-1",
    lang: "en", country: "FR", universeType: "private", defaultCurrency: "EUR",
    etfsParams
  }).toString();
  const res = await fetchWithRetry(url, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  return res.json();
}

/* ---------- Parsing des valeurs texte du screener (format en) ---------- */
function parseNum(v) {
  if (v === undefined || v === null) return null;
  let s = String(v).replace(/<br\s*\/?>/g, " ").replace(/,/g, "").replace("%", "").trim();
  if (s === "" || s === "-") return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}
function parseBool(v) { return String(v).trim() === "Yes"; }
function parseDate(v) { // "25.09.09" (jj.mm.aa) → ISO
  if (!v) return null;
  const m = /(\d{2})\.(\d{2})\.(\d{2})/.exec(String(v).trim());
  if (!m) return null;
  let yy = parseInt(m[3], 10);
  if (yy <= 68) yy += 2000; else yy += 1900;
  return yy + "-" + m[2] + "-" + m[1];
}

function normalizeRow(row, strategyLabel) {
  const cur = String(row.fundCurrency || "").trim();
  const hedged = /hedged$/i.test(cur);
  return {
    isin: String(row.isin || "").trim(),
    name: String(row.name || "").replace(/<br\s*\/?>/g, " ").trim(),
    ticker: row.ticker || null,
    wkn: row.wkn || null,
    valor: row.valorNumber || null,
    instrument: null, // rempli par le tagging
    strategy: strategyLabel,
    pea: null, // rempli par le filtre PEA
    index: row.groupValue ? String(row.groupValue).replace(/<br\s*\/?>/g, " ").trim() : (row.qroupIndex || null),
    domicile: row.domicileCountry || null,
    currency: hedged ? cur.replace(/\s*hedged$/i, "").trim() : (cur || null),
    hedged: hedged,
    inception: parseDate(row.inceptionDate),
    distribution: row.distributionPolicy || null,
    replication: row.replicationMethod || null,
    ter: parseNum(row.ter),
    sizeMln: parseNum(row.fundSize),
    holdings: parseNum(row.numberOfHoldings),
    sustainable: parseBool(row.sustainable),
    securitiesLending: parseBool(row.hasSecuritiesLending),
    returns: {
      ytd: parseNum(row.ytdReturnCUR), w1: parseNum(row.weekReturnCUR),
      m1: parseNum(row.monthReturnCUR), m3: parseNum(row.threeMonthReturnCUR),
      m6: parseNum(row.sixMonthReturnCUR), y1: parseNum(row.yearReturnCUR),
      y3: parseNum(row.threeYearReturnCUR), y5: parseNum(row.fiveYearReturnCUR)
    },
    vol: {
      y1: parseNum(row.yearVolatilityCUR),
      y3: parseNum(row.threeYearVolatilityCUR),
      y5: parseNum(row.fiveYearVolatilityCUR)
    },
    rpr: {
      y1: parseNum(row.yearReturnPerRiskCUR),
      y3: parseNum(row.threeYearReturnPerRiskCUR),
      y5: parseNum(row.fiveYearReturnPerRiskCUR)
    },
    dd: {
      max: parseNum(row.maxDrawdownCUR), y1: parseNum(row.yearMaxDrawdownCUR),
      y3: parseNum(row.threeYearMaxDrawdownCUR), y5: parseNum(row.fiveYearMaxDrawdownCUR)
    },
    divYield: {
      last: parseNum(row.currentDividendYield),
      lastYear: parseNum(row.yearDividendYield)
    }
  };
}

async function main() {
  const dry = process.argv.includes("--dry");
  const counter = await getCounter();
  console.log("Compteur wicket:", counter);

  const byIsin = new Map();
  let okStrategies = 0;

  // 1) Les 3 stratégies → catalogue
  for (const strat of STRATEGIES) {
    try {
      const j = await postScreener(counter, "search=ETF&productGroup=" + strat + "&ls=any");
      const rows = (j.data || []).map(r => normalizeRow(r, STRATEGY_LABELS[strat]));
      for (const f of rows) {
        if (!f.isin) continue;
        if (byIsin.has(f.isin)) {
          const old = byIsin.get(f.isin);
          if (old.strategy !== f.strategy) old.strategy = old.strategy + ", " + f.strategy;
        } else {
          byIsin.set(f.isin, f);
        }
      }
      okStrategies++;
      console.log("Stratégie", strat, ":", rows.length, "lignes");
    } catch (e) {
      console.error("Échec stratégie", strat, ":", e.message);
    }
    await sleep(1200);
  }
  if (okStrategies === 0) {
    console.error("Aucune stratégie n'a répondu — abandon (le déploiement garde le catalogue existant).");
    process.exit(1);
  }

  // 2) Tagging instrument (ETF / ETC / ETN) — 9 requêtes
  for (const strat of STRATEGIES) {
    for (const inst of INSTRUMENTS) {
      try {
        const j = await postScreener(counter,
          "search=ETF&productGroup=" + strat + "&ls=any&instrumentType=" + inst);
        let n = 0;
        for (const r of (j.data || [])) {
          const isin = String(r.isin || "").trim();
          if (byIsin.has(isin)) { byIsin.get(isin).instrument = inst; n++; }
        }
        console.log("Instrument", inst, "/", strat, ":", n);
      } catch (e) {
        console.error("Échec tagging", inst, strat, ":", e.message);
      }
      await sleep(900);
    }
  }

  // 3) Éligibilité PEA — filtre officiel du screener justETF (pays FR)
  const peaSet = new Set();
  for (const strat of STRATEGIES) {
    try {
      const j = await postScreener(counter,
        "search=ETF&productGroup=" + strat + "&ls=any&pea=true");
      for (const r of (j.data || [])) {
        const isin = String(r.isin || "").trim();
        if (isin) peaSet.add(isin);
      }
      console.log("PEA", strat, ":", (j.data || []).length);
    } catch (e) {
      console.error("Échec filtre PEA", strat, ":", e.message);
    }
    await sleep(900);
  }
  if (peaSet.size === 0) {
    // Fallback : liste curée (le paramètre pea=true n'a pas fonctionné)
    try {
      const fb = JSON.parse(fs.readFileSync(PEA_FALLBACK, "utf8"));
      for (const i of fb.isins) peaSet.add(i);
      console.log("PEA : fallback curé utilisé (" + peaSet.size + ")");
    } catch (e) { console.error("PEA : aucun fallback disponible"); }
  }
  for (const isin of peaSet) {
    if (byIsin.has(isin)) byIsin.get(isin).pea = true;
  }
  // Les ISIN PEA du fallback absents du screener restent marqués via pea-fallback.json

  const funds = [...byIsin.values()].sort((a, b) => (b.sizeMln || 0) - (a.sizeMln || 0));
  const counts = {
    total: funds.length,
    etf: funds.filter(f => f.instrument === "ETF").length,
    etc: funds.filter(f => f.instrument === "ETC").length,
    etn: funds.filter(f => f.instrument === "ETN").length,
    pea: funds.filter(f => f.pea === true).length
  };
  const out = {
    meta: {
      source: "justETF screener (justetf.com)",
      fetchedAt: new Date().toISOString(),
      seed: false,
      counts: counts
    },
    funds: funds
  };
  console.log("TOTAL:", counts.total, "fonds |", counts.pea, "PEA |", counts.etf, "ETF /",
    counts.etc, "ETC /", counts.etn, "ETN");
  if (!dry) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out));
    console.log("Écrit:", OUT, "(" + Math.round(fs.statSync(OUT).size / 1024) + " Ko)");
  }
}

main().catch(e => { console.error("ERREUR FATALE:", e.message); process.exit(1); });
