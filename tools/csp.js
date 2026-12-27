#!/usr/bin/env node
"use strict";
// CSP injectée uniquement dans dist : les scripts inline restent identiques dans les sources
// et les harnais, mais leur empreinte SHA-256 est obligatoire dans l'artifact publié.
const crypto = require("crypto");
const META_RE = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)">/i;
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const ALLOWED_CONNECT = [
  "https://api.coingecko.com",
  "https://api.telegram.org",
  "https://ntfy.sh"
];
function hashScript(source) {
  return "sha256-" + crypto.createHash("sha256").update(source, "utf8").digest("base64");
}
function scriptTags(html) {
  const tags = [];
  let match;
  SCRIPT_RE.lastIndex = 0;
  while ((match = SCRIPT_RE.exec(html))) {
    const attrs = match[1] || "";
    const srcMatch = /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(attrs);
    tags.push({ attrs: attrs, content: match[2] || "", src: srcMatch ? srcMatch[2] : null });
  }
  return tags;
}
function inlineHashes(html) {
  return scriptTags(html).filter(tag => !tag.src && tag.content.trim()).map(tag => hashScript(tag.content));
}
function policyFor(html) {
  const hashes = inlineHashes(html);
  if (!hashes.length) throw new Error("aucun script inline à protéger");
  const policy = [
    "default-src 'self'",
    "script-src 'self' " + hashes.map(h => "'" + h + "'").join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self' " + ALLOWED_CONNECT.join(" "),
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'"
  ].join("; ");
  return { policy: policy, hashes: hashes };
}
function injectCsp(html) {
  if (META_RE.test(html)) throw new Error("CSP déjà présente dans la source : injection refusée");
  const csp = policyFor(html);
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + csp.policy + '">\n';
  const anchor = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n';
  if (!html.includes(anchor)) throw new Error("ancre viewport absente pour la CSP");
  return { html: html.replace(anchor, anchor + meta), policy: csp.policy, hashes: csp.hashes };
}
function verifyCsp(html) {
  const match = META_RE.exec(html);
  if (!match) throw new Error("meta CSP absente de dist");
  const scriptSrc = /(?:^|;)\s*script-src\s+([^;]*)/i.exec(match[1]);
  if (!scriptSrc || /(?:^|\s)'unsafe-inline'(?:\s|$)/.test(scriptSrc[1])) throw new Error("unsafe-inline interdit pour script-src");
  if (/\son[a-z]+\s*=/i.test(html)) throw new Error("gestionnaire d'événement inline détecté");
  for (const tag of scriptTags(html)) {
    if (!tag.src) continue;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|\\)/i.test(tag.src) || tag.src.split("/").includes("..")) {
      throw new Error("script externe ou chemin non local refusé : " + tag.src);
    }
  }
  const expected = policyFor(html);
  if (match[1] !== expected.policy) throw new Error("meta CSP différente des scripts et origines attendus");
  return expected;
}
module.exports = {
  ALLOWED_CONNECT: ALLOWED_CONNECT,
  hashScript: hashScript,
  scriptTags: scriptTags,
  inlineHashes: inlineHashes,
  policyFor: policyFor,
  injectCsp: injectCsp,
  verifyCsp: verifyCsp
};
