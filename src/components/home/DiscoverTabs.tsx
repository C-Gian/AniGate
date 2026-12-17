"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { moreLinkClass } from "@/components/media/Section";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Tab = { value: string; label: string; href: string; content: React.ReactNode };

/** Discover (task 006, aspetto task 007): schede segmentate Season / Popular / Top rated; "Vedi tutti" segue la scheda attiva. */
export function DiscoverTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.value ?? "");
  const { t } = useI18n();
  const current = tabs.find((tab) => tab.value === active) ?? tabs[0];
  return (
    <Tabs value={active} onValueChange={setActive}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label={t("home.discover")}>
          {tabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {current && (
          <Link href={current.href} className={moreLinkClass} data-testid="discover-more">
            {t("common.seeAll")}
          </Link>
        )}
      </div>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} forceMount hidden={tab.value !== active}>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
