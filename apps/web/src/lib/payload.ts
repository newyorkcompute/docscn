import type { IntegrationSource } from '@docscn/sdk';

const integrationSources: IntegrationSource[] = [
  'web',
  'cli',
  'cursor',
  'claude',
  'opencode',
  'mcp',
  'scheduled-report',
  'automation',
];

/** Not empty, and without the NUL character, which Postgres cannot store. */
export function isString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0')
  );
}

export function isIntegrationSource(
  value: unknown,
): value is IntegrationSource {
  return integrationSources.includes(value as IntegrationSource);
}
