/** The part of Cloudflare's R2 bucket API that docscn uses. */
export interface ObjectBucket {
  get(key: string): Promise<{
    text(): Promise<string>;
    arrayBuffer(): Promise<ArrayBuffer>;
  } | null>;
  put(
    key: string,
    value: string | Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
}

/**
 * Platform resources tied to one request. Cloudflare Workers cannot share
 * connections between requests, so its entry point (apps/web/worker.ts) sets
 * this. Node.js and Vercel leave it unset and use process-wide clients.
 */
export interface RequestScope {
  databaseUrl?: string;
  /** True when a pooler that supports prepared statements serves the URL. */
  preparedStatements?: boolean;
  artifactBucket?: ObjectBucket;
}

// The Worker entry point and the Next.js server are separate bundles, so they
// can only share this through globalThis.
const storeKey = Symbol.for('docscn.request-scope');

type ScopeGlobal = typeof globalThis & {
  [storeKey]?: { getStore(): RequestScope | undefined };
};

export function setRequestScopeStore(store: {
  getStore(): RequestScope | undefined;
}) {
  (globalThis as ScopeGlobal)[storeKey] = store;
}

export function getRequestScope(): RequestScope | undefined {
  return (globalThis as ScopeGlobal)[storeKey]?.getStore();
}
