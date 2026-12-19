// Exact 2D Euclidean Signed Distance Field (Felzenszwalb-Huttenlocher EDT)
// generator for digits 0–9. Renders infinite-resolution anti-aliased numerals
// in WebGL2 at any zoom distance, from 2px silhouettes to macro close-ups.

const INF = 1e20;

function edt1d(f, d, v, z, n) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;

  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

function edt2d(grid, width, height) {
  const maxDim = Math.max(width, height);
  const f = new Float64Array(maxDim);
  const d = new Float64Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);

  // Columns
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
    edt1d(f, d, v, z, height);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }
  // Rows
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) f[x] = grid[row + x];
    edt1d(f, d, v, z, width);
    for (let x = 0; x < width; x++) grid[row + x] = d[x];
  }
}

export function buildDigitSdfAtlas(options = {}) {
  const cellSize = options.cellSize ?? 128;
  const spread = options.spread ?? 16;
  const count = 10;
  const atlasWidth = cellSize * count;
  const atlasHeight = cellSize;

  const canvas = document.createElement("canvas");
  canvas.width = cellSize;
  canvas.height = cellSize;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  // Single-channel RGBA8 output (SDF stored identically in RGB + A for broad WebGL2 compat)
  const atlasData = new Uint8Array(atlasWidth * atlasHeight * 4);
  const outerGrid = new Float64Array(cellSize * cellSize);
  const innerGrid = new Float64Array(cellSize * cellSize);

  // Prefer bundled Familjen Grotesk for harmonious sculpture-to-UI typography;
  // fallback gracefully to clean geometric sans/mono if font isn't loaded yet.
  const fontFamily = options.fontFamily ?? '"Familjen Grotesk", "Instrument Sans", "Segoe UI", sans-serif';
  const fontWeight = options.fontWeight ?? 650;
  const fontSize = Math.round(cellSize * 0.72);

  for (let digit = 0; digit < count; digit++) {
    ctx.clearRect(0, 0, cellSize, cellSize);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;

    const ch = String(digit);
    const metrics = ctx.measureText(ch);
    // Optical vertical centering using actual bounding boxes when available
    const ascent = metrics.actualBoundingBoxAscent ?? fontSize * 0.36;
    const descent = metrics.actualBoundingBoxDescent ?? fontSize * 0.36;
    const yOffset = (ascent - descent) * 0.5;
    ctx.fillText(ch, cellSize * 0.5, cellSize * 0.5 + yOffset);

    const img = ctx.getImageData(0, 0, cellSize, cellSize).data;

    for (let i = 0; i < cellSize * cellSize; i++) {
      // Sub-pixel alpha seed gives smoother contours on curved strokes (0, 2, 3, 6, 8, 9)
      const a = img[i * 4 + 3] / 255;
      if (a >= 1.0) {
        outerGrid[i] = 0;
        innerGrid[i] = INF;
      } else if (a <= 0.0) {
        outerGrid[i] = INF;
        innerGrid[i] = 0;
      } else {
        const d = 0.5 - a;
        outerGrid[i] = d > 0 ? d * d : 0;
        innerGrid[i] = d < 0 ? d * d : 0;
      }
    }

    edt2d(outerGrid, cellSize, cellSize);
    edt2d(innerGrid, cellSize, cellSize);

    for (let y = 0; y < cellSize; y++) {
      // Flip Y into WebGL bottom-up convention so digits render upright cleanly
      const srcY = cellSize - 1 - y;
      for (let x = 0; x < cellSize; x++) {
        const srcIdx = srcY * cellSize + x;
        const dOut = Math.sqrt(outerGrid[srcIdx]);
        const dIn = Math.sqrt(innerGrid[srcIdx]);
        const sd = dIn - dOut; // positive inside ink, negative outside
        const normalized = Math.max(0, Math.min(1, 0.5 + sd / (2 * spread)));
        const byte = Math.round(normalized * 255);

        const dstX = digit * cellSize + x;
        const dstIdx = (y * atlasWidth + dstX) * 4;
        atlasData[dstIdx] = byte;
        atlasData[dstIdx + 1] = byte;
        atlasData[dstIdx + 2] = byte;
        atlasData[dstIdx + 3] = byte;
      }
    }
  }

  return {
    data: atlasData,
    width: atlasWidth,
    height: atlasHeight,
    cellSize,
    count,
  };
}
