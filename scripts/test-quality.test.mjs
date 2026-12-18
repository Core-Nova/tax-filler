import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  classify,
  compare,
  countFindings,
  isAllowedDomain,
  isValidEgn,
  isValidIban,
  main,
  scanText,
} from './test-quality.mjs';

const KT = 'services/x/src/test/kotlin/A.kt';
const TS = 'apps/bff/test/a.test.ts';
const PY = 'services/document-service/tests/test_a.py';
const rules = (path, text) => scanText(path, text).map((f) => f.rule);

test('classifies test sources of every language and ignores the rest', () => {
  assert.equal(classify(KT), 'kotlin');
  assert.equal(classify('services/x/src/main/kotlin/A.kt'), null);
  assert.equal(classify(TS), 'js');
  assert.equal(classify('packages/e2e/tests/j.spec.ts'), 'js');
  assert.equal(classify('apps/client/src/a.tsx'), null);
  assert.equal(classify(PY), 'python');
  assert.equal(classify('services/document-service/src/docscan/a.py'), null);
  assert.equal(classify('scripts/test-quality.test.mjs'), null);
});

test('sleeps are flagged in every language and allowed with a marker', () => {
  assert.deepEqual(rules(KT, 'Thread.sleep(100)'), ['sleep']);
  assert.deepEqual(rules(KT, 'delay(10)'), ['sleep']);
  assert.deepEqual(rules(KT, 'clock.delay(10)'), []);
  assert.deepEqual(rules(TS, 'await new Promise((r) => setTimeout(r, 50));'), ['sleep']);
  assert.deepEqual(rules(TS, 'await page.waitForTimeout(500);'), ['sleep']);
  assert.deepEqual(rules(PY, '    time.sleep(1)'), ['sleep']);
  assert.deepEqual(rules(PY, 'await asyncio.sleep(1)'), ['sleep']);
  assert.deepEqual(
    rules(KT, 'Thread.sleep(5) // test-quality: allow-sleep waits for the real broker'),
    [],
  );
  assert.deepEqual(rules(PY, '# test-quality: allow-sleep subprocess\ntime.sleep(1)'), []);
  assert.deepEqual(rules(KT, '// Thread.sleep(100)'), []);
});

test('real clocks are flagged unless a fake clock is set up or a marker is present', () => {
  assert.deepEqual(rules(KT, 'val t = Instant.now()'), ['clock']);
  assert.deepEqual(rules(KT, 'val t = Instant.now(clock)'), []);
  assert.deepEqual(rules(KT, 'val c = Clock.systemUTC()'), ['clock']);
  assert.deepEqual(rules(TS, 'const t = Date.now();'), ['clock']);
  assert.deepEqual(rules(TS, 'const d = new Date(2026, 0, 1);'), []);
  assert.deepEqual(rules(TS, 'vi.useFakeTimers();\nconst t = new Date();'), []);
  assert.deepEqual(rules(PY, 'now = datetime.now()'), ['clock']);
  assert.deepEqual(rules(PY, 'from freezegun import freeze_time\nnow = datetime.now()'), []);
  assert.deepEqual(
    rules(KT, 'Instant.now() // test-quality: allow-clock measures elapsed time'),
    [],
  );
});

test('EGN and IBAN checksums', () => {
  assert.equal(isValidEgn('8001010008'), true);
  assert.equal(isValidEgn('8001010009'), false);
  assert.equal(isValidEgn('0000000000'), false);
  assert.equal(isValidIban('BG80BNBG96611020345678'), true);
  assert.equal(isValidIban('BG80BNBG96611020345679'), false);
});

test('fixtures: real-looking identifiers, e-mail domains and IBANs', () => {
  assert.deepEqual(rules(KT, 'val egn = "8001010008"'), []);
  assert.deepEqual(rules(KT, 'val egn = "7523169263"'), []);
  assert.deepEqual(rules(KT, 'val egn = "8001010009"'), []);
  assert.deepEqual(rules(KT, 'val egn = "9506157840"'), ['fixture']);
  assert.deepEqual(rules(KT, '// test-quality: synthetic generated\nval egn = "9506157840"'), []);
  assert.deepEqual(rules(TS, "email: 'ivan@gmail.com'"), ['fixture']);
  assert.deepEqual(rules(TS, "email: 'ivan@mail.example.test'"), []);
  assert.deepEqual(rules(TS, "email: 'a@example.com'"), []);
  assert.deepEqual(rules(TS, "email: 'a@taxfiller.local'"), []);
  assert.deepEqual(rules(TS, "image: 'icon@2x.png'"), []);
  assert.deepEqual(rules(PY, 'iban = "BG80BNBG96611020345678"'), ['fixture']);
  assert.deepEqual(rules(PY, 'iban = "BG80BNBG96611020345679"'), []);
  assert.equal(isAllowedDomain('Example.test'), true);
  assert.equal(isAllowedDomain('abv.bg'), false);
});

test('skipped tests need a quarantine note unless the skip is conditional', () => {
  assert.deepEqual(rules(KT, '@Disabled("flaky")'), ['quarantine']);
  assert.deepEqual(
    rules(KT, '@Disabled("flaky") // quarantine: pavlin 2026-12-01 flaky on slow CI'),
    [],
  );
  assert.deepEqual(rules(KT, '// quarantine: pavlin 2026-12-01 flaky\n@Disabled'), []);
  assert.deepEqual(rules(KT, '// quarantine: pavlin flaky\n@Disabled'), ['quarantine']);
  assert.deepEqual(rules(KT, '@DisabledOnOs(OS.WINDOWS)'), []);
  assert.deepEqual(rules(TS, "it.skip('a', () => {});"), ['quarantine']);
  assert.deepEqual(rules(TS, "test.skip(process.platform === 'win32', 'posix only');"), []);
  assert.deepEqual(rules(TS, "test.fixme('journey', async () => {});"), ['quarantine']);
  assert.deepEqual(
    rules(TS, "describe.skip('x', () => {}); // test-quality: allow-skip needs the VM"),
    [],
  );
  assert.deepEqual(rules(PY, '@pytest.mark.skip(reason="x")'), ['quarantine']);
  assert.deepEqual(rules(PY, '@pytest.mark.xfail\n'), ['quarantine']);
  assert.deepEqual(rules(PY, '@pytest.mark.skipif(sys.platform == "win32", reason="posix")'), []);
  assert.deepEqual(rules(PY, '# quarantine: dev 2026-12-18 flaky ocr\n@pytest.mark.xfail'), []);
});

test('compare reports only findings above the baseline', () => {
  const counts = countFindings([
    { rule: 'sleep', file: 'a', line: 1 },
    { rule: 'sleep', file: 'a', line: 2 },
    { rule: 'clock', file: 'b', line: 1 },
  ]);
  assert.deepEqual(compare(counts, { sleep: { a: 2 }, clock: { b: 1 } }), { added: [], stale: [] });
  assert.deepEqual(
    compare(counts, { sleep: { a: 1 } })
      .added.map((a) => a.rule)
      .sort(),
    ['clock', 'sleep'],
  );
  assert.deepEqual(compare(counts, { sleep: { a: 3, c: 1 }, clock: { b: 1 } }).stale.length, 2);
});

function withRepo(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'tq-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('main: baseline passes today and fails on a new violation', () => {
  const quiet = console.log;
  const quietErr = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    withRepo({ [KT]: 'Thread.sleep(1)\n' }, (root) => {
      assert.equal(main(['--root', root]), 1);
      assert.equal(main(['--root', root, '--update-baseline']), 0);
      assert.equal(main(['--root', root]), 0);
      writeFileSync(join(root, KT), 'Thread.sleep(1)\nThread.sleep(2)\n');
      assert.equal(main(['--root', root]), 1);
    });
  } finally {
    console.log = quiet;
    console.error = quietErr;
  }
});
