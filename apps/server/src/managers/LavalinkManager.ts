import type { MusicSource, RawSearchResponseSchema, TrackType } from "@beatsync/shared";
import type { z } from "zod";

/**
 * Thin client for the Lavalink v4 REST API.
 *
 * Lavalink is used to *find and resolve* tracks:
 *   - YouTube search/URLs via the youtube-source plugin (`ytsearch:`)
 *   - Spotify search/URLs via the LavaSrc plugin (`spsearch:`)
 *
 * Lavalink itself does not expose raw audio over HTTP (it only streams to
 * Discord voice), so playable audio is fetched separately - see lib/ytdlp.ts.
 * Spotify cannot be downloaded at all; Spotify tracks are mirrored to the best
 * matching YouTube track by ISRC / artist+title.
 */

interface LavalinkTrackInfo {
  identifier: string;
  title: string;
  author: string;
  length: number; // ms
  uri?: string | null;
  artworkUrl?: string | null;
  isrc?: string | null;
  sourceName: string;
  isStream?: boolean;
}

interface LavalinkTrack {
  encoded: string;
  info: LavalinkTrackInfo;
}

type LoadResult =
  | { loadType: "search"; data: LavalinkTrack[] }
  | { loadType: "track"; data: LavalinkTrack }
  | { loadType: "playlist"; data: { info: { name: string }; tracks: LavalinkTrack[] } }
  | { loadType: "empty"; data: Record<string, never> }
  | { loadType: "error"; data: { message?: string; severity?: string } };

type SearchResponse = z.infer<typeof RawSearchResponseSchema>;

const MAX_RESULTS = 20;
const MAX_TRACK_SECONDS = 15 * 60;
const PLACEHOLDER_ART =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23222'/%3E%3C/svg%3E";

export class LavalinkManager {
  private readonly baseUrl: string | undefined;
  private readonly password: string;

  constructor() {
    this.baseUrl = process.env.LAVALINK_URL?.replace(/\/+$/, "");
    this.password = process.env.LAVALINK_PASSWORD ?? "youshallnotpass";
  }

  isConfigured(): boolean {
    return !!this.baseUrl;
  }

  private async load(identifier: string): Promise<LoadResult> {
    if (!this.baseUrl) throw new Error("LAVALINK_URL is not configured");
    const url = new URL("/v4/loadtracks", this.baseUrl);
    url.searchParams.set("identifier", identifier);

    const res = await fetch(url, {
      headers: { Authorization: this.password },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new Error(`Lavalink responded with HTTP ${res.status}`);
    }
    return (await res.json()) as LoadResult;
  }

  private toTracks(result: LoadResult): LavalinkTrack[] {
    switch (result.loadType) {
      case "search":
        return result.data;
      case "track":
        return [result.data];
      case "playlist":
        return result.data.tracks;
      case "empty":
        return [];
      case "error":
        throw new Error(result.data.message ?? "Lavalink failed to load tracks");
    }
  }

  private mapTrack(track: LavalinkTrack, fallbackSource: MusicSource): TrackType {
    const { info } = track;
    const isSpotify = info.sourceName === "spotify" || fallbackSource === "spotify";
    const source: MusicSource = isSpotify ? "spotify" : "youtube";
    const art = info.artworkUrl ?? PLACEHOLDER_ART;
    const durationSec = Math.round(info.length / 1000);

    return {
      id: `${source}:${info.identifier}`,
      source,
      uri: info.uri ?? undefined,
      isrc: info.isrc ?? null,
      title: info.title,
      version: null,
      duration: durationSec,
      track_number: 0,
      parental_warning: false,
      performer: { name: info.author, id: 0 },
      album: {
        image: { small: art, thumbnail: art, large: art },
        title: source === "spotify" ? "Spotify" : "YouTube",
        duration: durationSec,
        parental_warning: false,
        id: source,
        release_date_original: "",
      },
    };
  }

  /** Search a source, or resolve a pasted URL. Lavalink does not paginate, so offset > 0 returns nothing. */
  async search(query: string, source: MusicSource, offset = 0): Promise<SearchResponse> {
    if (offset > 0) {
      return { data: { tracks: { limit: MAX_RESULTS, offset, total: offset, items: [] } } };
    }

    const trimmed = query.trim();
    const isUrl = /^https?:\/\//i.test(trimmed);
    const prefix = source === "spotify" ? "spsearch" : "ytsearch";
    const identifier = isUrl ? trimmed : `${prefix}:${trimmed}`;

    const tracks = this.toTracks(await this.load(identifier))
      .filter((t) => !t.info.isStream && t.info.length > 0 && t.info.length / 1000 <= MAX_TRACK_SECONDS)
      .slice(0, MAX_RESULTS)
      .map((t) => this.mapTrack(t, source));

    return {
      data: { tracks: { limit: MAX_RESULTS, offset: 0, total: tracks.length, items: tracks } },
    };
  }

  /**
   * Returns a YouTube watch URL that can actually be downloaded for a track.
   * YouTube tracks resolve directly; Spotify tracks are mirrored to the closest
   * YouTube match (ISRC first, then "artist - title"), preferring a duration
   * within 10 seconds of the original.
   */
  async resolvePlayableUrl(params: {
    id: string;
    source: MusicSource;
    artist?: string;
    title?: string;
    durationSec?: number;
    isrc?: string | null;
  }): Promise<string> {
    const { id, source } = params;

    if (source === "youtube") {
      const videoId = id.replace(/^youtube:/, "");
      if (!/^[\w-]{6,20}$/.test(videoId)) throw new Error("Invalid YouTube video id");
      return `https://www.youtube.com/watch?v=${videoId}`;
    }

    if (source !== "spotify") throw new Error(`Unsupported source: ${source}`);

    const queries: string[] = [];
    if (params.isrc) queries.push(`ytsearch:"${params.isrc}"`);
    const text = [params.artist, params.title].filter(Boolean).join(" - ");
    if (!text) throw new Error("Spotify track is missing artist/title metadata");
    queries.push(`ytsearch:${text}`);

    for (const identifier of queries) {
      const candidates = this.toTracks(await this.load(identifier)).filter(
        (t) => !t.info.isStream && t.info.length / 1000 <= MAX_TRACK_SECONDS
      );
      if (candidates.length === 0) continue;

      const target = params.durationSec;
      const best =
        target !== undefined
          ? (candidates.find((t) => Math.abs(t.info.length / 1000 - target) <= 10) ?? candidates[0])
          : candidates[0];
      if (best?.info.uri) return best.info.uri;
    }

    throw new Error("No playable YouTube match found for this Spotify track");
  }
}

export const LAVALINK_MANAGER = new LavalinkManager();
