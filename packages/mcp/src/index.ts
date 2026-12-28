#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { runDocscnMcpServer } from './lib/server.ts';

export * from './lib/client.ts';
export * from './lib/credentials.ts';
export * from './lib/server.ts';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runDocscnMcpServer().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
