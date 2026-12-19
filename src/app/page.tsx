import { CalendarClock, Trophy } from "lucide-react";
import { Suspense } from "react";
import { HeroFrame } from "@/components/home/HeroFrame";
import { Section } from "@/components/media/Section";
import { HeroSkeleton, PosterGridSkeleton, PosterRowSkeleton, RowsSkeleton, ScheduleSkeleton, StillGridSkeleton } from "@/components/states/Skeletons";
import { Badge } from "@/components/ui/badge";
import { searchHref } from "@/lib/links";
import { getI18n } from "@/i18n/server";
import { AppLoader } from "@/components/brand/AppLoader";
import { homeWarmup } from "@/server/warmup";
import { requireUser } from "@/server/account/current";
import {
  ComingSoonSection,
  ContinueWatchingSection,
  DiscoverSection,
  HeroSection,
  LatestEpisodesSection,
  ScheduleSection,
  TopAnimeSection,
  TrendingSection,
} from "./_sections/home";

/**
 * Home (task 006, aspetto task 007), dall'alto in basso: hero a tutta
 * larghezza sotto l'header, continua a guardare (sovrapposto alla sfumatura
 * del banner), trending, discover + top anime, schedule, coming soon (task 009:
 * niente footer; i suoi link restano raggiungibili dai "See all" e dalla ricerca). Ogni sezione carica e fallisce da sola.
 */
async function AfterWarmup({ ready, children }: { ready: Promise<void>; children: React.ReactNode }) {
  await ready;
  return children;
}

export default async function HomePage() {
  await requireUser();
  const { t } = await getI18n();
  const page = (
    <>
      <Suspense
        fallback={
          <HeroFrame>
            <HeroSkeleton />
          </HeroFrame>
        }
      >
        <HeroSection />
      </Suspense>

      <div className="relative -mt-12 flex flex-col gap-12">
        <Section id="h-continue" title={t("home.continue")}>
          <Suspense fallback={<StillGridSkeleton label="loading.continue" />}>
            <ContinueWatchingSection />
          </Suspense>
        </Section>

        <Section id="h-latest" title={t("home.latest")}>
          <Suspense fallback={<PosterRowSkeleton />}><LatestEpisodesSection /></Suspense>
        </Section>

        <Section
          id="h-trending"
          title={t("home.trending")}
          tag={<Badge variant="outline" className="h-5 border-hot text-micro tracking-[.08em] text-hot">HOT</Badge>}
          moreHref={searchHref({ sort: "TRENDING_DESC" })}
        >
          <Suspense fallback={<PosterRowSkeleton />}>
            <TrendingSection />
          </Suspense>
        </Section>

        <div className="grid gap-12 columns:grid-cols-[var(--grid-main-rail)] columns:gap-8">
          <Section id="h-discover" title={t("home.discover")}>
            <Suspense fallback={<PosterGridSkeleton count={18} />}>
              <DiscoverSection />
            </Suspense>
          </Section>
          <Section
            id="h-top"
            title={
              <span className="inline-flex items-center gap-2">
                <Trophy aria-hidden className="size-5 text-rank-gold" />
                {t("home.top")}
              </span>
            }
          >
            <Suspense fallback={<RowsSkeleton rows={10} compact />}>
              <TopAnimeSection />
            </Suspense>
          </Section>
        </div>

        <div id="schedule" className="scroll-mt-24">
          <Section id="h-schedule" title={t("home.schedule")} icon={CalendarClock} note={t("schedule.note")}>
            <Suspense fallback={<ScheduleSkeleton />}>
              <ScheduleSection />
            </Suspense>
          </Section>
        </div>

        <Section
          id="h-coming"
          title={t("home.coming")}
          tag={<Badge variant="outline" className="h-5 border-brand text-micro tracking-[.08em] text-brand">{t("home.comingTag")}</Badge>}
          moreHref={searchHref({ status: "NOT_YET_RELEASED", sort: "POPULARITY_DESC" })}
        >
          <Suspense fallback={<PosterRowSkeleton />}>
            <ComingSoonSection />
          </Suspense>
        </Section>
      </div>
    </>
  );
  // Task 010: primo avvio a cache vuota, prima che ci siano dati da mettere
  // negli skeleton: il loader dell'app al centro, poi la home come sempre.
  const warming = homeWarmup();
  if (!warming) return page;
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[60vh] place-items-center">
          <AppLoader size={112} withName />
        </div>
      }
    >
      <AfterWarmup ready={warming}>{page}</AfterWarmup>
    </Suspense>
  );
}
