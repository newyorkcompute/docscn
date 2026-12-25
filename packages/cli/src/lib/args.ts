export const defaultDocscnHost = 'https://docscn.ai';

const valueFlags = new Set([
  '--anchor-label',
  '--anchor-x',
  '--anchor-y',
  '--api-key',
  '--author',
  '--body',
  '--description',
  '--email',
  '--exec',
  '--handoff',
  '--host',
  '--kind',
  '--message',
  '--output',
  '--requested-change',
  '--resolve',
  '--revision',
  '--role',
  '--status',
  '--summary',
  '--title',
  '--url',
  '--version',
  '--visibility',
]);
const booleanFlags = new Set([
  '--check',
  '--help',
  '--json',
  '--once',
  '--remove',
]);

/**
 * Splits `--name=value` and rejects options the CLI does not know, so a typo
 * in `--visibility private` cannot publish with the default visibility.
 */
export function normalizeArgs(args: string[]) {
  const normalized: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (!arg.startsWith('-')) {
      normalized.push(arg);
      continue;
    }

    const separator = arg.indexOf('=');
    const name = separator === -1 ? arg : arg.slice(0, separator);
    const inlineValue = separator === -1 ? undefined : arg.slice(separator + 1);

    if (booleanFlags.has(name)) {
      if (inlineValue !== undefined) {
        throw new Error(`Option ${name} does not take a value.`);
      }

      normalized.push(name);
      continue;
    }

    if (!valueFlags.has(name)) {
      throw new Error(`Unknown option "${name}". Run docscn help.`);
    }

    const value = inlineValue ?? args[index + 1];

    if (
      value === undefined ||
      (inlineValue === undefined && isKnownFlag(value))
    ) {
      throw new Error(`Missing value for ${name}.`);
    }

    if (inlineValue === undefined) {
      index += 1;
    }

    normalized.push(name, value);
  }

  return normalized;
}

function isKnownFlag(value: string) {
  const name = value.split('=', 1)[0];

  return valueFlags.has(name) || booleanFlags.has(name);
}

export function getPositionals(args: string[]) {
  const positionals: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg.startsWith('-')) {
      if (valueFlags.has(arg)) {
        index += 1;
      }
      continue;
    }

    positionals.push(arg);
  }

  return positionals;
}

export function parseFlagValue(args: string[], name: string) {
  const index = args.indexOf(name);

  if (index === -1) {
    return undefined;
  }

  return args[index + 1];
}

export function hasFlag(args: string[], name: string) {
  return args.includes(name);
}
