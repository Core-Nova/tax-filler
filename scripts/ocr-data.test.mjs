import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { FILES, RELEASE, ensure, problems, urlOf } from './ocr-data.mjs';

const sum = (text) => createHash('sha256').update(text).digest('hex');
const WANTED = { 'a.traineddata': sum('alpha'), 'b.traineddata': sum('beta') };
const BODIES = { 'a.traineddata': 'alpha', 'b.traineddata': 'beta' };
let dir;
let asked;

/** A server that has the wanted files, or `bodies` in their place. */
function serve(bodies, status = 200) {
  return (url) => {
    asked.push(url);
    return Promise.resolve(new Response(bodies[url.split('/').at(-1)], { status }));
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ocr-data-'));
  asked = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('fetches only what is missing or damaged, from the pinned release', async () => {
  writeFileSync(join(dir, 'a.traineddata'), 'alpha');
  writeFileSync(join(dir, 'b.traineddata'), 'cut off');
  assert.deepEqual(problems(dir, WANTED), [
    { name: 'b.traineddata', reason: 'different checksum' },
  ]);
  assert.deepEqual(await ensure(dir, WANTED, serve(BODIES)), ['b.traineddata']);
  assert.deepEqual(asked, [urlOf('b.traineddata')]);
  assert.ok(asked[0].includes(`/${RELEASE}/`));
  assert.equal(readFileSync(join(dir, 'b.traineddata'), 'utf8'), 'beta');
  assert.deepEqual(await ensure(dir, WANTED, serve(BODIES)), []);
});

test('a file with another checksum, or an error of the server, is never put in place', async () => {
  const wrong = serve({ ...BODIES, 'a.traineddata': 'other' });
  await assert.rejects(ensure(dir, WANTED, wrong), /a\.traineddata: the checksum does not match/);
  await assert.rejects(ensure(dir, WANTED, serve(BODIES, 404)), /answered 404/);
  assert.deepEqual(readdirSync(dir), []);
});

test('the image copies exactly these files, and the scanner reads with them', () => {
  const dockerfile = readFileSync(
    new URL('../services/document-service/Dockerfile', import.meta.url),
    'utf8',
  );
  for (const name of Object.keys(FILES))
    assert.ok(dockerfile.includes(`/app/tessdata/${name}`), name);
  const adapter = readFileSync(
    new URL('../services/document-service/src/docscan_bg/adapter.py', import.meta.url),
    'utf8',
  );
  const languages = /ocr_languages = "([^"]+)"/.exec(adapter)?.[1].split('+') ?? [];
  assert.ok(languages.length > 0);
  for (const language of languages) assert.ok(`${language}.traineddata` in FILES, language);
});
