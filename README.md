# Nelumbo — A Lotus Built from Digits

An interactive design and creative engineering showcase built entirely in pure WebGL2 with zero external libraries. Every element in the 3D scene—petals, calyx sepals, veined lotus pads, hollow stem, submerged roots, seed pod, golden stamens, concentric water ripples, mirror reflection, dew sparkles, and pollen—is constructed exclusively out of densely packed, shaded digits (`0–9`).

Live site: https://deep-the-ghost.github.io/nelumbo-lotus/

## Highlights

- **Bottom-to-crown opening choreography**: starts low above the water looking up under the veined undersides of elevated lotus pads, climbs past parting sepals as 44 petals unfold in golden-angle waves, crests overhead into the golden Fibonacci heart, and pulls back into a serene reflected tracking orbit.
- **Runtime Euclidean SDF typography** (`src/sdf-atlas.js`): generates a `1280×128` signed-distance atlas for digits `0–9` in the browser so contours stay sharp from wide silhouettes to macro close-ups.
- **79,734 unique GPU-instanced numerals** (`111,308` drawn per frame with planar water reflection) generated procedurally in `src/lotus-geometry.js`:
  - `39,206` petal & calyx sepal digits across 5 whorls
  - `22,922` floating and aerial lotus pad digits with 22 dichotomous veins
  - `10,314` concentric water ripple digits
  - `2,652` main stem, petiole, and submerged root digits
  - `2,592` stamen filament and anther digits (216 filaments)
  - `1,802` flat-topped seed pod digits with 19 recessed carpel chambers
  - `1,374` ambient pollen, dew glint, caustic, and mist digits
- **Multi-pass WebGL2 optics** (`src/shaders.js`, `src/engine.js`): `RGBA16F` offscreen rendering (with automatic `RGBA8` fallback), backlit subsurface translucency, ripple-distorted mirror reflection, bright-pass separable Gaussian bloom, ACES filmic tone mapping, and subtle film grain.
- **Live Studio controls**: switch between **Nocturne**, **Blueprint**, and **Porcelain** themes; swap numeric streams (**Digits 0–9**, **Binary 0–1**, **Fibonacci**, **Primes**); scrub bloom phase and glyph weight; jump between 5 camera viewpoints; orbit freely; or export a PNG still.
- **Accessibility**: tiered `prefers-reduced-motion` support, live Pause/Play control, visible keyboard focus, and responsive desktop/mobile framing.

## Controls

- **Drag** on canvas to enter free orbit; **scroll wheel** to zoom in orbit mode
- `Space` — Pause or play animation
- `R` — Replay opening bloom sequence
- `O` — Toggle free orbit
- `G` — Hide/show editorial text (gallery mode)
- `1–5` — Camera presets (`Under leaves`, `Rising stem`, `Petal profile`, `Crown core`, `Wide mirror`)
- `Esc` — Return to guided interface

## Local Build

Requires Node.js 22+ (no `npm install` needed):

```sh
node build.mjs
```

This bundles `src/`, `styles.css`, `index.html`, and the embedded SIL OFL variable fonts into a single offline-ready `dist/index.html`.

## Credits & Licensing

Typography uses **Familjen Grotesk** and **Instrument Sans** under the SIL Open Font License 1.1 (`fonts/*/OFL.txt` and `dist/OFL-*.txt`). All geometry, shaders, and rendering code are authored directly in WebGL2 with zero external runtime dependencies.
