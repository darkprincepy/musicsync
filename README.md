# MusicSync

Listen together: one song, every device, in sync. Search YouTube and Spotify. Runs entirely on Vercel.

## How it works (no server to host)

- **Rooms** live in Upstash Redis (added from Vercel in two clicks). Updates are made with optimistic locking so two people acting at once do not overwrite each other.
- **Sync**: each device measures its clock offset against `/api/time`. A play/seek command is stamped with a start time about 2.5 s in the future, so every device can receive it first; devices then wait for that moment and correct drift every 2 s.
- **Playback**: the browser plays the track with the YouTube embedded player.
- **Search**: YouTube through the YouTube Data API, Spotify through the Spotify Web API. A Spotify track is matched to the closest YouTube video (by duration) when added.
- **Updates**: devices poll every 1.5 s, so a command reaches others in 1 to 2 seconds. Sync after that is typically within a few hundred ms.

## Deploy on Vercel

1. Push this folder to a new GitHub repo.
2. Vercel > **Add New > Project** > import the repo (no settings to change).
3. Project > **Storage** (or Marketplace) > **Upstash Redis** > create a free database and connect it to the project. The env vars are added for you.
4. Project > **Settings > Environment Variables**:
   - `YOUTUBE_API_KEY`: Google Cloud Console > enable **YouTube Data API v3** > Credentials > API key
   - `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` (optional): developer.spotify.com/dashboard
5. **Deployments > Redeploy**.

## Limits

- Not millisecond-exact like a dedicated sync server; expect a few hundred ms of difference between devices.
- YouTube Data API quota is limited per day (a search costs 100 units of a 10,000 default). Spotify tracks cost one extra search when added.
- The video must stay on screen (YouTube requires a visible player). Some videos block embedding.
- Rooms expire after 24 hours of inactivity.
- On iPhone/Safari, audio may need a tap after a track changes.

Run `npm test` to check the sync logic. License: MIT.

## Update notes

- `YOUTUBE_API_KEY` accepts several keys separated by commas (`key1,key2,key3`); on quota errors the next key is used automatically.
- Run `npm install` once (adds `framer-motion`).
- Header: RGB button (synced edge lighting + settings), room settings, light/dark toggle.
- Name is generated once and stored on the device; change it in Session → "Your name".

- Room rules: the creator is the owner (always admin, only they can make others admins). Nobody inherits ownership when the owner leaves; they get it back on return. New rooms let only admins control playback; everyone can add songs to the queue.
- A room nobody has pinged for 1 hour is deleted automatically.

- **Local file mode** (Music → Search → "Add an audio file"): audio is decoded on each device and played with WebAudio on the shared room clock, giving ~10-30 ms sync. Every listener picks the same file once (matched by file name + size). YouTube mode cannot be that tight because the iframe player's position and audio are outside the page's control.
