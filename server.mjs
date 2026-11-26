// Watermark Remover. Serves the page and cleans videos: uploads go to a temp
// folder, each frame is piped through removeVideoMark, and the result is
// re-encoded with the original audio copied. Images are cleaned in the browser.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

import { VIDEO_MASK, removeVideoMark } from './lib/gwr.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, 'public');
// Locally on Windows everything comes from bin/. In the cloud (Docker/Linux) the
// settings come from environment variables and ffmpeg from the system.
const bundled = path.join(here, 'bin', 'ffmpeg.exe');
const FFMPEG = process.env.FFMPEG_PATH
  || (process.platform === 'win32' && existsSync(bundled) ? bundled : 'ffmpeg');
const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '127.0.0.1';
const ADDRESS = `http://localhost:${PORT}`;
const MAX_VIDEOS = Number(process.env.MAX_JOBS) || 10;
const MAX_UPLOAD = (Number(process.env.MAX_UPLOAD_MB) || 1024) * 1024 * 1024;
const LOW_MEMORY = process.env.LOW_MEMORY === '1';
const X264_PRESET = process.env.X264_PRESET || (LOW_MEMORY ? 'veryfast' : 'medium');
const allowedHosts = new Set([
  `localhost:${PORT}`,
  `127.0.0.1:${PORT}`,
  ...[process.env.PUBLIC_HOST, process.env.RENDER_EXTERNAL_HOSTNAME].filter(Boolean),
]);
const FRAME_BYTES = (VIDEO_MASK.width * VIDEO_MASK.height * 3) / 2;
const work = path.join(tmpdir(), 'watermark-remover');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const jobs = new Map();

/** Fails the upload once more than MAX_UPLOAD bytes have arrived. */
function sizeLimit() {
  let seen = 0;
  return new Transform({
    transform(chunk, _enc, done) {
      seen += chunk.length;
      if (seen > MAX_UPLOAD) done(Object.assign(new Error('file is too large'), { tooLarge: true }));
      else done(null, chunk);
    },
  });
}

function openBrowser() {
  if (process.env.GWR_NO_OPEN || process.platform !== 'win32') return;
  spawn('cmd', ['/c', 'start', '', ADDRESS], { detached: true, stdio: 'ignore' }).unref();
}

/** Everything needed from ffmpeg's description of the input. */
async function probe(file) {
  const p = spawn(FFMPEG, ['-hide_banner', '-i', file]);
  let text = '';
  p.stderr.on('data', (d) => { text += d; });
  await once(p, 'close');
  const video = text.match(/Stream #\S+.*Video: (.*)/)?.[1] ?? '';
  const size = video.match(/\b(\d{3,5})x(\d{3,5})\b/);
  const dur = text.match(/Duration: (\d+):(\d+):([\d.]+)/);
  return {
    width: Number(size?.[1]),
    height: Number(size?.[2]),
    isYuv420: /\byuv420p\b/.test(video),
    fps: video.match(/([\d.]+) fps/)?.[1],
    seconds: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0,
    tags: video.match(/yuv420p\((\w+), (\w+)\/(\w+)\/([\w-]+)/),
  };
}

async function clean(job) {
  const { input, output, info } = job;
  const colour = info.tags
    ? ['-color_range', info.tags[1], '-colorspace', info.tags[2], '-color_primaries', info.tags[3], '-color_trc', info.tags[4]]
    : [];
  // LOW_MEMORY keeps ffmpeg well under 512 MB (small cloud instances): one thread,
  // a faster preset and a short lookahead. Locally the defaults favour quality.
  const threads = LOW_MEMORY ? ['-threads', '1'] : [];
  const x264 = LOW_MEMORY ? ['-x264-params', 'rc-lookahead=10:ref=2'] : [];
  const decoder = spawn(FFMPEG, ['-v', 'error', ...threads, '-i', input, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']);
  const encoder = spawn(FFMPEG, [
    '-v', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${VIDEO_MASK.width}x${VIDEO_MASK.height}`, '-r', info.fps, '-i', '-',
    '-i', input,
    '-map', '0:v:0', '-map', '1:a?',
    '-c:v', 'libx264', '-crf', '16', '-preset', X264_PRESET, ...threads, ...x264, '-pix_fmt', 'yuv420p', ...colour,
    '-c:a', 'copy', '-movflags', '+faststart', output,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let errors = '';
  decoder.stderr.on('data', (d) => { errors += d; });
  encoder.stderr.on('data', (d) => { errors += d; });
  encoder.stdin.on('error', () => {});
  const encoded = once(encoder, 'close');

  const frame = Buffer.alloc(FRAME_BYTES);
  let filled = 0;
  for await (const chunk of decoder.stdout) {
    let at = 0;
    while (at < chunk.length) {
      const n = chunk.copy(frame, filled, at);
      filled += n;
      at += n;
      if (filled === FRAME_BYTES) {
        removeVideoMark(frame);
        if (!encoder.stdin.write(Buffer.from(frame))) await once(encoder.stdin, 'drain');
        filled = 0;
        job.frames++;
      }
    }
  }
  encoder.stdin.end();
  const [code] = await encoded;
  if (code !== 0) throw new Error(errors.trim().split('\n').pop() || `encoder exited with ${code}`);
  if (job.frames === 0) throw new Error('no frames could be read from this file');
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function forget(job) {
  rmSync(job.input, { force: true });
  rmSync(job.output, { force: true });
}

const server = createServer(async (req, res) => {
  // Only this page may use the server, not another site open in the browser.
  if (!allowedHosts.has(req.headers.host)) {
    res.writeHead(403).end();
    return;
  }
  const url = req.url.split('?')[0];

  if (req.method === 'POST' && url === '/upload') {
    if ([...jobs.values()].filter((j) => !j.finished).length >= MAX_VIDEOS) {
      req.resume();
      send(res, 429, { error: `only ${MAX_VIDEOS} videos can be in progress at a time` });
      return;
    }
    if (Number(req.headers['content-length']) > MAX_UPLOAD) {
      req.resume();
      send(res, 413, { error: `videos over ${MAX_UPLOAD / 1024 / 1024} MB are not accepted` });
      return;
    }
    // Random, so on a shared server nobody can guess another visitor's result.
    const id = randomUUID();
    const input = path.join(work, `${id}-in`);
    const output = path.join(work, `${id}-out.mp4`);
    try {
      await pipeline(req, sizeLimit(), createWriteStream(input));
      const info = await probe(input);
      if (info.width !== VIDEO_MASK.width || info.height !== VIDEO_MASK.height) {
        rmSync(input, { force: true });
        send(res, 200, { skipped: info.width ? `${info.width} × ${info.height}` : 'not a readable video' });
        return;
      }
      if (!info.isYuv420 || !info.fps) {
        rmSync(input, { force: true });
        send(res, 400, { error: 'this video format is not supported' });
        return;
      }
      // Finished results from older batches make way for new ones.
      const finished = [...jobs.values()].filter((j) => j.finished);
      for (const old of finished.slice(0, Math.max(0, finished.length - MAX_VIDEOS + 1))) {
        forget(old);
        jobs.delete(old.id);
      }
      const job = {
        id, input, output, info, frames: 0, finished: false, error: null,
        total: Math.round(info.seconds * Number(info.fps)),
      };
      jobs.set(id, job);
      clean(job)
        .catch((err) => { job.error = err.message; })
        .finally(() => { job.finished = true; rmSync(input, { force: true }); });
      send(res, 200, { id });
    } catch (err) {
      rmSync(input, { force: true });
      if (err.tooLarge) req.resume();
      send(res, err.tooLarge ? 413 : 500, { error: err.message });
    }
    return;
  }

  const m = url.match(/^\/(status|result)\/([0-9a-f-]{36})$/);
  if (m) {
    const job = jobs.get(m[2]);
    if (!job) {
      send(res, 404, { error: 'unknown video' });
    } else if (m[1] === 'status') {
      send(res, 200, { frames: job.frames, total: job.total, done: job.finished && !job.error, error: job.error });
    } else if (!job.finished || job.error) {
      send(res, 409, { error: 'not ready' });
    } else {
      const size = statSync(job.output).size;
      const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Number(range[2]) : size - 1;
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
        });
        createReadStream(job.output, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size });
        createReadStream(job.output).pipe(res);
      }
    }
    return;
  }

  const name = url === '/' ? 'index.html' : path.basename(url);
  try {
    const body = await readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

// A batch has long gaps between requests. A connection dropped in one of them
// would fail the next upload, so keep idle connections open well past the default.
server.keepAliveTimeout = 10 * 60 * 1000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    // Already running, likely from an earlier double-click. Just show it.
    console.log(`Already running at ${ADDRESS}`);
    openBrowser();
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  // Only the running copy may clear this, so it happens after the port is ours.
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  console.log(`Running at ${ADDRESS}`);
  openBrowser();
});
