"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { takeProgressSaved } from "@/lib/progress-saved";

/**
 * Task 008: la cache del router tiene le pagine per 30 s. Lasciando un
 * episodio dopo aver salvato la posizione, la pagina nuova si ricarica:
 * "Continua a guardare" aggiornato. Task 013: era la parte di SyncRefresher
 * che non riguardava la sync (eliminata).
 */
export function LeavePlayerRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const previousPath = useRef(pathname);

  useEffect(() => {
    const leftPlayer = previousPath.current.startsWith("/watch/") && previousPath.current !== pathname;
    previousPath.current = pathname;
    if (leftPlayer && takeProgressSaved()) router.refresh();
  }, [pathname, router]);

  return null;
}
