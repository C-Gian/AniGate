import Image from "next/image";
import { cn } from "@/lib/utils";

/** Marchio AniStream (asset locale) + wordmark: "Ani" in `ink`, "Stream" in accento, 800, −0.02em. */
export function Logo({ className, wordmarkClassName }: { className?: string; wordmarkClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image src="/logo.svg" alt="" width={28} height={28} loading="eager" className="size-7 shrink-0" />
      <span className={cn("text-[17px] leading-none font-extrabold tracking-[-0.02em] text-ink", wordmarkClassName)}>
        Ani<span className="text-brand">Stream</span>
      </span>
    </span>
  );
}
