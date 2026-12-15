import { z } from "zod";

/** Schemi Zod delle risposte AniList (SPEC §6: forma non valida = errore gestito). */

const nullableString = z.string().nullable().optional().transform((v) => v ?? null);
const nullableInt = z.number().int().nullable().optional().transform((v) => v ?? null);

const FuzzyDateSchema = z
  .object({ year: nullableInt, month: nullableInt, day: nullableInt })
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const CardSchema = z.object({
  id: z.number().int(),
  isAdult: z.boolean().nullable().optional(),
  title: z.object({ romaji: nullableString, english: nullableString }),
  coverImage: z.object({ large: nullableString }).nullable().optional(),
  format: nullableString,
  status: nullableString,
  episodes: nullableInt,
  season: nullableString,
  seasonYear: nullableInt,
  startDate: FuzzyDateSchema,
  averageScore: nullableInt,
  genres: z.array(z.string().nullable()).nullable().optional(),
  nextAiringEpisode: z
    .object({ episode: z.number().int(), airingAt: z.number().int() })
    .nullable()
    .optional(),
});
export type CardRaw = z.infer<typeof CardSchema>;

const PageInfoSchema = z.object({ currentPage: z.number().int(), hasNextPage: z.boolean() });

export const SearchDataSchema = z.object({
  Page: z.object({ pageInfo: PageInfoSchema, media: z.array(CardSchema) }),
});

const TypedCardSchema = CardSchema.extend({ type: nullableString });

export const StudioMediaDataSchema = z.object({
  Studio: z
    .object({
      name: z.string(),
      media: z.object({ pageInfo: PageInfoSchema, nodes: z.array(TypedCardSchema.nullable()) }),
    })
    .nullable(),
});

export const ListDataSchema = z.object({ Page: z.object({ media: z.array(CardSchema) }) });

export const HeroDataSchema = z.object({
  Page: z.object({
    media: z.array(CardSchema.extend({ bannerImage: nullableString, description: nullableString })),
  }),
});

export const TrendsDataSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    mediaTrends: z.array(
      z.object({
        mediaId: z.number().int(),
        date: z.number().int(),
        trending: z.number().int(),
        media: TypedCardSchema.nullable(),
      }),
    ),
  }),
});

export const ScheduleDataSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    airingSchedules: z.array(
      z.object({ episode: z.number().int(), airingAt: z.number().int(), media: CardSchema.nullable() }),
    ),
  }),
});

export const AiredDataSchema = z.object({
  Page: z.object({
    airingSchedules: z.array(
      z.object({ episode: z.number().int(), airingAt: z.number().int(), mediaId: z.number().int() }),
    ),
  }),
});

export const DetailDataSchema = z.object({
  Media: CardSchema.extend({
    bannerImage: nullableString,
    description: nullableString,
    duration: nullableInt,
    favourites: nullableInt,
    studios: z
      .object({ nodes: z.array(z.object({ name: z.string() }).nullable()) })
      .nullable()
      .optional(),
    streamingEpisodes: z
      .array(z.object({ title: nullableString }).nullable())
      .nullable()
      .optional(),
    relations: z
      .object({
        edges: z.array(
          z.object({ relationType: nullableString, node: TypedCardSchema.nullable() }).nullable(),
        ),
      })
      .nullable()
      .optional(),
    recommendations: z
      .object({
        nodes: z.array(z.object({ mediaRecommendation: CardSchema.nullable() }).nullable()),
      })
      .nullable()
      .optional(),
  }).nullable(),
});
export type DetailRaw = NonNullable<z.infer<typeof DetailDataSchema>["Media"]>;

export const GenresDataSchema = z.object({ GenreCollection: z.array(z.string()) });

export const TagsDataSchema = z.object({
  MediaTagCollection: z.array(
    z.object({ name: z.string(), category: nullableString, isAdult: z.boolean().nullable().optional() }),
  ),
});

/** Involucro GraphQL: `data` + eventuali `errors`. */
export const GraphQLEnvelope = z.object({
  data: z.unknown().nullable().optional(),
  errors: z
    .array(z.object({ message: z.string(), status: z.number().int().optional() }))
    .optional(),
});
