import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import {
  bytesPerRound,
  callOnce,
  decide,
  gzipLength,
  graphqlBestRounds,
  graphqlClientFlowRounds,
  graphqlErrorCodes,
  headersFor,
  improvedRounds,
  option,
  percentile,
  renderTable,
  requestBytes,
  responseBytes,
  restHomeRounds,
  slowMs,
  stepRounds,
  summarize,
  totals,
} from './gq06-measure.mjs';

const r = (reqBytes, resBytes, resGzBytes = resBytes) => ({ reqBytes, resBytes, resGzBytes });

test('percentile uses the nearest rank and handles small and empty samples', () => {
  const xs = Array.from({ length: 30 }, (_, i) => i + 1);
  assert.equal(percentile(xs, 50), 15);
  assert.equal(percentile(xs, 75), 23);
  assert.equal(percentile(xs, 95), 29);
  assert.equal(percentile([7], 95), 7);
  assert.ok(Number.isNaN(percentile([], 50)));
  assert.deepEqual(summarize([3, 1, 2]), { median: 2, p75: 3, p90: 3, p95: 3 });
});

test('request and response sizes count the head and the body', () => {
  assert.equal(
    requestBytes('GET', '/a', { host: 'h' }, 0),
    'GET /a HTTP/1.1\r\nhost: h\r\n\r\n'.length,
  );
  assert.equal(requestBytes('POST', '/a', {}, 10), 'POST /a HTTP/1.1\r\n\r\n'.length + 10);
  assert.equal(
    responseBytes(200, 'OK', ['a', 'b'], 5),
    'HTTP/1.1 200 OK\r\na: b\r\n\r\n'.length + 5,
  );
});

test('gzipLength is what gzip would send', () => {
  const body = Buffer.from('x'.repeat(2000));
  assert.equal(gzipLength(body), gzipSync(body).length);
  assert.ok(gzipLength(body) < 100);
});

test('slowMs: one round trip per round plus the transfer time of its bytes', () => {
  assert.equal(slowMs([0, 0]), 800);
  assert.equal(slowMs([5000], { rttMs: 100, kbps: 400 }), 200);
});

test('totals and bytesPerRound add the requests of every round', () => {
  const rounds = [[r(10, 100, 40)], [r(20, 200, 60), r(30, 300, 90)]];
  assert.deepEqual(totals(rounds), {
    requests: 3,
    rounds: 2,
    reqBytes: 60,
    resBytes: 600,
    gzBytes: 60 + 190,
  });
  assert.deepEqual(bytesPerRound(rounds, false), [110, 550]);
  assert.deepEqual(bytesPerRound(rounds, true), [50, 200]);
});

test('the arms follow the gating order of ADR 0003', () => {
  const rest = restHomeRounds();
  assert.deepEqual(
    rest.map((x) => x.length),
    [1, 3, 1, 2],
  );
  assert.equal(rest.flat().length, 7);
  const flow = graphqlClientFlowRounds('abc');
  assert.deepEqual(
    flow.map((x) => x.length),
    [1, 3, 1],
  );
  assert.equal(flow[2][0].method, 'POST');
  assert.match(flow[2][0].body, /"sha256Hash":"abc"/);
  assert.doesNotMatch(flow[2][0].body, /"query"/);
  assert.equal(graphqlBestRounds('abc').length, 2);
});

test('step arms: reads always, the write only when asked', () => {
  assert.equal(stepRounds('c1', false).answer, null);
  assert.equal(stepRounds('c1', true).answer[0][0].method, 'PUT');
  assert.equal(stepRounds('c1', false).open[0][0].path, '/api/v1/cases/c1/interview');
});

test('improvedRounds folds the four gate calls into one answer and keeps home, cases and jurisdictions', () => {
  const first = [
    [r(10, 100)],
    [r(11, 200), r(12, 300), r(13, 400)],
    [r(14, 500)],
    [r(15, 600), r(16, 700)],
  ];
  const rounds = improvedRounds(first);
  assert.equal(rounds.length, 2);
  assert.deepEqual(rounds[0], [
    { reqBytes: 10, resBytes: 100 + 200 + 400 + 500, resGzBytes: 1200 },
  ]);
  assert.equal(rounds[1].length, 3);
});

test('decide applies the ADR thresholds: both one round trip and 300 ms are needed for a go', () => {
  assert.equal(decide({ rounds: 2, slowMs: 1000 }, { rounds: 2, slowMs: 900 }).outcome, 'no-go');
  assert.equal(decide({ rounds: 4, slowMs: 1000 }, { rounds: 3, slowMs: 900 }).outcome, 'no-go');
  assert.equal(decide({ rounds: 4, slowMs: 1000 }, { rounds: 3, slowMs: 600 }).outcome, 'go');
  assert.deepEqual(decide({ rounds: 3, slowMs: 500 }, { rounds: 2, slowMs: 100 }), {
    savedRounds: 1,
    savedMs: 400,
    outcome: 'go',
  });
});

test('headersFor: cookie sessions send the CSRF token on changes only; bearer sessions neither', () => {
  const cookie = { cookie: 'a=b', csrf: 'tok' };
  assert.equal(headersFor({ method: 'GET' }, cookie, 'h')['x-csrf-token'], undefined);
  assert.equal(headersFor({ method: 'PUT', body: '{}' }, cookie, 'h')['x-csrf-token'], 'tok');
  const bearer = headersFor({ method: 'POST', body: '{}' }, { bearer: 't' }, 'h');
  assert.equal(bearer.authorization, 'Bearer t');
  assert.equal(bearer.cookie, undefined);
  assert.equal(bearer['x-csrf-token'], undefined);
  assert.equal(bearer['content-length'], 2);
});

test('graphqlErrorCodes reads codes only and flags an unreadable answer', () => {
  const body = Buffer.from(
    JSON.stringify({ data: null, errors: [{ extensions: { code: 'not_found' } }, {}] }),
  );
  assert.deepEqual(graphqlErrorCodes(body, false), ['not_found', 'error']);
  assert.deepEqual(graphqlErrorCodes(gzipSync(body), true), ['not_found', 'error']);
  assert.deepEqual(graphqlErrorCodes(Buffer.from('{"data":{}}'), false), []);
  assert.deepEqual(graphqlErrorCodes(Buffer.from('nope'), false), ['unparsable']);
});

test('option reads --name value or falls back', () => {
  assert.equal(option(['--runs', '5'], 'runs', 30), '5');
  assert.equal(option([], 'runs', 30), 30);
  assert.equal(option(['--runs'], 'runs', 30), 30);
});

test('renderTable writes one markdown row per arm and n/a for a modelled time', () => {
  const base = {
    requests: 1,
    rounds: 1,
    reqBytes: 2,
    resBytes: 3,
    gzBytes: 4,
    slowRaw: 450.4,
    slowGz: 430,
  };
  const table = renderTable([
    { name: 'A', ...base, time: { median: 1, p75: 2, p90: 2, p95: 3 } },
    { name: 'B', ...base, time: null },
  ]);
  const lines = table.split('\n');
  assert.equal(lines.length, 4);
  assert.match(
    lines[2],
    /^\| A \| 1 \| 1 \| 2 \| 3 \| 4 \| 1\.0 \/ 2\.0 \/ 2\.0 \/ 3\.0 \| 450 \/ 430 \|$/,
  );
  assert.match(lines[3], /n\/a \(model\)/);
});

test('callOnce measures a real exchange over loopback without keeping the body', async () => {
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: { ok: true }, echo: req.headers['x-csrf-token'] ?? null }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const out = await callOnce(base, { method: 'GET', path: '/x' }, { cookie: 'a=b', csrf: 'tok' });
  server.close();
  assert.equal(out.status, 200);
  assert.ok(out.reqBytes > 50 && out.resBytes > 50);
  assert.ok(out.ms >= 0);
  assert.deepEqual(out.graphqlErrors, []);
});
