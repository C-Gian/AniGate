import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/**
 * Pulsanti del design system (task 007): pillole; un solo `primary` (bianco)
 * per vista. `secondary` è vetro e va solo sopra immagini o video; sulle
 * superfici piatte si usa `soft`. `danger` solo per azioni distruttive.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-transparent font-semibold whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 ease-out select-none active:scale-[.98] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  {
    variants: {
      variant: {
        primary: "bg-primary text-on-primary hover:bg-ink-muted",
        secondary: "glass border-line-strong text-ink hover:bg-surface-300",
        soft: "border-line bg-surface-200 text-ink hover:bg-surface-300 aria-expanded:bg-surface-300",
        ghost: "text-ink-muted hover:bg-surface-200 hover:text-ink aria-expanded:bg-surface-200 aria-expanded:text-ink",
        accent: "bg-brand text-on-brand hover:bg-brand-hover",
        danger: "border-danger/60 text-danger hover:bg-danger/10",
      },
      size: {
        default: "h-10 px-[18px] text-body",
        sm: "h-8 gap-1.5 px-3 text-body-sm [&_svg:not([class*='size-'])]:size-4",
        lg: "h-12 px-6 text-body",
        icon: "size-10",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "soft",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "soft",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
