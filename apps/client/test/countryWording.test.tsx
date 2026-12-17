// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DetailsView } from '../src/features/finish/components/DetailsView';
import { loadForm } from '../src/features/finish/model/details';
import { HomeReturns } from '../src/features/home/components/HomeReturns';
import { countryUi, countryUiKeys, packUiText } from '../src/i18n/countryUi';
import { messages } from '../src/i18n/messages';
import { useI18n } from '../src/providers';
import { fetchStep } from '../src/features/questionnaire/api/interviewLoader';
import {
  chooseCase,
  chosenCase,
  forgetCase,
  rememberedCase,
  unchooseCase,
} from '../src/features/questionnaire/model/stepMemory';
import type { Api } from '../src/api/client';
import type { CaseInfo } from '../src/interview/types';
import { CASE } from './finishFixtures';
import { renderDom } from './dom';
import { html } from './render';

const noop = () => undefined;

describe('country wording (CY18)', () => {
  it('keeps the Bulgarian words of the screens exactly as they were', () => {
    expect(countryUi).toMatchSnapshot();
    for (const key of countryUiKeys) {
      expect((messages.bg as Record<string, string>)[key]).toBe(
        (countryUi.bg as Record<string, string>)[key],
      );
      expect((messages.en as Record<string, string>)[key]).toBe(
        (countryUi.en as Record<string, string>)[key],
      );
    }
  });

  it('renders the Bulgarian details screen unchanged', () => {
    const base = loadForm({ case: CASE, stored: { details: {} }, suggested: null }).form;
    const out = html(
      <DetailsView
        form={base}
        errors={{}}
        prefilled={false}
        reveal="hidden"
        saving={false}
        focus={null}
        onChange={noop}
        onToggleReveal={noop}
        onSave={noop}
        residence={null}
        onResidence={noop}
        kids={null}
        relief={null}
      />,
    );
    expect(out).toContain('ЕГН или ЛНЧ');
    expect(out).toMatchSnapshot();
  });

  it('takes a pack text only for a key the app knows', () => {
    const ui = { bg: { 'details.pid': 'NINO', 'home.title': 'x' } };
    expect(packUiText(ui, 'bg', 'details.pid')).toBe('NINO');
    expect(packUiText(ui, 'bg', 'home.title')).toBeUndefined();
    expect(packUiText(ui, 'en', 'details.pid')).toBeUndefined();
    expect(packUiText(undefined, 'bg', 'details.pid')).toBeUndefined();
  });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function serve(ui: unknown, status = 200) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    if (url.endsWith('/api/v1/me')) return json({ id: 'u1', roles: [], via: 'cookie' });
    if (url.endsWith('/api/v1/flags')) return json({ flags: {}, revision: 1 });
    if (url.endsWith('/api/v1/jurisdictions'))
      return json({ jurisdictions: [], default: { country: 'GB', taxYear: 2027 } });
    if (url.endsWith('/api/v1/jurisdictions/GB/2027/ui')) return json(ui, status);
    return json({ code: 'not_found' }, 404);
  });
  return asked;
}

function Pid() {
  const { t } = useI18n();
  return <span data-testid="pid">{t('details.pid')}</span>;
}

describe('the pack wording reaches the screens', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the default jurisdiction's wording once it is read", async () => {
    const asked = serve({
      country: 'GB',
      taxYear: 2027,
      packVersion: '1',
      messages: { bg: { 'details.pid': 'NINO' } },
    });
    renderDom(<Pid />);
    expect(screen.getByTestId('pid').textContent).toBe('ЕГН или ЛНЧ');
    await waitFor(() => expect(screen.getByTestId('pid').textContent).toBe('NINO'));
    expect(asked.filter((u) => u.endsWith('/GB/2027/ui'))).toHaveLength(1);
  });

  it('keeps the bundled words when the wording cannot be read', async () => {
    const asked = serve({ code: 'engine_unavailable' }, 503);
    renderDom(<Pid />);
    await waitFor(() => expect(asked.some((u) => u.endsWith('/GB/2027/ui'))).toBe(true));
    expect(screen.getByTestId('pid').textContent).toBe('ЕГН или ЛНЧ');
  });
});

const caseOf = (id: string, taxYear: number): CaseInfo => ({
  id,
  taxYear,
  currency: 'EUR',
  status: 'in_progress',
  version: 1,
  jurisdiction: { country: 'BG', taxYear },
});

describe('returns on Home open their case', () => {
  it('turns the year of a return into a link when it can be opened', () => {
    const onOpen = vi.fn();
    renderDom(
      <HomeReturns
        cases={[caseOf('a', 2025), caseOf('b', 2026)]}
        choices={[]}
        onStart={noop}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(screen.getByTestId('open-return-BG-2025'));
    expect(onOpen).toHaveBeenCalledWith('a');
  });

  it('leaves them plain text without an opener', () => {
    renderDom(
      <HomeReturns cases={[caseOf('a', 2025), caseOf('b', 2026)]} choices={[]} onStart={noop} />,
    );
    expect(screen.queryByTestId('open-return-BG-2025')).toBeNull();
  });
});

const stepOf = (id: string) => ({ id }) as never;

describe('the current case', () => {
  it('is the picked return, until Continue on Home goes back to the default', async () => {
    forgetCase();
    const api = {
      createCase: vi.fn(async () => ({ id: 'default' })),
      interview: vi.fn(async (id: string) => stepOf(id)),
    } as unknown as Api;
    chooseCase('u1', 'picked');
    expect(chosenCase('u1')).toBe('picked');
    expect(chosenCase('u2')).toBeUndefined();
    await fetchStep(api, 'u1', undefined);
    expect(api.createCase).not.toHaveBeenCalled();
    expect(api.interview).toHaveBeenCalledWith('picked', undefined);
    unchooseCase();
    expect(chosenCase('u1')).toBeUndefined();
    expect(rememberedCase('u1')).toBeUndefined();
    await fetchStep(api, 'u1', undefined);
    expect(api.createCase).toHaveBeenCalledWith();
    expect(api.interview).toHaveBeenLastCalledWith('default', undefined);
    forgetCase();
  });
});
