#!/usr/bin/env node
// Pure deterministic derivation of the versioned catalog read model (catalog/v1/*). No I/O.
import { createHash } from "node:crypto";
import { searchText } from "../worker/src/search.ts";
import type { Card } from "./lib.ts";

export const SHARD_SIZE = 10;
export const CATALOG_SCHEMA_VERSION = "1.0.0";

export function shardName(index: number): string {
  return String(index).padStart(6, "0");
}

export type ShardMeta = {
  name: string;
  count: number;
  bytes: number;
  sha256: string;
};

export type CatalogManifest = {
  version: 1;
  schema_version: string;
  generated_at: string;
  card_count: number;
  ids: string[];
  shard_size: number;
  shards: ShardMeta[];
  checksums: Record<string, string>;
};

export type CatalogArtifacts = {
  manifest: CatalogManifest;
  shardJson: Map<string, string>;
  searchDocsJson: string;
  statusIndexJson: string;
  issuerDisplayJson: string;
};

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function compact(value: unknown): string {
  return JSON.stringify(value);
}

export function buildReadModel(
  cards: Card[],
  generatedAt: string,
): CatalogArtifacts {
  const shardJson = new Map<string, string>();
  const shards: ShardMeta[] = [];
  for (let i = 0; i < cards.length; i += SHARD_SIZE) {
    const name = shardName(i / SHARD_SIZE);
    const slice = cards.slice(i, i + SHARD_SIZE);
    const json = compact(slice);
    shardJson.set(name, json);
    shards.push({
      name,
      count: slice.length,
      bytes: Buffer.byteLength(json),
      sha256: sha256(json),
    });
  }

  const searchDocs = cards.map((c) => ({
    id: c.id,
    text: searchText(c as never),
  }));
  const searchDocsJson = compact(searchDocs);

  const statusIndex: Record<string, string[]> = {};
  const issuerDisplay: Record<string, string> = {};
  for (const card of cards) {
    const status = typeof card.status === "string" ? card.status : "unknown";
    if (!statusIndex[status]) statusIndex[status] = [];
    statusIndex[status].push(card.id);
    if (!(card.issuer_id in issuerDisplay)) {
      issuerDisplay[card.issuer_id] =
        typeof card.issuer === "string" ? card.issuer : card.issuer_id;
    }
  }
  const statusIndexJson = compact(statusIndex);
  const issuerDisplayJson = compact(issuerDisplay);

  const manifest: CatalogManifest = {
    version: 1,
    schema_version: CATALOG_SCHEMA_VERSION,
    generated_at: generatedAt,
    card_count: cards.length,
    ids: cards.map((c) => c.id),
    shard_size: SHARD_SIZE,
    shards,
    checksums: {
      "search-docs": sha256(searchDocsJson),
      "index/status": sha256(statusIndexJson),
      "index/issuer-display": sha256(issuerDisplayJson),
    },
  };
  return { manifest, shardJson, searchDocsJson, statusIndexJson, issuerDisplayJson };
}

export type KvPair = { key: string; value: string };

// Ordered KV pairs: shards, docs, indexes, then the manifest LAST as the commit point.
export function catalogKvPairs(artifacts: CatalogArtifacts): KvPair[] {
  const pairs: KvPair[] = [];
  for (const [name, json] of artifacts.shardJson) {
    pairs.push({ key: `catalog/v1/shard/${name}`, value: json });
  }
  pairs.push({ key: "catalog/v1/search-docs", value: artifacts.searchDocsJson });
  pairs.push({ key: "catalog/v1/index/status", value: artifacts.statusIndexJson });
  pairs.push({
    key: "catalog/v1/index/issuer-display",
    value: artifacts.issuerDisplayJson,
  });
  pairs.push({
    key: "catalog/v1/manifest",
    value: compact(artifacts.manifest),
  });
  return pairs;
}
