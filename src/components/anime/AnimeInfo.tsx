import { Info, Star } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount } from "@/lib/airing";
import { animeHref } from "@/lib/links";
import { cn } from "@/lib/utils";
import type { MediaDetailData } from "@/server/anilist/types";
import { ArtImage, CoverImage } from "../media/CoverImage";

/** Informazioni complete del titolo nella pagina di dettaglio. */
export async function AnimeInfo({
  detail,
  actions,
}: {
  detail: MediaDetailData;
  actions: React.ReactNode;
}) {
  const { t, tn, f, code } = await getI18n();
  const aired = airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null);
  const facts: { key: string; label: string; value: React.ReactNode; title: string; score?: boolean }[] = [
    { key: "release", label: t("info.release"), value: f.date(detail.startDate), title: f.date(detail.startDate) },
    {
      key: "episodes",
      label: t("info.episodes"),
      value: aired === null ? (detail.episodes?.toString() ?? "—") : tn("info.episodesAiring", aired),
      title: "",
    },
    {
      key: "score",
      label: t("info.score"),
      score: true,
      title: detail.score ? `${f.score(detail.score)} / 10` : "—",
      value: detail.score ? (
        <span className="inline-flex items-center gap-1.5">
          <Star aria-hidden className="size-4 fill-rank-gold text-rank-gold" />
          <span className="text-title-md text-ink">{f.score(detail.score)}</span>
          <span className="text-caption font-semibold text-ink-subtle">/ 10</span>
        </span>
      ) : (
        "—"
      ),
    },
    { key: "favourites", label: t("info.favourites"), value: detail.favourites != null ? f.number(detail.favourites) : "—", title: "" },
    { key: "studio", label: t("info.studio"), value: detail.studios.join(", ") || "—", title: detail.studios.join(", ") },
    { key: "duration", label: t("info.duration"), value: detail.duration ? t("info.minutes", { n: detail.duration }) : "—", title: "" },
  ];
  return (
    <section
      id="info"
      tabIndex={-1}
      className={cn(
        "relative isolate grid scroll-mt-24 gap-x-5 gap-y-6 overflow-hidden rounded-lg border border-line bg-surface-100 p-4 outline-none sm:gap-x-6 sm:p-6 columns:gap-x-8 columns:p-8",
        "grid-cols-[6.5rem_minmax(0,1fr)] [grid-template-areas:'cover_head'_'panel_panel'_'body_body'] sm:grid-cols-[10rem_minmax(0,1fr)]",
        "columns:grid-cols-[var(--grid-anime-info)] columns:grid-rows-[auto_1fr] columns:[grid-template-areas:'cover_head_panel'_'cover_body_panel']",
      )}
      aria-label={t("info.label")}
      data-testid="info-card"
    >
      {detail.bannerUrl && (
        <div aria-hidden className="absolute inset-0 -z-10">
          <ArtImage src={detail.bannerUrl} sizes="100vw" className="object-top opacity-35" />
          <div className="absolute inset-0 bg-linear-to-b from-surface-100/35 via-surface-100/75 to-surface-100" />
        </div>
      )}
      <div className="self-start [grid-area:cover]">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} className="rounded-md shadow-card" />
      </div>

      <div className="min-w-0 space-y-3 self-center [grid-area:head] columns:self-start">
        <h1 className="text-title-lg break-words sm:text-display-md columns:text-display-lg">{detail.title}</h1>
        {detail.genres.length > 0 && (
          <ul aria-label={t("info.genres")} className="flex flex-wrap gap-1.5">
            {detail.genres.map((g) => (
              <li key={g}>
                <span className="inline-flex h-7 items-center rounded-full border border-line bg-surface-200 px-3 text-caption font-semibold text-ink-muted">
                  {g}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-w-0 self-start rounded-lg border border-line bg-surface-200/60 p-4 sm:p-5 [grid-area:panel]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="h-7 border-line-strong px-3 text-caption" data-testid="format-badge">
            {code("format", detail.format)}
          </Badge>
          <Badge variant={detail.status === "RELEASING" ? "live" : "outline"} className="h-7 px-3 text-caption" data-testid="status-badge">
            {detail.status === "RELEASING" && <span aria-hidden className="size-1.5 rounded-full bg-success" />}
            {code("status", detail.status)}
          </Badge>
        </div>
        <dl className="mt-4 divide-y divide-line" data-testid="info-facts">
          {facts.map((fact) => (
            <div key={fact.key} className={cn("flex items-center justify-between gap-4", fact.score ? "py-3" : "py-2.5")}>
              <dt className="shrink-0 text-body-sm text-ink-subtle">{fact.label}</dt>
              <dd className="min-w-0 truncate text-right text-body-sm font-semibold text-ink" title={fact.title || undefined}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="min-w-0 [grid-area:body]">
        <div className="mb-5 flex flex-wrap items-center gap-3">{actions}</div>
        {detail.description && <p className="max-w-[80ch] text-body whitespace-pre-line text-ink-muted">{detail.description}</p>}
        {detail.status === "RELEASING" && detail.nextEpisode && (
          <p className="mt-5 text-caption text-ink-muted" data-testid="next-episode">
            {t("player.nextEpisode")}{" · "}
            <time dateTime={detail.nextEpisode.airingAt} className="font-semibold text-ink">
              {t("player.nextAiring", { n: detail.nextEpisode.episode, date: f.slashDateTime(detail.nextEpisode.airingAt) })}
            </time>
          </p>
        )}
      </div>
    </section>
  );
}

export async function CompactAnimeInfo({ detail, actions }: { detail: MediaDetailData; actions?: React.ReactNode }) {
  const { t, code } = await getI18n();
  return (
    <section id="info" tabIndex={-1} data-testid="info-card" className="flex scroll-mt-24 items-start gap-4 rounded-lg border border-line bg-surface-100 p-4 sm:gap-5">
      <div className="w-16 shrink-0 sm:w-20">
        <CoverImage src={detail.coverUrl} alt="" width={100} />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="text-title-lg">{detail.title}</h1>
        <p className="mt-1 text-caption text-ink-subtle">
          {[code("format", detail.format), detail.seasonYear, code("status", detail.status)].filter(Boolean).join(" · ")}
        </p>
        {detail.description && <p className="mt-2 line-clamp-2 text-body-sm text-ink-muted">{detail.description}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Link href={animeHref(detail.anilistId)} className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-brand hover:underline">
            <Info aria-hidden className="size-4" /> {t("watch.details")}
          </Link>
          {actions}
        </div>
      </div>
    </section>
  );
}
