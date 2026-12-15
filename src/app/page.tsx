import { Suspense } from "react";
import { Section } from "@/components/media/Section";
import { LoadingState } from "@/components/states/StateBlocks";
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
 * Home (task 006), dall'alto in basso: hero, continua a guardare, trending,
 * discover + top anime, schedule, coming soon (il footer è nel layout). Ogni
 * sezione carica e fallisce da sola.
 */
export default async function HomePage() {
  await requireUser();
  return (
    <div className="space-y-10">
      <Suspense fallback={<LoadingState text="Carico i titoli in evidenza…" />}>
        <HeroSection />
      </Suspense>

      <Section id="h-continue" title="Continua a guardare">
        <Suspense fallback={<LoadingState />}>
          <ContinueWatchingSection />
        </Suspense>
      </Section>

      <Section id="h-trending" title="Trending now" moreHref={searchHref({ sort: "TRENDING_DESC" })}>
        <Suspense fallback={<LoadingState />}>
          <TrendingSection />
        </Suspense>
      </Section>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section id="h-discover" title="Discover">
            <Suspense fallback={<LoadingState />}>
              <DiscoverSection />
            </Suspense>
          </Section>
        </div>
        <Section id="h-top" title="Top anime">
          <Suspense fallback={<LoadingState />}>
            <TopAnimeSection />
          </Suspense>
        </Section>
      </div>

      <div id="schedule" className="scroll-mt-4">
        <Section id="h-schedule" title="Schedule">
          <Suspense fallback={<LoadingState />}>
            <ScheduleSection />
          </Suspense>
        </Section>
      </div>

      <Section id="h-coming" title="Coming soon" moreHref={searchHref({ status: "NOT_YET_RELEASED", sort: "POPULARITY_DESC" })}>
        <Suspense fallback={<LoadingState />}>
          <ComingSoonSection />
        </Suspense>
      </Section>
    </div>
  );
}
