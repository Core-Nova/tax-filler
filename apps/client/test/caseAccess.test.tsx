// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAnswerQueue } from '../src/features/questionnaire/api/answerQueueInstance';
import { AnswerQueue } from '../src/features/questionnaire/model/answerQueue';
import { isCaseAccessLost } from '../src/features/questionnaire/model/caseAccess';
import { createMemoryStore } from '../src/platform/keyValueStore';
import {
  forgetCase,
  rememberCase,
  rememberedCase,
} from '../src/features/questionnaire/model/stepMemory';
import { errorText, messages } from '../src/i18n/messages';
import type { InterviewResponse } from '../src/interview/types';
import { renderDom } from './dom';
import { QuestionPerScreenProbe } from './offlineProbe';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router }));

/** The `denyReasons` keys of the permission catalogue, read from the file itself. */
function catalogueDenyReasons(): string[] {
  const text = readFileSync(
    join(__dirname, '../../../contracts/permissions/catalogue.yaml'),
    'utf8',
  ).replace(/\r\n/g, '\n');
  const section = text.slice(text.indexOf('\ndenyReasons:\n'));
  return [...section.matchAll(/^ {2}([a-z_]+):$/gm)].map((m) => m[1]!);
}

function step(): InterviewResponse {
  return {
    case: { id: 'c1', taxYear: 2026, currency: 'EUR', status: 'in_progress', version: 3 },
    step: {
      schemaVersion: 1,
      question: { key: 'Q1', block: 'b', type: 'TEXT', text: { bg: 'Q1', en: 'Q1' } },
      done: false,
      progress: { answered: 0, total: 3 },
      blocks: [],
    },
    currentValue: null,
    answers: {},
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A fake BFF whose interview read and answer write answer as given. */
function serve(read: { status: number; code?: string }, write?: { status: number; code: string }) {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/api/v1/bootstrap')) return json({ code: 'not_found' }, 404); // older BFF: /me instead
    if (url.endsWith('/api/v1/me')) return json({ id: 'u1', roles: [], via: 'cookie' });
    if (url.endsWith('/api/v1/flags')) return json({ flags: {}, revision: 1 });
    if (url.includes('/answers/') && write) return json({ code: write.code }, write.status);
    return read.status === 200 ? json(step()) : json({ code: read.code }, read.status);
  });
}

describe('deny reasons in the client', () => {
  it('every catalogue deny reason has its own Bulgarian and English text', () => {
    const reasons = catalogueDenyReasons();
    expect(reasons).toContain('grant_expired');
    for (const reason of reasons) {
      for (const lang of ['bg', 'en'] as const) {
        expect(errorText(lang, reason)).not.toBe(messages[lang]['error.generic']);
      }
    }
  });

  it('a lost grant counts like a case that is not found; other refusals do not', () => {
    for (const code of [
      'case_not_found',
      'permission_missing',
      'grant_year_mismatch',
      'grant_expired',
    ]) {
      expect(isCaseAccessLost(code)).toBe(true);
    }
    for (const code of ['owner_in_person_required', 'case_locked', 'generic', undefined]) {
      expect(isCaseAccessLost(code)).toBe(false);
    }
  });
});

describe('the questionnaire when the delegate loses access (journey 10)', () => {
  const store = createMemoryStore();
  beforeEach(() => {
    forgetCase();
    rememberCase('u1', 'c1');
    setAnswerQueue(new AnswerQueue(store));
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await new AnswerQueue(store).clear();
  });

  it.each(['grant_expired', 'grant_year_mismatch', 'permission_missing'])(
    'opening the case with %s drops the remembered case and shows the refusal',
    async (code) => {
      serve({ status: 403, code });
      renderDom(<QuestionPerScreenProbe routeKey="Q1" />);
      expect((await screen.findByTestId('probe-failed')).textContent).toBe(code);
      expect(rememberedCase('u1')).toBeUndefined();
    },
  );

  it('an answer refused because the grant was revoked leaves the question for the error state', async () => {
    serve({ status: 200 }, { status: 403, code: 'grant_expired' });
    renderDom(<QuestionPerScreenProbe routeKey="Q1" />);
    await screen.findByTestId('probe-key');
    fireEvent.click(screen.getByTestId('give-5000'));
    expect((await screen.findByTestId('probe-failed')).textContent).toBe('grant_expired');
    expect(rememberedCase('u1')).toBeUndefined();
  });

  it('a refusal that is not about access keeps the case', async () => {
    serve({ status: 200 }, { status: 403, code: 'case_locked' });
    renderDom(<QuestionPerScreenProbe routeKey="Q1" />);
    await screen.findByTestId('probe-key');
    fireEvent.click(screen.getByTestId('give-5000'));
    await waitFor(() => expect(screen.getByTestId('probe-error').textContent).toBe('case_locked'));
    expect(rememberedCase('u1')).toBe('c1');
  });
});
