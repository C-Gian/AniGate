import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Marchio AniGate (task 010): icona dell'app in piccolo (`public/brand/logo.png`,
 * generata da `pnpm icons` da `docs/brand/app-icon.png`) + wordmark: "Ani" in
 * `ink`, "Gate" in accento, 800, −0.02em. Stesso posto e stesso link di prima.
 */
export function Logo({ className, wordmarkClassName }: { className?: string; wordmarkClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image src="/brand/logo.png" alt="" width={28} height={28} loading="eager" className="size-7 shrink-0" data-testid="logo-icon" />
      <span className={cn("text-[17px] leading-none font-extrabold tracking-[-0.02em] text-ink", wordmarkClassName)}>
        Ani<span className="text-brand">Gate</span>
      </span>
    </span>
  );
}
