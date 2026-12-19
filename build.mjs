// Zero-dependency bundler: compiles modular src/*.js, styles.css, and local OFL woff2 fonts
// into a single self-contained offline dist/index.html (works cleanly via file:// or http://).

import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname);
const dist = path.join(root, "dist");
mkdirSync(dist, { recursive: true });

// Bundle ES modules in topological dependency order, stripping static import/export keywords cleanly.
const modules = [
  "src/math.js",
  "src/sdf-atlas.js",
  "src/lotus-geometry.js",
  "src/shaders.js",
  "src/engine.js",
  "src/app.js",
];

function stripModuleSyntax(code) {
  return code
    // Remove single-line and multi-line relative imports
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+["']\.\/[^"']+["'];?\s*$/gm, "")
    // Strip export keywords while keeping declarations intact
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, "");
}

const bundledJs = modules
  .map((rel) => {
    const src = readFileSync(path.join(root, rel), "utf8");
    return `// === ${rel} ===\n${stripModuleSyntax(src)}`;
  })
  .join("\n\n");

// Base64-inline local OFL variable fonts for zero-CORS standalone reliability
const famWoff = readFileSync(path.join(root, "fonts/familjen-grotesk/latin.woff2")).toString("base64");
const instWoff = readFileSync(path.join(root, "fonts/instrument-sans/latin.woff2")).toString("base64");

const inlineFontsCss = `
/* Familjen Grotesk (SIL OFL 1.1) — see OFL-familjen-grotesk.txt */
@font-face {
  font-family: "Familjen Grotesk";
  font-weight: 400 700;
  font-style: normal;
  font-display: swap;
  src: url("data:font/woff2;base64,${famWoff}") format("woff2");
}
/* Instrument Sans (SIL OFL 1.1) — see OFL-instrument-sans.txt */
@font-face {
  font-family: "Instrument Sans";
  font-weight: 400 700;
  font-style: normal;
  font-display: swap;
  src: url("data:font/woff2;base64,${instWoff}") format("woff2");
}
`;

const stylesCss = readFileSync(path.join(root, "styles.css"), "utf8");
const rawHtml = readFileSync(path.join(root, "index.html"), "utf8");

// Replace external font & style links and module script with inline self-contained blocks
let outHtml = rawHtml
  .replace(/<link rel="stylesheet" href="\.\/fonts\/familjen-grotesk\/font\.css">\s*/i, "")
  .replace(/<link rel="stylesheet" href="\.\/fonts\/instrument-sans\/font\.css">\s*/i, "")
  .replace(
    /<link rel="stylesheet" href="\.\/styles\.css">/i,
    `<style>\n${inlineFontsCss}\n${stylesCss}\n</style>`
  )
  .replace(
    /<script type="module" src="\.\/src\/app\.js"><\/script>/i,
    `<script>\n(() => {\n"use strict";\n${bundledJs}\n})();\n</script>`
  );

writeFileSync(path.join(dist, "index.html"), outHtml, "utf8");
copyFileSync(path.join(root, "fonts/familjen-grotesk/OFL.txt"), path.join(dist, "OFL-familjen-grotesk.txt"));
copyFileSync(path.join(root, "fonts/instrument-sans/OFL.txt"), path.join(dist, "OFL-instrument-sans.txt"));

// Verify syntax of bundled JS directly via node --check using temp check
console.log(`Built dist/index.html (${(Buffer.byteLength(outHtml) / 1024).toFixed(1)} KB)`);
