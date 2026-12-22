import { ConfigError } from "./store";
import type { SearchItem } from "./types";

const API = "https://www.googleapis.com/youtube/v3";
const MAX_DURATION_MS = 20 * 60 * 1000;

function apiKeys(): string[] {
  const keys = (process.env.YOUTUBE_API_KEY ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  if (!keys.length) throw new ConfigError("YOUTUBE_API_KEY is not set on the server.");
  return keys;
}
let keyIndex = 0;

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/** ISO-8601 duration ("PT3M25S") to milliseconds. */
export function parseDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  const [, d, h, mi, s] = m;
  return (((Number(d ?? 0) * 24 + Number(h ?? 0)) * 60 + Number(mi ?? 0)) * 60 + Number(s ?? 0)) * 1000;
}

export function extractVideoId(input: string): string | null {
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([A-Za-z0-9_-]{11})/.exec(input);
  return m ? m[1] : null;
}

/** Tries each key in turn when one is out of quota or rejected. */
async function getJson(url: string): Promise<any> {
  const keys = apiKeys();
  let last = "";
  for (let i = 0; i < keys.length; i++) {
    const res = await fetch(`${url}&key=${keys[keyIndex % keys.length]}`, { cache: "no-store" });
    if (res.ok) return res.json();
    const text = await res.text();
    last = `YouTube API ${res.status}: ${text.slice(0, 160)}`;
    if (![400, 403, 429].includes(res.status) || !/quota|rateLimit|keyInvalid|API key/i.test(text)) break;
    keyIndex++;
  }
  throw new Error(last);
}

interface YtVideo {
  id: string;
  snippet: { title: string; channelTitle: string; thumbnails?: Record<string, { url: string }> };
  contentDetails: { duration: string };
}

async function videosByIds(ids: string[]): Promise<SearchItem[]> {
  if (ids.length === 0) return [];
  const data = await getJson(`${API}/videos?part=snippet,contentDetails&id=${ids.join(",")}`);
  return (data.items as YtVideo[])
    .map((v) => ({
      id: v.id,
      source: "youtube" as const,
      title: decode(v.snippet.title),
      artist: decode(v.snippet.channelTitle).replace(/ - Topic$/, ""),
      durationMs: parseDuration(v.contentDetails.duration),
      thumb: v.snippet.thumbnails?.medium?.url ?? v.snippet.thumbnails?.default?.url ?? "",
    }))
    .filter((v) => v.durationMs > 0 && v.durationMs <= MAX_DURATION_MS);
}

async function searchIds(q: string, max: number): Promise<string[]> {
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    videoCategoryId: "10",
    maxResults: String(max),
    q,
  });
  const data = await getJson(`${API}/search?${params.toString()}`);
  return (data.items as { id: { videoId: string } }[]).map((i) => i.id.videoId);
}

export async function searchYouTube(query: string): Promise<SearchItem[]> {
  const direct = extractVideoId(query);
  if (direct) return videosByIds([direct]);
  return videosByIds(await searchIds(query, 15));
}

/** Finds the YouTube video that best matches a Spotify track (closest length wins). */
export async function resolveYouTube(artist: string, title: string, durationMs: number): Promise<string> {
  const ids = await searchIds(`${artist} ${title}`, 6);
  const items = await videosByIds(ids);
  if (items.length === 0) throw new Error("No playable YouTube match found for this track");
  const close = items.find((i) => Math.abs(i.durationMs - durationMs) <= 12_000);
  return (close ?? items[0]).id;
}
