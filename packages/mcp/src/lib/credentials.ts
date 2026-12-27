import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AnonymousClaimReceipt } from '@docscn/sdk';

export interface DocscnCredentials {
  apiKey?: string;
  baseUrl: string;
}

export interface DocscnCliProfile {
  apiKey: string;
  host: string;
}

export interface DocscnCliConfig {
  defaultHost: string;
  profiles: Record<string, DocscnCliProfile>;
  anonymousClaims?: Record<string, AnonymousClaimReceipt[]>;
}

export function normalizeHost(value: string) {
  // A regular expression for this gets slow on a long run of slashes.
  let end = value.length;

  while (value[end - 1] === '/') {
    end -= 1;
  }

  return value.slice(0, end);
}

export function getConfigPath() {
  return join(
    process.env['DOCSCN_CONFIG_DIR'] ?? homedir(),
    '.docscn',
    'config.json',
  );
}

export async function readCliConfig(): Promise<DocscnCliConfig | undefined> {
  const configPath = getConfigPath();
  let text: string;

  try {
    text = await readFile(configPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }

    throw error;
  }

  try {
    return JSON.parse(text) as DocscnCliConfig;
  } catch {
    // Treating this as an empty config would let the next save erase the API
    // key and recovery receipts. The parser's message can quote the key.
    throw new Error(
      `${configPath} is not valid JSON. Fix it, or move it away and run "docscn login" again.`,
    );
  }
}

async function writeCliConfig(config: DocscnCliConfig) {
  const configPath = getConfigPath();

  await mkdir(dirname(configPath), { mode: 0o700, recursive: true });
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, {
    mode: 0o600,
  });
}

export function findProfileForHost(
  config: DocscnCliConfig | undefined,
  host: string,
) {
  if (!config) {
    return undefined;
  }

  return Object.values(config.profiles).find(
    (profile) => normalizeHost(profile.host) === normalizeHost(host),
  );
}

export async function resolveDocscnCredentials(): Promise<DocscnCredentials> {
  const hasEnvCredentials =
    process.env['DOCSCN_URL'] && process.env['DOCSCN_API_KEY'];
  const config = hasEnvCredentials ? undefined : await readCliConfig();
  const baseUrl = normalizeHost(
    process.env['DOCSCN_URL'] ?? config?.defaultHost ?? 'http://localhost:3000',
  );
  const apiKey =
    process.env['DOCSCN_API_KEY'] ??
    findProfileForHost(config, baseUrl)?.apiKey;

  return { apiKey, baseUrl };
}

export async function saveAnonymousClaimReceipt(
  hostValue: string,
  receipt: AnonymousClaimReceipt,
) {
  const existing = await readCliConfig();
  const host = normalizeHost(hostValue);
  const claimsForHost = existing?.anonymousClaims?.[host] ?? [];

  await writeCliConfig({
    defaultHost: existing?.defaultHost ?? host,
    profiles: existing?.profiles ?? {},
    anonymousClaims: {
      ...(existing?.anonymousClaims ?? {}),
      [host]: [
        ...claimsForHost.filter(
          (claim) => claim.artifactId !== receipt.artifactId,
        ),
        receipt,
      ],
    },
  });
}

export async function getAnonymousClaimReceipts(hostValue: string) {
  const config = await readCliConfig();
  const host = normalizeHost(hostValue);

  return config?.anonymousClaims?.[host] ?? [];
}

export async function removeAnonymousClaimReceipts(
  hostValue: string,
  artifactIds: string[],
) {
  const existing = await readCliConfig();
  if (!existing?.anonymousClaims) {
    return;
  }

  const host = normalizeHost(hostValue);
  const completed = new Set(artifactIds);
  const remaining = (existing.anonymousClaims[host] ?? []).filter(
    (receipt) => !completed.has(receipt.artifactId),
  );

  await writeCliConfig({
    ...existing,
    anonymousClaims: {
      ...existing.anonymousClaims,
      [host]: remaining,
    },
  });
}
