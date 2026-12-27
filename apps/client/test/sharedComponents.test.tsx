// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnswerTile } from '../src/components/AnswerTile';
import { ConfirmDialog, DangerAction } from '../src/components/ConfirmDialog';
import { DocumentTile } from '../src/components/DocumentTile';
import { FixItCard } from '../src/components/FixItCard';
import { MainLandmark, SkipToMain } from '../src/components/SkipToMain';
import { SummaryCard } from '../src/components/SummaryCard';
import { ValueRow } from '../src/components/ValueRow';
import { Announcement, AnnouncerProvider, useAnnounce } from '../src/components/announcer';
import { DangerButton } from '../src/components/buttons';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
  Text,
} from '../src/components/ui';
import { renderDom } from './dom';

const noop = () => undefined;

describe('FixItCard', () => {
  it('is one button named after the title, the reason and the action', () => {
    const onPress = vi.fn();
    renderDom(<FixItCard title="ЕГН" reason="липсва" openLabel="Отвори" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'ЕГН. липсва. Отвори' });
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('SummaryCard', () => {
  it('titles the group with a level-2 heading', () => {
    renderDom(
      <SummaryCard title="Доходи" testID="sc">
        <Text>ред</Text>
      </SummaryCard>,
    );
    expect(screen.getByRole('heading', { name: 'Доходи', level: 2 })).toBeTruthy();
    expect(within(screen.getByTestId('sc')).getByText('ред')).toBeTruthy();
  });
});

describe('ValueRow', () => {
  it('names the input by its label, reports changes and focus', () => {
    const onChange = vi.fn();
    const onFocus = vi.fn();
    renderDom(
      <ValueRow
        label="Сума"
        value=""
        onChange={onChange}
        onFocus={onFocus}
        selected={false}
        needsInput
        testID="v"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Сума' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '12' } });
    expect(onFocus).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith('12');
    expect(screen.getByTestId('v-hint')).toBeTruthy();
  });

  it('announces an error as an alert and drops the hint', () => {
    renderDom(
      <ValueRow
        label="Сума"
        value=""
        onChange={noop}
        onFocus={noop}
        selected
        needsInput
        error="Невалидна сума"
        testID="v"
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Невалидна сума');
    expect(screen.queryByTestId('v-hint')).toBeNull();
  });
});

describe('Field and Card', () => {
  it('Field: input named by the label, error as an alert', () => {
    renderDom(<Field label="Име" error="Грешка" testID="f" />);
    expect(screen.getByRole('textbox', { name: 'Име' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Грешка');
  });

  it('Card: renders its children', () => {
    renderDom(
      <Card>
        <Text>вътре</Text>
      </Card>,
    );
    expect(screen.getByText('вътре')).toBeTruthy();
  });
});

describe('SkipToMain and MainLandmark', () => {
  it('is a named link that moves focus to the main landmark', () => {
    renderDom(
      <>
        <SkipToMain />
        <MainLandmark>
          <Text>съдържание</Text>
        </MainLandmark>
      </>,
    );
    const link = screen.getByRole('link', { name: 'Към основното съдържание' });
    fireEvent.click(link);
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});

describe('buttons and their state', () => {
  it('SecondaryButton: named button; disabled is exposed and blocks the press', () => {
    const onPress = vi.fn();
    renderDom(<SecondaryButton testID="s" label="Назад" disabled onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Назад' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('SecondaryButton: enabled press works', () => {
    const onPress = vi.fn();
    renderDom(<SecondaryButton label="Назад" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('LinkButton: a link, the plain accessibility label wins over decorated text', () => {
    renderDom(<LinkButton label="Още ›" accessibilityLabel="Още" onPress={noop} />);
    expect(screen.getByRole('link', { name: 'Още' })).toBeTruthy();
  });

  it('DangerButton: busy while loading, disabled state exposed', () => {
    const onPress = vi.fn();
    renderDom(<DangerButton testID="d" label="Изтрий" loading onPress={onPress} />);
    const button = screen.getByTestId('d');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('DangerButton: accessibilityLabel overrides the visible text as the name', () => {
    renderDom(<DangerButton label="Изтрий" accessibilityLabel="Изтрий ред 2" onPress={noop} />);
    expect(screen.getByRole('button', { name: 'Изтрий ред 2' })).toBeTruthy();
  });
});

describe('AnswerTile state', () => {
  it('single choice exposes pressed state; multi exposes checked', () => {
    const { unmount } = renderDom(<AnswerTile label="Да" selected onPress={noop} />);
    expect(screen.getByRole('button', { name: 'Да' }).getAttribute('aria-pressed')).toBe('true');
    unmount();
    renderDom(<AnswerTile label="Деца" multi onPress={noop} />);
    expect(screen.getByRole('checkbox', { name: 'Деца' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });
});

describe('DocumentTile state', () => {
  it('a tile that is not actionable is disabled; a reading tile is busy', () => {
    renderDom(
      <DocumentTile
        testID="t"
        title="Справка"
        state="reading"
        stateLabel="чете се"
        actionable={false}
        onPress={noop}
      />,
    );
    const tile = screen.getByRole('button', { name: 'Справка, чете се' });
    expect(tile.getAttribute('aria-disabled')).toBe('true');
    expect(tile.getAttribute('aria-busy')).toBe('true');
  });
});

describe('ConfirmDialog and DangerAction', () => {
  it('is an alertdialog with a heading, a red confirm and a plain cancel', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderDom(
      <ConfirmDialog
        title="Да продължим ли?"
        confirmLabel="Изтрий"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Да продължим ли?' });
    expect(within(dialog).getByRole('heading', { name: 'Да продължим ли?' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Изтрий' }));
    expect(onConfirm).toHaveBeenCalledWith('');
    fireEvent.click(within(dialog).getByRole('link'));
    expect(onCancel).toHaveBeenCalled();
  });

  it('a required reason keeps the confirm from running and shows an alert', () => {
    const onConfirm = vi.fn();
    renderDom(
      <ConfirmDialog
        confirmLabel="Изтрий"
        reasonRequired
        reasonLabel="Причина"
        onConfirm={onConfirm}
        onCancel={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Изтрий' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Причина' }), {
      target: { value: ' ясно ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Изтрий' }));
    expect(onConfirm).toHaveBeenCalledWith('ясно');
  });

  it('DangerAction: only asks on the first press, acts from the confirm', () => {
    const onConfirm = vi.fn();
    renderDom(<DangerAction testID="da" label="Изтрий" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Изтрий' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    fireEvent.click(screen.getByTestId('confirm-da-yes'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

function Speak({ text }: { text: string }) {
  const announce = useAnnounce();
  return <PrimaryButton label="Кажи" onPress={() => announce(text)} />;
}

describe('announcer', () => {
  it('speaks through one polite status region, also the same message twice', () => {
    renderDom(
      <AnnouncerProvider>
        <Speak text="Запазено" />
      </AnnouncerProvider>,
    );
    // the app providers hold an announcer of their own: the inner one is the one the button speaks to
    const regions = screen.getAllByRole('status');
    const region = regions[0]!;
    expect(region.getAttribute('aria-live')).toBe('polite');
    const button = screen.getByRole('button', { name: 'Кажи' });
    fireEvent.click(button);
    expect(region.textContent).toBe('Запазено');
    fireEvent.click(button);
    expect(region.textContent).toBe('Запазено\u00a0');
  });

  it('Announcement speaks a message when it appears and renders nothing itself', () => {
    renderDom(
      <AnnouncerProvider>
        <Announcement message="Изпратено" />
      </AnnouncerProvider>,
    );
    act(() => undefined);
    expect(screen.getAllByRole('status')[0]!.textContent).toBe('Изпратено');
  });
});
