export const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

export function setTestEnv(): void {
  process.env.PROXY_SIGNING_SECRET = TEST_SECRET;
  process.env.OUTBOUND_UA = "AniStreamTest/1.0";
  delete process.env.OUTBOUND_PROXY;
}
