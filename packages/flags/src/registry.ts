import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import type { FlagDefinition, FlagType, FlagValue } from './model.js';

const KEY = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIELDS = ['description', 'owner', 'type', 'default', 'client', 'removeBy', 'variants'];

/** The registry file is malformed; the message lists every problem found. */
export class InvalidRegistryError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('; '));
  }
}

type Fields = Record<string, unknown>;

function requiredText(key: string, fields: Fields, name: string, problems: string[]): string {
  const value = fields[name];
  if (typeof value === 'string' && value.trim() !== '') return value;
  problems.push(`${key}: ${name} is required`);
  return '';
}

function variantsOf(fields: Fields): string[] {
  const raw = fields['variants'];
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

function typeProblems(key: string, type: FlagType, fields: Fields): string[] {
  if (type === 'boolean') {
    const bad = typeof fields['default'] !== 'boolean' || fields['variants'] !== undefined;
    return bad ? [`${key}: a boolean flag has a boolean default and no variants`] : [];
  }
  const variants = variantsOf(fields);
  if (variants.length === 0) return [`${key}: a variant flag lists its variants`];
  return variants.includes(fields['default'] as string)
    ? []
    : [`${key}: default must be one of the variants`];
}

function parseEntry(key: string, body: unknown, problems: string[]): FlagDefinition | null {
  const before = problems.length;
  if (!KEY.test(key)) problems.push(`${key}: key must be area.behaviour in lower case`);
  if (typeof body !== 'object' || body === null) {
    problems.push(`${key}: definition must be a mapping`);
    return null;
  }
  const fields = body as Fields;
  for (const field of Object.keys(fields)) {
    if (!FIELDS.includes(field)) problems.push(`${key}: unknown field ${field}`);
  }
  const type = fields['type'];
  if (type !== 'boolean' && type !== 'variant') {
    problems.push(`${key}: type must be boolean or variant`);
  } else {
    problems.push(...typeProblems(key, type, fields));
  }
  const removeBy = fields['removeBy'];
  if (typeof removeBy !== 'string' || !ISO_DATE.test(removeBy)) {
    problems.push(`${key}: removeBy must be a quoted ISO date (YYYY-MM-DD)`);
  }
  if (typeof fields['client'] !== 'boolean') problems.push(`${key}: client must be true or false`);
  const description = requiredText(key, fields, 'description', problems);
  const owner = requiredText(key, fields, 'owner', problems);
  if (problems.length > before) return null;
  return {
    key,
    description,
    owner,
    type: type as FlagType,
    default: fields['default'] as FlagValue,
    client: fields['client'] as boolean,
    removeBy: removeBy as string,
    variants: variantsOf(fields),
  };
}

/** The flags in flags/registry.yaml: what exists and what each defaults to. */
export class FlagRegistry {
  private constructor(readonly definitions: FlagDefinition[]) {}

  static parse(yamlText: string): FlagRegistry {
    const root: unknown = parse(yamlText);
    const flags = (root as { flags?: unknown } | null)?.flags;
    if (typeof flags !== 'object' || flags === null || Array.isArray(flags)) {
      throw new InvalidRegistryError(['registry needs a top-level flags mapping']);
    }
    const problems: string[] = [];
    const definitions = Object.entries(flags)
      .map(([key, body]) => parseEntry(key, body, problems))
      .filter((d): d is FlagDefinition => d !== null);
    if (problems.length > 0) throw new InvalidRegistryError(problems);
    return new FlagRegistry(definitions);
  }

  static fromFile(path: string | URL): FlagRegistry {
    return FlagRegistry.parse(readFileSync(path, 'utf8'));
  }

  find(key: string): FlagDefinition | undefined {
    return this.definitions.find((d) => d.key === key);
  }

  /** Flags whose removeBy date is before the day of `today` (injected so tests control the clock). */
  expired(today: Date): FlagDefinition[] {
    const day = today.toISOString().slice(0, 10);
    return this.definitions.filter((d) => d.removeBy < day);
  }
}

/** The repository registry, found relative to this package (packages/flags/src -> flags/). */
export const REPOSITORY_REGISTRY = new URL('../../../flags/registry.yaml', import.meta.url);
