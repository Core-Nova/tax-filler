import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { CONSENT_LAG, retryWhileConsentLags } from '../src/features/account/model/consentLag';

/** V39: a health save refused while filing has not yet heard of the consent is repeated, bounded. */

const refusal = () => new ApiError(403, 'health_consent_required');

/** A save that is refused `refusals` times and then accepted. */
function save(refusals: number) {
  let n = 0;
  return vi.fn(() => {
    n += 1;
    return n <= refusals ? Promise.reject(refusal()) : Promise.resolve('saved');
  });
}

function deps(given: boolean, cancelled = () => false) {
  return {
    isGiven: vi.fn(() => Promise.resolve(given)),
    wait: vi.fn(() => Promise.resolve()),
    cancelled,
  };
}

describe('retryWhileConsentLags', () => {
  it('passes a save that is accepted at once, without asking identity', async () => {
    const d = deps(true);
    await expect(retryWhileConsentLags(save(0), d)).resolves.toBe('saved');
    expect(d.isGiven).not.toHaveBeenCalled();
  });

  it('repeats a refused save once identity confirms the consent, and returns the accepted one', async () => {
    const run = save(2);
    const d = deps(true);
    await expect(retryWhileConsentLags(run, d)).resolves.toBe('saved');
    expect(run).toHaveBeenCalledTimes(3);
    expect(d.isGiven).toHaveBeenCalledTimes(1);
    expect(d.wait).toHaveBeenCalledWith(CONSENT_LAG.delayMs);
  });

  it('throws the refusal as it is, without a retry, when identity says the consent is not given', async () => {
    const run = save(5);
    const d = deps(false);
    await expect(retryWhileConsentLags(run, d)).rejects.toMatchObject({
      code: 'health_consent_required',
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(d.wait).not.toHaveBeenCalled();
  });

  it('gives up after the bounded number of tries and throws the refusal', async () => {
    const run = save(99);
    const d = deps(true);
    await expect(retryWhileConsentLags(run, d)).rejects.toMatchObject({
      code: 'health_consent_required',
    });
    expect(run).toHaveBeenCalledTimes(1 + CONSENT_LAG.tries);
  });

  it('does not repeat any other error', async () => {
    const run = vi.fn(() => Promise.reject(new ApiError(409, 'case_changed')));
    const d = deps(true);
    await expect(retryWhileConsentLags(run, d)).rejects.toMatchObject({ code: 'case_changed' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(d.isGiven).not.toHaveBeenCalled();
  });

  it('stops repeating an error that changes into another one', async () => {
    let n = 0;
    const run = vi.fn(() => {
      n += 1;
      return Promise.reject(n === 1 ? refusal() : new ApiError(409, 'case_changed'));
    });
    await expect(retryWhileConsentLags(run, deps(true))).rejects.toMatchObject({
      code: 'case_changed',
    });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('makes no further try once the screen is gone', async () => {
    let gone = false;
    const run = save(99);
    const d = deps(true, () => gone);
    d.wait.mockImplementation(() => {
      gone = true;
      return Promise.resolve();
    });
    await expect(retryWhileConsentLags(run, d)).rejects.toMatchObject({
      code: 'health_consent_required',
    });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
