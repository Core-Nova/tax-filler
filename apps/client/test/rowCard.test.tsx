// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RowCard, rowLabel } from '../src/features/firm/components/FirmParts';
import type { RecordRow } from '../src/features/firm/model/rows';
import { renderDom } from './dom';

const row: RecordRow = {
  id: 'r1',
  title: 'Семейство Тестови',
  subtitle: 'семейство, от 2026',
  due: 'до 15.01.',
  statusLabel: 'Активен',
  tone: 'success',
};

describe('RowCard', () => {
  it('the name of the button holds all the text the row shows', () => {
    expect(rowLabel(row)).toBe('Семейство Тестови, семейство, от 2026, до 15.01., Активен');
    expect(rowLabel({ ...row, subtitle: '', due: '' })).toBe('Семейство Тестови, Активен');
  });

  it('keeps a space between the title, the second line, the due date and the status', () => {
    renderDom(<RowCard row={row} onOpen={() => undefined} />);
    const button = screen.getByTestId('row-r1');
    expect(button.getAttribute('aria-label')).toBe(rowLabel(row));
    // axe (label in name, WCAG 2.5.3) reads the visible text; touching blocks would glue into one word
    expect(button.textContent).toMatch(
      /Семейство Тестови\s+семейство, от 2026\s+до 15\.01\.\s+\S*\s*Активен/,
    );
  });
});
