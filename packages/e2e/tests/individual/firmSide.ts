/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/restrict-template-expressions, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- the services' JSON bodies are read field by field in the journey, as in firm/world.ts */
import { randomInt, randomUUID } from 'node:crypto';

import { Synthetic } from '../../../test-data/src/index';
import { type Tokens, api } from '../firm/identity';
import { type Firm, Caller, SVC, eventually, inDays, must } from '../firm/world';
import { RETURN_YEAR, bffCall } from './world';

/**
 * AF63: the firm's half of the individual journey, and what has no screen. Every function here is an API call, because
 * the screen for it does not exist (or is not reachable from a browser session of the suite); each says why.
 *
 * - The firm's accept and send back of a document line exist on the job page (`ri-*` test ids, AF58) but need the job's
 *   id and a second signed-in browser; here they go through the BFF route the screen itself calls
 *   (`POST /api/firm/v1/requests/{id}/items/{itemId}/accept|reject`), with the partner's token.
 * - "Prepare and send to her" has no screen and no BFF route for a firm's client's case: the firm reads and writes that
 *   case with a token exchanged under her grant, and the exchange needs the BFF's own client secret. The one call the
 *   suite can make is filing-service's status move with her own token, which the contract allows for `filing.prepare`
 *   ("the owner, or a delegate"). It stands in for the firm's move.
 * - Filing the job is work-service's job move with the partner's token (`fileJob` in firm/world.ts does the same).
 * Synthetic data only.
 */
export const FILING = process.env['E2E_FILING_URL'] ?? 'http://localhost:8084';

/** The firm's requests of her client group: the work records, newest first. */
async function requestsOf(firm: Firm, clientId: string): Promise<any[]> {
  const partner = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
  const res = must(await partner.get(`/v1/requests?client=${clientId}&limit=50`), 'list requests');
  return res.body.items ?? [];
}

export interface LineRef {
  requestId: string;
  itemId: string;
  version: number;
}

/** The first line of her return's request that is in `state`, with the request's version for `If-Match`. */
async function lineIn(firm: Firm, clientId: string, state: string): Promise<LineRef | undefined> {
  for (const request of await requestsOf(firm, clientId)) {
    const item = (request.data?.items ?? []).find((i: { state?: string }) => i.state === state);
    if (item) return { requestId: request.id, itemId: item.id, version: request.version };
  }
  return undefined;
}

/** Waits for a line in `state` (her upload reaches work-service through an event) and returns it. */
export function waitForLine(firm: Firm, clientId: string, state: string): Promise<LineRef> {
  return eventually(`a line in state ${state}`, () => lineIn(firm, clientId, state), 60_000);
}

/** The firm sends the file of a line back (`reject`, with a reason code and a note) or takes it (`accept`). */
export async function firmMovesLine(
  firm: Firm,
  line: LineRef,
  action: 'accept' | 'reject',
): Promise<void> {
  const body =
    action === 'reject' ? { code: 'unreadable', note: 'Снимката е размазана.' } : undefined;
  must(
    await bffCall(
      firm.members.partner.tokens,
      'POST',
      `/api/firm/v1/requests/${line.requestId}/items/${line.itemId}/${action}`,
      body,
      { 'if-match': `"${line.version}"` },
    ),
    `${action} the line`,
  );
}

/** Her case of the year: its id and version, from the portal's return view. */
export async function caseOf(
  tokens: Tokens,
  clientId: string,
  year: number = RETURN_YEAR,
): Promise<{ id: string; version: number }> {
  const view = await eventually('her case on the return view', async () => {
    const res = await bffCall(
      tokens,
      'GET',
      `/api/portal/v1/return?client=${clientId}&year=${year}`,
    );
    return res.status === 200 && res.body.caseId ? res.body : undefined;
  });
  return { id: view.caseId as string, version: view.version as number };
}

/**
 * Her salary: a typed employer certificate (`sb_45_1`) on her case, through the BFF's manual route (the screen for it
 * belongs to the self-filing flow, not to the firm's return). Names, numbers and amounts are synthetic; `withheld` is
 * the tax the employer kept, `income` the taxable income, both decimal strings.
 */
export async function typeSalary(
  tokens: Tokens,
  caseId: string,
  amounts: { income: string; withheld: string; year?: number },
): Promise<void> {
  const synthetic = new Synthetic(randomInt(1_000_000_007));
  const person = synthetic.person();
  must(
    await bffCall(tokens, 'POST', `/api/v1/cases/${caseId}/documents/${randomUUID()}/manual`, {
      docType: 'sb_45_1',
      fields: {
        employer_name: 'Test Employer',
        employer_eik: synthetic.eik(),
        employee_egn: person.egn,
        tax_year: String(amounts.year ?? RETURN_YEAR),
        taxable_income: amounts.income,
        tax_total: amounts.withheld,
      },
    }),
    'type the employer certificate',
  );
}

/**
 * Her details as the firm fills them in for her (`PUT /v1/cases/{id}/details`, her own token, as `sendReturnToHer`): name,
 * personal number, address and, for a refund, the IBAN, all from the project's synthetic generator, tax residence
 * Bulgaria, and one child (Part II of the forms; the count follows the list) when `child` is set. The details are what
 * the firm's "prepare" asks for, so a case without them is never complete.
 */
export async function typeDetails(
  tokens: Tokens,
  caseId: string,
  options: { child: boolean },
): Promise<void> {
  const synthetic = new Synthetic(randomInt(1_000_000_007));
  const person = synthetic.person();
  const now = must(await api(FILING, tokens.accessToken, 'GET', `/v1/cases/${caseId}`), 'case');
  const children = options.child
    ? [
        {
          firstName: 'Мила',
          lastName: 'Тестова',
          personalId: synthetic.egn(new Date(Date.UTC(2018, 2, 9)), false),
          residence: 'BG',
          role: 'parent',
          notInStateCare: true,
        },
      ]
    : undefined;
  must(
    await api(
      FILING,
      tokens.accessToken,
      'PUT',
      `/v1/cases/${caseId}/details`,
      {
        firstName: 'Тест',
        lastName: 'Клиентова',
        egn: person.egn,
        iban: person.iban,
        address: 'гр. София, ул. Тест 1',
        taxResidence: 'BG',
        ...(children ? { children } : {}),
      },
      { 'if-match': `"${now.body.version}"` },
    ),
    'type her details',
  );
}

/** What is still missing on her case, as `kind:key` words (never values). */
async function missingOf(tokens: Tokens, caseId: string): Promise<string[]> {
  const res = must(
    await api(FILING, tokens.accessToken, 'GET', `/v1/cases/${caseId}/missing`),
    'what is missing',
  );
  const list: any[] = res.body?.missing ?? [];
  return list.map((m) => `${m.kind ?? '?'}:${m.key ?? '?'}`);
}

/**
 * The firm's "prepare and send to her": the computation is made, the case moves to ready for review and on to waiting for
 * her approval. Stands in for the firm's move (see the file comment); fails with the list of what is missing when the
 * case is not complete, so a first live run says what the firm would still have to fill in.
 */
export async function sendReturnToHer(tokens: Tokens, caseId: string): Promise<void> {
  must(await api(FILING, tokens.accessToken, 'GET', `/v1/cases/${caseId}/computation`), 'compute');
  const missing = await missingOf(tokens, caseId);
  if (missing.length > 0) throw new Error(`the case is not complete: ${missing.join(', ')}`);
  for (const to of ['ready_for_review', 'awaiting_client_approval']) {
    const now = must(await api(FILING, tokens.accessToken, 'GET', `/v1/cases/${caseId}`), 'case');
    must(
      await api(
        FILING,
        tokens.accessToken,
        'POST',
        `/v1/cases/${caseId}/transitions`,
        { to },
        { 'if-match': `"${now.body.version}"` },
      ),
      `move the case to ${to}`,
    );
  }
}

/**
 * The firm files her job once she approved: work-service moves the job to ready to file by itself (`case.approved`), then
 * the partner files it with the receipt number. Returns the number.
 */
export async function fileHerJob(
  firm: Firm,
  clientId: string,
  year: number = RETURN_YEAR,
): Promise<string> {
  const boss = new Caller(SVC.work, firm.members.partner.tokens.accessToken);
  let seen = 'no job of her client group';
  const job = await eventually(
    'her job ready to file',
    async () => {
      const res = await boss.get(`/v1/jobs?client=${clientId}&limit=50`);
      const jobs: any[] = res.body?.items ?? [];
      // codes only, for the failure message: status, whether the job carries the case, its service key
      seen = jobs
        .map((j) => `${j.status?.key}/${j.data?.caseId ? 'case' : 'no-case'}/${j.data?.serviceKey}`)
        .join(', ');
      return jobs.find((j) => j.data?.caseId && j.status?.key === 'ready_to_file');
    },
    60_000,
  ).catch((e: unknown) => {
    const reason = e instanceof Error ? e.message : String(e);
    throw new Error(`${reason}; jobs seen (status/case/service): ${seen || 'none'}`);
  });
  const nraNumber = `NRA-${year + 1}-${String(randomInt(100_000, 999_999))}`;
  must(
    await boss.move('jobs', job, 'filed', {
      nraNumber,
      // test-quality: allow-clock event time sent to the live service, which compares it with its own clock
      filedAt: new Date().toISOString().replace('Z', '+00:00'),
    }),
    'file the job',
  );
  return nraNumber;
}

/**
 * The firm drafts a power of attorney for her own person and sends it to her portal (practice-service's record routes
 * with the partner's token; the firm's screens for it are on the client file and are not driven here).
 */
export async function sendPoaToHer(firm: Firm, clientId: string): Promise<void> {
  const partner = new Caller(SVC.practice, firm.members.partner.tokens.accessToken);
  const entities = must(await partner.get(`/v1/entities?client=${clientId}`), 'her entities');
  const draft = must(
    await partner.create('/v1/poas', {
      clientId,
      entityId: entities.body.items[0].id,
      scope: 'tax_authority',
      holderKind: 'firm',
      capabilities: ['filing'],
      expiresOn: inDays(365),
    }),
    'draft the power of attorney',
  ).body;
  must(
    await partner.post(`/v1/poas/${draft.id}/transitions`, { to: 'signing' }, `"${draft.version}"`),
    'send the power of attorney',
  );
}
