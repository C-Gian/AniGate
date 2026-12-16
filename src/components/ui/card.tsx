import * as React from "react"
import { cn } from "@/lib/utils"

/** Card del design system (task 007): `bg-100`, bordo `line`, raggio `lg`, padding 24px. */
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn("flex flex-col gap-5 rounded-lg border border-line bg-surface-100 p-5 sm:p-6", className)}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex flex-wrap items-start justify-between gap-3", className)} {...props} />
}

function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 data-slot="card-title" className={cn("text-title-md text-ink", className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-body text-ink-muted", className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardDescription }
