// Recover the video mark's exact luma alpha from a folder of 1920x1080 clips.
//   node scripts/extract-video-template.mjs <folder>
//
// Works on Y plane crops around the mark. A frame only counts where the ring
// around the mark is flat, so a plane fitted to the ring gives the background
// under it, and each pixel's alpha follows from  Y = a*Yc + (1-a)*bg.
import { spawn } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FF = 'bin/ffmpeg.exe';
const SIZE = 72, INSET = 144, M = 12, C = SIZE + 2 * M;
const X = 1920 - INSET - SIZE - M, Y = 1080 - INSET - SIZE - M;
const dir = process.argv[2];
const YC = Number(process.argv[3] ?? 231);
const MAX_RING_STD = Number(process.argv[4] ?? 6);

const grab = (file) => new Promise((resolve) => {
  const p = spawn(FF, ['-v', 'error', '-i', file, '-vf', `fps=24,crop=${C}:${C}:${X}:${Y},format=gray`,
    '-f', 'rawvideo', '-']);
  const chunks = [];
  p.stdout.on('data', (d) => chunks.push(d));
  p.on('close', () => resolve(Buffer.concat(chunks)));
});

const inRing = (x, y) => x < M - 3 || y < M - 3 || x >= C - M + 3 || y >= C - M + 3;
const ring = [];
for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (inRing(x, y)) ring.push([x - C / 2, y - C / 2, y * C + x]);

// Least squares plane z = A + Bx + Dy over the symmetric ring.
function plane(f, o) {
  let sz = 0, sx = 0, sy = 0, xx = 0, yy = 0;
  for (const [x, y, i] of ring) { const z = f[o + i]; sz += z; sx += x * z; sy += y * z; xx += x * x; yy += y * y; }
  const A = sz / ring.length, B = sx / xx, D = sy / yy;
  let e = 0;
  for (const [x, y, i] of ring) { const r = f[o + i] - (A + B * x + D * y); e += r * r; }
  return { A, B, D, std: Math.sqrt(e / ring.length) };
}

const samples = Array.from({ length: SIZE * SIZE }, () => []);
let used = 0, total = 0, clips = 0;
const pairs = [];
for (const name of readdirSync(dir).filter((f) => /1080p.*\.mp4$/i.test(f))) {
  const buf = await grab(path.join(dir, name));
  clips++;
  for (let o = 0; o + C * C <= buf.length; o += C * C) {
    total++;
    const p = plane(buf, o);
    if (p.std > MAX_RING_STD) continue;
    used++;
    // Core of the star: flat fill, so its mean against the background pins a and Yc.
    let core = 0, nc = 0;
    for (let y = 30; y < 42; y++) for (let x = 30; x < 42; x++) { core += buf[o + (y + M) * C + x + M]; nc++; }
    pairs.push([p.A, core / nc]);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const bg = p.A + p.B * (x + M - C / 2) + p.D * (y + M - C / 2);
      const obs = buf[o + (y + M) * C + x + M];
      if (bg < YC - 40) samples[y * SIZE + x].push((obs - bg) / (YC - bg));
    }
  }
}
const median = (v) => { if (!v.length) return 0; v.sort((a, b) => a - b); return v[v.length >> 1]; };
const alpha = samples.map(median);

// Observed against background at the star core: slope is 1-a, intercept a*Yc.
let n = pairs.length, sb = 0, so = 0, sbb = 0, sbo = 0;
for (const [b, o] of pairs) { sb += b; so += o; sbb += b * b; sbo += b * o; }
const slope = (n * sbo - sb * so) / (n * sbb - sb * sb), icpt = (so - slope * sb) / n;
console.log(`clips ${clips}, frames ${total}, flat frames used ${used}`);
console.log(`star core: a=${(1 - slope).toFixed(3)}  overlay Y=${(icpt / (1 - slope)).toFixed(1)}`);
console.log(`peak alpha ${Math.max(...alpha).toFixed(3)}`);

// The rim reads above the fill: that is the encoder ringing on a hard edge, not
// the mark. Reversing it would draw a dark outline, so cap at the fill's opacity.
const FILL = median(alpha.filter((a) => a > 0.2));
console.log(`fill alpha ${FILL.toFixed(3)}`);
// Per-pixel ratios are noisy near white, which inflates them; they are good for
// the star's shape, not its level. The level comes from fitting the fill against
// background across the whole brightness range: slope 0.696, so opacity 0.304.
const OPACITY = 0.304;
const bytes = Uint8Array.from(alpha, (a) => {
  const coverage = a < 0.05 ? 0 : Math.min(a / FILL, 1);
  return Math.round(coverage * OPACITY * 255);
});


writeFileSync('src/template-video.ts', `/**
 * Gemini's video mark, measured from 1920x1080 clips by
 * scripts/extract-video-template.mjs. It is not the image mark enlarged: it is a
 * sharp, flat-filled star, and scaling the image template up leaves its outline
 * behind.
 *
 * Raw alpha, ${SIZE}x${SIZE}, base64, for the luma plane of tv-range video.
 */
const RAW = '${Buffer.from(bytes).toString('base64')}';

export const VIDEO_MASK = {
  width: 1920,
  height: 1080,
  size: ${SIZE},
  /** Distance from the right and bottom edges to the mark, in pixels. */
  inset: ${INSET},
  /** Luma the mark is composited with. Its chroma is neutral. */
  overlayY: ${YC},
};

let cached: Uint8Array | null = null;

export function videoAlpha(): Uint8Array {
  if (!cached) {
    const bin = typeof atob === 'function' ? atob(RAW) : Buffer.from(RAW, 'base64').toString('binary');
    cached = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  return cached;
}
`);
