#!/usr/bin/env node
"use strict";
// Liste unique des contrôles exigés avant tout build. Les harnais du build et le
// vérificateur d'artifact la réutilisent pour éviter qu'un test disparaisse du rapport.
const CHECKS = [
  { id: "syntax", command: "tools/check-syntax.js" },
  { id: "test-auto", command: "tools/test-auto.js" },
  { id: "test-historique", command: "tools/test-historique.js" },
  { id: "test-pat-chain", command: "tools/test-pat-chain.js" },
  { id: "test-quotes", command: "tools/test-quotes.js" },
  { id: "test-scanner", command: "tools/test-scanner.js" },
  { id: "test-csp", command: "tools/test-csp.js" },
  { id: "test-trust", command: "tools/test-trust.js" },
  { id: "test-walkforward", command: "tools/test-walkforward.js" },
  { id: "sim-dom", command: "tools/sim-dom.js" },
  { id: "sim-scanner", command: "tools/sim-scanner.js" },
  { id: "validate-data", command: "tools/validate-data.js" },
  { id: "validate-historique", command: "tools/validate-historique.js" },
  { id: "validate-etf", command: "tools/validate-etf.js" },
  { id: "validate-quotes", command: "tools/validate-quotes.js" },
  { id: "test-workflows", command: "tools/test-workflows.js" }
];
const IDS = CHECKS.map(check => check.id);
module.exports = { CHECKS: CHECKS, IDS: IDS };
