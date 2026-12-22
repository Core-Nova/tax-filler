import type { Api } from '../../../api/client';
import type { AnswerValue } from '../../../interview/types';
import type {
  QuestionnaireInterview,
  QuestionnaireProgress,
  QuestionnaireReview,
  ReturnCase,
} from '../model/questionnaire';

type Requester = Pick<Api, 'request'>;

/** The tax year and country of a new questionnaire. */
export interface Opening {
  year: number;
  country: string;
}

/** Her questionnaire for the firm (AF57, `/api/portal/v1/return/...`); tests pass a fake. */
export interface QuestionnaireApi {
  /** The year and country she starts in: the pack registry's default; null while no year is open. */
  opening(): Promise<Opening | null>;
  /** Rejects with 404 `questionnaire_not_started` before she starts. */
  progress(): Promise<QuestionnaireProgress>;
  /** Opens her case for the firm and the year (the firm grant must exist); a second call answers the same case. */
  start(year: number, country?: string): Promise<ReturnCase>;
  /** The current question, or the one at `at` (Back, Change). */
  interview(at?: string): Promise<QuestionnaireInterview>;
  /** Saves one answer; rejects with 409 `answers_locked` (and `reason`) once the return went for approval. */
  answer(key: string, value: AnswerValue, version: number): Promise<QuestionnaireInterview>;
  review(): Promise<QuestionnaireReview>;
  /** Sends it to the firm; rejects with 409 `case_not_complete` while a required question is open. */
  submit(): Promise<void>;
}

const BASE = '/api/portal/v1/return';
const READ = { retries: 0 } as const;

/** The portal routes of the questionnaire over the app's request layer; `client` when she has several client groups. */
export class HttpQuestionnaireApi implements QuestionnaireApi {
  constructor(
    private readonly api: Requester,
    private readonly client?: string,
  ) {}

  private path(route: string, extra: Record<string, string> = {}): string {
    const query = new URLSearchParams(extra);
    if (this.client) query.set('client', this.client);
    const text = query.toString();
    const suffix = text ? `?${text}` : '';
    return `${BASE}/${route}${suffix}`;
  }

  async opening(): Promise<Opening | null> {
    const listed = await this.api.request<{
      default?: { country: string; taxYear: number } | null;
    }>('GET', '/api/v1/jurisdictions', undefined, READ);
    const open = listed.default;
    return open ? { year: open.taxYear, country: open.country } : null;
  }

  progress() {
    return this.api.request<QuestionnaireProgress>('GET', this.path('progress'), undefined, READ);
  }

  start(year: number, country?: string) {
    return this.api.request<ReturnCase>(
      'POST',
      this.path('start'),
      country ? { year, country } : { year },
    );
  }

  interview(at?: string) {
    return this.api.request<QuestionnaireInterview>(
      'GET',
      this.path('interview', at ? { at } : {}),
      undefined,
      READ,
    );
  }

  answer(key: string, value: AnswerValue, version: number) {
    return this.api.request<QuestionnaireInterview>(
      'PUT',
      this.path(`answers/${encodeURIComponent(key)}`),
      { value },
      { ifMatch: `"${String(version)}"`, retries: 0 },
    );
  }

  review() {
    return this.api.request<QuestionnaireReview>('GET', this.path('review'), undefined, READ);
  }

  async submit() {
    await this.api.request<unknown>('POST', this.path('submit'), undefined, { retries: 0 });
  }
}

/** The firm's read of one client's questionnaire (`GET /api/firm/v1/clients/{id}/questionnaire`); 404 when none. */
export const firmQuestionnaire = (api: Requester, clientId: string): Promise<QuestionnaireReview> =>
  api.request<QuestionnaireReview>(
    'GET',
    `/api/firm/v1/clients/${encodeURIComponent(clientId)}/questionnaire`,
    undefined,
    READ,
  );
