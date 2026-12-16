"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Switch as SwitchPrimitive } from "radix-ui"

/**
 * Interruttore (task 007): spento `bg-400`, acceso accento con pomello `on-brand`.
 * `size="sm"` (task 008): versione piccola per le righe compatte (opzioni del player).
 */
function Switch({ className, size = "default", ...props }: React.ComponentProps<typeof SwitchPrimitive.Root> & { size?: "default" | "sm" }) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "group/switch peer inline-flex h-5 w-9 shrink-0 data-[size=sm]:h-4 data-[size=sm]:w-7 cursor-pointer items-center rounded-full border border-line-control p-0.5 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=unchecked]:bg-surface-400",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-3.5 rounded-full bg-ink transition-transform duration-150 group-data-[size=sm]/switch:size-2.5 data-[state=checked]:translate-x-4 data-[state=checked]:bg-on-brand group-data-[size=sm]/switch:data-[state=checked]:translate-x-3"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
