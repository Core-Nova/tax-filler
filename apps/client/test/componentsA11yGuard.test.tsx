// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { AnswerTile } from '../src/components/AnswerTile';
import { SignOutAction } from '../src/components/SignOutAction';
import { BottomSheet } from '../src/components/BottomSheet';
import { ConfirmDialog, DangerAction } from '../src/components/ConfirmDialog';
import { DocumentTile } from '../src/components/DocumentTile';
import { FixItCard } from '../src/components/FixItCard';
import { Mark } from '../src/components/Mark';
import { PageState } from '../src/components/PageState';
import { RememberedNote } from '../src/components/RememberedNote';
import { RepeaterTile } from '../src/components/RepeaterTile';
import { Section } from '../src/components/Section';
import { ShortcutsDialog } from '../src/components/ShortcutsHost';
import { SkipToMain } from '../src/components/SkipToMain';
import { SummaryCard } from '../src/components/SummaryCard';
import { ValueRow } from '../src/components/ValueRow';
import { Announcement, AnnouncerProvider } from '../src/components/announcer';
import { DangerButton } from '../src/components/buttons';
import {
  Card,
  Field,
  LinkButton,
  ButtonSpinner,
  PrimaryButton,
  SecondaryButton,
  Tap,
  Text,
} from '../src/components/ui';
import type { Tile } from '../src/documents/logic';
import { renderDom } from './dom';

const noop = () => undefined;

/** Every exported component of src/components, with the least props that make it render something. */
const MINIMAL: Record<string, () => ReactElement> = {
  AnswerTile: () => <AnswerTile label="Да" onPress={noop} />,
  BottomSheet: () => (
    <BottomSheet visible testID="sheet" label="Вид документ" closeLabel="Затвори" onClose={noop}>
      <Text>x</Text>
    </BottomSheet>
  ),
  ConfirmDialog: () => <ConfirmDialog confirmLabel="Изтрий" onConfirm={noop} onCancel={noop} />,
  DangerAction: () => <DangerAction testID="d" label="Изтрий" onConfirm={noop} />,
  DangerButton: () => <DangerButton label="Изтрий" onPress={noop} />,
  DocumentTile: () => (
    <DocumentTile title="Справка" state="needed" stateLabel="нужна" actionable onPress={noop} />
  ),
  FixItCard: () => <FixItCard title="ЕГН" reason="липсва" openLabel="Отвори" onPress={noop} />,
  Mark: () => <Mark label="Провери" tone="warning" />,
  PageState: () => (
    <PageState
      name="page"
      status="error"
      texts={{ unavailable: 'Няма', offline: 'Няма връзка', failed: 'Не се зареди' }}
      onRetry={noop}
    />
  ),
  Section: () => (
    <Section testID="part" title="Част">
      <Text>Текст</Text>
    </Section>
  ),
  RepeaterTile: () => (
    <RepeaterTile
      tile={{ key: 'employer-1', state: 'done' } as unknown as Tile}
      title="Работодател 1"
      stateLabel="готово"
      actionable
      highlighted={false}
      onPress={noop}
      onEdit={noop}
      onRemove={() => Promise.resolve()}
    />
  ),
  RememberedNote: () => <RememberedNote control="x" />,
  SignOutAction: () => <SignOutAction onSignOut={noop} />,
  ShortcutsDialog: () => <ShortcutsDialog visible onClose={noop} />,
  SkipToMain: () => <SkipToMain />,
  SummaryCard: () => (
    <SummaryCard title="Доходи">
      <Text>ред</Text>
    </SummaryCard>
  ),
  ValueRow: () => (
    <ValueRow label="Сума" value="1" onChange={noop} onFocus={noop} selected={false} needsInput />
  ),
  AnnouncerProvider: () => (
    <AnnouncerProvider>
      <Text>x</Text>
    </AnnouncerProvider>
  ),
  Announcement: () => <Announcement message="x" />,
  Card: () => (
    <Card>
      <Text>x</Text>
    </Card>
  ),
  Field: () => <Field label="Име" />,
  LinkButton: () => <LinkButton label="Още" onPress={noop} />,
  ButtonSpinner: () => <ButtonSpinner color="#000000" />,
  PrimaryButton: () => <PrimaryButton label="Напред" onPress={noop} />,
  SecondaryButton: () => <SecondaryButton label="Назад" onPress={noop} />,
  Tap: () => (
    <Tap accessibilityRole="button" accessibilityLabel="Тап" onPress={noop}>
      <Text>x</Text>
    </Tap>
  ),
};

/** Components that are not a visible control (hooks, wrappers, containers, navigators) and need no minimal render. */
const NOT_CONTROLS = new Set([
  'ShortcutsHost', // mounts ShortcutsDialog, covered above
  'MAIN_ID',
  'MainLandmark',
  'OptionalMain', // the landmark of a frame that comes and goes (taxpayerFrame.test.tsx)
  'FrameInset', // hands the sidebar's width to the screens inside a frame; draws nothing
  'ThemedStack',
  'ThemedStatusBar',
  'Area',
  'Screen',
  'Text',
]);

const dir = join(__dirname, '..', 'src', 'components');

function exportedComponents(): string[] {
  const names: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
    const source = readFileSync(join(dir, file), 'utf8');
    for (const m of source.matchAll(/^export (?:function|const) ([A-Z]\w*)/gm)) names.push(m[1]!);
  }
  return names;
}

describe('every shared component is a11y-complete', () => {
  it('the guard covers every exported component (a new one needs an entry)', () => {
    const missing = exportedComponents().filter((n) => !(n in MINIMAL) && !NOT_CONTROLS.has(n));
    expect(missing).toEqual([]);
  });

  it.each(Object.keys(MINIMAL))(
    '%s: no pressable lacks a role and a name, no image lacks a label',
    (name) => {
      const { baseElement } = renderDom(MINIMAL[name]!());
      const pressables = Array.from(
        baseElement.querySelectorAll<HTMLElement>(
          '[role="button"],[role="link"],[role="checkbox"],[role="switch"],[tabindex="0"],button,a,input,textarea',
        ),
      );
      for (const el of pressables) {
        // the web modal's own focus-trap wrapper is not a control
        if (el.getAttribute('role') === 'presentation') continue;
        const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
        const label = el.getAttribute('aria-label') ?? el.textContent ?? '';
        expect(role, `${name}: <${el.tagName}> has no role`).not.toBe('');
        expect(label.trim(), `${name}: <${el.tagName} role=${role}> has no name`).not.toBe('');
      }
      // a tabbable element that is neither a native control nor has a role is a pressable without a role
      for (const el of Array.from(baseElement.querySelectorAll<HTMLElement>('[tabindex="0"]'))) {
        const native = ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
        expect(
          native || el.getAttribute('role'),
          `${name}: tabbable <${el.tagName}> has no role`,
        ).toBeTruthy();
      }
      for (const img of Array.from(baseElement.querySelectorAll('img'))) {
        const hidden =
          img.getAttribute('aria-hidden') === 'true' || img.getAttribute('alt') !== null;
        expect(
          hidden || img.getAttribute('aria-label'),
          `${name}: <img> has no label`,
        ).toBeTruthy();
      }
    },
  );

  it('renders something for the control components (sanity: the query finds pressables)', () => {
    renderDom(MINIMAL['PrimaryButton']!());
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });
});
