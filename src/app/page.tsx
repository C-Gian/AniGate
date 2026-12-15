import { Suspense } from "react";
import { Section } from "@/components/media/Section";
import { requireUser } from "@/server/account/current";
import { LoadingState } from "@/components/states/StateBlocks";
import {
  ContinueWatchingSection,
  PopularSection,
  SeasonalSection,
  TrendingSection,
  UpcomingSection,
} from "./_sections/home";

export default async function HomePage() {
  await requireUser();
  const sections = [
    { id: "continue", title: "Continua a guardare", Body: ContinueWatchingSection },
    { id: "trending", title: "Trending", Body: TrendingSection },
    { id: "seasonal", title: "Stagionali", Body: SeasonalSection },
    { id: "popular", title: "Più popolari", Body: PopularSection },
    { id: "upcoming", title: "In uscita", Body: UpcomingSection },
  ];
  return (
    <div className="space-y-8">
      {sections.map(({ id, title, Body }) => (
        <Section key={id} id={`h-${id}`} title={title}>
          <Suspense fallback={<LoadingState />}>
            <Body />
          </Suspense>
        </Section>
      ))}
    </div>
  );
}
