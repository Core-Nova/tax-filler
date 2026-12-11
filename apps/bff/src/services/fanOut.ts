import type { RecordCall, RecordUpstream } from '../clients/records.js';
import type { Section } from '../models/firm.js';
import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';

/** One upstream read of a composed screen and the sections it fills. */
export interface ScreenPart {
  /** Section names this part fills; they go to `partial` when it fails or times out. */
  sections: string[];
  service: FirmService;
  call: Omit<RecordCall, 'headers' | 'method'>;
  /** The sections, from a 2xx answer. */
  build(body: unknown): Section[];
  /**
   * The read the screen is about (the client of an overview, the report): its client errors (400, 403, 404) are the
   * screen's answer, passed through unchanged. A secondary part's 403 or 404 only leaves its sections out.
   */
  primary?: boolean;
}

/** The composed sections, or the primary part's refusal to pass on unchanged. */
export type FanOutResult =
  { ok: true; sections: Section[]; partial: string[] } | { ok: false; response: UpstreamResponse };

type PartAnswer = { part: ScreenPart; res?: UpstreamResponse };

/** A refusal that says the caller may not see this part: leave it out, it is not a failure. */
const hidden = (status: number) => status === 403 || status === 404;

/** A client error of the primary part (not 401, which is the BFF's token problem): the screen's own answer. */
const refusal = (status: number) => status >= 400 && status < 500 && status !== 401;

/** Logs the part's service and status only (never a body or an id). */
export type PartLogger = (entry: { service: FirmService; status: number | 'timeout' }) => void;

/**
 * Runs every part at once, each with its own deadline, and joins the sections. A part that throws (timeout, refused
 * connection) or answers 401 or 5xx lands in `partial`; the screen itself never fails for it.
 */
export async function fanOut(
  upstream: RecordUpstream,
  token: string,
  parts: ScreenPart[],
  options: { timeoutMs: number; log?: PartLogger },
): Promise<FanOutResult> {
  const answers: PartAnswer[] = await Promise.all(
    parts.map(async (part) => {
      try {
        const call: RecordCall = {
          ...part.call,
          method: 'GET',
          headers: {},
          timeoutMs: options.timeoutMs,
        };
        return { part, res: await upstream.call(part.service, token, call) };
      } catch {
        return { part };
      }
    }),
  );
  const refused = answers.find((a) => a.part.primary && a.res && refusal(a.res.status));
  if (refused?.res) return { ok: false, response: refused.res };
  return joinAnswers(answers, options.log);
}

function joinAnswers(answers: PartAnswer[], log?: PartLogger): FanOutResult {
  const sections: Section[] = [];
  const partial: string[] = [];
  for (const { part, res } of answers) {
    if (res && res.status >= 200 && res.status < 300) {
      sections.push(...part.build(res.body));
      continue;
    }
    if (res && hidden(res.status)) continue;
    log?.({ service: part.service, status: res?.status ?? 'timeout' });
    partial.push(...part.sections);
  }
  return { ok: true, sections, partial };
}
