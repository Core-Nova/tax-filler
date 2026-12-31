/* eslint-disable @typescript-eslint/no-explicit-any -- the services' JSON bodies are read field by field in the journey */
import { createHmac, randomInt, randomUUID } from 'node:crypto';

import { MAILPIT_URL } from '../env';
import {
  type Account,
  IDENTITY,
  type Tokens,
  api,
  devAdmin,
  acceptancesOf,
  grantAccountant,
  newAccount,
  signInMobile,
} from './identity';

/** Service addresses of the local stack (the firm services' own ports, dev-stack.mjs). */
export const SVC = {
  practice: 'http://localhost:8091',
  work: 'http://localhost:8092',
  conversation: 'http://localhost:8093',
  billing: 'http://localhost:8096',
  insights: 'http://localhost:8095',
  document: 'http://localhost:8085',
  bff: 'http://localhost:8080',
};
/** The development secrets the run's services were started with (README of this package). */
export const SECRETS = {
  esign: process.env.PRACTICE_ESIGN_CALLBACK_SECRET ?? 'e2e-esign-secret',
  inbound: process.env.CONVERSATION_INBOUND_SECRET ?? 'e2e-inbound-secret',
  payments: process.env.BILLING_PAYMENT_WEBHOOK_SECRET ?? 'e2e-pay-secret',
};

export interface Env {
  status: number;
  body: any;
  etag: string | null;
}

export interface Member {
  account: Account;
  role: string;
  userId: string;
  membershipId: string;
  tokens: Tokens;
}

export const idem = () => randomUUID();
// test-quality: allow-sleep polling helper for mail and eventual-consistency checks against live services
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function must(res: Env, what: string, ok: number[] = [200, 201, 202, 204]): Env {
  if (!ok.includes(res.status)) {
    throw new Error(`${what}: ${res.status} ${JSON.stringify(res.body).slice(0, 400)}`);
  }
  return res;
}

/** A token holder talking to one service. */
export class Caller {
  constructor(
    readonly base: string,
    public token: string,
  ) {}
  get(url: string) {
    return api(this.base, this.token, 'GET', url);
  }
  create(url: string, body: unknown) {
    return api(this.base, this.token, 'POST', url, body, { 'idempotency-key': idem() });
  }
  post(url: string, body?: unknown, ifMatch?: string) {
    return api(this.base, this.token, 'POST', url, body, ifMatch ? { 'if-match': ifMatch } : {});
  }
  /** A record move (`/transitions`) with the version of the record as `If-Match`. */
  async move(type: string, rec: { id: string; version: number }, to: string, input?: unknown) {
    return this.post(
      `/v1/${type}/${rec.id}/transitions`,
      { to, ...(input ? { input } : {}) },
      `"${rec.version}"`,
    );
  }
}

export async function mailCode(email: string, param: string): Promise<string> {
  const re = new RegExp(`${param}=([A-Za-z0-9_-]+)`);
  for (let i = 0; i < 60; i += 1) {
    const list = (await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    ).then((r) => r.json())) as { messages?: { ID: string }[] };
    for (const { ID } of list.messages ?? []) {
      const msg = (await fetch(`${MAILPIT_URL}/api/v1/message/${ID}`).then((r) => r.json())) as {
        Text?: string;
      };
      const hit = re.exec(msg.Text ?? '')?.[1];
      if (hit) return hit;
    }
    // test-quality: allow-sleep polls Mailpit for the mail until it arrives
    await sleep(300);
  }
  throw new Error(`no mail with ${param} for ${email}`);
}

export const hmacHex = (secret: string, ...parts: (string | Buffer)[]) => {
  const mac = createHmac('sha256', secret);
  parts.forEach((p) => mac.update(p));
  return mac.digest('hex');
};

async function inviteMember(partnerTokens: Tokens, role: string, label: string): Promise<Account> {
  const acc = await newAccount(label);
  must(
    await api(
      IDENTITY,
      partnerTokens.accessToken,
      'POST',
      '/v1/invites',
      { email: acc.email, roles: [role] },
      { 'idempotency-key': idem() },
    ),
    `invite ${label}`,
  );
  const code = await mailCode(acc.email, 'code');
  const t = await signInMobile(acc);
  must(
    await api(IDENTITY, t.accessToken, 'POST', '/v1/invites/accept', { code }),
    `accept ${label}`,
  );
  return acc;
}

async function memberOf(items: any[], account: Account, role: string): Promise<Member> {
  const row = items.find((m) => m.data?.userId === account.userId);
  if (!row) throw new Error(`member ${role} not listed: ${JSON.stringify(items).slice(0, 300)}`);
  return {
    account,
    role,
    userId: account.userId!,
    membershipId: row.id,
    tokens: await signInMobile(account),
  };
}

/** The firm and its four members, made through identity's APIs. */
export async function makeFirm(): Promise<{
  firmName: string;
  firmId: string;
  members: Record<'partner' | 'accountantA' | 'accountantB' | 'assistant', Member>;
}> {
  const admin = devAdmin();
  const partnerAcc = await newAccount('partner');
  await grantAccountant(admin, partnerAcc);
  const t0 = await signInMobile(partnerAcc);
  const firmName = `Кантора Тест ${randomInt(100_000)}`;
  const created = must(
    await api(IDENTITY, t0.accessToken, 'POST', '/v1/firms', {
      name: firmName,
      mailDomain: 'kantora.example',
      acceptances: await acceptancesOf('accountant-terms', 'data-processing-addendum'),
    }),
    'create firm',
  );
  const firmId: string = created.body.id;
  let partnerTokens = await signInMobile(partnerAcc);
  const accA = await inviteMember(partnerTokens, 'accountant', 'accountant-a');
  const accB = await inviteMember(partnerTokens, 'accountant', 'accountant-b');
  const accC = await inviteMember(partnerTokens, 'assistant', 'assistant');
  partnerTokens = await signInMobile(partnerAcc);
  const list = must(
    await api(IDENTITY, partnerTokens.accessToken, 'GET', '/v1/members'),
    'members',
  );
  const items: any[] = list.body.items ?? list.body.data ?? list.body;
  return {
    firmName,
    firmId,
    members: {
      partner: await memberOf(items, partnerAcc, 'partner'),
      accountantA: await memberOf(items, accA, 'accountant'),
      accountantB: await memberOf(items, accB, 'accountant'),
      assistant: await memberOf(items, accC, 'assistant'),
    },
  };
}

export type Firm = Awaited<ReturnType<typeof makeFirm>>;

// test-quality: allow-clock the real current date: the services judge dates against their own clock
const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const inDays = (n: number) => iso(new Date(today.getTime() + n * 86_400_000));
export const eur = (amount: string) => ({ amount, currency: 'EUR' as const });

/** Absence of accountant B with accountant A as cover (identity's absence API). */
export async function makeAbsence(firm: Firm) {
  const { partner, accountantA, accountantB } = firm.members;
  return must(
    await api(IDENTITY, partner.tokens.accessToken, 'POST', '/v1/absences', {
      membershipId: accountantB.membershipId,
      startsOn: inDays(0),
      endsOn: inDays(6),
      coverMembershipId: accountantA.membershipId,
    }),
    'absence',
  ).body;
}

export const COMPANIES = [
  'Алфа Трейд ЕООД',
  'Бета Софт ООД',
  'Гама Строй ЕООД',
  'Делта Логистик ЕООД',
  'Епсилон Консулт ООД',
];

/** A contact of the client group who joined the firm's portal: their token carries the firm and only `contact`. */
export interface PortalContact {
  account: Account;
  record: any;
  tokens: Tokens;
}

export interface Practice {
  client: any;
  person: any;
  companies: any[];
  contact: PortalContact;
  engagements: any[];
  proposal: any;
}

/** The firm mails the contact an invitation; they accept with their own account, and their next token opens the portal. */
async function joinPortal(partner: Caller, access: any, account: Account): Promise<Tokens> {
  must(
    await partner.post(`/v1/portal-access/${access.id}/invite`, undefined, `"${access.version}"`),
    'portal invitation',
  );
  const code = await mailCode(account.email, 'code');
  const own = await signInMobile(account);
  const joined = must(
    await api(SVC.bff, own.accessToken, 'POST', '/api/v1/portal-invitations/accept', { code }),
    'accept the portal invitation',
  ).body;
  if (!joined.ready || !joined.active) throw new Error(`not joined: ${JSON.stringify(joined)}`);
  return signInMobile(account);
}

/** The client group with one person and five companies, a portal contact, the service and a proposal for the five companies. */
export async function makePractice(firm: Firm): Promise<Practice> {
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const client = must(
    await partner.create('/v1/clients', { name: 'Семейство Тестови', kind: 'family', since: 2026 }),
    'client',
  ).body;
  const person = must(
    await partner.create('/v1/entities', {
      clientId: client.id,
      name: 'Иван Тестов',
      entityKind: 'person',
    }),
    'person entity',
  ).body;
  const companies: any[] = [];
  for (const [i, name] of COMPANIES.entries()) {
    companies.push(
      must(
        await partner.create('/v1/entities', {
          clientId: client.id,
          name,
          entityKind: 'company',
          registerId: `10000000${i}`,
          vatRegistered: true,
          yearEnd: '12-31',
        }),
        `company ${i}`,
      ).body,
    );
  }
  const account = await newAccount('portal', false);
  const record = must(
    await partner.create('/v1/contacts', {
      clientId: client.id,
      name: 'Иван Тестов',
      email: account.email,
      language: 'bg',
      roles: [
        { entityId: null, role: 'owner' },
        ...companies.map((c) => ({ entityId: c.id, role: 'director' })),
      ],
    }),
    'contact',
  ).body;
  must(
    await partner.create('/v1/services', {
      key: 'vat',
      name: 'Месечна ДДС декларация',
      recurrence: 'monthly',
      defaultFee: eur('60.00'),
    }),
    'service',
    [200, 201, 409],
  );
  const proposal = must(
    await partner.create('/v1/proposals', {
      clientId: client.id,
      title: 'Счетоводно обслужване и ДДС',
      recipientId: record.id,
      lines: companies.map((c) => ({
        serviceKey: 'vat',
        entityId: c.id,
        from: '2026-11-01',
        fee: eur('60.00'),
      })),
    }),
    'proposal',
  ).body;
  const access = must(
    await partner.create('/v1/portal-access', {
      clientId: client.id,
      contactId: record.id,
      rights: ['sign', 'pay', 'upload', 'approve'],
      entityIds: [],
    }),
    'portal access',
  ).body;
  const tokens = await joinPortal(partner, access, account);
  const contact = { account, record, tokens };
  return { client, person, companies, contact, engagements: [], proposal };
}

/** Polls until the check gives a value (events between services are asynchronous). */
export async function eventually<T>(
  what: string,
  check: () => Promise<T | undefined | false>,
  ms = 30_000,
): Promise<T> {
  // test-quality: allow-clock deadline of a real-time wait for live services
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    // test-quality: allow-clock deadline of a real-time wait for live services
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    // test-quality: allow-sleep poll interval of eventually(): waits for live services to converge
    await sleep(500);
  }
}

const items = (b: any): any[] => b?.items ?? b?.data ?? [];

/** Sends the proposal and plays the e-signature provider's signed callback; the five jobs arrive by event. */
export async function signProposal(firm: Firm, practice: Practice): Promise<any[]> {
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const sent = must(
    await partner.post(
      `/v1/proposals/${practice.proposal.id}/send`,
      { channel: 'portal' },
      `"${practice.proposal.version}"`,
    ),
    'send proposal',
  );
  const raw = JSON.stringify({
    eventId: `evt-${idem()}`,
    outcome: 'signed',
    // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
    occurredAt: new Date().toISOString(),
  });
  const res = await fetch(`${SVC.practice}/v1/proposals/${sent.body.id}/sign-callback`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': hmacHex(SECRETS.esign, raw) },
    body: raw,
  });
  if (res.status >= 300) throw new Error(`sign callback ${res.status} ${await res.text()}`);
  const work = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
  return eventually('five jobs from the signed proposal', async () => {
    const r = await work.get(`/v1/jobs?client=${practice.client.id}&limit=50`);
    const jobs = items(r.body);
    return jobs.length >= 5 ? jobs : undefined;
  });
}

/** ISO week of a date, `YYYY-Www`. */
// test-quality: allow-clock the real current date: the services judge dates against their own clock
export function isoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const first = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - first.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const patch = (c: Caller, type: string, rec: { id: string; version: number }, body: unknown) =>
  api(c.base, c.token, 'PATCH', `/v1/${type}/${rec.id}`, body, {
    'if-match': `"${rec.version}"`,
    'content-type': 'application/merge-patch+json',
  });

/** One job from preparer to filed with an NRA number; the reviewer is never the preparer. */
export async function fileJob(firm: Firm, job: any, nraNumber: string): Promise<any> {
  const { partner, accountantA } = firm.members;
  const prep = new Caller(SVC.work, accountantA.tokens.accessToken);
  const boss = new Caller(SVC.work, partner.tokens.accessToken);
  let rec = must(
    await patch(boss, 'jobs', job, {
      preparerId: accountantA.userId,
      reviewerId: partner.userId,
      due: inDays(2),
    }),
    'assign job',
  ).body;
  rec = must(await prep.move('jobs', rec, 'in_progress'), 'start').body;
  rec = must(
    await prep.move('jobs', rec, 'review', { reviewerId: partner.userId }),
    'to review',
  ).body;
  const own = await prep.move('jobs', rec, 'ready_to_file');
  if (own.status !== 403) throw new Error(`the preparer approved their own job: ${own.status}`);
  rec = must(await boss.move('jobs', rec, 'ready_to_file'), 'approve').body;
  rec = must(
    await boss.move('jobs', rec, 'filed', {
      nraNumber,
      // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
      filedAt: new Date().toISOString().replace('Z', '+00:00'),
    }),
    'file',
  ).body;
  return rec;
}

/** Time entries of accountant A on a job, then the week submitted by A and approved by the partner. */
export async function timesheet(firm: Firm, job: any) {
  const { partner, accountantA } = firm.members;
  const a = new Caller(SVC.work, accountantA.tokens.accessToken);
  const boss = new Caller(SVC.work, partner.tokens.accessToken);
  for (const minutes of [90, 45]) {
    must(
      await a.create('/v1/time-entries', {
        memberId: accountantA.userId,
        jobId: job.id,
        clientId: job.data.clientId,
        date: inDays(0),
        minutes,
        billable: true,
        note: 'ДДС',
      }),
      'time entry',
    );
  }
  const week = isoWeek();
  let sheet = must(await a.get(`/v1/timesheets/${accountantA.userId}/${week}`), 'timesheet').body;
  sheet = must(
    await a.post(`/v1/timesheets/${accountantA.userId}/${week}/submit`, {}, `"${sheet.version}"`),
    'submit week',
  ).body;
  const self = await a.post(
    `/v1/timesheets/${accountantA.userId}/${week}/approve`,
    {},
    `"${sheet.version}"`,
  );
  if (self.status !== 403) throw new Error(`a member approved their own week: ${self.status}`);
  sheet = must(
    await boss.post(
      `/v1/timesheets/${accountantA.userId}/${week}/approve`,
      {},
      `"${sheet.version}"`,
    ),
    'approve week',
  ).body;
  return { week, sheet };
}

/** Fictional details for the firm's documents; nothing is issued before the firm has stated its own (V50). */
export const ISSUER = {
  issuer: {
    name: 'Примерна Кантора ЕООД',
    address: 'гр. Пример, ул. Тестова 1',
    identificationNumber: '000000000',
    vatNumber: 'BG000000000',
  },
  vatRegistered: true,
};

export const RECIPIENT = {
  name: 'Примерен Клиент ООД',
  address: 'гр. Пример, ул. Тестова 2',
  identificationNumber: '000000000',
};

/** An invoice for the filed job's engagement, issued; the firm records a first part paid by bank transfer. */
export async function invoiceAndPartPay(
  firm: Firm,
  practice: Practice,
  engagementIds: string[],
  jobId: string,
) {
  const boss = new Caller(SVC.billing, firm.members.partner.tokens.accessToken);
  let inv = must(
    await boss.create('/v1/invoices', {
      clientId: practice.client.id,
      period: '2026-11',
      lines: engagementIds.map((id) => ({ engagementId: id, jobId })),
    }),
    'invoice',
  ).body;
  must(await api(SVC.billing, boss.token, 'PUT', '/v1/settings', ISSUER), 'billing settings');
  inv = must(
    await boss.move('invoices', inv, 'issued', {
      // the billed month is over, so the date of the tax event is stated
      taxEventDate: '2026-11-30',
      recipient: RECIPIENT,
    }),
    'issue',
  ).body;
  const total = inv.data.total;
  const part = { ...total, amount: (Number(total.amount) / 3).toFixed(2) };
  const paid = must(
    await api(
      SVC.billing,
      boss.token,
      'POST',
      `/v1/invoices/${inv.id}/payments`,
      { amount: part, paidOn: inDays(0), method: 'bank_transfer', reference: 'e2e' },
      { 'idempotency-key': idem(), 'if-match': `"${inv.version}"` },
    ),
    'payment',
  ).body;
  return { invoice: paid, total, issued: inv };
}

/** The contact pays what is still open: the checkout through the portal, then the fake provider's signed notice. */
export async function payOnline(practice: Practice, invoiceId: string) {
  const portal = new Caller(SVC.bff, practice.contact.tokens.accessToken);
  const url = `/api/portal/v1/invoices/${invoiceId}`;
  const seen = must(await portal.get(url), 'the invoice in the portal').body;
  const checkout = must(await portal.post(`${url}/pay`), 'checkout').body;
  const open = {
    ...seen.data.total,
    amount: ((Number(seen.data.total.amount) * 2) / 3).toFixed(2),
  };
  const notice = paymentNotice(checkout.checkoutUrl, open);
  const res = await fetch(`${SVC.billing}/v1/webhooks/payments/fake`, {
    method: 'POST',
    headers: notice.headers,
    body: notice.raw,
  });
  if (res.status !== 204) throw new Error(`payment notice ${res.status} ${await res.text()}`);
  return must(await portal.get(url), 'the invoice after paying').body;
}

/** The signed notice the fake payment provider sends for a checkout. */
function paymentNotice(checkoutUrl: string, amount: unknown) {
  const raw = JSON.stringify({
    eventId: `pay-${idem()}`,
    type: 'payment.succeeded',
    checkoutId: checkoutUrl.split('/').pop(),
    amount,
    // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
    paidAt: new Date().toISOString(),
  });
  // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
  const ts = new Date().toISOString().replace('Z', '+00:00');
  return {
    raw,
    headers: {
      'content-type': 'application/json',
      'x-timestamp': ts,
      'x-signature': hmacHex(SECRETS.payments, ts, '.', raw),
    },
  };
}

/** A document request with two items for a company's job; one arrives by hand, the other through the portal. */
export async function documentRequest(firm: Firm, practice: Practice, job: any) {
  const boss = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
  const req = must(
    await boss.create('/v1/requests', {
      title: 'Документи за ноември',
      clientId: practice.client.id,
      entityIds: [job.data.entityId],
      jobId: job.id,
      due: inDays(3),
      channels: ['portal'],
      items: [{ title: 'Банкови извлечения' }, { title: 'Фактури за продажби' }],
    }),
    'document request',
  ).body;
  return req;
}

/** A shared mailbox, one signed inbound e-mail from the client's contact, assigned to accountant A and filed to the group. */
export async function inboundMail(firm: Firm, practice: Practice) {
  const boss = new Caller(SVC.conversation, firm.members.partner.tokens.accessToken);
  const box = must(
    await boss.create('/v1/mailboxes', {
      address: `kantora-${randomInt(100_000)}@kantora.example`,
      kind: 'shared',
      method: 'forwarding',
    }),
    'mailbox',
  ).body;
  const token = /in\+([A-Za-z0-9_-]+)@/.exec(box.data.inboundAddress)?.[1];
  if (!token) throw new Error(`no inbound token in ${box.data.inboundAddress}`);
  const raw = JSON.stringify({
    messageId: `<${idem()}@client.example>`,
    from: practice.contact.account.email,
    to: [box.data.address],
    subject: 'Фактури за ноември',
    text: 'Изпращам фактурите за месеца.',
    // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
    receivedAt: new Date().toISOString(),
  });
  // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
  const ts = new Date().toISOString().replace('Z', '+00:00');
  const hook = await fetch(`${SVC.conversation}/v1/inbound/${token}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-timestamp': ts,
      'x-signature': hmacHex(SECRETS.inbound, ts, '.', raw),
    },
    body: raw,
  });
  if (hook.status !== 202) throw new Error(`inbound ${hook.status} ${await hook.text()}`);
  const item = await eventually('the triage item', async () => {
    const r = await boss.get('/v1/triage-items?limit=20');
    return items(r.body).find((i) => i.data.mailboxId === box.id);
  });
  const assigned = must(
    await boss.post(
      `/v1/triage-items/${item.id}/assign`,
      { assigneeId: firm.members.accountantA.userId },
      `"${item.version}"`,
    ),
    'assign triage',
  ).body;
  const filed = must(
    await boss.post(
      `/v1/triage-items/${item.id}/file`,
      { clientId: practice.client.id },
      `"${assigned.version}"`,
    ),
    'file triage',
  ).body;
  return { box, item: filed };
}

/** A second job sent to review (reviewer: the partner), so the partner's Today has work waiting. */
export async function sendToReview(firm: Firm, job: any) {
  const { partner, accountantA } = firm.members;
  const prep = new Caller(SVC.work, accountantA.tokens.accessToken);
  const boss = new Caller(SVC.work, partner.tokens.accessToken);
  let rec = must(
    await patch(boss, 'jobs', job, {
      preparerId: accountantA.userId,
      reviewerId: partner.userId,
      due: inDays(4),
    }),
    'assign',
  ).body;
  rec = must(await prep.move('jobs', rec, 'in_progress'), 'start').body;
  return must(await prep.move('jobs', rec, 'review', { reviewerId: partner.userId }), 'to review')
    .body;
}

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * The contact answers the request's open item through the portal routes only: upload target, bytes to the store,
 * complete. Nobody files it by hand: document-service publishes `document.received` and work-service marks the item.
 * Resolves once the request shows that item received with the file's id.
 */
export async function answerThroughPortal(firm: Firm, practice: Practice, request: any) {
  const { accessToken } = practice.contact.tokens;
  const item = request.data.items.find((i: any) => !i.received);
  const slot = `/api/portal/v1/requests/${request.id}/items/${item.id}`;
  const target = must(
    await api(
      SVC.bff,
      accessToken,
      'POST',
      `${slot}/upload`,
      { fileName: 'prodazhbi.png', contentType: 'image/png', size: PNG.length },
      { 'idempotency-key': idem() },
    ),
    'portal upload',
  ).body;
  const put = await fetch(target.uploadUrl, {
    method: 'PUT',
    headers: target.headers ?? {},
    body: PNG,
  });
  if (!put.ok) throw new Error(`put ${put.status}`);
  const file = must(
    await api(SVC.bff, accessToken, 'POST', `${slot}/upload/complete`, { fileId: target.fileId }),
    'complete the upload',
  ).body;
  const assistant = new Caller(SVC.work, firm.members.assistant.tokens.accessToken);
  const done = await eventually('the item filed by document.received', async () => {
    const res = await assistant.get(`/v1/requests/${request.id}`);
    const filed = res.body?.data?.items?.find((i: any) => i.id === item.id);
    return filed?.received && filed.documentId === file.id ? res.body : undefined;
  });
  return { file, request: done };
}

/** The firm marks a request item received by hand. */
export async function receiveItem(firm: Firm, request: any) {
  const boss = new Caller(SVC.work, firm.members.assistant.tokens.accessToken);
  const itemId = request.data.items[0].id;
  return boss.post(
    `/v1/requests/${request.id}/items/${itemId}/received`,
    {},
    `"${request.version}"`,
  );
}

export { items as itemsOf };

/** Someone with a firm of their own who is also invited to the portal of [firm]: their account and the mailed code. */
export async function inviteOwnerToPortal(firm: Firm, practice: Practice) {
  const account = await newAccount('two-workspaces');
  await grantAccountant(devAdmin(), account);
  const own = await signInMobile(account);
  const made = must(
    await api(IDENTITY, own.accessToken, 'POST', '/v1/firms', {
      name: `Втора кантора ${randomInt(100_000)}`,
      mailDomain: 'vtora.example',
      acceptances: await acceptancesOf('accountant-terms', 'data-processing-addendum'),
    }),
    'create the second firm',
  ).body;
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const clientId = practice.client.id;
  const contact = must(
    await partner.create('/v1/contacts', {
      clientId,
      name: 'Тест Собственик',
      email: account.email,
      roles: [],
    }),
    'second contact',
  ).body;
  const access = must(
    await partner.create('/v1/portal-access', {
      clientId,
      contactId: contact.id,
      rights: ['upload'],
      entityIds: [],
    }),
    'second portal access',
  ).body;
  must(
    await partner.post(`/v1/portal-access/${access.id}/invite`, undefined, `"${access.version}"`),
    'second portal invitation',
  );
  return { account, ownFirmId: made.id as string, code: await mailCode(account.email, 'code') };
}
