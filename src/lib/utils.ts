import { createCn } from "cn/config";

/**
 * Unione delle classi Tailwind con i token del design system (task 007): senza
 * questa estensione `text-body`, `text-caption`… sembrerebbero colori e
 * cancellerebbero il colore del testo nella stessa chiamata.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: ["display-xl", "display-lg", "display-md", "title-lg", "title-md", "title-sm", "lead", "ui", "body", "body-sm", "caption", "mini", "micro", "overline", "stat", "rank"],
      shadow: ["card", "pop", "hero"],
      spacing: ["gutter", "header", "poster", "poster-sm", "rail-right"],
      animate: ["sheen"],
    },
    classGroups: {
      "text-gradient": ["text-gradient"],
    },
  },
});
