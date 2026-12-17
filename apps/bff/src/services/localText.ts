import type { LocalText } from '../models/finish.js';
import { asObject } from './upstreamOutcome.js';

/**
 * A LocalText as tax-engine sends it (CY19): every language whose text is a string, whatever languages the pack has;
 * null when none is.
 */
export function localTextOf(raw: unknown): LocalText | null {
  const entries = Object.entries(asObject(raw)).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && LANGUAGE_TAG.test(entry[0]),
  );
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

/** A BCP-47 language tag as packs use it (libs/jurisdiction `LocalText`). */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
