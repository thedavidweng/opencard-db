/**
 * Thin Cloudflare Workers adapter: all routing lives in ./router.ts; this file
 * only binds platform primitives (KV with cacheTtl, the per-colo Cache API and
 * the isolate rate limiter) to the router's CatalogStore / RateLimiter ports.
 */
import { checkRateLimit } from "./rate-limit.ts";
import {
  errorBody,
  handleRequest,
  json,
  type CatalogStore,
} from "./router.ts";
// Env comes from .cloudflare/types/index.d.ts, generated from cloudflare.config.ts by
// `bun run types` (Cloudflare's recommended practice: never hand-write Env).

function boolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

function intEnv(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function kvStore(kv: KVNamespace): CatalogStore {
  return {
    async getText(key: string): Promise<string | null> {
      return kv.get(key, { type: "text", cacheTtl: 60 });
    },
    async getJson<T>(key: string): Promise<T | null> {
      const raw = await kv.get(key, { type: "text", cacheTtl: 60 });
      if (!raw) return null;
      return JSON.parse(raw) as T;
    },
  };
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    try {
      const mode = env.MODE ?? "selfhost";
      const waitUntil = ctx.waitUntil.bind(ctx);
      return await handleRequest(request, {
        cacheKey: env.OPENCARD_KV,
        store: kvStore(env.OPENCARD_KV),
        rateLimiter: {
          check: (req, perMinute, perDay) =>
            checkRateLimit(req, perMinute, perDay, waitUntil),
        },
        responseCache: caches.default,
        waitUntil,
        config: {
          mode,
          requireClientId: boolEnv(env.REQUIRE_CLIENT_ID, mode === "official"),
          rateLimitEnabled: boolEnv(
            env.RATE_LIMIT_ENABLED,
            mode === "official",
          ),
          perMinute: intEnv(env.RATE_LIMIT_PER_MINUTE, 30),
          perDay: intEnv(env.RATE_LIMIT_PER_DAY, 500),
          cacheMaxAge: intEnv(env.CACHE_MAX_AGE, 300),
        },
      });
    } catch (err) {
      console.error(err);
      return json(errorBody("internal_error", "Internal server error"), 500, {
        "Cache-Control": "no-store",
      });
    }
  },
};
