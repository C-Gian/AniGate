"use client";

import { useEffect } from "react";

/**
 * Pulsante Info del carousel (task 009): all'apertura porta la card info in
 * vista e le dà il focus. Serve anche dopo il redirect da /anime/<id>, dove
 * l'ancora #info non basta.
 */
export function ScrollToInfo() {
  useEffect(() => {
    const card = document.getElementById("info");
    if (!card) return;
    card.scrollIntoView({ block: "start" });
    card.focus({ preventScroll: true });
  }, []);
  return null;
}
