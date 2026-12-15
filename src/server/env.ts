import { z } from "zod";

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const EnvSchema = z.object({
  PROXY_SIGNING_SECRET: z
    .string({ error: "PROXY_SIGNING_SECRET mancante" })
    .min(32, "PROXY_SIGNING_SECRET deve avere almeno 32 caratteri"),
  OUTBOUND_UA: z
    .string({ error: "OUTBOUND_UA mancante" })
    .min(1, "OUTBOUND_UA mancante"),
  OUTBOUND_PROXY: z.preprocess(emptyToUndefined, z.url().optional()),
  ANISTREAM_MOCK: z.preprocess(emptyToUndefined, z.enum(["0", "1"]).optional()),
});

export type Env = z.infer<typeof EnvSchema>;

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/** Legge e valida le variabili server. Mai importare da codice client. */
export function getEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new EnvError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  return parsed.data;
}

export function isMockMode(): boolean {
  return process.env.ANISTREAM_MOCK === "1";
}
