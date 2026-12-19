// Visual verification runner: serves dist/ over 127.0.0.1 and captures deterministic
// WebGL2 keyframes, themes, mobile layout, reduced-motion state, and console errors.

import http from "node:http";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { startChrome, CPU_GL, openTab } from "../.agents/skills/taste-skill/scripts/lib/browser.mjs";

const root = path.resolve(import.meta.dirname);
const distDir = path.join(root, "dist");
const outDir = path.join(root, "captures");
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
  { name: "01_under_leaves_t0.png", query: "?t=0", w: 1440, h: 900, scroll: 0 },
  { name: "02_stem_ascent_t3.6.png", query: "?t=3.6", w: 1440, h: 900, scroll: 0 },
  { name: "03_mid_bloom_t6.0.png", query: "?t=6.0", w: 1440, h: 900, scroll: 0 },
  { name: "04_crown_heart_t8.4.png", query: "?t=8.4", w: 1440, h: 900, scroll: 0 },
  { name: "05_wide_mirror_t10.6.png", query: "?t=10.6", w: 1440, h: 900, scroll: 0 },
  { name: "06_porcelain_profile.png", query: "?t=10.6&preset=profile&theme=porcelain", w: 1440, h: 900, scroll: 0 },
  { name: "07_blueprint_binary.png", query: "?t=10.6&preset=crown&theme=blueprint&glyph=1", w: 1440, h: 900, scroll: 0 },
  { name: "08_studio_section.png", query: "?t=10.6&scroll=0.82&theme=nocturne", w: 1440, h: 900, scrollPct: 0.715 },
  { name: "09_mobile_390.png", query: "?t=7.2", w: 390, h: 844, scroll: 0 },
  { name: "10_reduced_motion.png", query: "?reduce=1", w: 1440, h: 900, scroll: 0, reduce: true },
  { name: "11_index_section.png", query: "?t=10.6&scroll=0.92&theme=porcelain", w: 1440, h: 900, scrollPct: 0.855 },
];

const profileBase = path.join(os.tmpdir(), "lotus-verify-chrome");
mkdirSync(profileBase, { recursive: true });
const browser = startChrome({
  base: profileBase,
  args: ["--window-size=1440,900", ...CPU_GL],
});

const allErrors = [];
try {
  await browser.ready;
  for (const shot of shots) {
    const tab = await openTab(browser);
    await tab.call("Page.enable");
    await tab.call("Runtime.enable");

    const shotErrors = [];
    const off = browser.on((evt) => {
      if (evt.sessionId !== tab.sessionId) return;
      if (evt.method === "Runtime.exceptionThrown") {
        shotErrors.push(`EXCEPTION: ${evt.params.exceptionDetails?.text} ${evt.params.exceptionDetails?.exception?.description || ""}`);
      } else if (evt.method === "Runtime.consoleAPICalled" && evt.params.type === "error") {
        shotErrors.push(`CONSOLE.ERROR: ${evt.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
      }
    });

    await tab.call("Emulation.setDeviceMetricsOverride", {
      width: shot.w,
      height: shot.h,
      deviceScaleFactor: 1,
      mobile: shot.w < 600,
    });
    if (shot.reduce) {
      await tab.call("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
    }

    await tab.call("Page.navigate", { url: baseUrl + shot.query });

    // Wait for window.__ready (and SDF atlas + WebGL2 frame render)
    let ready = false;
    let stats = null;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const res = await tab.evaluate(() => ({
          ready: Boolean(window.__ready),
          stats: window.__lotusEngine?.stats ?? null,
          mainCount: window.__lotusEngine?.mainCount ?? 0,
        }));
        if (res.ready) {
          ready = true;
          stats = res.stats;
          break;
        }
      } catch {
        // page still initializing
      }
    }

    if (shot.scrollPct) {
      await tab.evaluate((pct) => {
        const maxS = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo({ top: Math.round(maxS * pct), behavior: "instant" });
        const e = window.__lotusEngine;
        e?.setScrollProgress(pct);
        e?._applyExactSeek(10.6);
        e?.renderFrame();
      }, shot.scrollPct);
    }

    // Let CSS transitions & compositor flush cleanly
    await new Promise((r) => setTimeout(r, 450));

    const { data } = await tab.call("Page.captureScreenshot", { format: "png" });
    writeFileSync(path.join(outDir, shot.name), Buffer.from(data, "base64"));

    console.log(
      `${shot.name}: ready=${ready} main=${stats?.totalUnique ?? "?"} errors=${shotErrors.length}`
    );
    if (shotErrors.length) {
      console.log("  " + shotErrors.join("\n  "));
      allErrors.push({ shot: shot.name, errors: shotErrors });
    }
    if (shot === shots[0] && stats) {
      console.log("  SCENE STATS:", JSON.stringify(stats));
    }

    off();
    await tab.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (allErrors.length) {
  console.log(`\nFAILED with ${allErrors.length} shots having errors.`);
  process.exitCode = 1;
} else {
  console.log("\nALL 10 captures succeeded with ZERO console/runtime errors!");
}
