import { ConfigError } from "./store";
import type { SearchItem } from "./types";

const API = "https://www.googleapis.com/youtube/v3";
const MAX_DURATION_MS = 20 * 60 * 1000;

/** YOUTUBE_API_KEY may hold several keys separated by commas; each has its own daily quota. */
function apiKeys(): string[] {
  const keys = (process.env.YOUTUBE_API_KEY ?? "")
    .split(/[,\s]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) throw new ConfigError("YOUTUBE_API_KEY is not set on the server.");
  return keys;
}

/** key -> time until which it is skipped (quota used up or key rejected). */
const blockedUntil = new Map<string, number>();
const QUOTA_BACKOFF_MS = 30 * 60 * 1000;
const BAD_KEY_BACKOFF_MS = 6 * 60 * 60 * 1000;
let cursor = 0;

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

/**
 * Calls the YouTube API with the first key that still has quota. When a key runs out
 * (or is rejected) it is parked for a while and the next key is tried straight away.
 */
async function getJson(path: string, params: Record<string, string>): Promise<any> {
  const keys = apiKeys();
  const now = Date.now();
  let lastError = "";
  let tried = 0;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[(cursor + i) % keys.length];
    if ((blockedUntil.get(key) ?? 0) > now) continue;
    tried++;
    const qs = new URLSearchParams({ ...params, key });
    const res = await fetch(`${API}/${path}?${qs.toString()}`, { cache: "no-store" });
    if (res.ok) {
      cursor = (cursor + i) % keys.length; // stay on the key that works
      return res.json();
    }
    const text = await res.text();
    lastError = `YouTube API ${res.status}: ${text.slice(0, 160)}`;
    if (res.status === 403 && /quota|rateLimit|dailyLimit/i.test(text)) {
      blockedUntil.set(key, now + QUOTA_BACKOFF_MS);
      continue;
    }
    if (res.status === 400 && /API key|keyInvalid/i.test(text)) {
      blockedUntil.set(key, now + BAD_KEY_BACKOFF_MS);
      continue;
    }
    if (res.status === 429) {
      blockedUntil.set(key, now + 60_000);
      continue;
    }
    throw new Error(lastError);
  }
  if (tried === 0) throw new Error("All YouTube API keys are out of quota for now. Try again later or add another key.");
  throw new Error(lastError || "YouTube search failed");
}

interface YtVideo {
  id: string;
  snippet: { title: string; channelTitle: string; thumbnails?: Record<string, { url: string }> };
  contentDetails: { duration: string };
}

async function videosByIds(ids: string[]): Promise<SearchItem[]> {
  if (ids.length === 0) return [];
  const data = await getJson("videos", { part: "snippet,contentDetails", id: ids.join(",") });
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
  const data = await getJson("search", {
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    videoCategoryId: "10",
    maxResults: String(max),
    q,
  });
  return (data.items as { id: { videoId: string } }[]).map((i) => i.id.videoId);
}

export async function searchYouTube(query: string, max = 15): Promise<SearchItem[]> {
  const direct = extractVideoId(query);
  if (direct) return videosByIds([direct]);
  return videosByIds(await searchIds(query, max));
}

/** Finds the YouTube video that best matches a Spotify track (closest length wins). */
export async function resolveYouTube(artist: string, title: string, durationMs: number): Promise<string> {
  const ids = await searchIds(`${artist} ${title}`, 6);
  const items = await videosByIds(ids);
  if (items.length === 0) throw new Error("No playable YouTube match found for this track");
  const close = items.find((i) => Math.abs(i.durationMs - durationMs) <= 12_000);
  return (close ?? items[0]).id;
}
