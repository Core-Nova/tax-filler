// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceFrame } from '../src/features/firm/components/WorkspaceFrame';
import { useOpenRecord } from '../src/features/firm/hooks/useOpenRecord';
import {
  nextSteps,
  parseSheet,
  recordHref,
  sheetHref,
  type SheetTarget,
} from '../src/features/firm/model/recordSheet';
import { copy } from '../src/features/records/model/copy';
import { fakeApi, record, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

const ID = '00000000-0000-4000-8000-0000000000c1';
const counters = { mounts: 0 };

const api = () =>
  fakeApi({
    get: vi.fn(async () =>
      record({
        id: ID,
        type: 'client',
        data: { name: 'Sample Client' },
        actions: [{ key: 'archive', kind: 'transition', to: 'archived', label: 'Archive' }],
      }),
    ),
    history: vi.fn(async () => ({ items: [], nextCursor: null })),
    comments: vi.fn(async () => ({ items: [], nextCursor: null })),
  });

/** A list with a row that opens a record, a scroll area and a typed filter: what must survive the sheet. */
function List() {
  const [text, setText] = useState('');
  const open = useOpenRecord();
  useEffect(() => {
    counters.mounts += 1;
  }, []);
  return (
    <ScrollView testID="list-scroll">
      <TextInput testID="list-filter" value={text} onChangeText={setText} />
      <button type="button" data-testid="row" onClick={() => open('clients', ID)}>
        row
      </button>
    </ScrollView>
  );
}

/** The frame as the layout wires it: the address (here a variable) names the open record. */
function Harness({ initial = null }: { initial?: SheetTarget | null }) {
  const [sheet, setSheet] = useState<SheetTarget | null>(initial);
  useEffect(() => {
    router.push.mockImplementation((href: string) => {
      const value = new URL(href, 'http://x').searchParams.get('record');
      setSheet(parseSheet(value ?? undefined));
    });
  }, []);
  return (
    <WorkspaceFrame
      pathname="/firm/clients"
      onNavigate={router.push}
      sheet={sheet}
      onCloseSheet={() => setSheet(null)}
    >
      <List />
    </WorkspaceFrame>
  );
}

beforeEach(() => {
  counters.mounts = 0;
  router.push.mockReset();
});

describe('record side sheet (AF45)', () => {
  it('opens from a row with the four tabs, closes with the button, and the list is never remounted', async () => {
    renderFirm(<Harness />, api());
    const input = dom.getByTestId('list-filter') as HTMLInputElement;
    const scroller = dom.getByTestId('list-scroll');
    fireEvent.change(input, { target: { value: 'anna' } });
    scroller.scrollTop = 80;
    fireEvent.click(dom.getByTestId('row'));
    expect(router.push).toHaveBeenCalledWith(sheetHref('/', 'clients', ID));
    await waitFor(() => dom.getByTestId('record-sheet'));
    for (const key of ['details', 'comments', 'history', 'how']) {
      expect(dom.getByTestId(`sheet-tab-${key}`).textContent).toBe(
        copy('bg', `firm.sheet.tab.${key}`),
      );
    }
    await waitFor(() => dom.getByTestId('record-panel'));
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect(dom.getByTestId('list-scroll')).toBe(scroller);
    expect(input.value).toBe('anna');
    expect(scroller.scrollTop).toBe(80);
    fireEvent.click(dom.getByTestId('sheet-close'));
    await waitFor(() => expect(dom.queryByTestId('record-sheet')).toBeNull());
    expect(dom.getByTestId('list-filter')).toBe(input);
    expect(input.value).toBe('anna');
    expect(counters.mounts).toBe(1);
  });

  it('shows comments, history and how it works from the record the client already reads', async () => {
    renderFirm(<Harness initial={{ type: 'clients', id: ID }} />, api());
    await waitFor(() => dom.getByTestId('record-panel'));
    fireEvent.click(dom.getByTestId('sheet-tab-history'));
    expect(dom.getByTestId('record-history')).toBeTruthy();
    fireEvent.click(dom.getByTestId('sheet-tab-comments'));
    expect(dom.getByTestId('sheet-no-comments')).toBeTruthy();
    fireEvent.click(dom.getByTestId('sheet-tab-how'));
    expect(dom.getAllByTestId('sheet-step').map((n) => n.textContent)).toEqual(['Archive']);
  });

  it('Esc closes the sheet and focus returns to the row that opened it', async () => {
    renderFirm(<Harness />, api());
    const row = dom.getByTestId('row');
    row.focus();
    fireEvent.click(row);
    await waitFor(() => dom.getByTestId('record-sheet'));
    await waitFor(() => expect(document.activeElement).toBe(dom.getByTestId('sheet-close')));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(dom.queryByTestId('record-sheet')).toBeNull());
    expect(document.activeElement).toBe(row);
  });

  it('a reload at the sheet address opens the sheet at once', async () => {
    renderFirm(<Harness initial={parseSheet(`clients:${ID}`)} />, api());
    expect(dom.getByTestId('record-sheet')).toBeTruthy();
    await waitFor(() => dom.getByTestId('record-panel'));
    expect(counters.mounts).toBe(1);
  });

  it('opens a record on its full screen where there is no frame (phone, tablet, flag off)', () => {
    renderFirm(<List />, api());
    fireEvent.click(dom.getByTestId('row'));
    expect(router.push).toHaveBeenCalledWith(`/firm/record/clients/${ID}`);
    expect(dom.queryByTestId('record-sheet')).toBeNull();
  });
});

describe('record sheet address', () => {
  it('names a record by type and id and refuses anything else', () => {
    expect(parseSheet(`jobs:${ID}`)).toEqual({ type: 'jobs', id: ID });
    expect(parseSheet(undefined)).toBeNull();
    expect(parseSheet('jobs')).toBeNull();
    expect(parseSheet('nonsense:abc')).toBeNull();
    expect(parseSheet(`jobs:${ID}:x`)).toBeNull();
    expect(parseSheet('jobs:../x')).toBeNull();
  });

  it('the sheet address keeps the list and the full screen address is the old one', () => {
    expect(recordHref(true, '/firm/pipeline', 'jobs', ID)).toBe(
      `/firm/pipeline?record=jobs%3A${ID}`,
    );
    expect(recordHref(false, '/firm/pipeline', 'jobs', ID)).toBe(`/firm/record/jobs/${ID}`);
  });

  it('lists only transitions and commands as next steps', () => {
    const steps = nextSteps(
      record({
        actions: [
          { key: 'edit', kind: 'edit' },
          { key: 'approve', kind: 'transition' },
          { key: 'remove', kind: 'delete' },
          { key: 'remind', kind: 'command' },
        ],
      }),
    );
    expect(steps.map((s) => s.key)).toEqual(['approve', 'remind']);
  });
});
