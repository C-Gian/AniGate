import * as React from "react"
import { cn } from "@/lib/utils"

/** Classi comuni dei campi (input e select): `control-h`, bordo `line-control`, focus con alone accento. */
const fieldClass =
  "h-10 w-full min-w-0 rounded-md border border-line-control bg-surface-200 px-3 text-body text-ink transition-[border-color,box-shadow] duration-150 outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-danger"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        fieldClass,
        "file:mr-3 file:h-7 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-300 file:px-3 file:text-body-sm file:font-semibold file:text-ink",
        type === "file" && "h-auto py-1.5",
        className
      )}
      {...props}
    />
  )
}

export { Input, fieldClass }
