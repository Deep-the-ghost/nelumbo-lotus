# Nelumbo

A pure, zero-text WebGL2 sanctuary: a monumental sacred lotus (*Nelumbo nucifera*) sculpted entirely from **2.26 million unique** (**2.48 million rendered** per frame with reflection) digits in natural morning-pond light.

From afar, the digits blend into smooth, luminous silk petals, waxy emerald pads, golden stamens, and cool blue-teal ripples under warm golden sunlight. Zoom in and millions of crisp signed-distance numerals (`0–9`) emerge across every surface and mist ribbon.

Live site: https://deep-the-ghost.github.io/nelumbo-lotus/

## Architecture

- **Zero vertex buffers (`gl_VertexID` GPU generation)** — all 2,484,000 live 3D digits are computed parametrically straight inside GLSL ES 3.00 shaders (`src/shaders.js`), keeping the entire standalone app to `78.9 KB` (`dist/index.html`) with zero external dependencies.
  - `1,120,000` petal & sepal digits (`64` petals across `6` concentric series: creamy-ivory base → pearl-blush → lotus rose-magenta tips; olive-sage sepals)
  - `380,000` sunlit morning mist ribbons, soft clouds, golden rising pollen motes, and turquoise underwater caustics
  - `340,000` emerald/sage lotus pad digits (`14` pads with `26` dichotomous chartreuse veins), olive-green stem, petioles, and submerged roots
  - `240,000` teal-emerald pond ripple digits catching azure sky Fresnel and golden sunlight glints
  - `180,000` core digits (`360` golden saffron stamen filaments, amber anthers, and a fresh lime-green `27`-chamber seed pod)
  - `224,000` inverted planar water reflection digits beneath the surface
- **Seamless optical zoom reveal** (`src/sdf-atlas.js`, `src/shaders.js`): soft Gaussian silk discs at wide viewing distances smoothly crossfade into a runtime `1280×128` 2D Euclidean signed-distance atlas (`0–9`) as you zoom in (`dist` from `19.5` down to `0.55`).
- **Photorealistic natural lighting**: warm front-right golden-hour sun key, backlit translucent subsurface glow, azure sky fill, ACES filmic tone mapping, and subtle bloom halation.

## Interaction

- **Drag** to orbit, **scroll wheel / pinch** to zoom deep into individual digits
- **Double-click** (or press `R`) to replay the opening bottom-to-crown bloom
- `Space` to pause/play

## Local Build

Requires Node.js 22+ (no `npm install` needed):

```sh
node build.mjs
```
