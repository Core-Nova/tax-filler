import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { messages } from '../../src/i18n/messages';

/**
 * The whole catalogue: `messages` with the tables of every *Catalog.ts module in it. In the app those load with their
 * screens (MB07), so a test about all texts must load them itself, or it would pass over a text that moved.
 */
const folder = resolve(process.cwd(), 'src/i18n'); // vitest runs from apps/client
for (const name of readdirSync(folder).filter((file) => file.endsWith('Catalog.ts'))) {
  await import(`../../src/i18n/${name.slice(0, -'.ts'.length)}.ts`);
}

export const allMessages = messages;
