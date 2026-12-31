// AF59, AF61, AF62: the individual client's journey in the portal (stepper, first task, firm line), her powers of
// attorney and their approval, her news consent, the Notifications page, and the firm's public page settings and the
// individual proposal. Fake services checked against their contracts (hops); answers against bff-firm.yaml.
import { Writable } from 'node:stream';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import type { JourneyView } from '../src/models/journey.js';
import type { PortalAccessChanged } from '../src/models/portal.js';
import type { QuestionnaireProgress } from '../src/models/questionnaire.js';
import { JourneyService, type QuestionnaireProgressSource } from '../src/services/journey.js';
import type { PortalOutcome } from '../src/services/portal.js';
import { PortalNoticeService, type PortalSentNotices } from '../src/services/portalNotices.js';
import { OpenApiContract } from './contract/openapi.js';
import { contractFile } from './contract/serviceContract.js';
import { example } from './contract/consumer/example.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  KEY,
  OTHER_FIRM,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

const HER = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const OTHER_CLIENT = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const CASE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const POA = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a';
const PROPOSAL = '9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b';
const ACCESS = '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f';
const CONTACT = '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a';
const EVENT = '0e1f2a3b-4c5d-4e6f-9a7b-8c9d0e1f2a3b';
const HASH = 'a'.repeat(64);
const INBOX = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
/** A made-up name typed as a signature: it must never reach a log line. */
const SIGNER = 'Test Signer';

const herToken = jwt({ sub: HER, ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const bffFirm = new OpenApiContract('bff-firm.yaml');

const access = (over: Partial<PortalAccessChanged> = {}): PortalAccessChanged => ({
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: ACCESS,
  clientId: CLIENT,
  contactId: CONTACT,
  accountId: HER,
  active: true,
  rights: ['sign'],
  entityIds: [],
  ...over,
});

const progress = (over: Partial<QuestionnaireProgress> = {}): QuestionnaireProgress => ({
  caseId: CASE,
  taxYear: 2026,
  status: 'in_progress',
  version: 3,
  blocks: [],
  answered: 2,
  total: 5,
  complete: false,
  submittedAt: null,
  locked: false,
  lockReason: null,
  ...over,
});

const NOT_STARTED: PortalOutcome<QuestionnaireProgress> = {
  ok: false,
  response: { status: 404, body: { code: 'questionnaire_not_started' } },
};

const TEXT = {
  version: '2027-01',
  governs: 'bg',
  bg: 'Примерен текст на пълномощното',
  en: 'Example text of the power of attorney',
};
const APPROVAL = {
  signerName: 'Test Signer',
  approvedAt: '2026-12-09T10:00:00Z',
  withFullText: true,
  textVersion: '2027-01',
  contentHash: HASH,
  current: true,
};

const poa = (over: Record<string, unknown> = {}) => ({
  id: POA,
  clientId: CLIENT,
  entityId: null,
  scope: 'tax_authority',
  holderKind: 'firm',
  status: 'signing',
  documentId: null,
  text: TEXT,
  contentHash: HASH,
  approval: null,
  withdrawnAt: null,
  canApprove: true,
  canWithdraw: false,
  ...over,
});

const proposal = (status: string) => ({
  id: PROPOSAL,
  clientId: CLIENT,
  status,
  title: 'Annual return 2026',
  validUntil: '2027-01-31',
  lines: [],
  open: status === 'sent' || status === 'viewed',
});

const problemOf = (status: number, code: string) => ({
  status,
  body: { type: `https://example.test/${code}`, title: 'Refused', status, code },
});

const codeOf = (res: LightMyRequestResponse) => res.json<{ code?: string }>().code;

let ctx: FirmApp;
let lines: string[];
let flags: Set<string>;
let questionnaire: PortalOutcome<QuestionnaireProgress> | 'throw';
afterEach(async () => {
  await ctx.app.close();
});

const progressSource: QuestionnaireProgressSource = {
  progress: () =>
    questionnaire === 'throw'
      ? Promise.reject(new Error('connection refused'))
      : Promise.resolve(questionnaire),
};

async function build(token = herToken, on = ['portal.journey', 'portal.notices_page']) {
  flags = new Set(on);
  questionnaire = NOT_STARTED;
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  ctx = await firmApp(token, 2000, undefined, (upstream) => ({
    config: loadConfig({ LOG_LEVEL: 'info' }),
    logStream,
    journey: {
      journey: new JourneyService(upstream, progressSource, {
        timeoutMs: 2000,
        enabled: (flag) => Promise.resolve(flags.has(flag)),
      }),
      notices: new PortalNoticeService(upstream, { timeoutMs: 2000 }),
    },
  }));
  await ctx.portalAccess.apply(access());
}

const get = (url: string, headers: Record<string, string> = { cookie }) =>
  ctx.app.inject({ method: 'GET', url, headers });
const journey = async () => {
  const res = await get('/api/portal/v1/journey');
  bffFirm.check('get', '/api/portal/v1/journey', res);
  return res.json<JourneyView>();
};
const stateOf = (view: JourneyView, key: string) => view.steps.find((s) => s.key === key)?.state;
const approvePoa = (payload: object, headers: Record<string, string> = write) =>
  ctx.app.inject({ method: 'POST', url: `/api/portal/v1/poas/${POA}/approve`, headers, payload });

function sentToHer(proposals: unknown[], poas: unknown[]) {
  ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/proposals`] = {
    status: 200,
    body: { items: proposals },
  };
  ctx.upstream.answers['practice GET /v1/portal/poas'] = { status: 200, body: { items: poas } };
}

describe('portal journey: flags and who may (AF59, AF61)', () => {
  it('flag off: the journey, the powers of attorney and the Notifications page are 404 and nothing is asked', async () => {
    await build(herToken, []);
    for (const url of [
      '/api/portal/v1/journey',
      '/api/portal/v1/poas',
      '/api/portal/v1/notifications',
      '/api/portal/v1/notifications/catalogue',
    ]) {
      expect((await get(url)).statusCode).toBe(404);
    }
    expect(
      (await approvePoa({ consent: true, signerName: SIGNER, contentHash: HASH })).statusCode,
    ).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a client group that is not hers is 404; a portal contact of another firm and a firm member never get in', async () => {
    await build();
    expect((await get(`/api/portal/v1/journey?client=${OTHER_CLIENT}`)).statusCode).toBe(404);
    expect((await get(`/api/portal/v1/news-consent?client=${OTHER_CLIENT}`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
    await ctx.app.close();
    await build(jwt({ sub: HER, ws: OTHER_FIRM, ws_roles: ['contact'] }));
    expect((await get('/api/portal/v1/journey')).statusCode).toBe(404);
    await ctx.app.close();
    await build(memberToken);
    expect((await get('/api/portal/v1/poas')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('every write needs the CSRF token', async () => {
    await build();
    const body = { consent: true, signerName: SIGNER, contentHash: HASH };
    expect((await approvePoa(body, { cookie })).statusCode).toBe(403);
    const consent = await ctx.app.inject({
      method: 'PUT',
      url: '/api/portal/v1/news-consent',
      headers: { cookie },
      payload: { decision: 'withdrawn' },
    });
    expect(consent.statusCode).toBe(403);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe('portal journey: the stepper (AF59)', () => {
  it('not started, a fee proposal and a power of attorney to sign: the power of attorney comes first', async () => {
    await build(herToken, ['portal.journey', 'portal.questionnaire']);
    sentToHer([proposal('sent')], [poa()]);
    const view = await journey();
    expect(view.steps.map((s) => [s.key, s.state])).toEqual([
      ['questionnaire', 'todo'],
      ['documents', 'unavailable'],
      ['signatures', 'current'],
      ['return', 'unavailable'],
      ['payment', 'unavailable'],
    ]);
    expect(view.first).toMatchObject({ kind: 'poa', id: POA });
    expect(view.waiting.map((t) => t.kind)).toEqual(['sign', 'questionnaire']);
    expect(view.taxYear).toBeNull();
    expect(view.firmDoing).toBeNull();
    expect(ctx.upstream.seen.every((s) => s.token === herToken)).toBe(true);
  });

  it('with the questionnaire flag off its step is unavailable and filing is never asked', async () => {
    await build();
    questionnaire = 'throw';
    sentToHer([], []);
    const view = await journey();
    expect(stateOf(view, 'questionnaire')).toBe('unavailable');
    expect(stateOf(view, 'signatures')).toBe('waiting');
    expect(view.first).toBeUndefined();
    expect(view.partial).toBeUndefined();
  });

  it('sent to the firm, then awaiting her approval: the step is done and the firm line follows her case', async () => {
    await build(herToken, ['portal.journey', 'portal.questionnaire']);
    sentToHer([proposal('signed')], [poa({ status: 'signed' })]);
    questionnaire = { ok: true, value: progress({ submittedAt: '2027-01-10T09:00:00Z' }) };
    const sent = await journey();
    expect([stateOf(sent, 'questionnaire'), stateOf(sent, 'signatures')]).toEqual(['done', 'done']);
    expect(sent.firmDoing?.key).toBe('reviewing_answers');
    expect(sent.taxYear).toBe(2026);
    questionnaire = {
      ok: true,
      value: progress({ locked: true, lockReason: 'sent_for_approval' }),
    };
    expect((await journey()).firmDoing?.key).toBe('awaiting_approval');
  });

  it('a part that fails is named in partial; the rest still answers', async () => {
    await build(herToken, ['portal.journey', 'portal.questionnaire']);
    ctx.upstream.answers[`practice GET /v1/portal/clients/${CLIENT}/proposals`] = 'throw';
    ctx.upstream.answers['practice GET /v1/portal/poas'] = 'throw';
    questionnaire = { ok: true, value: progress() };
    const view = await journey();
    expect(view.partial).toEqual(['signatures']);
    expect(stateOf(view, 'signatures')).toBe('unavailable');
    expect(view.first).toMatchObject({ kind: 'questionnaire', id: CASE });
  });
});

describe('portal powers of attorney and news consent (AF56, AF59)', () => {
  it('lists her powers of attorney and approves one with the hash of her address; the typed name is not logged', async () => {
    await build();
    ctx.upstream.answers['practice GET /v1/portal/poas'] = {
      status: 200,
      body: { items: [poa()] },
    };
    const list = await get('/api/portal/v1/poas');
    expect(list.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/poas', list);
    expect(ctx.upstream.pathOf('practice', '/v1/portal/poas')).toBe(
      `/v1/portal/poas?client=${CLIENT}`,
    );
    ctx.upstream.answers[`practice POST /v1/portal/poas/${POA}/approve`] = {
      status: 200,
      body: poa({ approval: APPROVAL, canApprove: false, canWithdraw: true }),
    };
    const signed = await approvePoa({ consent: true, signerName: SIGNER, contentHash: HASH });
    expect(signed.statusCode).toBe(200);
    bffFirm.check('post', '/api/portal/v1/poas/{id}/approve', signed);
    const call = ctx.upstream.seen.at(-1);
    expect(call?.token).toBe(herToken);
    expect(call?.call.body).toMatchObject({ consent: true, signerName: SIGNER, contentHash: HASH });
    expect((call?.call.body as { ipHash: string }).ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(lines.join('')).not.toContain(SIGNER);
  });

  it('passes content_changed (409) on; a missing tick or a bad hash is 400 before any call', async () => {
    await build();
    ctx.upstream.answers[`practice POST /v1/portal/poas/${POA}/approve`] = problemOf(
      409,
      'content_changed',
    );
    const changed = await approvePoa({ consent: true, signerName: SIGNER, contentHash: HASH });
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, 'content_changed']);
    bffFirm.check('post', '/api/portal/v1/poas/{id}/approve', changed);
    const calls = ctx.upstream.seen.length;
    for (const bad of [
      { consent: false, signerName: SIGNER, contentHash: HASH },
      { consent: true, signerName: SIGNER, contentHash: 'x' },
      { consent: true, signerName: 'A', contentHash: HASH },
    ]) {
      expect((await approvePoa(bad)).statusCode).toBe(400);
    }
    expect(ctx.upstream.seen).toHaveLength(calls);
  });
});

describe('portal powers of attorney after the approval (V45, V47)', () => {
  it('counts an approved power as done, and not one she withdrew', async () => {
    await build();
    sentToHer([], [poa({ approval: APPROVAL, canApprove: false, canWithdraw: true })]);
    const approved = await journey();
    expect(stateOf(approved, 'signatures')).toBe('done');
    expect(approved.first).toBeUndefined();
    sentToHer([], [poa({ status: 'revoked', approval: APPROVAL, canApprove: false })]);
    expect(stateOf(await journey(), 'signatures')).toBe('waiting');
  });

  it('withdraws a power and gives her the copy of what she approved, with her own token', async () => {
    await build();
    const withdrawn = poa({
      status: 'revoked',
      approval: APPROVAL,
      withdrawnAt: '2026-12-10T10:00:00Z',
      canApprove: false,
    });
    ctx.upstream.answers[`practice POST /v1/portal/poas/${POA}/withdraw`] = {
      status: 200,
      body: withdrawn,
    };
    const gone = await ctx.app.inject({
      method: 'POST',
      url: `/api/portal/v1/poas/${POA}/withdraw`,
      headers: write,
    });
    expect(gone.statusCode).toBe(200);
    bffFirm.check('post', '/api/portal/v1/poas/{id}/withdraw', gone);
    ctx.upstream.answers[`practice GET /v1/portal/poas/${POA}/copy`] = {
      status: 200,
      body: {
        poaId: POA,
        fileName: 'power.txt',
        mediaType: 'text/plain; charset=utf-8',
        document: TEXT.bg,
        contentHash: HASH,
        approvedAt: APPROVAL.approvedAt,
        withdrawnAt: null,
      },
    };
    const copy = await get(`/api/portal/v1/poas/${POA}/copy`);
    expect(copy.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/poas/{id}/copy', copy);
    expect(ctx.upstream.seen.every((s) => s.token === herToken)).toBe(true);
    expect(lines.join('')).not.toContain(TEXT.bg);
  });

  it('withdrawing needs the CSRF token and the flag', async () => {
    await build();
    const url = `/api/portal/v1/poas/${POA}/withdraw`;
    const forged = await ctx.app.inject({ method: 'POST', url, headers: { cookie } });
    expect(forged.statusCode).toBe(403);
    await ctx.app.close();
    await build(herToken, []);
    expect((await ctx.app.inject({ method: 'POST', url, headers: write })).statusCode).toBe(404);
    expect((await get(`/api/portal/v1/poas/${POA}/copy`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('never tells her of the firm hold: no code and no notice (V47)', async () => {
    await build();
    ctx.upstream.answers[`practice POST /v1/portal/poas/${POA}/approve`] = problemOf(
      409,
      'clearance_required',
    );
    const held = await approvePoa({ consent: true, signerName: SIGNER, contentHash: HASH });
    expect([held.statusCode, codeOf(held)]).toEqual([409, 'transition_not_allowed']);
    expect(held.body).not.toContain('clearance');
    ctx.upstream.answers['notification GET /v1/notifications/sent'] = {
      status: 200,
      body: {
        items: [
          { ...SENT.items[0], eventId: KEY, eventKey: 'practice.proposal.start_held' },
          SENT.items[0],
        ],
      },
    };
    const sent = await get('/api/portal/v1/notifications');
    expect(sent.body).not.toContain('start_held');
  });

  it('reads and changes her news consent for her client group', async () => {
    await build();
    const decided = {
      decision: 'withdrawn',
      textVersion: '2026-12',
      decidedAt: '2026-12-09T10:00:00Z',
    };
    ctx.upstream.answers['practice GET /v1/portal/news-consent'] = { status: 200, body: decided };
    ctx.upstream.answers['practice PUT /v1/portal/news-consent'] = { status: 200, body: decided };
    const read = await get('/api/portal/v1/news-consent');
    expect(read.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/news-consent', read);
    const changed = await ctx.app.inject({
      method: 'PUT',
      url: '/api/portal/v1/news-consent',
      headers: write,
      payload: { decision: 'withdrawn' },
    });
    expect(changed.statusCode).toBe(200);
    bffFirm.check('put', '/api/portal/v1/news-consent', changed);
    expect(ctx.upstream.seen.at(-1)?.call).toMatchObject({
      path: `/v1/portal/news-consent?client=${CLIENT}`,
      body: { decision: 'withdrawn' },
    });
  });
});

const CONTACT_CATALOGUE = {
  keys: [
    {
      key: 'practice.proposal.to_sign',
      label: 'Proposals',
      title: 'A proposal to sign',
      body: 'Open the portal to read it.',
      smsText: null,
      channels: { defaults: { email: true, in_app: true } },
    },
  ],
};
const ACCOUNT_CATALOGUE = {
  keys: [
    {
      key: 'case.refund_due',
      label: 'Refund',
      title: 'A refund is due',
      body: 'Sign in to see it.',
      smsText: null,
      channels: { defaults: { email: true, in_app: true } },
    },
  ],
};
const SENT = {
  items: [
    {
      eventId: EVENT,
      eventKey: 'practice.proposal.to_sign',
      at: '2026-12-09T09:00:00Z',
      readAt: null,
      inboxItemId: INBOX,
      link: '/portal',
      channels: [{ channel: 'email', status: 'sent', at: '2026-12-09T09:00:05Z' }],
    },
    {
      eventId: INBOX,
      eventKey: 'case.refund_due',
      at: '2026-12-08T09:00:00Z',
      readAt: null,
      inboxItemId: null,
      link: '/',
      channels: [],
    },
  ],
};

/** Notification-service's texts of both audiences, in English. */
function answerCatalogues() {
  const path = 'notification GET /v1/notifications/catalogue?audience=';
  ctx.upstream.answers[`${path}contact&locale=en`] = { status: 200, body: CONTACT_CATALOGUE };
  ctx.upstream.answers[`${path}account&locale=en`] = { status: 200, body: ACCOUNT_CATALOGUE };
}

describe('portal Notifications page (AF61)', () => {
  it('lists what was sent with its channels, read state and catalogue text in her language', async () => {
    await build();
    ctx.upstream.answers['notification GET /v1/notifications/sent'] = { status: 200, body: SENT };
    answerCatalogues();
    const res = await get('/api/portal/v1/notifications?limit=20', {
      cookie,
      'accept-language': 'en',
    });
    expect(res.statusCode).toBe(200);
    bffFirm.check('get', '/api/portal/v1/notifications', res);
    expect(res.json<PortalSentNotices>().items[0]).toMatchObject({
      read: false,
      inboxItemId: INBOX,
      title: 'A proposal to sign',
      channels: [{ channel: 'email', status: 'sent' }],
    });
    // the notice to her own account, not to her as the firm's contact, has its text too
    expect(res.json<PortalSentNotices>().items[1]?.title).toBe('A refund is due');
    expect(ctx.upstream.pathOf('notification', '/v1/notifications/sent')).toBe(
      '/v1/notifications/sent?limit=20',
    );
  });

  it('marks the in-app copy read with her token; it needs the CSRF token and the flag', async () => {
    await build();
    ctx.upstream.answers[`notification POST /v1/notifications/inbox/${INBOX}/read`] = {
      status: 204,
      body: undefined,
    };
    const url = `/api/portal/v1/notifications/${INBOX}/read`;
    const res = await ctx.app.inject({ method: 'POST', url, headers: write });
    expect(res.statusCode).toBe(204);
    bffFirm.check('post', '/api/portal/v1/notifications/{id}/read', res);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({ token: herToken, service: 'notification' });
    expect((await ctx.app.inject({ method: 'POST', url, headers: { cookie } })).statusCode).toBe(
      403,
    );
    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/portal/v1/notifications/x/read',
          headers: write,
        })
      ).statusCode,
    ).toBe(404);
    flags.delete('portal.notices_page');
    const calls = ctx.upstream.seen.length;
    expect((await ctx.app.inject({ method: 'POST', url, headers: write })).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(calls);
  });

  it('without the catalogue the items come without texts and partial says so; the catalogue route passes on', async () => {
    await build();
    ctx.upstream.answers['notification GET /v1/notifications/sent'] = { status: 200, body: SENT };
    ctx.upstream.answers['notification GET /v1/notifications/catalogue'] = 'throw';
    const res = await get('/api/portal/v1/notifications');
    expect(res.json<PortalSentNotices>()).toMatchObject({ partial: ['catalogue'] });
    expect(res.json<PortalSentNotices>().items[0]?.title).toBeNull();
    bffFirm.check('get', '/api/portal/v1/notifications', res);
    answerCatalogues();
    const catalogue = await get('/api/portal/v1/notifications/catalogue', {
      cookie,
      'accept-language': 'en',
    });
    expect(catalogue.json()).toEqual({
      keys: [...CONTACT_CATALOGUE.keys, ...ACCOUNT_CATALOGUE.keys],
    });
    bffFirm.check('get', '/api/portal/v1/notifications/catalogue', catalogue);
    expect((await get('/api/portal/v1/notifications?before=yesterday')).statusCode).toBe(400);
  });
});

describe('firm: public page settings and the individual proposal (AF56, AF62)', () => {
  const PAGE = {
    enabled: true,
    slug: 'example-firm',
    intro: { en: 'Welcome' },
    howItWorks: {},
    serviceIds: [],
    leadOwnerId: null,
    notifyMemberIds: [],
    poaWithProposal: true,
    version: 4,
    updatedAt: '2026-12-09T09:00:00Z',
    privacyUrl: 'https://example.test/privacy',
    privacyText: {},
    served: false,
    missing: ['firm.phone'],
  };

  it('reads and sets the page with the member token, If-Match passed and the ETag back', async () => {
    await build(memberToken);
    ctx.upstream.answers['practice GET /v1/public-page'] = { status: 200, body: PAGE, etag: '"4"' };
    const read = await get('/api/firm/v1/settings/public-page');
    expect([read.statusCode, read.headers.etag]).toEqual([200, '"4"']);
    bffFirm.check('get', '/api/firm/v1/settings/public-page', read);
    ctx.upstream.answers['practice PUT /v1/public-page'] = problemOf(409, 'slug_taken');
    const taken = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/settings/public-page',
      headers: { ...write, 'if-match': '"4"' },
      payload: {
        enabled: true,
        slug: 'example-firm',
        privacyUrl: 'https://example.test/privacy',
        privacyText: { bg: 'Примерен текст' },
      },
    });
    expect(ctx.upstream.seen.at(-1)?.call.body).toMatchObject({
      privacyUrl: 'https://example.test/privacy',
      privacyText: { bg: 'Примерен текст' },
    });
    expect([taken.statusCode, codeOf(taken)]).toEqual([409, 'slug_taken']);
    expect(ctx.upstream.seen.at(-1)?.call.headers).toEqual({ 'if-match': '"4"' });
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
    const bad = await ctx.app.inject({
      method: 'PUT',
      url: '/api/firm/v1/settings/public-page',
      headers: write,
      payload: { enabled: true, slug: 'Not A Slug' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('drafts the individual proposal for a client (201 with the draft)', async () => {
    await build(memberToken);
    ctx.upstream.answers[`practice POST /v1/clients/${CLIENT}/individual-proposal`] = {
      status: 201,
      body: {
        ...(example(
          contractFile('practice.yaml'),
          { $ref: '#/components/schemas/Proposal' },
          'minimal',
        ) as object),
        id: PROPOSAL,
      },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/firm/v1/clients/${CLIENT}/individual-proposal`,
      headers: write,
      payload: { year: 2026 },
    });
    expect(res.statusCode).toBe(201);
    bffFirm.check('post', '/api/firm/v1/clients/{id}/individual-proposal', res);
    expect(ctx.upstream.seen.at(-1)?.call.body).toEqual({ year: 2026 });
  });
});
