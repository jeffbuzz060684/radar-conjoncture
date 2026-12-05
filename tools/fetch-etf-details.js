/* Scanner ETF — fetch des fiches détaillées (top 10, secteurs, pays, SRRI)
 * depuis les pages profil justETF, pour un sous-ensemble prioritaire :
 * top N par encours + tous les PEA + ISIN du seed. → etf-details.json (racine)
 * Usage : node tools/fetch-details.js [--limit 300] [--only ISIN1,ISIN2]
 * Les sélecteurs data-testid sont ceux documentés par justetf-scraping (etf_profile.py). */
"use strict";
const fs = require("fs");
const path = require("path");

const UA = "My User Agent 1.0";
const PROFILE_URL = "https://www.justetf.com/fr/etf-profile.html?isin=";
const OUT = path.join(__dirname, "..", "etf-details.json");
const CATALOGUE = path.join(__dirname, "..", "etf-catalogue.json");
const SEED = path.join(__dirname, "..", "etf-catalogue-seed.json");

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)));
}
function stripTags(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}
function parsePct(s) {
  const m = /([\d.,]+)\s*%/.exec(String(s || ""));
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, "."));
  return isNaN(n) ? null : n;
}
function parseSize(s) { // "EUR 130 934 M" → 130934 (M€)
  const m = /([\d\s.,]+)\s*M/.exec(String(s || ""));
  if (!m) return null;
  const n = parseFloat(m[1].replace(/[\s,]/g, "").replace(/\.(?=\d{3}\b)/g, ""));
  return isNaN(n) ? null : n;
}

async function fetchPage(isin) {
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 45000);
      const res = await fetch(PROFILE_URL + isin, { headers: { "User-Agent": UA }, signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.text();
    } catch (e) { lastErr = e; await sleep(1500 * (i + 1)); }
  }
  throw lastErr;
}

function parseRows(html, rowTestid, nameTestid, pctTestid, isLink) {
  const out = [];
  const rowRe = new RegExp('<tr[^>]*data-testid="' + rowTestid + '"[^>]*>([\\s\\S]*?)</tr>', "g");
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const row = m[1];
    const nameRe = isLink
      ? new RegExp('<a[^>]*data-testid="' + nameTestid + '"[^>]*>([\\s\\S]*?)</a>')
      : new RegExp('<t[dh][^>]*data-testid="' + nameTestid + '"[^>]*>([\\s\\S]*?)</t[dh]>');
    const pctRe = new RegExp('<span[^>]*data-testid="' + pctTestid + '"[^>]*>([\\s\\S]*?)</span>');
    const nm = nameRe.exec(row), pm = pctRe.exec(row);
    if (nm && pm) {
      const pct = parsePct(stripTags(pm[1]));
      const name = stripTags(nm[1]);
      if (name && pct !== null) out.push({ name: name, pct: pct });
    }
  }
  return out;
}

function parseBasics(html) {
  const out = {};
  const tm = /<table[^>]*data-testid="etf-basics_data_table"[^>]*>([\s\S]*?)<\/table>/.exec(html);
  if (!tm) return out;
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
  let m;
  while ((m = rowRe.exec(tm[1])) !== null) {
    const cells = [];
    const cellRe = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g;
    let c;
    while ((c = cellRe.exec(m[1])) !== null) cells.push(stripTags(c[1]));
    if (cells.length >= 2 && cells[0]) out[cells[0]] = cells.slice(1).join(" ");
  }
  return out;
}

function parseProfile(isin, html) {
  const top10 = parseRows(html,
    "etf-holdings_top-holdings_row",
    "tl_etf-holdings_top-holdings_link_name",
    "tl_etf-holdings_top-holdings_value_percentage", true).slice(0, 10);
  const sectors = parseRows(html,
    "etf-holdings_sectors_row",
    "tl_etf-holdings_sectors_value_name",
    "tl_etf-holdings_sectors_value_percentage", false);
  const countries = parseRows(html,
    "etf-holdings_countries_row",
    "tl_etf-holdings_countries_value_name",
    "tl_etf-holdings_countries_value_percentage", false);
  const basics = parseBasics(html);
  const srriM = /Indicateur de risque[^<]*<[^>]*>\s*(\d)\s*\/\s*7/i.exec(html) ||
                /"riskIndicator"[^}]*?(\d)/.exec(html);
  const refDateM = /data-testid="tl_etf-holdings_reference-date"[^>]*>([\s\S]*?)</.exec(html);
  return {
    top10: top10, sectors: sectors, countries: countries,
    srri: srriM ? parseInt(srriM[1], 10) : null,
    index: basics["Indice"] || basics["Index"] || null,
    provider: basics["Fournisseur"] || basics["Provider"] || null,
    distFreq: basics["Fréquence de distribution"] || basics["Distribution frequency"] || null,
    holdingsDate: refDateM ? stripTags(refDateM[1]) : null
  };
}

async function main() {
  const argLimit = process.argv.indexOf("--limit");
  const limit = argLimit > 0 ? parseInt(process.argv[argLimit + 1], 10) : 300;
  const argOnly = process.argv.indexOf("--only");
  const only = argOnly > 0 ? process.argv[argOnly + 1].split(",").map(s => s.trim()) : null;

  let cat;
  try { cat = JSON.parse(fs.readFileSync(CATALOGUE, "utf8")); }
  catch (e) { cat = JSON.parse(fs.readFileSync(SEED, "utf8")); }
  const funds = cat.funds || [];

  let targets;
  if (only) {
    targets = only;
  } else {
    const bySize = [...funds].sort((a, b) => (b.sizeMln || 0) - (a.sizeMln || 0));
    targets = bySize.slice(0, limit).map(f => f.isin);
    for (const f of funds) {
      if (f.pea === true && targets.indexOf(f.isin) < 0) targets.push(f.isin);
    }
    targets = targets.slice(0, limit + 150);
  }
  console.log("Cibles:", targets.length, "fiches détaillées");

  const details = {};
  const failed = [];
  let done = 0;
  for (const isin of targets) {
    try {
      const html = await fetchPage(isin);
      const d = parseProfile(isin, html);
      if (d.top10.length === 0 && d.sectors.length === 0) {
        failed.push(isin);
      } else {
        details[isin] = d;
      }
    } catch (e) {
      failed.push(isin);
      console.error("Échec", isin, ":", e.message);
    }
    done++;
    if (done % 25 === 0) console.log("Progression:", done + "/" + targets.length);
    await sleep(1100);
  }

  const out = {
    meta: {
      source: "justETF profiles (justetf.com)",
      fetchedAt: new Date().toISOString(),
      ok: Object.keys(details).length,
      failed: failed.length
    },
    funds: details
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log("Fiches OK:", Object.keys(details).length, "| Échecs:", failed.length);
  console.log("Écrit:", OUT, "(" + Math.round(fs.statSync(OUT).size / 1024) + " Ko)");
  if (Object.keys(details).length === 0) process.exit(1);
}

main().catch(e => { console.error("ERREUR FATALE:", e.message); process.exit(1); });
