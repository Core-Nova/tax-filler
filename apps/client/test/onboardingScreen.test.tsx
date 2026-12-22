// @vitest-environment jsdom
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { OnboardingScreen } from '../src/features/firm/components/OnboardingScreen';
import { fakeApi, me, record, renderFirm, screen } from './firmFixtures';

const push = vi.fn();
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => createElement('div', { 'data-href': href }),
}));

beforeEach(() => {
  vi.useRealTimers();
  push.mockClear();
});

const CLIENT = '00000000-0000-4000-8000-00000000c0a1';
const click = (id: string) => fireEvent.click(dom.getByTestId(id));
const type = (id: string, value: string) =>
  fireEvent.change(dom.getByTestId(id), { target: { value } });
const stage = (key: string) => ({ key, label: key, tone: 'info' as const });
const permitted = me({ permissions: ['firm.read', 'client.read', 'client.write'] });
const win = { key: 'win', kind: 'transition', to: 'won', label: 'win' } as RecordAction;

const enquiry = record({
  type: 'lead',
  version: 2,
  data: { name: 'Example Enquiry', kind: 'company' },
  status: stage('new'),
  actions: [win],
});
const taken = record({
  type: 'lead',
  data: { name: 'Example Prospect', kind: 'person', clientId: CLIENT },
  status: stage('won'),
});
const meeting = record({ type: 'meeting', status: stage('scheduled'), data: { clientId: CLIENT } });
const prospect = record({ id: CLIENT, type: 'client', status: stage('prospect') });

const section = (key: string, items: RecordEnvelope[]) => ({
  key,
  count: items.length,
  items: items as unknown as Record<string, unknown>[],
});

function api(over: Partial<FirmApi> = {}, partial?: string[]) {
  const board = screen(
    [
      section('leads', [enquiry, taken]),
      section('prospects', [prospect]),
      section('meetings', [meeting]),
    ],
    partial,
  );
  return fakeApi({
    onboarding: vi.fn(() => Promise.resolve(board)),
    list: vi.fn(() => Promise.resolve({ items: [], nextCursor: null })),
    ...over,
  });
}

const render = (a: FirmApi, onOpenClient = vi.fn()) =>
  renderFirm(<OnboardingScreen onOpenClient={onOpenClient} />, a, permitted);

describe('Onboarding board', () => {
  it('puts each lead in its column with the stage counts', async () => {
    render(api());
    await waitFor(() => dom.getByTestId(`onb-card-${enquiry.id}`));
    expect(dom.getByTestId('onb-col-enquiry').textContent).toContain('Example Enquiry');
    expect(dom.getByTestId('onb-col-meeting').textContent).toContain('Example Prospect');
    expect(dom.getByTestId('onb-filter-enquiry').textContent).toContain('1');
    expect(dom.queryByTestId('onb-col-active')).toBeNull();
    click('onb-filter-all');
    await waitFor(() => dom.getByTestId('onb-col-active'));
    click('onb-filter-meeting');
    await waitFor(() => {
      expect(dom.queryByTestId('onb-col-enquiry')).toBeNull();
    });
    expect(dom.getByTestId(`onb-card-${taken.id}`)).toBeTruthy();
  });

  it('opens the record of the stage, and takes the next step through the existing calls', async () => {
    const transition = vi.fn(() => Promise.resolve(enquiry));
    const create = vi.fn(() => Promise.resolve(meeting));
    render(api({ transition, create }));
    await waitFor(() => dom.getByTestId(`onb-open-${taken.id}`));
    click(`onb-open-${taken.id}`);
    expect(push).toHaveBeenCalledWith(`/firm/record/meetings/${meeting.id}`);
    click(`onb-next-${enquiry.id}`);
    await waitFor(() => {
      expect(transition).toHaveBeenCalledWith('leads', enquiry.id, 2, { to: 'won' });
    });
    await waitFor(() => {
      expect(dom.getByTestId<HTMLButtonElement>(`onb-next-${taken.id}`).disabled).toBe(false);
    });
    click(`onb-next-${taken.id}`);
    await waitFor(() => {
      expect(create).toHaveBeenCalledWith('aml-files', { clientId: CLIENT });
    });
  });

  it('books the first meeting of a taken-on enquiry with its client', async () => {
    const saveMeeting = vi.fn(() => Promise.resolve({} as never));
    const onboarding = vi.fn(() =>
      Promise.resolve(screen([section('leads', [taken]), section('prospects', [prospect])])),
    );
    render(api({ onboarding, saveMeeting }));
    await waitFor(() => dom.getByTestId(`onb-next-${taken.id}`));
    expect(dom.getByTestId('onb-col-enquiry').textContent).toContain('Example Prospect');
    click(`onb-next-${taken.id}`);
    await waitFor(() => dom.getByTestId('meeting-form'));
    type('meeting-title', 'First meeting');
    click('meeting-save');
    await waitFor(() => {
      expect(saveMeeting).toHaveBeenCalled();
    });
    expect(saveMeeting.mock.calls[0]).toEqual([
      null,
      expect.objectContaining({ title: 'First meeting', clientId: CLIENT }),
    ]);
    await waitFor(() => {
      expect(dom.queryByTestId('meeting-form')).toBeNull();
    });
  });

  it('adds a new client as an enquiry after checking the form', async () => {
    const create = vi.fn(() => Promise.resolve(enquiry));
    const onboarding = vi.fn(() => Promise.resolve(screen([section('leads', [])])));
    render(api({ create, onboarding }));
    await waitFor(() => dom.getByTestId('onb-new'));
    click('onb-new');
    click('onb-create');
    await waitFor(() => dom.getByText('Въведи име.'));
    type('onb-name', 'New Example');
    click('onb-kind-company');
    click('onb-create');
    await waitFor(() => {
      expect(create).toHaveBeenCalledWith('leads', { name: 'New Example', kind: 'company' });
    });
    await waitFor(() => {
      expect(dom.queryByTestId('onb-new-form')).toBeNull();
    });
    expect(onboarding.mock.calls.length).toBeGreaterThan(1);
  });

  it('says when a joined list did not load', async () => {
    render(api({}, ['aml-files']));
    expect(await dom.findByTestId('onb-partial')).toBeTruthy();
  });

  it('says so when the CRM flag is off for the firm', async () => {
    const off = vi.fn(() => Promise.reject(new ApiError(404, 'not_found')));
    render(api({ onboarding: off }));
    expect(await dom.findByTestId('onb-off')).toBeTruthy();
  });
});
