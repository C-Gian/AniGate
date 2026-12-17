import { CalendarClock, Trophy } from "lucide-react";
import { Suspense } from "react";
import { HeroFrame } from "@/components/home/HeroFrame";
import { Section } from "@/components/media/Section";
import { HeroSkeleton, PosterGridSkeleton, PosterRowSkeleton, RowsSkeleton, ScheduleSkeleton, StillGridSkeleton } from "@/components/states/Skeletons";
import { Badge } from "@/components/ui/badge";
import { searchHref } from "@/lib/links";
import { requireUser } from "@/server/account/current";
import {
  ComingSoonSection,
  ContinueWatchingSection,
  DiscoverSection,
  HeroSection,
  ScheduleSection,
  TopAnimeSection,
  TrendingSection,
} from "./_sections/home";

/**
 * Home (task 006, aspetto task 007), dall'alto in basso: hero a tutta
 * larghezza sotto l'header, continua a guardare (sovrapposto alla sfumatura
 * del banner), trending, discover + top anime, schedule, coming soon (il
 * footer è nel layout). Ogni sezione carica e fallisce da sola.
 */
export default async function HomePage() {
  await requireUser();
  return (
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
        <Section id="h-continue" title="Continua a guardare">
          <Suspense fallback={<StillGridSkeleton label="Carico i tuoi episodi…" />}>
            <ContinueWatchingSection />
          </Suspense>
        </Section>

        <Section
          id="h-trending"
          title="Trending now"
          tag={<Badge variant="outline" className="h-5 border-hot text-[10px] tracking-[.08em] text-hot">HOT</Badge>}
          moreHref={searchHref({ sort: "TRENDING_DESC" })}
        >
          <Suspense fallback={<PosterRowSkeleton />}>
            <TrendingSection />
          </Suspense>
        </Section>

        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_var(--spacing-rail-right)] lg:gap-8">
          <Section id="h-discover" title="Discover">
            <Suspense fallback={<PosterGridSkeleton count={18} />}>
              <DiscoverSection />
            </Suspense>
          </Section>
          <Section id="h-top" title="Top anime" icon={Trophy}>
            <Suspense fallback={<RowsSkeleton rows={10} tall />}>
              <TopAnimeSection />
            </Suspense>
          </Section>
        </div>

        <div id="schedule" className="scroll-mt-24">
          <Section id="h-schedule" title="Schedule" icon={CalendarClock} note="Orari nell'ora locale di questo computer">
            <Suspense fallback={<ScheduleSkeleton />}>
              <ScheduleSection />
            </Suspense>
          </Section>
        </div>

        <Section
          id="h-coming"
          title="Coming soon"
          tag={<Badge variant="outline" className="h-5 border-brand text-[10px] tracking-[.08em] text-brand">IN ARRIVO</Badge>}
          moreHref={searchHref({ status: "NOT_YET_RELEASED", sort: "POPULARITY_DESC" })}
        >
          <Suspense fallback={<PosterRowSkeleton />}>
            <ComingSoonSection />
          </Suspense>
        </Section>
      </div>
    </>
  );
}
