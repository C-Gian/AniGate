const URI_ATTRIBUTE = /URI="([^"]*)"/g;

function toAbsolute(ref: string, base: URL): string | null {
  try {
    const resolved = new URL(ref, base);
    return resolved.protocol === "http:" || resolved.protocol === "https:"
      ? resolved.href
      : null;
  } catch {
    return null;
  }
}

export function isPlaylist(url: URL, contentType: string | null): boolean {
  return (
    (contentType ?? "").toLowerCase().includes("mpegurl") ||
    url.pathname.toLowerCase().endsWith(".m3u8")
  );
}

/**
 * Riscrive ogni URI (righe e attributi URI="...") di una playlist HLS
 * in un path firmato verso il proxy. URI non http(s) (es. data:) restano invariati.
 */
export function rewritePlaylist(
  text: string,
  baseUrl: string | URL,
  toProxy: (absoluteUrl: string) => string,
): string {
  const base = typeof baseUrl === "string" ? new URL(baseUrl) : baseUrl;
  const rewrite = (ref: string): string => {
    const abs = toAbsolute(ref, base);
    return abs ? toProxy(abs) : ref;
  };

  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed === "") return line;
      if (trimmed.startsWith("#")) {
        return line.replace(URI_ATTRIBUTE, (_match, ref: string) => `URI="${rewrite(ref)}"`);
      }
      return rewrite(trimmed);
    })
    .join("\n");
}
