/**
 * Node contract-test adapter: binds an in-memory KV map and a Map-backed rate
 * limiter to the shared router in worker/src/router.ts.
 */
import {
  handleRequest,
  type RateLimitOutcome,
  type RouterConfig,
} from "../worker/src/router.ts";

export type MemoryKv = Map<string, string>;

export type TestEnv = {
  kv: MemoryKv;
  MODE?: string;
  REQUIRE_CLIENT_ID?: string;
  RATE_LIMIT_ENABLED?: string;
  RATE_LIMIT_PER_MINUTE?: string;
  RATE_LIMIT_PER_DAY?: string;
  CACHE_MAX_AGE?: string;
};

const testBuckets = new Map<string, number>();

function testRateLimit(
  ip: string,
  perMinute: number,
  perDay: number,
): RateLimitOutcome {
  const now = Math.floor(Date.now() / 1000);
  const mk = `m:${ip}:${Math.floor(now / 60)}`;
  const dk = `d:${ip}:${Math.floor(now / 86400)}`;
  const mc = testBuckets.get(mk) ?? 0;
  const dc = testBuckets.get(dk) ?? 0;
  if (mc >= perMinute)
    return { ok: false, retryAfter: 60, remainingMinute: 0, remainingDay: Math.max(0, perDay - dc) };
  if (dc >= perDay)
    return { ok: false, retryAfter: 3600, remainingMinute: Math.max(0, perMinute - mc), remainingDay: 0 };
  testBuckets.set(mk, mc + 1);
  testBuckets.set(dk, dc + 1);
  return {
    ok: true,
    retryAfter: 0,
    remainingMinute: Math.max(0, perMinute - mc - 1),
    remainingDay: Math.max(0, perDay - dc - 1),
  };
}

export function resetTestRateLimits(): void {
  testBuckets.clear();
}

function boolEnv(value: string | undefined, fallback: boolean): boolean {
  return value === undefined || value === "" ? fallback : value === "true" || value === "1";
}

function intEnv(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export async function handleTestRequest(
  request: Request,
  env: TestEnv,
): Promise<Response> {
  const mode = env.MODE ?? "selfhost";
  const config: RouterConfig = {
    mode,
    requireClientId: boolEnv(env.REQUIRE_CLIENT_ID, mode === "official"),
    rateLimitEnabled: boolEnv(env.RATE_LIMIT_ENABLED, mode === "official"),
    perMinute: intEnv(env.RATE_LIMIT_PER_MINUTE, 30),
    perDay: intEnv(env.RATE_LIMIT_PER_DAY, 500),
    cacheMaxAge: intEnv(env.CACHE_MAX_AGE, 300),
  };
  return handleRequest(request, {
    cacheKey: env.kv,
    store: {
      getText: async (key: string): Promise<string | null> => env.kv.get(key) ?? null,
      getJson: async <T,>(key: string): Promise<T | null> => {
        const raw = env.kv.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      },
    },
    rateLimiter: {
      check: async (req, perMinute, perDay) => {
        const ip =
          req.headers.get("CF-Connecting-IP") ||
          req.headers.get("X-Forwarded-For") ||
          "test";
        return testRateLimit(ip, perMinute, perDay);
      },
    },
    config,
  });
}
