import { ConfigError } from "./store";
import type { SearchItem } from "./types";

let cached: { token: string; expires: number } | null = null;

async function accessToken(): Promise<string> {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new ConfigError("Spotify keys are not set on the server.");
  if (cached && cached.expires > Date.now() + 30_000) return cached.token;

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Spotify auth failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

interface SpTrack {
  id: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album?: { images?: { url: string }[] };
}

function mapTrack(t: SpTrack): SearchItem {
  const images = t.album?.images ?? [];
  return {
    id: t.id,
    source: "spotify",
    title: t.name,
    artist: t.artists.map((a) => a.name).join(", "),
    durationMs: t.duration_ms,
    thumb: (images[1] ?? images[0])?.url ?? "",
  };
}

async function spotifyGet(path: string): Promise<any> {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Spotify API ${res.status}`);
  return res.json();
}

export async function searchSpotify(query: string): Promise<SearchItem[]> {
  const link = /open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{10,30})/.exec(query);
  if (link) return [mapTrack((await spotifyGet(`/tracks/${link[1]}`)) as SpTrack)];

  const market = process.env.SPOTIFY_MARKET ?? "US";
  const params = new URLSearchParams({ q: query, type: "track", limit: "10", market });
  const data = await spotifyGet(`/search?${params.toString()}`);
  return (data.tracks.items as SpTrack[]).map(mapTrack);
}
