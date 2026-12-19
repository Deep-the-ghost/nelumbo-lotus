// UI wiring, scroll choreography, live studio preview controls, keyboard shortcuts,
// and tiered prefers-reduced-motion listener for Nelumbo.

import { LotusEngine } from "./engine.js";

function formatCount(n) {
  return new Intl.NumberFormat("en-US").format(n);
}

async function boot() {
  const canvas = document.getElementById("lotus-canvas");
  const fallback = document.getElementById("webgl-fallback");

  // Ensure bundled variable fonts settle before baking SDF numeral atlas
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    } catch {
      // Proceed gracefully with fallback sans metrics
    }
  }

  const seqFill = document.getElementById("sequence-fill");
  const btnPause = document.getElementById("btn-pause");
  const btnGallery = document.getElementById("btn-gallery");
  const hudExit = document.getElementById("hud-exit");
  const btnExitHud = document.getElementById("btn-exit-hud");
  const orbitHint = document.getElementById("orbit-hint");
  const btnExitOrbit = document.getElementById("btn-exit-orbit");
  const bloomInline = document.getElementById("bloom-scrubber-inline");
  const bloomInlineOut = document.getElementById("bloom-readout-inline");
  const studioBloom = document.getElementById("studio-bloom");
  const studioBloomOut = document.getElementById("studio-bloom-out");
  const studioDensity = document.getElementById("studio-density");
  const studioDensityOut = document.getElementById("studio-density-out");
  const navLinks = Array.from(document.querySelectorAll(".site-nav a"));
  const sections = Array.from(document.querySelectorAll("section.band"));

  let engine;
  let userScrubbingBloom = false;
  let activeTheme = "nocturne";

  function syncBloomReadouts(val) {
    const pct = `${Math.round(val * 100)}%`;
    if (bloomInline && !userScrubbingBloom) bloomInline.value = val.toFixed(3);
    if (bloomInlineOut) bloomInlineOut.textContent = pct;
    if (studioBloom && !userScrubbingBloom) studioBloom.value = val.toFixed(3);
    if (studioBloomOut) studioBloomOut.textContent = pct;
  }

  function applyThemeUI(theme) {
    activeTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
      const on = btn.dataset.themeBtn === theme;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    engine?.setTheme(theme);
  }

  function applyGlyphUI(modeIdx) {
    document.querySelectorAll("[data-glyph-btn]").forEach((btn) => {
      const on = Number(btn.dataset.glyphBtn) === modeIdx;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    engine?.setGlyphMode(modeIdx);
  }

  function setGalleryMode(on) {
    document.body.classList.toggle("is-gallery", on);
    hudExit.hidden = !on;
    btnGallery?.setAttribute("aria-pressed", String(on));
  }

  function setOrbitUI(on) {
    document.body.classList.toggle("is-orbiting", on);
    orbitHint.hidden = !on;
  }

  try {
    engine = new LotusEngine(canvas, {
      onModeChange(mode) {
        setOrbitUI(mode === "orbit");
      },
      onPauseChange(paused) {
        btnPause.textContent = paused ? "Play" : "Pause";
        btnPause.setAttribute("aria-pressed", String(paused));
      },
      onFrameInfo(info) {
        if (seqFill) {
          seqFill.style.width = `${Math.round(info.introProgress * 100)}%`;
        }
        syncBloomReadouts(info.bloom);
      },
    });
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    window.__ready = true;
    return;
  }

  // Sync URL ?theme= / ?glyph= initial UI chrome deterministically
  const q = new URLSearchParams(window.location.search);
  const urlTheme = q.get("theme");
  if (urlTheme === "blueprint" || urlTheme === "porcelain" || urlTheme === "nocturne") {
    applyThemeUI(urlTheme);
  }
  const urlGlyph = q.get("glyph");
  if (urlGlyph !== null) {
    applyGlyphUI(Math.max(0, Math.min(3, parseInt(urlGlyph, 10) || 0)));
  }

  // Populate exact real generated numeral telemetry (zero invented numbers!)
  const s = engine.stats;
  const elUnique = document.getElementById("stat-unique");
  const elDrawn = document.getElementById("stat-drawn");
  const elFooter = document.getElementById("stat-footer");
  if (elUnique) elUnique.textContent = formatCount(s.totalUnique);
  if (elDrawn) elDrawn.textContent = formatCount(s.totalRenderedPerFrame);
  if (elFooter) {
    elFooter.textContent = `${formatCount(s.totalUnique)} unique numerals across ${s.petalCount} petals, ${s.stamenCount} stamens, and ${s.leafCount} pads`;
  }

  // Scroll progress tracking
  function updateScroll() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    engine.setScrollProgress(p);

    // Highlight current chapter link
    let currentId = "opening";
    const midY = window.scrollY + window.innerHeight * 0.48;
    for (const sec of sections) {
      if (sec.offsetTop <= midY) currentId = sec.id;
    }
    for (const link of navLinks) {
      const target = link.getAttribute("href")?.slice(1);
      link.classList.toggle("is-current", target === currentId);
    }
  }

  window.addEventListener("scroll", updateScroll, { passive: true });
  updateScroll();

  // Reduced motion live OS listener (Tier 1 graceful degradation)
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", (e) => {
      engine.setReducedMotion(e.matches);
    });
  }

  // Control wiring
  btnPause?.addEventListener("click", () => engine.togglePause());
  btnGallery?.addEventListener("click", () => setGalleryMode(!document.body.classList.contains("is-gallery")));
  btnExitHud?.addEventListener("click", () => setGalleryMode(false));
  btnExitOrbit?.addEventListener("click", () => engine.exitFreeOrbit());

  const replayHandler = () => {
    window.scrollTo({ top: 0, behavior: engine.reducedMotion ? "auto" : "smooth" });
    engine.exitFreeOrbit();
    engine.replayBloom();
  };
  document.getElementById("btn-replay")?.addEventListener("click", replayHandler);
  document.getElementById("btn-colophon-replay")?.addEventListener("click", replayHandler);

  const orbitHandler = () => engine.enterFreeOrbit();
  document.getElementById("btn-orbit")?.addEventListener("click", orbitHandler);
  document.getElementById("btn-studio-orbit")?.addEventListener("click", orbitHandler);

  const exportHandler = () => engine.capturePng();
  document.getElementById("btn-export-png")?.addEventListener("click", exportHandler);
  document.getElementById("btn-colophon-export")?.addEventListener("click", exportHandler);

  document.getElementById("btn-colophon-top")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: engine.reducedMotion ? "auto" : "smooth" });
  });

  // Bloom scrubbers (both chapter inline & studio)
  function wireBloomInput(el) {
    if (!el) return;
    el.addEventListener("pointerdown", () => { userScrubbingBloom = true; });
    el.addEventListener("pointerup", () => { userScrubbingBloom = false; });
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      engine.setManualBloom(v);
      const pct = `${Math.round(v * 100)}%`;
      if (bloomInlineOut) bloomInlineOut.textContent = pct;
      if (studioBloomOut) studioBloomOut.textContent = pct;
      if (el === bloomInline && studioBloom) studioBloom.value = el.value;
      if (el === studioBloom && bloomInline) bloomInline.value = el.value;
    });
  }
  wireBloomInput(bloomInline);
  wireBloomInput(studioBloom);

  document.getElementById("btn-bloom-auto")?.addEventListener("click", () => {
    engine.setManualBloom(null);
  });

  // Density / glyph weight slider
  studioDensity?.addEventListener("input", () => {
    const v = parseFloat(studioDensity.value);
    engine.setDensityScale(v);
    if (studioDensityOut) studioDensityOut.textContent = `${Math.round(v * 100)}%`;
  });

  // Theme switches
  document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
    btn.addEventListener("click", () => applyThemeUI(btn.dataset.themeBtn));
  });

  // Glyph stream switches
  document.querySelectorAll("[data-glyph-btn]").forEach((btn) => {
    btn.addEventListener("click", () => applyGlyphUI(Number(btn.dataset.glyphBtn)));
  });

  // Camera presets
  document.querySelectorAll("[data-preset-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      engine.setCameraPreset(btn.dataset.presetBtn);
      document.querySelectorAll("[data-preset-btn]").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
    });
  });

  // Resume index interactive proof rows
  document.querySelectorAll("[data-jump-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      engine.setCameraPreset(btn.dataset.jumpPreset);
    });
  });
  document.querySelectorAll("[data-jump-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.jumpAction;
      if (action === "replay") {
        replayHandler();
      } else if (action === "theme-porcelain") {
        applyThemeUI(activeTheme === "porcelain" ? "nocturne" : "porcelain");
      }
    });
  });

  // Keyboard shortcuts (ignored while focusing range inputs or form elements)
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (key === " ") {
      e.preventDefault();
      engine.togglePause();
    } else if (key === "r") {
      replayHandler();
    } else if (key === "o") {
      if (engine.freeOrbit) engine.exitFreeOrbit();
      else engine.enterFreeOrbit();
    } else if (key === "g") {
      setGalleryMode(!document.body.classList.contains("is-gallery"));
    } else if (key === "escape") {
      setGalleryMode(false);
      engine.exitFreeOrbit();
    } else if (key === "1") {
      engine.setCameraPreset("leaves");
    } else if (key === "2") {
      engine.setCameraPreset("stem");
    } else if (key === "3") {
      engine.setCameraPreset("profile");
    } else if (key === "4") {
      engine.setCameraPreset("crown");
    } else if (key === "5") {
      engine.setCameraPreset("mirror");
    }
  });

  // Expose light inspect hook for deterministic screenshot verification
  window.__lotusEngine = engine;
  engine.start();
}

boot();
