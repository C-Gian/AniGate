"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Switch as SwitchPrimitive } from "radix-ui"

/** Interruttore (task 007): spento `bg-400`, acceso accento con pomello `on-brand`. */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-line-control p-0.5 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=unchecked]:bg-surface-400",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-3.5 rounded-full bg-ink transition-transform duration-150 data-[state=checked]:translate-x-4 data-[state=checked]:bg-on-brand"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
