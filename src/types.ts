/** Minimal structural type compatible with the DOM's ImageData. */
export interface ImageDataLike {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, row-major. */
  data: Uint8ClampedArray;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The watermark overlay as it is composited onto the image:
 * `observed = alpha * rgb + (1 - alpha) * original`.
 * RGBA buffer; the alpha channel is the overlay opacity, RGB is the
 * (straight, non-premultiplied) overlay color.
 */
export interface WatermarkTemplate {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
