import { Search } from "lucide-react";
import Form from "next/form";
import { getI18n } from "@/i18n/server";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Ricerca per titolo col parametro `query` della libreria To:Tally (task 014), nella scheda aperta. */
export async function WatchlistSearch({ state, query, action = "/watchlist" }: { state?: string; query: string; action?: string }) {
  const { t } = await getI18n();
  return (
    <Form action={action} className="flex gap-2" role="search">
      {state && <input type="hidden" name="state" value={state} />}
      <span className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
        <input
          type="search"
          name="q"
          maxLength={100}
          defaultValue={query}
          aria-label={t("watchlist.search")}
          placeholder={t("watchlist.searchPlaceholder")}
          className={cn(fieldClass, "w-56 pl-9")}
        />
      </span>
      <Button type="submit" variant="soft">
        {t("watchlist.searchGo")}
      </Button>
    </Form>
  );
}
