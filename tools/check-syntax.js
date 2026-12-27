#!/usr/bin/env node
"use strict";
// Compilation de tous les JavaScript livrés, y compris les deux scripts inline de index.html.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function compile(file, source, label) {
  try { new vm.Script(source, { filename: file }); pass++; }
  catch (e) { fail++; console.error("❌ " + label + " : " + e.message); }
}
for (const name of fs.readdirSync(ROOT).filter(n => n.endsWith(".js")).sort()) {
  const file = path.join(ROOT, name);
  compile(name, fs.readFileSync(file, "utf8"), name);
}
for (const name of fs.readdirSync(__dirname).filter(n => n.endsWith(".js")).sort()) {
  const file = path.join(__dirname, name);
  compile("tools/" + name, fs.readFileSync(file, "utf8"), "tools/" + name);
}
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const inline = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi;
let match, index = 0;
while ((match = inline.exec(html))) {
  if (!match[1].trim()) continue;
  index++;
  compile("index.html#inline-" + index, match[1], "script inline #" + index);
}
console.log(pass + " scripts compilés, " + fail + " échecs");
if (fail) process.exit(1);
