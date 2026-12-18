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
  coverImage: z.object({ large: nullableString, extraLarge: nullableString }).nullable().optional(),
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

export const DurationsDataSchema = z.object({
  Page: z.object({ media: z.array(z.object({ id: z.number().int(), duration: nullableInt })) }),
});

export const TitlesDataSchema = z.object({
  Media: z
    .object({
      id: z.number().int(),
      title: z.object({ romaji: nullableString, english: nullableString, native: nullableString }).nullable().optional(),
      synonyms: z.array(z.string()).nullable().optional(),
      startDate: z.object({ year: z.number().int().nullable().optional() }).nullable().optional(),
      seasonYear: z.number().int().nullable().optional(),
    })
    .nullable(),
});

export const ContinueArtDataSchema = z.object({
  Page: z.object({
    media: z.array(
      z.object({
        id: z.number().int(),
        bannerImage: nullableString,
        coverImage: z.object({ extraLarge: nullableString }).nullable().optional(),
      }),
    ),
  }),
});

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

const MediaPageSchema = z.object({ media: z.array(CardSchema) });

/** Liste della home in una sola richiesta (task 008): un alias per lista. */
export const HomeDataSchema = z.object({
  hero: HeroDataSchema.shape.Page,
  trending: MediaPageSchema,
  popular: MediaPageSchema,
  topRated: MediaPageSchema,
  seasonal: MediaPageSchema,
  comingSoon: MediaPageSchema,
  trendsDay: TrendsDataSchema.shape.Page,
  trendsWeek1: TrendsDataSchema.shape.Page,
  trendsWeek2: TrendsDataSchema.shape.Page,
});
export type HomeRaw = z.infer<typeof HomeDataSchema>;
export type TrendRowRaw = HomeRaw["trendsDay"]["mediaTrends"][number];

export const ScheduleDataSchema = z.object({
  Page: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    airingSchedules: z.array(
      // popularity: ordine dello schedule (task 009).
      z.object({ episode: z.number().int(), airingAt: z.number().int(), media: CardSchema.extend({ popularity: nullableInt }).nullable() }),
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

/** Titolo minimo di "Stagioni e correlati" (task 009). */
const RelNodeSchema = z.object({
  id: z.number().int(),
  type: nullableString,
  isAdult: z.boolean().nullable().optional(),
  format: nullableString,
  title: z.object({ romaji: nullableString, english: nullableString }),
  startDate: FuzzyDateSchema,
  seasonYear: nullableInt,
});
const relEdges = <T extends z.ZodType>(node: T) =>
  z
    .object({ edges: z.array(z.object({ relationType: nullableString, node: node.nullable() }).nullable()) })
    .nullable()
    .optional();

const RelNodeWithRelations = RelNodeSchema.extend({ relations: relEdges(RelNodeSchema) });

export const RelationsDataSchema = z.object({
  Page: z.object({ media: z.array(RelNodeSchema.extend({ relations: relEdges(RelNodeWithRelations) })) }),
});
export type RelNodeRaw = z.infer<typeof RelNodeSchema>;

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
