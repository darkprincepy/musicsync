# Beatsync + Lavalink (YouTube & Spotify) — Setup Guide

This project is a fork of [freeman-jiang/beatsync](https://github.com/freeman-jiang/beatsync) (MIT) with:

- a **monochrome glass UI** (pure black canvas, translucent white surfaces, no color accents)
- **Lavalink-powered search** for YouTube and Spotify, with a source switch in the search bar
- all original features (NTP-synced multi-device playback, spatial audio, chat, queue, uploads, metronome, etc.)

## What runs where

| Piece | Where | Why |
| --- | --- | --- |
| `apps/client` (Next.js) | **Vercel** | Static/SSR frontend, works on the free plan |
| `apps/server` (Bun WebSocket server) | A VPS / Railway / Fly.io / Render | Needs long-lived WebSocket connections, which Vercel functions cannot hold |
| Lavalink | Same host as the server (docker-compose) | Needs a persistent Java process |
| Audio storage | Cloudflare R2 (or any S3-compatible bucket) | Beatsync stores every synced track here |

## How the Lavalink integration works

1. User picks **YouTube** or **Spotify** and searches (or pastes a link).
2. The server queries Lavalink (`ytsearch:` via the youtube-source plugin, `spsearch:` via LavaSrc).
3. When a track is added, the server resolves it to a downloadable YouTube URL. Spotify tracks are **mirrored** to the closest YouTube match (ISRC first, then artist + title, preferring a length within 10 s).
4. `yt-dlp` + `ffmpeg` fetch the audio as MP3, which goes through the normal R2 upload path. Every device then downloads the same file and plays it in sync.

Why not stream straight from Lavalink? Lavalink only streams to Discord voice connections; it has no browser-playable audio endpoint. Beatsync's sub-millisecond sync also depends on every device decoding the identical file, so tracks are fetched once and stored.

## 1. Backend + Lavalink

```bash
cp .env.example .env                       # LAVALINK_PASSWORD, LAVASRC_VERSION, Spotify keys
cp apps/server/.env.example apps/server/.env   # R2/S3 credentials, rest is pre-filled for compose
docker compose up -d --build
```

- `LAVASRC_VERSION`: set to the latest release from <https://github.com/topi314/LavaSrc/releases>. (It is intentionally not pinned here.)
- Spotify keys: create an app at <https://developer.spotify.com/dashboard> and copy the client ID and secret. Without them, YouTube still works and Spotify search will fail.
- The youtube-source plugin is pinned to `1.18.2`. YouTube changes often, so bump it if searches start failing.

Check Lavalink is up: `curl -H "Authorization: <your password>" http://localhost:2333/version`

Without Docker, run `bun install && bun server`, run Lavalink separately, and install `yt-dlp` and `ffmpeg` on the server's PATH.

## 2. Frontend on Vercel

1. Import the repository into Vercel.
2. Set **Root Directory** to `apps/client` and enable **Include source files outside of the Root Directory** (the client imports `packages/shared`).
3. Add environment variables:
   - `NEXT_PUBLIC_API_URL=https://your-backend.example.com`
   - `NEXT_PUBLIC_WS_URL=wss://your-backend.example.com/ws`
4. Deploy. Put the backend behind HTTPS so the browser allows `wss://`.

## Known limits

- **Legal:** downloading audio from YouTube/Spotify-mirrored sources can violate their terms of service and copyright law. Use this for personal or private listening, or only with content you have rights to.
- Lavalink search returns one page (about 20 results), so there is no "load more" for YouTube/Spotify.
- Tracks longer than 15 minutes and live streams are filtered out.
- YouTube periodically blocks datacenter IPs. If downloads fail on a cloud host, you may need cookies or a residential/proxy setup for `yt-dlp`.
- The legacy catalogue provider (`PROVIDER_URL`) still works when you pick no Lavalink source or Lavalink isn't configured.
- This environment had no package-install access, so the project was syntax-checked but **not built or run**. Run `bun install && bun run build` first and report any type errors.
