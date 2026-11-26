# Watermark Remover

Double-click **Watermark Remover.bat** in the folder above this one. The page opens
at http://localhost:5000. Keep the black window open while you use it, and close it
to stop. Nothing needs installing, on any Windows 10 or 11 PC.

| Tab | Size | Mask | Limit |
|---|---|---|---|
| 1K Image | 1376 × 768 | 48 px, 73 px from right and bottom | none |
| 2K Image | 2752 × 1536 | 48 px, 89 px from right and bottom | none |
| 1080p Video | 1920 × 1080 | 72 px, 144 px from right and bottom | 10 at a time |

Files of any other size are skipped and listed. A file with no mark at that spot gets
a dark star, because the mask is fixed, so don't run already-cleaned files again.

Only the visible sparkle is removed. SynthID and other invisible provenance signals
are left intact. Use on media you generated yourself. Nothing leaves this computer.

Based on [gemini-watermark-remover](https://github.com/long66666/gemini-watermark-remover)
(MIT, see LICENSE). `bin/` holds x64 builds of FFmpeg and Node.js, under their own
licenses in `bin/ffmpeg.LICENSE.txt` and `bin/node.LICENSE.txt`.

## Changing the code

The app itself needs no packages. To change it, edit `src/`, then:

```
npm install
npm run build
npm test
```

## Deploying online

`bin/` is Windows-only and not in the repo. Online, the app runs from the `Dockerfile`
(Node 22 + Debian's ffmpeg), for example as a Render "Web Service" with the Docker runtime.
Images are still cleaned in the visitor's browser; videos are uploaded to the server.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `5000` / `127.0.0.1` (Docker: `10000` / `0.0.0.0`) | where the server listens |
| `PUBLIC_HOST` | – | public hostname to accept, e.g. `example.com` (Render's own hostname is accepted automatically) |
| `MAX_JOBS` | `10` (Docker: `2`) | videos processed at once |
| `MAX_UPLOAD_MB` | `1024` (Docker: `300`) | largest video accepted |
| `FFMPEG_PATH` | `bin/ffmpeg.exe` on Windows, else `ffmpeg` | ffmpeg to use |
| `LOW_MEMORY` | off (Docker: `1`) | single-threaded x264, `veryfast` preset, short lookahead: keeps a 1080p encode under ~300 MB |
| `X264_PRESET` | `medium` (`veryfast` with `LOW_MEMORY`) | x264 speed/quality preset |
