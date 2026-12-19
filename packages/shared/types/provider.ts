import { z } from "zod";

// Where a search/stream request is routed. "youtube" and "spotify" go through
// Lavalink; "legacy" uses the original PROVIDER_URL catalogue.
export const MusicSourceSchema = z.enum(["youtube", "spotify", "legacy"]);
export type MusicSource = z.infer<typeof MusicSourceSchema>;

export const SearchParamsSchema = z.object({
  q: z.string().min(1, "Query is required"),
  offset: z.number().max(1000, "Offset must be less than 1000").min(0, "Offset must be 0 or greater").default(0),
});

export const TrackParamsSchema = z.object({
  id: z.number().min(0, "ID must be 0 or greater"),
});

export const AlbumSchema = z.object({
  image: z.object({
    small: z.string(),
    thumbnail: z.string(),
    large: z.string(),
    back: z.string().nullable().optional(),
  }),
  artists: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        roles: z.array(z.string()),
      })
    )
    .optional(),
  released_at: z.number().optional(),
  title: z.string(),
  duration: z.number(),
  parental_warning: z.boolean(),
  genre: z
    .object({
      name: z.string(),
      id: z.number(),
    })
    .optional(),
  id: z.string(),
  release_date_original: z.string(),
});

export const TrackSchema = z.object({
  isrc: z.string().nullable().optional(),
  performer: z.object({
    name: z.string(),
    id: z.number(),
  }),
  composer: z
    .object({
      name: z.string(),
      id: z.number(),
    })
    .optional(),
  album: AlbumSchema,
  track_number: z.number(),
  released_at: z.number().optional(),
  title: z.string(),
  version: z.string().nullable().optional(),
  duration: z.number(),
  parental_warning: z.boolean(),
  // Legacy provider ids are numbers; Lavalink ids are strings ("youtube:<videoId>", "spotify:<id>")
  id: z.union([z.number(), z.string()]),
  source: MusicSourceSchema.optional(),
  // Canonical track URL (YouTube watch URL / Spotify URL) when resolved via Lavalink
  uri: z.string().optional(),
});
export type TrackType = z.infer<typeof TrackSchema>;

export const RawSearchResponseSchema = z.object({
  data: z.object({
    tracks: z.object({
      limit: z.number(),
      offset: z.number(),
      total: z.number(),
      items: z.array(TrackSchema),
    }),
  }),
});

const SearchSuccessResponseSchema = z.object({
  type: z.literal("success"),
  response: RawSearchResponseSchema,
});

const SearchErrorResponseSchema = z.object({
  type: z.literal("error"),
  message: z.string(),
});

export const SearchResponseSchema = z.discriminatedUnion("type", [
  SearchSuccessResponseSchema,
  SearchErrorResponseSchema,
]);
export type SearchResponseType = z.infer<typeof SearchResponseSchema>;

export const StreamResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    url: z.string(),
  }),
});
