// Minimal pure bootstrap: zero UI text, instant full-bleed canvas sanctuary.

import { LotusHeavenEngine } from "./engine.js";

const canvas = document.getElementById("c");
const engine = new LotusHeavenEngine(canvas);
window.__lotusEngine = engine;
engine.start();
