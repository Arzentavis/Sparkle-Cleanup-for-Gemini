# Sparkle Cleanup for Gemini

**Live:** https://watermark-remover-gvav.onrender.com

Remove the visible Gemini sparkle from your own 1K images, 2K images and 1080p videos,
with a before/after preview and one-click ZIP download. Images are cleaned right in your
browser; videos are processed by the server with ffmpeg.

| Tab | Size | Mask | Limit |
|---|---|---|---|
| 1K Image | 1376 × 768 | 48 px, 73 px from right and bottom | none |
| 2K Image | 2752 × 1536 | 48 px, 89 px from right and bottom | none |
| 1080p Video | 1920 × 1080 | 72 px, 144 px from right and bottom | 10 at a time locally, 300 MB each online |

Files of any other size are skipped and listed. A file with no mark at that spot gets
a dark star, because the mask is fixed, so don't run already-cleaned files again.

Only the visible sparkle is removed. SynthID and other invisible provenance signals
are left intact. Use on media you generated yourself.

## What this project adds

Created by Arzentavis. Built on top of an open-source sparkle-removal core (see
[Credits](#credits)), this project adds:

- **The 1K, 2K and 1080p presets**: the three tabs and their exact sparkle positions
  (48 px at 73 px / 89 px insets for images, 72 px at 144 px for video), measured from
  real Gemini outputs, so every file of that size is cleaned at the right spot with no
  guessing
- **1080p video support**: frame-by-frame removal on the video's own YUV planes, with
  the audio kept and the sparkle's edges smoothed after compression
- **A redesigned, colourful interface**: each tab has its own colour theme, plus
  animated accents, glass panels, and light and dark modes
- **Cloud deployment**: a `Dockerfile` and environment-variable configuration, running
  live on Render
- **Low-memory video processing**: fits a 1080p encode into a 512 MB free instance
  (peak ffmpeg memory cut from ~617 MB to ~292 MB)
- **Safer public hosting**: random job IDs so visitors can't see each other's videos,
  upload size limits, and a host check

## Running it yourself

You need [Node.js](https://nodejs.org) 18+ and [ffmpeg](https://ffmpeg.org) on your PATH.
Images work without ffmpeg; only the video tab needs it.

```
git clone https://github.com/Arzentavis/Sparkle-Cleanup-for-Gemini.git
cd Sparkle-Cleanup-for-Gemini
node server.mjs
```

Then open http://localhost:5000. No `npm install` is needed to run it.

Or with Docker:

```
docker build -t watermark-remover .
docker run -p 10000:10000 watermark-remover
```

## Changing the code

The removal code lives in `src/` (TypeScript). After editing it, rebuild `lib/` and
`public/gwr.js`:

```
npm install
npm run build
npm test
```

## Deploying online

The `Dockerfile` (Node 22 + Debian's ffmpeg) runs as-is on Render as a "Web Service"
with the Docker runtime, or on any Docker host.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `5000` / `127.0.0.1` (Docker: `10000` / `0.0.0.0`) | where the server listens |
| `PUBLIC_HOST` | – | public hostname to accept, e.g. `example.com` (Render's own hostname is accepted automatically) |
| `MAX_JOBS` | `10` (Docker: `2`) | videos processed at once |
| `MAX_UPLOAD_MB` | `1024` (Docker: `300`) | largest video accepted |
| `FFMPEG_PATH` | `bin/ffmpeg.exe` if present (Windows), else `ffmpeg` from PATH | ffmpeg to use |
| `LOW_MEMORY` | off (Docker: `1`) | single-threaded x264, `veryfast` preset, short lookahead: keeps a 1080p encode under ~300 MB |
| `X264_PRESET` | `medium` (`veryfast` with `LOW_MEMORY`) | x264 speed/quality preset |

## Credits

The basic image technique (reversing the sparkle's alpha blend) is originally based on [gemini-watermark-remover](https://github.com/long66666/gemini-watermark-remover),
used under the MIT License. See `LICENSE`. ffmpeg is licensed separately under the
LGPL/GPL.
