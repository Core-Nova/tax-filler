import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UPLOAD_STALL_MS, UploadTransferError, putWithProgress } from '../src/documents/io';
import { isRetryable } from '../src/features/documents/model/uploadRetry';
import { FakeXhr, installFakeXhr, transfer } from './uploadFixtures';

/** R09: an upload on a slow network gives up only when it stops moving, and then it is retryable. */

const ticket = { uploadUrl: 'http://store.test/x', method: 'PUT' as const, headers: {} };
const blob = new Blob(['x']);

beforeEach(() => {
  vi.useFakeTimers();
  installFakeXhr();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeXhr.all = [];
});

describe('putWithProgress stall timer', () => {
  it('aborts a transfer that moves no byte and reports a retryable "no connection"', async () => {
    const p = putWithProgress(ticket, blob, () => undefined);
    const caught = p.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS + 1);
    const e = await caught;
    expect(e).toBeInstanceOf(UploadTransferError);
    expect((e as UploadTransferError).status).toBe(0);
    expect(transfer(0).aborted).toBe(true);
    expect(isRetryable(e)).toBe(true);
  });

  it('keeps a slow transfer alive as long as bytes keep arriving', async () => {
    const seen: number[] = [];
    const p = putWithProgress(ticket, blob, (n) => seen.push(n));
    for (let i = 1; i <= 5; i++) {
      await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS - 1000);
      transfer(0).progress(i * 20, 100);
    }
    expect(transfer(0).aborted).toBe(false);
    transfer(0).respond(200);
    await expect(p).resolves.toBeUndefined();
    expect(seen.at(-1)).toBe(100);
  });

  it('does not fire after the transfer finished', async () => {
    const p = putWithProgress(ticket, blob, () => undefined);
    transfer(0).respond(200);
    await p;
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS * 2);
    expect(transfer(0).aborted).toBe(false);
  });

  it('a stall of 0 turns the timer off', async () => {
    const p = putWithProgress(ticket, blob, () => undefined, undefined, 0);
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS * 10);
    expect(transfer(0).aborted).toBe(false);
    transfer(0).respond(200);
    await p;
  });
});
