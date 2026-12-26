import {
  clearCatalogCache as clearReadModelCache, readCardById, readCardPage, readMeta,
  readPublicIndex, readSearchPage, type CatalogStore,
} from "./catalog-read-model.ts";
import {
  DEFAULT_CARD_IMAGE_PATH,
  defaultCardImageUrl,
  withDefaultCardImage,
  withDefaultCardImages,
} from "./card-image.ts";
import { hasClientIdentification } from "./client-id.ts";
import {
  DEFAULT_CARD_CONTENT_TYPE,
  DEFAULT_CARD_WEBP_BASE64,
} from "./default-card-asset.ts";
import { matchesFilters, parseFilters, parsePagination, type CardFilters } from "./query-planner.ts";

const DEFAULT_CARD_BYTES = Uint8Array.from(atob(DEFAULT_CARD_WEBP_BASE64), (c) => c.charCodeAt(0));

export type { CatalogStore };
export { matchesFilters, parseFilters, parsePagination, type CardFilters };

export type RateLimitOutcome = { ok: boolean; retryAfter?: number; remainingMinute: number; remainingDay: number };

export interface RateLimiter {
  check(request: Request, perMinute: number, perDay: number): Promise<RateLimitOutcome>;
}

export interface ResponseCache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

export interface RouterConfig {
  mode: string;
  requireClientId: boolean;
  rateLimitEnabled: boolean;
  perMinute: number;
  perDay: number;
  cacheMaxAge: number;
}

export interface RouterDeps {
  store: CatalogStore;
  cacheKey?: object;
  rateLimiter?: RateLimiter;
  responseCache?: ResponseCache;
  waitUntil?: (p: Promise<unknown>) => void;
  config: RouterConfig;
}

export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders,
    },
  });
}

export function errorBody(error: string, message: string, extra: Record<string, unknown> = {}) {
  return { error, message, ...extra };
}

export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  if (headers.has("ETag")) headers.set("Access-Control-Expose-Headers", "ETag");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "X-Client-Name",
      "Access-Control-Max-Age": "86400",
    },
  });
}

function defaultCardAssetResponse(): Response {
  return new Response(DEFAULT_CARD_BYTES, {
    status: 200,
    headers: {
      "Content-Type": DEFAULT_CARD_CONTENT_TYPE,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}

export function clearCatalogCache(): void {
  clearReadModelCache();
}

function ensureCors(response: Response): Response {
  const headers = response.headers;
  return headers.has("Access-Control-Allow-Origin") && (!headers.has("ETag") || headers.has("Access-Control-Expose-Headers")) ? response : withCors(response);
}

export async function handleRequest(request: Request, deps: RouterDeps): Promise<Response> {
  if (request.method === "OPTIONS") return preflightResponse();
  return ensureCors(await routeRequest(request, deps));
}

async function routeRequest(request: Request, deps: RouterDeps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method !== "GET") {
    return json(errorBody("bad_request", "Only GET is supported"), 405, {
      "Cache-Control": "no-store",
    });
  }
  if (path === "/v1/health" || path === "/health") {
    return json({ ok: true, mode: deps.config.mode, service: "opencard-db" });
  }
  if (path === DEFAULT_CARD_IMAGE_PATH) return defaultCardAssetResponse();
  if (!path.startsWith("/v1")) {
    return json(errorBody("not_found", "Not found. API is under /v1/."), 404, { "Cache-Control": "no-store" });
  }

  const gate = await applySecurityGates(request, deps);
  if (gate.response) return gate.response;

  if (deps.responseCache) {
    const cached = await deps.responseCache.match(request.url);
    if (cached) return withRateHeaders(cached, gate.rateHeaders);
  }
  const response = await buildCatalogResponse(deps, url, path, gate.rateHeaders);
  if (response.status === 200 && deps.responseCache) {
    const put = deps.responseCache.put(request.url, response.clone());
    if (deps.waitUntil) deps.waitUntil(put);
    else await put;
  }
  return response;
}

function withRateHeaders(response: Response, rateHeaders: Record<string, string>): Response {
  if (Object.keys(rateHeaders).length === 0) return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(rateHeaders)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function applySecurityGates(
  request: Request,
  deps: RouterDeps): Promise<{ response: Response | null; rateHeaders: Record<string, string> }> {
  const { config } = deps;
  if (config.requireClientId && !hasClientIdentification(request)) {
    return {
      response: json(
        errorBody(
          "client_identification_required",
          "Provide a meaningful User-Agent or X-Client-Name identifying your application. Production traffic must self-host.",
          { docs: "https://github.com/thedavidweng/opencard-db/blob/main/docs/api.md" }),
        400,
        { "Cache-Control": "no-store" }),
      rateHeaders: {},
    };
  }

  const rateHeaders: Record<string, string> = {};
  if (!config.rateLimitEnabled || !deps.rateLimiter) {
    return { response: null, rateHeaders };
  }
  const rl = await deps.rateLimiter.check(request, config.perMinute, config.perDay);
  Object.assign(rateHeaders, {
    "X-RateLimit-Limit-Minute": String(config.perMinute),
    "X-RateLimit-Limit-Day": String(config.perDay),
    "X-RateLimit-Remaining-Minute": String(rl.remainingMinute),
    "X-RateLimit-Remaining-Day": String(rl.remainingDay),
  });
  if (!rl.ok) {
    return {
      response: json(
        errorBody(
          "rate_limit_exceeded",
          "Rate limit exceeded on the free public instance. Self-host for production use.",
          { retry_after: rl.retryAfter ?? 60 }),
        429,
        {
          ...rateHeaders,
          "Retry-After": String(rl.retryAfter ?? 60),
          "Cache-Control": "no-store",
        }),
      rateHeaders,
    };
  }
  return { response: null, rateHeaders };
}

function catalogContext(deps: RouterDeps): [CatalogStore, object, number] {
  return [deps.store, deps.cacheKey ?? deps.store, Math.min(deps.config.cacheMaxAge, 60)];
}

async function buildCatalogResponse(deps: RouterDeps, url: URL, path: string, rateHeaders: Record<string, string>): Promise<Response> {
  const [store, cacheKey, ttl] = catalogContext(deps);
  const cacheHeaders = {
    ...rateHeaders,
    "Cache-Control": `public, max-age=${deps.config.cacheMaxAge}, stale-while-revalidate=3600`,
  };
  const noStoreHeaders = { "Cache-Control": "no-store", ...rateHeaders };
  const notLoaded = (what: string) =>
    json(errorBody("not_found", `${what} not loaded. Deploy indexes to KV.`), 404, noStoreHeaders);
  const origin = url.origin;

  if (path === "/v1/meta") {
    const meta = await readMeta(store, cacheKey, ttl);
    if (!meta) return notLoaded("Meta");
    return json({ ...meta, default_card_image: defaultCardImageUrl(origin) }, 200, cacheHeaders);
  }

  if (path === "/v1/cards") {
    const page = parsePagination(url);
    const result = await readCardPage(store, cacheKey, ttl, parseFilters(url), page);
    if (!result.loaded) return notLoaded("Catalog");
    const { limit, offset } = page;
    return json(
      {
        total: result.total,
        limit,
        offset,
        data: withDefaultCardImages(result.cards, origin),
      },
      200,
      cacheHeaders);
  }

  const cardMatch = path.match(/^\/v1\/cards\/([^/]+)$/);
  if (cardMatch) {
    const id = decodeURIComponent(cardMatch[1]);
    const result = await readCardById(store, cacheKey, ttl, id);
    if (!result.card) {
      return json(errorBody("not_found", `Card not found: ${id}`), 404, noStoreHeaders);
    }
    return json(withDefaultCardImage(result.card, origin), 200, cacheHeaders);
  }

  if (path === "/v1/search") {
    const q = url.searchParams.get("q")?.trim() ?? "";
    const page = parsePagination(url);
    const result = await readSearchPage(
      store,
      cacheKey,
      ttl,
      q,
      parseFilters(url),
      page);
    if (!result.loaded) return notLoaded("Catalog");
    const { limit, offset } = page;
    return json(
      {
        total: result.total,
        limit,
        offset,
        data: withDefaultCardImages(result.cards, origin),
        q: q || null,
      },
      200,
      cacheHeaders);
  }

  const indexMatch = path.match(/^\/v1\/indexes\/([^/]+)$/);
  if (indexMatch) {
    const name = indexMatch[1];
    if (!["country", "issuer", "network", "network_tier"].includes(name)) {
      return json(
        errorBody("bad_request", "Unknown index. Use country|issuer|network|network_tier."),
        400,
        noStoreHeaders);
    }
    const index = await readPublicIndex(store, cacheKey, ttl, name);
    if (!index) return json(errorBody("not_found", "Index not loaded."), 404, noStoreHeaders);
    return json(index, 200, cacheHeaders);
  }

  return json(errorBody("not_found", "Not found"), 404, noStoreHeaders);
}

export { hasClientIdentification };
