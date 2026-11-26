import { reverseAlphaBlend } from './blend.js';
import { sparkleTemplate, SPARKLE_SIZE } from './template-sparkle.js';
import type { ImageDataLike, Rect } from './types.js';

/**
 * Fixed mask placements, one per output size. No detection and no search: the
 * mark is reversed at exactly this spot on every image of this size.
 *
 * Measured against the owner's own files, where a free search over size, inset
 * and opacity landed on these numbers on every sample. The two sizes do not
 * share an inset, and neither one is a scaled copy of the other, which is why a
 * single rule put the mask beside the real mark on one or both of them.
 */
export interface MaskPreset {
  label: string;
  width: number;
  height: number;
  /** Distance from the right and bottom edges to the mark, in pixels. */
  inset: number;
}

export const MASK_PRESETS = {
  '2k': { label: '2K', width: 2752, height: 1536, inset: 89 },
  '1k': { label: '1K', width: 1376, height: 768, inset: 73 },
} satisfies Record<string, MaskPreset>;

export type MaskPresetName = keyof typeof MASK_PRESETS;

export function presetRegion(preset: MaskPreset): Rect {
  return {
    x: preset.width - preset.inset - SPARKLE_SIZE,
    y: preset.height - preset.inset - SPARKLE_SIZE,
    width: SPARKLE_SIZE,
    height: SPARKLE_SIZE,
  };
}

/**
 * Reverse the mark at the preset's fixed spot. The input is not mutated.
 *
 * @returns the cleaned image, or null if the image is not this preset's exact
 *          size. Its mark would be somewhere else, and reversing here would
 *          stamp a dark star into the picture.
 */
export function removeWithPreset(
  input: ImageDataLike,
  preset: MaskPreset,
): { image: ImageDataLike; region: Rect } | null {
  if (input.width !== preset.width || input.height !== preset.height) return null;

  const image: ImageDataLike = {
    width: input.width,
    height: input.height,
    data: new Uint8ClampedArray(input.data),
  };
  const region = presetRegion(preset);
  reverseAlphaBlend(image, sparkleTemplate(), region.x, region.y);
  return { image, region };
}
