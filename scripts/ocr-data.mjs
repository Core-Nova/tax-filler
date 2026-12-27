// The language data of the document scanner (Tesseract `tessdata_fast`, Apache-2.0): 16 MB of binary files that are not
// versioned. Fetched once from the project's own release, pinned by tag and checked by SHA-256.
//   pnpm ocr:data             fetches what is missing or damaged into services/document-service/tessdata
//   pnpm ocr:data -- --check  only checks; exits 1 and names what is missing or different
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RELEASE = '4.1.0';
const SOURCE = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast';

/** Bulgarian, English and page orientation: what the scanner's adapters read with. */
export const FILES = {
  'bul.traineddata': 'aebc9b0fcc8cfaf8a9f38a02bb7b85052bd850744696a2c11cf0081820e5b21e',
  'eng.traineddata': '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
  'osd.traineddata': '9cf5d576fcc47564f11265841e5ca839001e7e6f38ff7f7aacf46d15a96b00ff',
};

export const DATA_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../services/document-service/tessdata',
);

export const urlOf = (name) => `${SOURCE}/${RELEASE}/${name}`;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The files of `dir` that are missing or differ from their checksum, each with the reason. */
export function problems(dir = DATA_DIR, files = FILES) {
  return Object.entries(files).flatMap(([name, sum]) => {
    const path = join(dir, name);
    if (!existsSync(path)) return [{ name, reason: 'missing' }];
    return sha256(readFileSync(path)) === sum ? [] : [{ name, reason: 'different checksum' }];
  });
}

/** Fetches one file and puts it in place only after its checksum matched. */
async function fetchFile(name, dir, files, get) {
  const answer = await get(urlOf(name));
  if (!answer.ok) throw new Error(`${name}: the server answered ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  if (sha256(bytes) !== files[name]) throw new Error(`${name}: the checksum does not match`);
  mkdirSync(dir, { recursive: true });
  const part = join(dir, `${name}.part`);
  writeFileSync(part, bytes);
  renameSync(part, join(dir, name));
}

/** Fetches what is missing or damaged; returns the names fetched. */
export async function ensure(dir = DATA_DIR, files = FILES, get = fetch) {
  const names = problems(dir, files).map((p) => p.name);
  for (const name of names) await fetchFile(name, dir, files, get);
  return names;
}

async function main() {
  if (process.argv.includes('--check')) {
    const found = problems();
    for (const p of found) console.error(`${p.name}: ${p.reason}`);
    if (found.length > 0) console.error('run: pnpm ocr:data');
    process.exitCode = found.length > 0 ? 1 : 0;
    return;
  }
  const fetched = await ensure();
  console.log(fetched.length > 0 ? `fetched ${fetched.join(', ')}` : 'language data is in place');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
