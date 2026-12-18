// @vitest-environment jsdom
import type { RecordType, WorkflowsView } from '@taxfiller/api-types';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, screen as dom, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECORD_STATUSES } from '../../bff/src/models/recordStatuses';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { HowTab } from '../src/features/firm/components/RecordSheetTabs';
import { WorkflowsScreen } from '../src/features/firm/components/WorkflowsScreen';
import {
  AUTOMATION_EVENTS,
  BUTTONS,
  DECISIONS,
  HANDOFFS,
  JOURNEYS,
  STAGES,
  guideOf,
  missingExplanations,
} from '../src/features/firm/model/workflowGuide';
import { goHref } from '../src/features/firm/model/shortcuts';
import { navGroups } from '../src/features/firm/model/workspaceNav';
import { handoffRun, parseWorkflowTab } from '../src/features/firm/model/workflows';
import { fakeApi, me, record, renderFirm } from './firmFixtures';

/** AF52: Firm → Workflows, from the kinds and rules the BFF serves, and the record sheet's How it works tab. */
const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

function setWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    value: width,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(() => router.push.mockReset());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setWidth(0);
});

/** What `GET /api/firm/v1/workflows` serves: the BFF's catalogue, labelled as the key. */
const served: WorkflowsView['kinds'] = (Object.keys(RECORD_STATUSES) as RecordType[]).map(
  (type) => ({
    type,
    service: 'work',
    statuses: RECORD_STATUSES[type].map((key) => ({ key, label: `L:${key}` })),
  }),
);

const RULE = {
  id: '00000000-0000-4000-8000-00000000a001',
  name: 'Documents in',
  on: true,
  event: 'request.completed',
  command: 'notify.requested',
};

const view = (automations: WorkflowsView['automations']): WorkflowsView => ({
  kinds: served,
  automations,
});

const withView = (v: WorkflowsView) =>
  fakeApi({ workflows: vi.fn(async () => v) } as Partial<FirmApi>);

describe('the workflow guide covers what the server serves', () => {
  it('explains every status of every kind the BFF serves', () => {
    expect(missingExplanations(served)).toEqual([]);
  });

  it('fails for a status the server adds without an explanation', () => {
    const more = [{ ...served[0]!, statuses: [...served[0]!.statuses, { key: 'brand_new' }] }];
    expect(missingExplanations(more)).toEqual([`${served[0]!.type}.brand_new`]);
  });

  it('explains no status the server does not serve, and places every kind in one stage', () => {
    const stale = served.flatMap((k) =>
      Object.keys(guideOf(k.type)?.statuses ?? {})
        .filter((s) => !RECORD_STATUSES[k.type].includes(s))
        .map((s) => `${k.type}.${s}`),
    );
    expect(stale).toEqual([]);
    const placed = STAGES.flatMap((s) => Object.keys(s.kinds)).sort();
    expect(placed).toEqual(Object.keys(RECORD_STATUSES).sort());
  });

  it('names only known kinds, events and firm screens', () => {
    const kinds = new Set(Object.keys(RECORD_STATUSES));
    for (const h of HANDOFFS) {
      expect(kinds.has(h.from)).toBe(true);
      h.to.forEach((t) => expect(kinds.has(t)).toBe(true));
      if (h.event) expect(AUTOMATION_EVENTS[h.event]).toBeDefined();
    }
    const hrefs = [
      ...served.map((k) => guideOf(k.type)!.screen),
      ...JOURNEYS.flatMap((j) => j.steps.map((s) => s.href)),
      ...BUTTONS.map((b) => b.href),
      ...DECISIONS.map((d) => d.href),
    ];
    for (const href of new Set(hrefs)) {
      const name = href === '/firm' ? 'index' : href.replace('/firm/', '');
      const file = join(__dirname, `../src/app/firm/${name}.tsx`);
      const folder = join(__dirname, `../src/app/firm/${name}/index.tsx`);
      expect(existsSync(file) || existsSync(folder), href).toBe(true);
    }
  });

  it('says whether a firm rule runs a handoff', () => {
    const docs = HANDOFFS.find((h) => h.event === 'request.completed')!;
    expect(handoffRun(docs, [RULE])).toBe('ruleOn');
    expect(handoffRun(docs, [{ ...RULE, on: false }])).toBe('ruleOff');
    expect(handoffRun(docs, [])).toBe('people');
    expect(parseWorkflowTab('decisions')).toBe('decisions');
    expect(parseWorkflowTab('nope')).toBe('map');
  });

  it('is in the sidebar for every member, and G then W goes there', () => {
    const member = me({ permissions: [] });
    expect(navGroups(member).flatMap((g) => g.items.map((i) => i.key))).toContain('workflows');
    expect(goHref(member, 'w')).toBe('/firm/workflows');
  });
});

describe('the Workflows page on the web', () => {
  beforeEach(() => setWidth(1280));

  it('shows the map with the stages, the handoffs and whether a rule runs each', async () => {
    const onPlace = vi.fn();
    renderFirm(
      <WorkflowsScreen place={{}} onPlace={onPlace} />,
      withView(view({ access: 'shown', rules: [RULE] })),
    );
    await waitFor(() => dom.getByTestId('wf-stage-monthly'));
    expect(dom.getAllByRole('tab')).toHaveLength(6);
    const index = HANDOFFS.findIndex((h) => h.event === 'request.completed');
    expect(dom.getByTestId(`wf-handoff-run-${index}`).textContent).toBe('Правило, включено');
    fireEvent.click(dom.getByTestId('wf-node-jobs'));
    expect(onPlace).toHaveBeenCalledWith({ tab: 'lifecycles', kind: 'jobs' });
    fireEvent.click(dom.getByTestId('sheet-tab-decisions'));
    expect(onPlace).toHaveBeenLastCalledWith({ tab: 'decisions' });
  });

  it('shows one workflow in full with its served statuses explained and a link to its screen', async () => {
    renderFirm(
      <WorkflowsScreen place={{ tab: 'lifecycles', kind: 'jobs' }} onPlace={vi.fn()} />,
      withView(view({ access: 'shown', rules: [RULE] })),
    );
    await waitFor(() => dom.getByTestId('wf-kind-jobs'));
    expect(dom.getByTestId('wf-status-jobs-review').textContent).toContain('L:review');
    expect(dom.getByTestId('wf-status-jobs-review').textContent).toContain('проверяващия');
    expect(dom.getByTestId(`wf-rule-${RULE.id}`)).toBeTruthy();
    fireEvent.click(dom.getByTestId('wf-screen-jobs'));
    expect(router.push).toHaveBeenCalledWith('/firm/pipelines');
  });

  it('says why the rules are missing for a member who may not read them', async () => {
    renderFirm(
      <WorkflowsScreen place={{ tab: 'automations' }} onPlace={vi.fn()} />,
      withView(view({ access: 'forbidden', rules: [] })),
    );
    await waitFor(() => dom.getByTestId('wf-rules-forbidden'));
  });

  it('decisions go to their screen', async () => {
    renderFirm(
      <WorkflowsScreen place={{ tab: 'decisions' }} onPlace={vi.fn()} />,
      withView(view({ access: 'shown', rules: [] })),
    );
    await waitFor(() => dom.getByTestId('wf-see-fourEyes'));
    fireEvent.click(dom.getByTestId('wf-see-fourEyes'));
    expect(router.push).toHaveBeenCalledWith('/firm/pipelines');
  });
});

describe('the Workflows page on a phone', () => {
  beforeEach(() => setWidth(375));

  it('is one read-only list: no tabs, no buttons, every workflow explained', async () => {
    renderFirm(
      <WorkflowsScreen place={{ tab: 'decisions' }} onPlace={vi.fn()} />,
      withView(view({ access: 'shown', rules: [RULE] })),
    );
    const list = await waitFor(() => dom.getByTestId('wf-phone'));
    expect(dom.queryAllByRole('tab')).toHaveLength(0);
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(within(list).queryAllByRole('link')).toHaveLength(0);
    expect(within(list).getByTestId('wf-how-invoices')).toBeTruthy();
    expect(within(list).getByTestId(`wf-rule-${RULE.id}`)).toBeTruthy();
  });
});

describe('How it works on a record (AF45 tab, AF52 text)', () => {
  it('shows the same explanation with the record status marked now, and links to the workflow', async () => {
    const job = record({ status: { key: 'review', label: 'In review', tone: 'info' } });
    renderFirm(<HowTab type="jobs" record={job} />, withView(view({ access: 'shown', rules: [] })));
    await waitFor(() => dom.getByTestId('sheet-how-kind'));
    expect(dom.getByTestId('wf-status-jobs-review').textContent).toContain('(сега)');
    expect(dom.getByTestId('wf-status-jobs-filed').textContent).not.toContain('(сега)');
    fireEvent.click(dom.getByTestId('sheet-how-all'));
    expect(router.push).toHaveBeenCalledWith('/firm/workflows?tab=lifecycles&kind=jobs');
  });

  it('still shows the envelope part when the workflows read fails', async () => {
    const workflows = vi.fn(async (): Promise<WorkflowsView> => {
      throw new Error('down');
    });
    renderFirm(
      <HowTab
        type="jobs"
        record={record({ status: { key: 'review', label: 'In review', tone: 'info' } })}
      />,
      fakeApi({ workflows } as Partial<FirmApi>),
    );
    expect(dom.getByTestId('sheet-how')).toBeTruthy();
    await waitFor(() => expect(workflows).toHaveBeenCalled());
    await act(async () => {
      await workflows.mock.results[0]?.value.catch(() => undefined);
    });
    expect(dom.queryByTestId('sheet-how-kind')).toBeNull();
  });
});
