# Nelumbo

A pure, zero-text WebGL2 sanctuary: a monumental sacred lotus sculpted entirely from **2.26 million unique** (**2.48 million rendered** per frame with reflection) floating digits across dozens of monochromatic rose-to-pearl shades.

From afar, the digits fuse into smooth, luminous velvet silk. Zoom in and millions of crisp signed-distance numerals (`0–9`) emerge across every petal, vein, stamen, ripple, and cloud ribbon.

Live site: https://deep-the-ghost.github.io/nelumbo-lotus/

## Architecture

- **Zero vertex buffers (`gl_VertexID` GPU generation)** — all 2,484,000 live 3D digits are computed parametrically straight inside GLSL ES 3.00 shaders (`src/shaders.js`), keeping the entire standalone app to `77.4 KB` (`dist/index.html`) with zero external dependencies.
  - `1,120,000` petal & calyx sepal digits (`64` petals across `6` concentric series)
  - `380,000` floating heavenly aurora ribbons, cloud veil banks, rising heart motes, and submerged caustics
  - `340,000` canopy lotus pad digits (`14` pads with `26` dichotomous veins), tall helical stem, petioles, and roots
  - `240,000` concentric mirror-pond ripple digits
  - `180,000` core digits (`360` arched stamen filaments, anthers, and a `27`-chamber Fibonacci seed pod)
  - `224,000` inverted planar water reflection digits beneath the surface
- **Seamless optical zoom reveal** (`src/sdf-atlas.js`, `src/shaders.js`): soft Gaussian silk dots at wide viewing distances smoothly crossfade into a runtime `1280×128` 2D Euclidean signed-distance atlas (`0–9`) as you zoom in (`dist` from `19.5` down to `0.55`).
- **Single-hue heavenly palette**: linear-light monochromatic sacred lotus rose ramp spanning deep velvet wine-mulberry shadows through dusty rose, sakura blush, quartz, and radiant pearl-ivory with ACES filmic tone mapping and 3-octave separable bloom.

## Interaction

- **Drag** to orbit, **scroll / pinch** to zoom deep into individual digits
- **Double-click** (or press `R`) to replay the opening bottom-to-crown bloom
- `Space` to pause/play

## Local Build

Requires Node.js 22+ (no `npm install` needed):

```sh
node build.mjs
```
