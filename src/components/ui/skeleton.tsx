import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Skeleton (task 007): forma finale di ciò che arriva, con sheen `bg-200` →
 * `bg-300` di 1,4 s (fermo con prefers-reduced-motion). Decorativo.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="skeleton"
      className={cn(
        "block animate-sheen rounded-sm bg-[linear-gradient(90deg,var(--bg-200)_0%,var(--bg-300)_40%,var(--bg-200)_80%)] bg-size-[200%_100%]",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
