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

export function isString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isIntegrationSource(
  value: unknown,
): value is IntegrationSource {
  return integrationSources.includes(value as IntegrationSource);
}
