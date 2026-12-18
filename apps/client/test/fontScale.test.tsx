// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { Dimensions, PixelRatio, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Text } from '../src/components/ui';
import Index from '../src/app/index';
import { HomeBody } from '../src/features/home/components/HomeBody';
import { ReviewView } from '../src/features/finish/components/ReviewView';
import { QuestionScreen } from '../src/features/questionnaire/components/QuestionScreen';
import { TodayScreen } from '../src/features/firm/components/TodayScreen';
import type { Question, Step } from '../src/interview/types';
import { reviewOf } from './finishFixtures';
import { fakeApi, renderFirm, screen as firmScreen } from './firmFixtures';
import { renderDom } from './dom';
import { clippedBoxes } from './support/clipping';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: () => null,
}));

/** Text is set to twice its size (R08): the largest setting of both platforms. */
const FONT_SCALE = 2;
const noop = () => undefined;

beforeEach(() => {
  vi.spyOn(PixelRatio, 'getFontScale').mockReturnValue(FONT_SCALE);
  const real = Dimensions.get.bind(Dimensions);
  vi.spyOn(Dimensions, 'get').mockImplementation(
    (name) => ({ ...real(name), fontScale: FONT_SCALE }) as never,
  );
});
afterEach(() => vi.restoreAllMocks());

const question: Question = {
  key: 'S2',
  block: 'situation',
  type: 'SINGLE',
  text: { bg: 'Живеете ли в България?', en: 'Do you live in Bulgaria?' },
  help: { bg: 'Така разбираме резидентството.', en: 'This tells us residency.' },
  options: [
    { value: 'yes', label: { bg: 'Да', en: 'Yes' } },
    { value: 'no', label: { bg: 'Не', en: 'No' } },
  ],
};
const step: Step = {
  schemaVersion: 1,
  question,
  done: false,
  previous: 'S1',
  progress: { answered: 1, total: 5 },
  blocks: [
    { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'current' },
    { key: 'rent', title: { bg: 'Наем', en: 'Rent' }, state: 'todo' },
  ],
};

describe('large text at font scale 2 (R08)', () => {
  it('sign-in: no box with text has a fixed height', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    const { container } = renderDom(<Index />);
    await waitFor(() => screen.getByTestId('sign-in'));
    expect(clippedBoxes(container)).toEqual([]);
  });

  it('home', () => {
    const { container } = renderDom(
      <HomeBody
        me={{ id: 'u1', roles: ['TAXPAYER'] }}
        home={null}
        onContinue={noop}
        onDocuments={noop}
        onAccount={noop}
        onSignOut={noop}
        onToggleLang={noop}
      />,
    );
    expect(clippedBoxes(container)).toEqual([]);
  });

  it('a questionnaire step', () => {
    const { container } = renderDom(
      <QuestionScreen
        step={step}
        question={question}
        currency="EUR"
        stored={null}
        busy={false}
        onSubmit={noop}
        onGoBack={noop}
        onHome={noop}
      />,
    );
    expect(screen.getByRole('heading')).toBeTruthy();
    expect(clippedBoxes(container)).toEqual([]);
  });

  it('review', () => {
    const { container } = renderDom(
      <ReviewView
        review={reviewOf()}
        ticked={[]}
        busy={false}
        onToggle={noop}
        onEdit={noop}
        onPrepare={noop}
        onFinish={noop}
        onOpenPrepared={noop}
        onHome={noop}
      />,
    );
    expect(clippedBoxes(container)).toEqual([]);
  });

  it('firm Today', async () => {
    const today = vi.fn(async () =>
      firmScreen([{ key: 'my-work', count: 3, items: [{ key: 'due-today', count: 2 }] }]),
    );
    const { container } = renderFirm(createElement(TodayScreen), fakeApi({ today }));
    await waitFor(() => expect(today).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent?.length).toBeGreaterThan(20));
    expect(clippedBoxes(container)).toEqual([]);
  });

  it('the checker flags a fixed height written by react-native-web around text', () => {
    const { container } = renderDom(
      <View style={{ height: 40 }}>
        <Text>Text</Text>
      </View>,
    );
    expect(clippedBoxes(container)).toHaveLength(1);
  });

  it('the checker does flag a fixed height around text', () => {
    const el = document.createElement('div');
    el.innerHTML = '<div style="height: 40px">Text</div><div style="min-height: 40px">Text</div>';
    expect(clippedBoxes(el)).toHaveLength(1);
  });
});
