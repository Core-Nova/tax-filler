// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HomeView } from '@taxfiller/api-types';
import { HomeReturns } from '../src/features/home/components/HomeReturns';
import { type ReturnState, reasonKey, stateOf } from '../src/features/home/model/returns';
import { historyMessages } from '../src/i18n/historyMessages';
import { homeMessages } from '../src/i18n/homeMessages';
import type { CaseInfo } from '../src/interview/types';
import { useI18n } from '../src/providers';
import { renderDom } from './dom';

type Status = ReturnState['status'];
type Reason = ReturnState['reason'];

const caseOf = (id: string, taxYear: number, status: Status): CaseInfo => ({
  id,
  taxYear,
  currency: 'EUR',
  status,
  version: 1,
  jurisdiction: { country: 'BG', taxYear },
});

const none = () => undefined;

function Switch() {
  const { toggle } = useI18n();
  return <button data-testid="to-english" onClick={toggle} />;
}

function show(status: Status, reason: Reason, english = false) {
  const states: HomeView['returns'] = [
    { caseId: 'a', status, reason },
    { caseId: 'b', status: 'filed', reason: { code: 'filed' } },
  ];
  renderDom(
    <>
      <Switch />
      <HomeReturns
        cases={[caseOf('a', 2026, status), caseOf('b', 2025, 'filed')]}
        choices={[]}
        onStart={none}
        states={states}
      />
    </>,
  );
  if (english) fireEvent.click(screen.getByTestId('to-english'));
}

const text = (id: string) => screen.getByTestId(id).textContent;

const CASES: { status: Status; reason: Reason; bg: string; en: string; word: [string, string] }[] =
  [
    {
      status: 'in_progress',
      reason: { code: 'questions_open' },
      word: ['в процес', 'in progress'],
      bg: 'Още има въпроси без отговор.',
      en: 'Some questions are still unanswered.',
    },
    {
      status: 'in_progress',
      reason: { code: 'documents_missing', count: 2 },
      word: ['в процес', 'in progress'],
      bg: 'Липсват документи: 2.',
      en: 'Documents still missing: 2.',
    },
    {
      status: 'in_progress',
      reason: { code: 'details_missing', count: 3 },
      word: ['в процес', 'in progress'],
      bg: 'Липсват лични данни: 3.',
      en: 'Personal details still missing: 3.',
    },
    {
      status: 'in_progress',
      reason: { code: 'ready_to_review' },
      word: ['в процес', 'in progress'],
      bg: 'Всичко е попълнено, остава да я прегледаш.',
      en: 'Everything is filled in; only your review is left.',
    },
    {
      status: 'in_progress',
      reason: { code: 'in_progress' },
      word: ['в процес', 'in progress'],
      bg: 'Отвори я и продължи от мястото, докъдето стигна.',
      en: 'Open it to carry on where you left off.',
    },
    {
      status: 'in_progress',
      reason: { code: 'sent_back' },
      word: ['в процес', 'in progress'],
      bg: 'Върната е за поправка, виж забележката.',
      en: 'It was sent back for changes; see the note.',
    },
    {
      status: 'ready_for_review',
      reason: { code: 'review_pending' },
      word: ['готова за преглед', 'ready for review'],
      bg: 'Чака твоя преглед.',
      en: 'Waiting for your review.',
    },
    {
      status: 'prepared',
      reason: { code: 'prepared_waiting' },
      word: ['подготвена', 'prepared'],
      bg: 'Подготвена е и може да я подадеш.',
      en: 'It is prepared and ready for you to file.',
    },
    {
      status: 'awaiting_client_approval',
      reason: { code: 'awaiting_approval' },
      word: ['чака одобрение', 'awaiting approval'],
      bg: 'Чака твоето одобрение, преди да бъде подадена.',
      en: 'Waiting for your approval before it is filed.',
    },
    {
      status: 'approved',
      reason: { code: 'approved_to_file' },
      word: ['одобрена', 'approved'],
      bg: 'Одобрена е, остава да бъде подадена.',
      en: 'Approved; it still has to be filed.',
    },
    {
      status: 'filed',
      reason: { code: 'filed' },
      word: ['подадена', 'filed'],
      bg: 'Подадена е и не се променя.',
      en: 'Filed; it no longer changes.',
    },
    {
      status: 'abandoned',
      reason: { code: 'abandoned' },
      word: ['изоставена', 'abandoned'],
      bg: 'Изоставена е и по нея не се работи.',
      en: 'You gave it up; nobody works on it any more.',
    },
  ];

describe('status and reason of each return on Home (G16)', () => {
  it.each(CASES)('$reason.code in Bulgarian: the status word and one sentence', (c) => {
    show(c.status, c.reason);
    expect(text('return-status-BG-2026')).toBe(c.word[0]);
    expect(text('return-reason-BG-2026')).toBe(c.bg);
  });

  it.each(CASES)('$reason.code in English: the status word and one sentence', (c) => {
    show(c.status, c.reason, true);
    expect(text('return-status-BG-2026')).toBe(c.word[1]);
    expect(text('return-reason-BG-2026')).toBe(c.en);
  });

  it('an unknown reason code shows the status word only', () => {
    show('prepared', { code: 'from_a_newer_server' } as unknown as Reason);
    expect(text('return-status-BG-2026')).toBe('подготвена');
    expect(screen.queryByTestId('return-reason-BG-2026')).toBeNull();
    expect(text('return-reason-BG-2025')).toBe('Подадена е и не се променя.');
  });

  it('without the server states the status word of the case still shows and no reason', () => {
    renderDom(
      <HomeReturns
        cases={[caseOf('a', 2026, 'approved'), caseOf('b', 2025, 'filed')]}
        choices={[]}
        onStart={none}
      />,
    );
    expect(text('return-status-BG-2026')).toBe('одобрена');
    expect(screen.queryByTestId('return-reason-BG-2026')).toBeNull();
  });

  it('every reason code of the contract has a sentence in both languages', () => {
    for (const lang of ['bg', 'en'] as const) {
      const keys = Object.keys(homeMessages[lang]).filter((k) =>
        k.startsWith('home.returns.reason.'),
      );
      expect(keys).toHaveLength(12);
    }
    expect(Object.keys(historyMessages.bg)).toContain('history.status.abandoned');
  });

  it('finds a return state by case id', () => {
    const states: ReturnState[] = [{ caseId: 'a', status: 'filed', reason: { code: 'filed' } }];
    expect(stateOf(states, 'a')?.status).toBe('filed');
    expect(stateOf(states, 'zz')).toBeUndefined();
    expect(stateOf(undefined, 'a')).toBeUndefined();
    expect(reasonKey(states[0], () => false)).toBeNull();
    expect(reasonKey(states[0], () => true)).toBe('home.returns.reason.filed');
  });
});
