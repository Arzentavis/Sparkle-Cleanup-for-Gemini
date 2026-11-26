import { VIDEO_MASK, videoAlpha } from './template-video.js';

const NEUTRAL = 128;
const BAND_PASSES = 8;

/**
 * Pixels along the star's outline. Compression smears the mark's hard edge across
 * them, so no mask can subtract it cleanly and a hairline would be left behind.
 * They are rebuilt from their neighbours instead.
 */
function outlineBand(): { luma: number[]; chroma: number[] } {
  const { size } = VIDEO_MASK;
  const alpha = videoAlpha();
  const inside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size && alpha[y * size + x] > 0;
  const luma: number[] = [];
  const chroma = new Set<number>();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let mixed = false;
      for (let dy = -2; dy <= 2 && !mixed; dy++) {
        for (let dx = -2; dx <= 2 && !mixed; dx++) {
          mixed = inside(x + dx, y + dy) !== inside(x, y);
        }
      }
      if (mixed) {
        luma.push(y * size + x);
        chroma.add((y >> 1) * (size >> 1) + (x >> 1));
      }
    }
  }
  return { luma, chroma: [...chroma] };
}

let band: ReturnType<typeof outlineBand> | null = null;

/** Laplace-fill the band in place, from the pixels around it. */
function fillBand(
  frame: Uint8Array,
  cells: number[],
  maskSize: number,
  planeStart: number,
  stride: number,
  x0: number,
  y0: number,
): void {
  const at = cells.map((c) => {
    const y = Math.floor(c / maskSize);
    const x = c - y * maskSize;
    return planeStart + (y0 + y) * stride + x0 + x;
  });
  for (let pass = 0; pass < BAND_PASSES; pass++) {
    for (const i of at) {
      frame[i] = (frame[i - 1] + frame[i + 1] + frame[i - stride] + frame[i + stride] + 2) >> 2;
    }
  }
}

/**
 * Undo the mark in one raw yuv420p 1920x1080 frame, in place. Works on the video's
 * own planes, so every pixel outside the mark reaches the encoder untouched.
 */
export function removeVideoMark(frame: Uint8Array): void {
  const { width: w, height: h, size, inset, overlayY } = VIDEO_MASK;
  const alpha = videoAlpha();
  const x0 = w - inset - size;
  const y0 = h - inset - size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = alpha[y * size + x] / 255;
      if (a === 0) continue;
      const i = (y0 + y) * w + x0 + x;
      frame[i] = clamp((frame[i] - a * overlayY) / (1 - a));
    }
  }

  // Chroma is half resolution, so each sample takes the mean of its four lumas.
  const cw = w >> 1;
  const uStart = w * h;
  const vStart = uStart + cw * (h >> 1);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const a =
        (alpha[y * size + x] + alpha[y * size + x + 1] +
          alpha[(y + 1) * size + x] + alpha[(y + 1) * size + x + 1]) / (4 * 255);
      if (a === 0) continue;
      const ci = ((y0 + y) >> 1) * cw + ((x0 + x) >> 1);
      frame[uStart + ci] = clamp((frame[uStart + ci] - a * NEUTRAL) / (1 - a));
      frame[vStart + ci] = clamp((frame[vStart + ci] - a * NEUTRAL) / (1 - a));
    }
  }

  band ??= outlineBand();
  fillBand(frame, band.luma, size, 0, w, x0, y0);
  fillBand(frame, band.chroma, size >> 1, uStart, cw, x0 >> 1, y0 >> 1);
  fillBand(frame, band.chroma, size >> 1, vStart, cw, x0 >> 1, y0 >> 1);
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}
