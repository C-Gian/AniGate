"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Tabs as TabsPrimitive } from "radix-ui"

/**
 * Schede (task 007): un solo stile, la pillola segmentata. Segmento attivo
 * bianco (`primary`), inattivi `ink-muted` sul binario `bg-100`. `size="lg"`
 * per gli switch di pagina (liste della watchlist).
 */
function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-4", className)} {...props} />
}

function TabsList({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & { size?: "default" | "lg" }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-size={size}
      className={cn(
        "group/tabs-list inline-flex w-fit max-w-full items-center gap-0.5 overflow-x-auto scrollbar-none rounded-full border border-line bg-surface-100 p-[3px] text-ink-muted",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-body-sm font-semibold whitespace-nowrap transition-colors duration-150 ease-out group-data-[size=lg]/tabs-list:h-[34px] group-data-[size=lg]/tabs-list:px-4 hover:text-ink disabled:pointer-events-none disabled:opacity-45 data-[state=active]:bg-primary data-[state=active]:text-on-primary [&_svg]:size-4",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn("flex-1 outline-none", className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
