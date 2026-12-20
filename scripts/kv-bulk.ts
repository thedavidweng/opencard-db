#!/usr/bin/env node
// Injectable KV upload planner plus a Cloudflare KV bulk API adapter.
import type { KvPair } from "./read-model.ts";

export const BULK_BATCH_SIZE = 10_000;
export const DEFAULT_CONCURRENCY = 4;

export interface BulkAdapter {
  putBulk(pairs: KvPair[]): Promise<void>;
}

export interface KeyAdapter {
  putKey(key: string, value: string): Promise<void>;
}

export function planBatches(
  pairs: KvPair[],
  batchSize = BULK_BATCH_SIZE,
): KvPair[][] {
  const batches: KvPair[][] = [];
  for (let i = 0; i < pairs.length; i += batchSize) {
    batches.push(pairs.slice(i, i + batchSize));
  }
  return batches;
}

export async function parallel<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker),
  );
}

// Bulk upload: the final pair (commit point) lands only after every other pair.
export async function uploadBulk(
  adapter: BulkAdapter,
  pairs: KvPair[],
  concurrency = DEFAULT_CONCURRENCY,
): Promise<void> {
  if (pairs.length === 0) return;
  const commitPoint = pairs[pairs.length - 1];
  const rest = pairs.slice(0, -1);
  const batches = planBatches(rest);
  await parallel(batches, concurrency, (batch) => adapter.putBulk(batch));
  await adapter.putBulk([commitPoint]);
}

export async function uploadKeysFallback(
  adapter: KeyAdapter,
  pairs: KvPair[],
  concurrency = DEFAULT_CONCURRENCY,
): Promise<void> {
  if (pairs.length === 0) return;
  const commitPoint = pairs[pairs.length - 1];
  const rest = pairs.slice(0, -1);
  await parallel(rest, concurrency, (pair) =>
    adapter.putKey(pair.key, pair.value),
  );
  await adapter.putKey(commitPoint.key, commitPoint.value);
}

export function cloudflareBulkAdapter(
  accountId: string,
  namespaceId: string,
  apiToken: string,
  fetchFn: typeof fetch = fetch,
): BulkAdapter {
  const url =
    `https://api.cloudflare.com/client/v4/accounts/${accountId}` +
    `/storage/kv/namespaces/${namespaceId}/bulk`;
  return {
    async putBulk(pairs: KvPair[]): Promise<void> {
      const res = await fetchFn(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(pairs.map((p) => ({ key: p.key, value: p.value }))),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`KV bulk upload failed: HTTP ${res.status}: ${body}`);
      }
      const json = (await res.json()) as {
        success?: boolean;
        errors?: unknown[];
      };
      if (json.success === false || (json.errors && json.errors.length > 0)) {
        throw new Error(
          `KV bulk upload incomplete: ${JSON.stringify(json.errors ?? "success=false")}`,
        );
      }
    },
  };
}
