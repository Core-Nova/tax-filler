import { describe, expect, it } from 'vitest';
import type { IdentityAccountClient } from '../src/clients/account.js';
import { AccountService } from '../src/services/account.js';
import type { UpstreamResponse } from '../src/upstream.js';

/** The account's own e-mail address, shown in the withdrawal statement: read from identity's `GET /v1/users/me`. */
const serviceWith = (answer: UpstreamResponse) => {
  const tokens: string[] = [];
  const identity: Pick<IdentityAccountClient, 'me'> = {
    me: (token) => {
      tokens.push(token);
      return Promise.resolve(answer);
    },
  };
  return { service: new AccountService(identity as IdentityAccountClient), tokens };
};

describe('GET /api/v1/account/email', () => {
  it('passes only the address on, read with the person own token', async () => {
    const { service, tokens } = serviceWith({
      status: 200,
      body: { id: 'u1', email: 'person@example.test', emailVerified: true, roles: ['TAX_USER'] },
    });
    expect(await service.email('access-own')).toEqual({
      ok: true,
      status: 200,
      value: { email: 'person@example.test' },
    });
    expect(tokens).toEqual(['access-own']);
  });

  it('keeps identity refusal (a delegate is not the owner) and treats an answer without an address as a bad one', async () => {
    const refused = serviceWith({ status: 403, body: { code: 'owner_in_person_required' } });
    expect(await refused.service.email('t')).toMatchObject({
      ok: false,
      status: 403,
      code: 'owner_in_person_required',
    });
    const odd = serviceWith({ status: 200, body: { id: 'u1' } });
    expect(await odd.service.email('t')).toEqual({
      ok: false,
      status: 502,
      code: 'upstream_error',
    });
  });
});
