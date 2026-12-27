#!/usr/bin/env node
"use strict";
// Tests hostiles de la CSP réellement injectée dans dist.
const fs = require("fs");
const path = require("path");
const CSP = require("./csp.js");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.error("❌ " + label); } }
function rejection(fn, label, pattern) {
  let message = "";
  try { fn(); } catch (e) { message = e.message; }
  ok(!!message && (!pattern || pattern.test(message)), label + (message ? " [" + message + "]" : " [accepté à tort]"));
}
const source = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const injected = CSP.injectCsp(source).html;
function editMeta(html, fn) {
  return html.replace(/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(">)/i, function (_, a, content, b) { return a + fn(content) + b; });
}
try {
  const verified = CSP.verifyCsp(injected);
  ok(verified.hashes.length >= 2 && verified.hashes.length === CSP.inlineHashes(source).length, "CSP légitime acceptée avec tous les hashes inline");
  ok(CSP.ALLOWED_CONNECT.every(origin => verified.policy.includes(origin)), "origines de connexion explicitement autorisées conservées");
  rejection(() => CSP.verifyCsp(injected.replace('"use strict";', '"use strict"; void 0;')), "script inline modifié après build refusé", /différente/);
  rejection(() => CSP.verifyCsp(editMeta(injected, content => content.replace(/'sha256-[^']+'/, ""))), "hash inline retiré refusé", /différente/);
  rejection(() => CSP.verifyCsp(editMeta(injected, content => content.replace("script-src 'self'", "script-src 'self' https://evil.example"))), "origine de script non autorisée refusée", /différente/);
  rejection(() => CSP.verifyCsp(injected.replace("</body>", '<img src="x" onerror="alert(1)"></body>')), "gestionnaire inline refusé", /gestionnaire/);
  rejection(() => CSP.verifyCsp(editMeta(injected, content => content.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"))), "unsafe-inline refusé même si le hash reste présent", /unsafe-inline/);
  rejection(() => CSP.verifyCsp(injected.replace("</body>", '<script src="https://evil.example/x.js"></script></body>')), "script externe ajouté refusé", /externe|chemin/);
  rejection(() => CSP.verifyCsp(injected.replace("</body>", "<script defer>void 0</script></body>")), "nouveau script inline avec attribut non hashé refusé", /différente/);
  rejection(() => CSP.injectCsp(injected), "double injection CSP refusée", /déjà présente/);
} catch (e) {
  fail++;
  console.error("❌ harnais CSP interrompu : " + e.message);
}
console.log("\n" + pass + " verts, " + fail + " échecs");
if (fail) process.exit(1);
console.log("✅ CSP et cas hostiles OK");
