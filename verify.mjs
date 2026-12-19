// Multi-scale verification runner for Nelumbo (2.48M digits Heaven Edition).
// Captures wide silky heaven views, mid zoom awakening, deep macro SDF digits, and mobile.

import http from "node:http";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { startChrome, CPU_GL, openTab } from "../.agents/skills/taste-skill/scripts/lib/browser.mjs";

const root = path.resolve(import.meta.dirname);
const distDir = path.join(root, "dist");
const outDir = path.join(root, "captures_v2");
mkdirSync(outDir, { recursive: true });

const htmlBuf = readFileSync(path.join(distDir, "index.html"));
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(htmlBuf);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/index.html`;

const shots = [
  { name: "01_under_leaves_t0.png",     query: "?t=0",                                           w: 1440, h: 900 },
  { name: "02_mid_bloom_t6.5.png",      query: "?t=6.5",                                         w: 1440, h: 900 },
  { name: "03_crown_heaven_t10.0.png",  query: "?t=10.0",                                        w: 1440, h: 900 },
  { name: "04_wide_heaven_t12.2.png",   query: "?t=12.2",                                        w: 1440, h: 900 },
  { name: "05_zoom_mid_d4.2.png",       query: "?t=12.2&dist=4.2&pitch=0.40&yaw=0.62&ty=3.05",   w: 1440, h: 900 },
  { name: "06_zoom_macro_d1.4.png",     query: "?t=12.2&dist=1.4&pitch=0.44&yaw=0.58&ty=3.35&tx=0.35", w: 1440, h: 900 },
  { name: "07_zoom_extreme_d0.72.png",  query: "?t=12.2&dist=0.72&pitch=0.32&yaw=0.65&ty=3.45&tx=0.55", w: 1440, h: 900 },
  { name: "08_mobile_390.png",          query: "?t=12.2",                                        w: 390,  h: 844 },
];

const profileBase = path.join(os.tmpdir(), "lotus-v2-chrome");
mkdirSync(profileBase, { recursive: true });
const browser = startChrome({
  base: profileBase,
  args: ["--window-size=1440,900", ...CPU_GL],
});

let failed = 0;
try {
  await browser.ready;
  for (const shot of shots) {
    const tab = await openTab(browser);
    await tab.call("Page.enable");
    await tab.call("Runtime.enable");

    const errs = [];
    const off = browser.on((evt) => {
      if (evt.sessionId !== tab.sessionId) return;
      if (evt.method === "Runtime.exceptionThrown") {
        errs.push(evt.params.exceptionDetails?.text + " " + (evt.params.exceptionDetails?.exception?.description || ""));
      } else if (evt.method === "Runtime.consoleAPICalled" && evt.params.type === "error") {
        errs.push(evt.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
      }
    });

    await tab.call("Emulation.setDeviceMetricsOverride", {
      width: shot.w, height: shot.h, deviceScaleFactor: 1, mobile: shot.w < 600,
    });

    const t0 = Date.now();
    await tab.call("Page.navigate", { url: baseUrl + shot.query });

    let ready = false;
    let stats = null;
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        const res = await tab.evaluate(() => ({
          ready: Boolean(window.__ready),
          stats: window.__lotusEngine?.stats ?? null,
          glErr: window.__lotusEngine?.gl?.getError() ?? -1,
        }));
        if (res.ready) {
          ready = true;
          stats = res.stats;
          if (res.glErr !== 0) errs.push(`glError=${res.glErr}`);
          break;
        }
      } catch { /* wait */ }
    }

    await new Promise((r) => setTimeout(r, 400));
    const { data } = await tab.call("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(outDir, shot.name), Buffer.from(data, "base64"));

    const ms = Date.now() - t0;
    console.log(`${shot.name}: ready=${ready} ms=${ms} errors=${errs.length}` + (shot === shots[0] ? ` stats=${JSON.stringify(stats)}` : ""));
    if (errs.length) {
      failed++;
      console.log("  ERR:", errs.join(" | "));
    }
    off();
    await tab.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failed) process.exitCode = 1;
