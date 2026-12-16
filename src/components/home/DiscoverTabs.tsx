"use client";

import Link from "next/link";
import { useState } from "react";
import { moreLinkClass } from "@/components/media/Section";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Tab = { value: string; label: string; href: string; content: React.ReactNode };

/** Discover (task 006, aspetto task 007): schede segmentate Season / Popular / Top rated; "Vedi tutti" segue la scheda attiva. */
export function DiscoverTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.value ?? "");
  const current = tabs.find((t) => t.value === active) ?? tabs[0];
  return (
    <Tabs value={active} onValueChange={setActive}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label="Discover">
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {current && (
          <Link href={current.href} className={moreLinkClass} data-testid="discover-more">
            Vedi tutti →
          </Link>
        )}
      </div>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value} forceMount hidden={t.value !== active}>
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
