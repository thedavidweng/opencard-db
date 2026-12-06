# Data, schema and Worker development

The root is Bun and Node data/schema tooling; `worker/` is a separate Cloudflare Worker package serving the optional `/v1` API. Install with `bun install --frozen-lockfile` at root and `bun install --cwd worker --frozen-lockfile` for the Worker. Both packages have separately committed lockfiles.

Task definitions live in [mise.toml](../../mise.toml), [package.json](../../package.json), and [worker/package.json](../../worker/package.json).

The Worker uses `worker/cloudflare.config.ts` for `selfhost` (self-host baseline) and `production` (official instance) deployment modes. `Env` types generate into `worker/.cloudflare/types/index.d.ts` via `bun run --cwd worker types`; worker `typecheck` generates them before TypeScript validation. KV uploads use the pinned `cf` CLI (`cf kv keys put`); namespace and account ids come from production mode in `cloudflare.config.ts`.

[The Node engine field](../../package.json) is the support floor. Do not lower it without an explicit support decision.
