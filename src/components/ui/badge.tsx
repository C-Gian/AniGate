import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Etichette (task 007): punteggio, stato, conteggi, tag di sezione. I colori
 * di stato vanno sempre con una parola o un'icona.
 */
const badgeVariants = cva(
  "inline-flex h-[22px] w-fit shrink-0 items-center justify-center gap-1.5 rounded-full border border-transparent px-2 text-[11px] leading-none font-bold tracking-[.02em] whitespace-nowrap tabular-nums [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-surface-200 text-ink",
        glass: "glass text-ink",
        outline: "border-line-strong text-ink-muted",
        accent: "bg-brand text-on-brand",
        current: "border-brand bg-brand-soft text-ink",
        live: "border-success-line bg-success-soft text-success",
        hot: "bg-hot/15 text-[10px] tracking-[.08em] text-hot uppercase",
        new: "bg-brand-soft text-[10px] tracking-[.08em] text-brand uppercase",
        danger: "bg-danger/15 text-danger",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
