import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { auditCombined, auditDir, report } from './log-audit.mjs';
import {
  genericKinds,
  isCardLike,
  isEgnLike,
  isIbanLike,
  markerLabels,
  splitCombined,
} from './lib/log-audit.mjs';

// All values below are synthetic: a made-up EGN with a correct check digit, a documentation IBAN, a test card number.
const EGN = '7523169263';
// test-quality: synthetic documentation IBAN with a valid checksum: the detector under test must flag it
const IBAN = 'BG80BNBG96611020345678';
const CARD = '4242424242424242';

test('EGN needs a possible date and a correct check digit', () => {
  assert.equal(isEgnLike(EGN), true);
  assert.equal(isEgnLike('7523169264'), false); // wrong check digit
  assert.equal(isEgnLike('1797257563'), false); // an epoch second
  assert.deepEqual(genericKinds(`{"time":1797257563025,"msg":"ok"}`), []);
  assert.deepEqual(genericKinds(`user ${EGN} saved`), ['egn']);
});

test('IBAN with and without spaces, mod 97 decides', () => {
  assert.equal(isIbanLike(IBAN), true);
  assert.equal(isIbanLike('BG80BNBG96611020345679'), false);
  assert.deepEqual(genericKinds(`iban=${IBAN}`), ['iban']);
  // test-quality: synthetic documentation IBAN with a valid checksum: the detector under test must flag it
  assert.deepEqual(genericKinds('iban=BG80 BNBG 9661 1020 3456 78'), ['iban']);
});

test('card numbers need issuer prefix and Luhn, decimals and timestamps are not cards', () => {
  assert.equal(isCardLike(CARD), true);
  assert.equal(isCardLike('4242424242424241'), false);
  assert.deepEqual(genericKinds(`card ${CARD.replace(/(\d{4})/g, '$1 ').trim()}`), ['card']);
  assert.deepEqual(genericKinds('"responseTime":66.83590000000637,"time":1797257563025'), []);
});

test('e-mail addresses are allowed on reserved test domains only', () => {
  assert.deepEqual(genericKinds('to e2e-1@example.test'), []);
  assert.deepEqual(genericKinds('to a@mail.taxfiller.localhost'), []);
  // test-quality: synthetic real-looking mail domain on purpose: the detector under test must flag it
  assert.deepEqual(genericKinds('to a@gmail.com'), ['email']);
  // test-quality: synthetic real-looking mail domain on purpose: the detector under test must flag it
  assert.deepEqual(genericKinds('to a@corp.bg', { allowedDomains: ['corp.bg'] }), []);
  assert.deepEqual(genericKinds('ContextInitializer@163d04ff - done'), []);
});

test('markers match case-insensitively, percent-encoded and unicode-escaped, and report labels only', () => {
  const markers = [
    { label: 'email', value: 'Tag123@example.test' },
    { label: 'name', value: 'Мария' },
  ];
  assert.deepEqual(markerLabels('sent to tag123@EXAMPLE.test', markers), ['email']);
  assert.deepEqual(markerLabels('GET /x?e=tag123%40example.test', markers), ['email']);
  assert.deepEqual(markerLabels('{"n":"\\u041c\\u0430\\u0440\\u0438\\u044f"}', markers), ['name']);
  assert.deepEqual(markerLabels('nothing here', markers), []);
});

test('combined logs split by prefix and keep line numbers; the report never holds a value', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'log-audit-'));
  const combined = path.join(dir, 'stack.log');
  writeFileSync(combined, `[bff] ok\n[identity] saved ${EGN}\n[bff] iban ${IBAN} marker-xyz\n`);
  assert.deepEqual([...splitCombined('[a] x\n[b] y\n[a] z').keys()], ['a', 'b']);
  const markers = [{ label: 'note', value: 'marker-xyz' }];
  const result = auditCombined(combined, markers, {});
  assert.deepEqual(
    result.findings.map((f) => `${f.service}:${f.line}:${f.kind}`),
    ['bff:3:marker:note', 'bff:3:iban', 'identity:2:egn'],
  );
  const text = report(result);
  for (const secret of [EGN, IBAN, 'marker-xyz']) assert.equal(text.includes(secret), false);
});

test('a folder of service logs is scanned file by file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'log-audit-'));
  writeFileSync(path.join(dir, 'filing.log'), `fine\ncard ${CARD}\n`);
  writeFileSync(path.join(dir, 'bff.log'), 'fine\n');
  const { findings, scanned } = auditDir(dir, [], {});
  assert.deepEqual(scanned.sort(), ['bff', 'filing']);
  assert.deepEqual(findings, [{ service: 'filing', line: 2, kind: 'card' }]);
});

test('record ids are not mistaken for an IBAN, and an IBAN next to one is still found', () => {
  // the tail of this id and the next word pass the IBAN checksum by chance (seen in a dev-stack log)
  const ids = 'portal access followed access=ae24f8b4-c452-403f-8365-cf86a184f65f active=false';
  assert.equal(isIbanLike('cf86a184f65factive'), true);
  assert.deepEqual(genericKinds(ids), []);
  assert.deepEqual(genericKinds(`${ids} iban=${IBAN}`), ['iban']);
});

test('the random request id of a log line is not taken for an IBAN', () => {
  const line = '{"level":30,"reqId":"ev38krrrQ3vr1eZ754-mqA","msg":"incoming request"}';
  assert.deepEqual(genericKinds(line), []);
  // an IBAN anywhere else in the line is still found
  assert.deepEqual(
    // test-quality: synthetic the documentation IBAN of the standard's examples: the detector must flag it
    genericKinds('{"reqId":"ev38krrrQ3vr1eZ754-mqA","msg":"GB82WEST12345698765432"}'),
    ['iban'],
  );
});
