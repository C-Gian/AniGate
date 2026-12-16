import { createCn } from "cn/config";

/**
 * Unione delle classi Tailwind con i token del design system (task 007): senza
 * questa estensione `text-body`, `text-caption`… sembrerebbero colori e
 * cancellerebbero il colore del testo nella stessa chiamata.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: ["display-xl", "display-lg", "title-lg", "title-md", "title-sm", "body", "body-sm", "caption", "overline", "stat", "rank"],
      shadow: ["card", "pop", "hero"],
      spacing: ["header", "poster", "poster-sm", "rail-left", "rail-right"],
      animate: ["sheen"],
    },
    classGroups: {
      "text-gradient": ["text-gradient"],
    },
  },
});
