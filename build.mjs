// Zero-dependency bundler: compiles modular src/*.js and styles.css into a single
// self-contained offline dist/index.html (zero external assets, zero text UI).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname);
const dist = path.join(root, "dist");
mkdirSync(dist, { recursive: true });

const modules = [
  "src/math.js",
  "src/sdf-atlas.js",
  "src/shaders.js",
  "src/engine.js",
  "src/app.js",
];

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+["']\.\/[^"']+["'];?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, "");
}

const bundledJs = modules
  .map((rel) => `// === ${rel} ===\n${stripModuleSyntax(readFileSync(path.join(root, rel), "utf8"))}`)
  .join("\n\n");

const stylesCss = readFileSync(path.join(root, "styles.css"), "utf8");
const rawHtml = readFileSync(path.join(root, "index.html"), "utf8");

const outHtml = rawHtml
  .replace(/<link rel="stylesheet" href="\.\/styles\.css">/i, `<style>\n${stylesCss}\n</style>`)
  .replace(
    /<script type="module" src="\.\/src\/app\.js"><\/script>/i,
    `<script>\n(() => {\n"use strict";\n${bundledJs}\n})();\n</script>`
  );

writeFileSync(path.join(dist, "index.html"), outHtml, "utf8");
console.log(`Built dist/index.html (${(Buffer.byteLength(outHtml) / 1024).toFixed(1)} KB)`);
