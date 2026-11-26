import { describe, expect, it } from 'vitest';

import { VIDEO_MASK, removeVideoMark } from '../src/index.js';
import { videoAlpha } from '../src/template-video.js';

const { width: W, height: H, size: S, inset: I, overlayY } = VIDEO_MASK;

function flatFrame(y: number): Uint8Array {
  const frame = new Uint8Array((W * H * 3) / 2).fill(128);
  frame.fill(y, 0, W * H);
  return frame;
}

function stamp(frame: Uint8Array): void {
  const alpha = videoAlpha();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = alpha[y * S + x] / 255;
      const i = (H - I - S + y) * W + W - I - S + x;
      frame[i] = Math.round(a * overlayY + (1 - a) * frame[i]);
    }
  }
}

describe('removeVideoMark', () => {
  it('sits at the measured spot', () => {
    expect(VIDEO_MASK).toMatchObject({ width: 1920, height: 1080, size: 72, inset: 144 });
  });

  it.each([30, 90, 150])('recovers a flat background at luma %i', (bg) => {
    const frame = flatFrame(bg);
    stamp(frame);
    removeVideoMark(frame);
    let worst = 0;
    for (let i = 0; i < W * H; i++) worst = Math.max(worst, Math.abs(frame[i] - bg));
    expect(worst).toBeLessThanOrEqual(2);
  });

  it('leaves every pixel outside the mark untouched', () => {
    const frame = flatFrame(90);
    for (let i = 0; i < frame.length; i++) frame[i] = (i * 7) % 251;
    const original = frame.slice();
    removeVideoMark(frame);
    const x0 = W - I - S, y0 = H - I - S;
    let changedOutside = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const inside = x >= x0 && x < x0 + S && y >= y0 && y < y0 + S;
        if (!inside && frame[y * W + x] !== original[y * W + x]) changedOutside++;
      }
    }
    expect(changedOutside).toBe(0);
  });
});
