import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { fieldClass } from "./input"

/**
 * Select del design system (task 007) su `<select>` nativo: stessa scatola
 * dei campi, valore e chevron. Nativo perché funziona nei form GET senza
 * JavaScript e con tastiera e lettori di schermo.
 */
function NativeSelect({ className, wrapperClassName, ...props }: React.ComponentProps<"select"> & { wrapperClassName?: string }) {
  return (
    <span data-slot="native-select" className={cn("relative block", wrapperClassName)}>
      <select className={cn(fieldClass, "cursor-pointer appearance-none pr-9 [&>option]:bg-surface-100", className)} {...props} />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-subtle" />
    </span>
  )
}

export { NativeSelect }
