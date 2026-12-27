import type { RecordUpstream } from '../clients/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { type CalendarTitles, calendarTitlesOf } from './calendarTitles.js';

export interface AddServicesRequest {
  keys: string[];
  language: 'bg' | 'en';
}

/** What the second step of an addition did; `off` when work-service does not offer job templates to the firm. */
interface TemplatesOutcome {
  status: 'done' | 'failed' | 'off';
  code?: string;
  created: number;
  skipped: number;
  ruleFallbacks: string[];
}

/** Names are an addition to an answer: past this the answer goes without them. */
const TITLES_TIMEOUT_MS = 2000;

const NOTHING = { created: 0, skipped: 0, ruleFallbacks: [] };

const codeOf = (body: unknown): string => {
  const code = (body as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : 'upstream_error';
};

function outcomeOf(res: UpstreamResponse): TemplatesOutcome {
  if (res.status === 404) return { status: 'off', ...NOTHING };
  if (res.status >= 300) return { status: 'failed', code: codeOf(res.body), ...NOTHING };
  const made = (res.body ?? {}) as {
    created?: unknown[];
    skipped?: unknown[];
    ruleFallbacks?: { serviceKey?: unknown }[];
  };
  return {
    status: 'done',
    created: made.created?.length ?? 0,
    skipped: made.skipped?.length ?? 0,
    ruleFallbacks: (made.ruleFallbacks ?? []).map((f) => String(f.serviceKey)),
  };
}

/** Job templates of the chosen services; no answer is a failure like any other, the services stay added. */
async function addTemplates(
  upstream: RecordUpstream,
  token: string,
  body: AddServicesRequest,
): Promise<TemplatesOutcome> {
  try {
    const path = '/v1/job-templates/seed';
    return outcomeOf(
      await upstream.call('work', token, { method: 'POST', path, body, headers: {} }),
    );
  } catch {
    return { status: 'failed', code: 'upstream_unavailable', ...NOTHING };
  }
}

/**
 * Chosen ready-made services added in both places (TX16): practice-service's catalogue of the firm, then
 * work-service's job templates. A refusal of the first is the answer (nothing was made). A failure of the second is
 * told in `templates`; the same request sent again skips what exists in either service and makes the rest.
 */
export async function addCatalogueServices(
  upstream: RecordUpstream,
  token: string,
  body: AddServicesRequest,
): Promise<UpstreamResponse> {
  const path = '/v1/services/seed';
  const services = await upstream.call('practice', token, {
    method: 'POST',
    path,
    body,
    headers: {},
  });
  if (services.status >= 300) return services;
  const templates = await addTemplates(upstream, token, body);
  return { status: 200, body: { services: services.body, templates } };
}

/** The names of a year's calendar rules and facts; null when tax-engine has no such pack or does not answer. */
export async function readCalendarTitles(
  upstream: RecordUpstream,
  token: string,
  country: string,
  year: number,
): Promise<CalendarTitles | null> {
  try {
    const res = await upstream.call('taxengine', token, {
      method: 'GET',
      path: `/v1/${country}/${String(year)}/deadlines`,
      headers: {},
      timeoutMs: TITLES_TIMEOUT_MS,
    });
    return res.status === 200 ? calendarTitlesOf(res.body) : null;
  } catch {
    return null;
  }
}
