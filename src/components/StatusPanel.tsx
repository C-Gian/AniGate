import { SearchX } from "lucide-react";
import Link from "next/link";
import { T } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";

type Props = { title: string; message: string; showHome?: boolean };

/** Pagina intera di stato (non trovato, non disponibile): mai schermate bianche. */
export function StatusPanel({ title, message, showHome = true }: Props) {
  return (
    <div className="mx-auto my-16 flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-surface-200 text-ink-muted">
        <SearchX className="size-6" />
      </span>
      <h1 className="text-title-lg">{title}</h1>
      <p className="text-ink-muted">{message}</p>
      {showHome && (
        <Button asChild variant="soft" className="mt-2">
          <Link href="/">
            <T k="common.backHome" />
          </Link>
        </Button>
      )}
    </div>
  );
}
