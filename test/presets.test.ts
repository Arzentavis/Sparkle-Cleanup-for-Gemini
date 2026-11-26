import { describe, expect, it } from 'vitest';

import { MASK_PRESETS, presetRegion, removeWithPreset, sparkleTemplate } from '../src/index.js';
import type { ImageDataLike, MaskPreset } from '../src/index.js';

function flat(width: number, height: number, value: number): ImageDataLike {
  const data = new Uint8ClampedArray(width * height * 4).fill(value);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

/** Composite the mark the way Google does: a * C + (1 - a) * bg. */
function stamp(img: ImageDataLike, atX: number, atY: number): void {
  const t = sparkleTemplate();
  for (let y = 0; y < t.height; y++) {
    for (let x = 0; x < t.width; x++) {
      const ti = (y * t.width + x) * 4;
      const a = t.data[ti + 3] / 255;
      const ii = ((atY + y) * img.width + atX + x) * 4;
      for (let c = 0; c < 3; c++) {
        img.data[ii + c] = Math.round(a * t.data[ti + c] + (1 - a) * img.data[ii + c]);
      }
    }
  }
}

const cases: Array<[string, MaskPreset, number, number]> = [
  ['2K', MASK_PRESETS['2k'], 2615, 1399],
  ['1K', MASK_PRESETS['1k'], 1255, 647],
];

describe.each(cases)('%s preset', (_label, preset, x, y) => {
  it('sits at the measured spot', () => {
    expect(presetRegion(preset)).toEqual({ x, y, width: 48, height: 48 });
  });

  it('recovers the original pixels', () => {
    const img = flat(preset.width, preset.height, 90);
    stamp(img, x, y);
    const result = removeWithPreset(img, preset)!;
    let worst = 0;
    for (let i = 0; i < result.image.data.length; i += 4) {
      worst = Math.max(worst, Math.abs(result.image.data[i] - 90));
    }
    expect(worst).toBeLessThanOrEqual(2);
  });

  it('refuses any other size', () => {
    expect(removeWithPreset(flat(preset.width - 1, preset.height, 90), preset)).toBeNull();
    expect(removeWithPreset(flat(preset.width, preset.height + 1, 90), preset)).toBeNull();
  });
});
