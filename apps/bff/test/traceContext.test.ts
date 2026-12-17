import { describe, expect, it } from 'vitest';
import { currentTrace, outgoingHeaders, runWithTrace, traceOf } from '../src/traceContext.js';

const valid = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';

describe('traceOf', () => {
  it('keeps a valid traceparent and tracestate', () => {
    const t = traceOf({ traceparent: valid, tracestate: 'a=b' }, 'rid-12345678');
    expect(t).toEqual({ requestId: 'rid-12345678', traceparent: valid, tracestate: 'a=b' });
  });

  it.each([
    'garbage',
    '00-00000000000000000000000000000000-b7ad6b7169203331-01',
    '00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01',
    '00-0AF7651916CD43DD8448EB211C80319C-b7ad6b7169203331-01',
    '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331',
  ])('starts a new trace for %s and drops its tracestate', (bad) => {
    const t = traceOf({ traceparent: bad, tracestate: 'a=b' }, 'rid-12345678');
    expect(t.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(t.traceparent).not.toBe(bad);
    expect(t.tracestate).toBeUndefined();
  });

  it('starts a new trace without a header and ignores an oversized tracestate', () => {
    expect(traceOf({}, 'rid-12345678').traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(
      traceOf({ traceparent: valid, tracestate: 'x'.repeat(600) }, 'r').tracestate,
    ).toBeUndefined();
  });
});

describe('outgoingHeaders', () => {
  it('keeps the trace id and flags and replaces the span id', () => {
    const h = outgoingHeaders(traceOf({ traceparent: valid }, 'rid-12345678'));
    expect(h['traceparent']).toMatch(/^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/);
    expect(h['traceparent']).not.toContain('b7ad6b7169203331');
    expect(h['x-request-id']).toBe('rid-12345678');
  });

  it('is empty without a trace', () => {
    expect(outgoingHeaders(undefined)).toEqual({});
  });
});

describe('runWithTrace', () => {
  it('is visible across awaits and gone outside', async () => {
    const t = traceOf({}, 'rid-12345678');
    await runWithTrace(t, async () => {
      await new Promise((r) => setTimeout(r, 1));
      expect(currentTrace()).toBe(t);
    });
    expect(currentTrace()).toBeUndefined();
  });
});
