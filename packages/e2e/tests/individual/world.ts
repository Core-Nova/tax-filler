/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/restrict-template-expressions -- the services' JSON bodies are read field by field in the journey, as in firm/world.ts */
import { randomUUID } from 'node:crypto';

import { BFF, PASSWORD, linkTokenFromMail, randomEmail } from '../fixtures';
import { type Account, type Tokens, api, signInMobile } from '../firm/identity';
import { type Firm, SVC, eventually, eur, idem, must } from '../firm/world';

/**
 * AF63 scaffolding: the world of the individual client journey, made through the APIs (no browser), so a spec can start
 * from any step. All names, addresses and amounts are synthetic: addresses end in `.test`, the person and the firm are
 * made up. Where a service answers 404 for a switched-off flag the helper returns `undefined` and the spec skips with
 * `flagOff(...)` (flags.ts) instead of failing.
 *
 * The paths and bodies follow contracts/openapi/bff.yaml, bff-firm.yaml and practice.yaml; run live 2026-12-22.
 */

/** The tax year of the return in the journey (the year a person files in 2026). */
export const RETURN_YEAR = Number(process.env['E2E_RETURN_YEAR'] ?? '2025');
/**
 * The tax year the app opens her questionnaire for: the pack registry's default (`GET /api/v1/jurisdictions`), which the
 * screen cannot change. A browser run uses it for everything the firm does; the API run names its own year.
 */
export async function openingYear(tokens: Tokens): Promise<number> {
  const res = must(await bffCall(tokens, 'GET', '/api/v1/jurisdictions'), 'the pack registry');
  const year = res.body?.default?.taxYear;
  if (typeof year !== 'number') throw new Error('the pack registry has no default year');
  return year;
}

/** The made-up name she types on the sign-up form and as her signature. */
export const PERSON_NAME = 'Тест Клиентова';

export interface Body {
  [key: string]: unknown;
}

/** The result of a call to the BFF with a bearer token (the mobile client's, so no CSRF token applies). */
export interface Reply {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the BFF's JSON is read field by field in the journey
  etag: string | null;
}

/** One call to the BFF as a member or as the person, with the bearer of the mobile client. */
export function bffCall(
  tokens: Tokens,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Reply> {
  return api(SVC.bff, tokens.accessToken, method, path, body, headers);
}

export interface PublicPage {
  slug: string;
  serviceId: string;
  version: number;
}

/** The firm's made-up legal details: a power of attorney, a private person's proposal and the public page need them. */
export const FIRM_NAME_IN_LAW = 'Примерна Кантора ЕООД';

export async function setLegalDetails(firm: Firm): Promise<void> {
  const tokens = firm.members.partner.tokens;
  const path = '/api/firm/v1/settings/legal-details';
  const read = must(await bffCall(tokens, 'GET', path), 'read the legal details');
  const version: number = read.body.version ?? 0;
  must(
    await bffCall(
      tokens,
      'PUT',
      path,
      {
        name: FIRM_NAME_IN_LAW,
        seat: 'гр. Примерово',
        address: 'ул. Примерна 1, гр. Примерово',
        phone: '+359 2 000 0000',
        email: 'office@kantora.example',
        registerEntry: 'Търговски регистър, ЕИК 000000000',
        vatRegistered: false,
        vatNumber: null,
      } satisfies Body,
      version > 0 ? { 'if-match': `"${version}"` } : {},
    ),
    'save the legal details',
  );
}

/**
 * Switches the firm's public page on and fills it (AF56, AF62): one live service with a default fee, the partner as lead
 * owner and as the member to tell, no power of attorney with the proposal. Through the BFF
 * (`PUT /api/firm/v1/settings/public-page`, partner token). `undefined` when `portal.public_page` is off (404).
 */
export async function openPublicPage(firm: Firm): Promise<PublicPage | undefined> {
  const partner = firm.members.partner;
  const read = await bffCall(partner.tokens, 'GET', '/api/firm/v1/settings/public-page');
  if (read.status === 404) return undefined;
  must(read, 'read the public page settings');
  await setLegalDetails(firm);
  const service = must(
    await api(
      SVC.practice,
      partner.tokens.accessToken,
      'POST',
      '/v1/services',
      {
        // work-service makes the return's job only for a signed engagement of its `returns.service-key` (personal_return)
        key: 'personal_return',
        name: 'Годишна данъчна декларация за физическо лице',
        recurrence: 'yearly',
        defaultFee: eur('49.00'),
      },
      { 'idempotency-key': idem() },
    ),
    'create the page service',
  ).body;
  const slug = `ind-${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const version: number = read.body.version ?? 0;
  const saved = must(
    await bffCall(
      partner.tokens,
      'PUT',
      '/api/firm/v1/settings/public-page',
      {
        enabled: true,
        slug,
        intro: { bg: 'Подаваме декларацията ви вместо вас.', en: 'We file your return for you.' },
        howItWorks: { bg: 'Отговаряте, качвате, подписвате.', en: 'You answer, upload, sign.' },
        serviceIds: [service.id],
        leadOwnerId: partner.userId,
        notifyMemberIds: [partner.userId],
        poaWithProposal: false,
        privacyUrl: 'https://kantora.example/privacy',
      } satisfies Body,
      version > 0 ? { 'if-match': `"${version}"` } : {},
    ),
    'save the public page settings',
  );
  return { slug, serviceId: service.id, version: saved.body.version };
}

/** The page as the public sees it, with no token (`GET /api/v1/firms/{slug}`); `signUpOpen` follows `portal.self_signup`. */
export async function readPublicPage(slug: string): Promise<Reply> {
  const res = await fetch(`${BFF}/api/v1/firms/${slug}`);
  return { status: res.status, body: await res.json().catch(() => null), etag: null };
}

export interface NewPerson {
  account: Account;
  displayName: string;
}

/**
 * A new person signs up from the firm's public page (`POST /api/v1/firms/{slug}/sign-up`, no session), verifies her
 * address from the mail Mailpit caught and is ready to sign in. `undefined` when the page or its sign-up is closed (404:
 * `portal.public_page` or `portal.self_signup` off).
 */
export async function signUpFromPage(slug: string): Promise<NewPerson | undefined> {
  const email = randomEmail();
  const res = await fetch(`${BFF}/api/v1/firms/${slug}/sign-up`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password: PASSWORD,
      displayName: PERSON_NAME,
      acceptTerms: true,
      newsConsent: true,
    }),
  });
  if (res.status === 404) return undefined;
  if (res.status !== 202) throw new Error(`sign-up from the page answered ${res.status}`);
  const token = await linkTokenFromMail(email, 'verify-email');
  const verified = await fetch(`${BFF}/api/v1/auth/verify-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (verified.status !== 204) throw new Error(`verifying her address answered ${verified.status}`);
  return { account: { email, password: PASSWORD }, displayName: PERSON_NAME };
}

export interface Prospect {
  lead: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- practice-service's lead record
  clientId: string;
}

/**
 * The lead the sign-up made in the firm (`GET /v1/leads`, partner token): source `self_signup`, with the prospect client
 * group it made (`data.clientId`). Waits for the event from identity to practice-service.
 */
export async function selfSignUpLead(firm: Firm, email: string): Promise<Prospect> {
  const partner = firm.members.partner;
  return eventually('the self sign-up lead of the firm', async () => {
    const res = await api(
      SVC.practice,
      partner.tokens.accessToken,
      'GET',
      `/v1/leads?limit=50&query=${encodeURIComponent(email)}`,
    );
    if (res.status !== 200) return undefined;
    const lead = (res.body.items ?? []).find(
      (l: { data?: { email?: string } }) => l.data?.email === email,
    );
    return lead?.data?.clientId ? { lead, clientId: lead.data.clientId as string } : undefined;
  });
}

/**
 * Her token once it carries the firm: the portal access follows the verified sign-up within seconds (identity logs "portal
 * access followed"), so each try signs in again and reads her Home (`GET /api/portal/v1/home`): the portal gate answers
 * 404 until the token has the firm and an active access. Not `/entities`: practice-service answers 404 to a prospect's
 * contact there (recorded in the README, AF63).
 */
export async function portalSession(
  account: Account,
  clientId: string,
): Promise<{ tokens: Tokens; clientId: string }> {
  return eventually('her portal access', async () => {
    const tokens = await signInMobile(account);
    const res = await bffCall(tokens, 'GET', '/api/portal/v1/home');
    return res.status === 200 ? { tokens, clientId } : undefined;
  });
}

/**
 * The firm drafts the individual proposal from its page (`POST /api/firm/v1/clients/{id}/individual-proposal`) and sends
 * it through the portal (`POST /api/firm/v1/proposals/{id}/send`). Returns the sent proposal's id.
 */
export async function draftAndSendIndividualProposal(
  firm: Firm,
  clientId: string,
  year: number = RETURN_YEAR,
): Promise<string> {
  const partner = firm.members.partner.tokens;
  const draft = must(
    await bffCall(partner, 'POST', `/api/firm/v1/clients/${clientId}/individual-proposal`, {
      year,
    }),
    'draft the individual proposal',
  );
  must(
    await bffCall(
      partner,
      'POST',
      `/api/firm/v1/proposals/${draft.body.id}/send`,
      { channel: 'portal' },
      { 'if-match': draft.etag ?? `"${draft.body.version}"` },
    ),
    'send the individual proposal',
  );
  return draft.body.id as string;
}

/**
 * She reads the proposal (the first read marks it viewed) and accepts it with a typed signature. A private person
 * (V44) also quotes the information shown; with `early` she ticks both statements, so the work starts at once.
 */
export async function signProposalAsPerson(
  tokens: Tokens,
  clientId: string,
  proposalId: string,
  { early = true }: { early?: boolean } = {},
): Promise<Reply> {
  const read = must(
    await bffCall(tokens, 'GET', `/api/portal/v1/proposals/${proposalId}?client=${clientId}`),
    'read the proposal',
  );
  const consumer = read.body.consumer;
  const statements = early
    ? {
        expressRequest: { textVersion: consumer?.expressRequest.version },
        withdrawalAcknowledgement: { textVersion: consumer?.withdrawalAcknowledgement.version },
      }
    : {};
  return bffCall(tokens, 'POST', `/api/portal/v1/proposals/${proposalId}/accept`, {
    consent: true,
    signerName: PERSON_NAME,
    contentHash: read.body.contentHash,
    ...(consumer ? { consumerInformationHash: consumer.informationHash, ...statements } : {}),
  });
}

interface QuestionLike {
  key: string;
  type: string;
  options?: { value: string; exclusive?: boolean }[];
  min?: number;
}

/**
 * A valid answer to a question by its type, the first option for a choice and zero (or the minimum) for a number, so a
 * spec can walk the interview without knowing the rule pack's questions. Money is a decimal string.
 */
export function answerFor(question: QuestionLike): unknown {
  const floor = question.min ?? 0;
  switch (question.type) {
    case 'SINGLE':
      return question.options?.[0]?.value;
    case 'MULTI': {
      const none = question.options?.find((o) => o.exclusive);
      return [none?.value ?? question.options?.[0]?.value];
    }
    case 'MONEY':
      return floor.toFixed(2);
    case 'NUMBER':
    case 'PERCENT':
      return floor;
    case 'COUNTRY':
      return 'BG';
    case 'DATE':
      return '1990-01-01';
    default:
      return 'Тест';
  }
}

export interface QuestionnaireWalk {
  answered: string[];
  done: boolean;
  outcome: unknown;
  caseVersion: number;
}

/**
 * Starts her questionnaire for the firm (`POST /api/portal/v1/return/start`, which also gives the firm its grant), then
 * answers one question after the other with `answerFor` (`PUT /api/portal/v1/return/answers/{key}`, `If-Match` with the
 * case version) until the interview is done or `limit` questions were answered.
 * `undefined` when `portal.questionnaire` is off (404).
 */
export async function walkQuestionnaire(
  tokens: Tokens,
  clientId: string,
  limit = 60,
): Promise<QuestionnaireWalk | undefined> {
  const scope = `client=${clientId}&year=${RETURN_YEAR}`;
  // filing-service learns of her portal access by event: a run that starts within a fraction of a second may be earlier
  const started = await eventually('filing-service to know her portal access', async () => {
    const res = await bffCall(tokens, 'POST', `/api/portal/v1/return/start?client=${clientId}`, {
      year: RETURN_YEAR,
    });
    return res.body?.code === 'not_client_contact' ? undefined : res;
  });
  if (started.status === 404) return undefined; // portal.questionnaire is off
  must(started, 'start the questionnaire', [200, 201]);
  let step = must(
    await bffCall(tokens, 'GET', `/api/portal/v1/return/interview?${scope}`),
    'interview',
  );
  const answered: string[] = [];
  while (!step.body.step.done && answered.length < limit) {
    const question = step.body.step.question as QuestionLike;
    step = must(
      await bffCall(
        tokens,
        'PUT',
        `/api/portal/v1/return/answers/${question.key}?${scope}`,
        { value: answerFor(question) },
        { 'if-match': `"${step.body.case.version}"` },
      ),
      `answer ${question.key}`,
    );
    answered.push(question.key);
  }
  return {
    answered,
    done: step.body.step.done === true,
    outcome: step.body.step.outcome ?? null,
    caseVersion: step.body.case.version as number,
  };
}
