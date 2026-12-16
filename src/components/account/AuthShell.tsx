import { Logo } from "@/components/layout/Logo";

/**
 * Cornice delle pagine senza sessione (task 007): scheda di vetro centrata,
 * 420px, su uno sfondo decorativo fatto solo di gradienti CSS (il muro di
 * poster del design richiederebbe immagini che qui non ci sono).
 */
export function AuthShell({ title, description, children, wide = false }: { title: string; description: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-14rem)] items-center justify-center py-8">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-xl">
        <span className="absolute -top-24 left-[10%] size-[420px] rounded-full bg-brand/20 blur-[110px]" />
        <span className="absolute right-[5%] -bottom-32 size-[380px] rounded-full bg-info/15 blur-[110px]" />
        <span className="absolute inset-0 bg-[linear-gradient(to_right,var(--line)_1px,transparent_1px),linear-gradient(to_bottom,var(--line)_1px,transparent_1px)] mask-radial-from-10% mask-radial-to-70% bg-[size:56px_56px] opacity-60" />
      </div>
      <div className={`w-full ${wide ? "max-w-xl" : "max-w-[420px]"} space-y-6 rounded-xl border border-line-strong bg-surface-100/85 p-6 shadow-pop backdrop-blur-xl sm:p-8`}>
        <div className="space-y-4">
          <Logo />
          <div className="space-y-1.5">
            <h1 className="text-title-lg">{title}</h1>
            <div className="text-body-sm text-ink-muted">{description}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
