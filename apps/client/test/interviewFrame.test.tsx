import { afterEach, describe, expect, it } from 'vitest';
import { InterviewFrame } from '../src/features/questionnaire/components/InterviewFrame';
import { SidePanel } from '../src/features/questionnaire/components/SidePanel';
import { StageDrawer } from '../src/features/questionnaire/components/StageDrawer';
import { StageList } from '../src/features/questionnaire/components/StageList';
import {
  FRAME_GAP,
  FRAME_MAX,
  frameModeFor,
  stageEntries,
} from '../src/features/questionnaire/model/frameLayout';
import {
  blockEntryOf,
  forgetCase,
  rememberBlockEntry,
} from '../src/features/questionnaire/model/stepMemory';
import { breakpoints, size } from '../src/theme/tokens';
import type { Step } from '../src/interview/types';
import { count, html } from './render';

const blocks: Step['blocks'] = [
  { key: 'situation', title: { bg: 'Ситуация', en: 'Situation' }, state: 'done' },
  { key: 'income', title: { bg: 'Доходи', en: 'Income' }, state: 'current' },
  { key: 'reliefs', title: { bg: 'Облекчения', en: 'Reliefs' }, state: 'todo' },
];

afterEach(() => forgetCase());

describe('frame mode by width', () => {
  it('uses the phone layout under 600, one column to 1167, three columns from 1168', () => {
    expect(frameModeFor(375)).toBe('phone');
    expect(frameModeFor(599)).toBe('phone');
    expect(frameModeFor(600)).toBe('tablet');
    expect(frameModeFor(768)).toBe('tablet');
    expect(frameModeFor(834)).toBe('tablet');
    expect(frameModeFor(1023)).toBe('tablet');
    // R05: a landscape tablet (1024, 1180) keeps the one-column frame with the drawer
    expect(frameModeFor(1024)).toBe('tablet');
    expect(frameModeFor(1167)).toBe('tablet');
    expect(frameModeFor(1168)).toBe('desktop');
    expect(frameModeFor(1920)).toBe('desktop');
  });

  it('switches to three columns exactly where the question column reaches the phone column', () => {
    const fixed = size.stageList + size.sidePanel + 2 * FRAME_GAP + 2 * size.screenPadding;
    expect(breakpoints.frame - fixed).toBe(size.phoneColumn);
    expect(breakpoints.frame).toBeGreaterThan(breakpoints.desktop);
  });

  it('is as wide as the three columns, two gaps and the page edges', () => {
    expect(FRAME_MAX).toBeGreaterThan(size.stageList + size.contentWidth + size.sidePanel);
  });
});

describe('stage entries', () => {
  it('opens only done stages whose first question is known', () => {
    const entries = stageEntries({ blocks }, 'bg', (key) => (key === 'situation' ? 'S1' : 'X9'));
    expect(entries.map((e) => e.openAt)).toEqual(['S1', undefined, undefined]);
    expect(entries.map((e) => e.title)).toEqual(['Ситуация', 'Доходи', 'Облекчения']);
  });

  it('is plain text for a done stage nobody has seen yet', () => {
    const entries = stageEntries({ blocks }, 'en', () => undefined);
    expect(entries[0]).toEqual({ key: 'situation', title: 'Situation', state: 'done' });
  });

  it('remembers the first question seen per case and block, and forgets with the case', () => {
    rememberBlockEntry('c1', 'situation', 'S1');
    rememberBlockEntry('c1', 'situation', 'S2');
    expect(blockEntryOf('c1', 'situation')).toBe('S1');
    expect(blockEntryOf('c2', 'situation')).toBeUndefined();
    forgetCase();
    expect(blockEntryOf('c1', 'situation')).toBeUndefined();
  });
});

describe('stage list', () => {
  const entries = stageEntries({ blocks }, 'bg', (k) => (k === 'situation' ? 'S1' : undefined));

  it('says the state of every stage in words', () => {
    const out = html(<StageList entries={entries} onOpen={() => undefined} />);
    expect(out).toContain('готово');
    expect(out).toContain('в момента');
    expect(out).toContain('не е започнато');
  });

  it('is a navigation with a list, the current stage marked, and a button only for the openable one', () => {
    const out = html(<StageList entries={entries} onOpen={() => undefined} />);
    expect(out).toContain('<nav');
    expect(out).toContain('aria-current="step"');
    expect(count(out, 'data-testid="stage-open-')).toBe(1);
    expect(out).toContain('data-testid="stage-open-situation"');
  });
});

describe('side panel', () => {
  const estimate = { kind: 'refund', amount: '120.50' } as const;

  it('shows the running result first, then the help, and is not a live region', () => {
    const out = html(<SidePanel estimate={estimate} currency="EUR" loaded help="Because." />);
    expect(out.indexOf('estimate-banner')).toBeGreaterThan(-1);
    expect(out.indexOf('estimate-banner')).toBeLessThan(out.indexOf('panel-help'));
    // the app-wide announcer (AF47) is the one live region Providers adds after the page
    expect(out.replace(/<div[^>]*data-testid="announcer".*$/, '')).not.toContain('aria-live');
    expect(out).toContain('role="complementary"');
    expect(out).toContain('Because.');
  });

  it('says that the first amount comes later when there is none, and leaves help out when empty', () => {
    const out = html(<SidePanel estimate={null} currency="EUR" loaded help="" />);
    expect(out).toContain('panel-no-estimate');
    expect(out).not.toContain('panel-help');
  });

  it('shows neither while the amount is still loading', () => {
    const out = html(<SidePanel estimate={null} currency="EUR" loaded={false} help="" />);
    expect(out).not.toContain('panel-no-estimate');
    expect(out).not.toContain('estimate-banner');
  });
});

/** Where each test id first appears in the markup. */
function order(out: string, ids: string[]): number[] {
  return ids.map((id) => out.indexOf(id));
}

describe('frame source order', () => {
  const parts = {
    strip: <span data-testid="strip-part" />,
    stages: <span data-testid="stages-part" />,
    panel: <span data-testid="panel-part" />,
    columnStyle: {},
  };
  it('desktop: skip link, question column, stage list, side panel, strip', () => {
    const out = html(
      <InterviewFrame mode="desktop" {...parts}>
        <span data-testid="in-column" />
      </InterviewFrame>,
    );
    const at = order(out, ['skip-link', 'in-column', 'stages-part', 'panel-part', 'strip-part']);
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('tablet: skip link and one column, no side columns', () => {
    const out = html(
      <InterviewFrame mode="tablet" {...parts}>
        <span data-testid="in-column" />
      </InterviewFrame>,
    );
    expect(out).toContain('skip-link');
    expect(out).not.toContain('stages-part');
    expect(out).not.toContain('panel-part');
  });

  it('phone: the strip comes first and there is no skip link', () => {
    const out = html(
      <InterviewFrame mode="phone" {...parts}>
        <span data-testid="in-column" />
      </InterviewFrame>,
    );
    expect(out).not.toContain('skip-link');
    expect(out.indexOf('strip-part')).toBeLessThan(out.indexOf('in-column'));
  });
});

describe('stage drawer', () => {
  it('renders nothing while closed', () => {
    const out = html(
      <StageDrawer
        visible={false}
        entries={[]}
        onOpen={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(out).not.toContain('stage-drawer');
  });
});
