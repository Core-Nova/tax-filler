// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Share } from 'react-native';
import type { LegalDocument } from '@taxfiller/api-types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LegalSaveActions } from '../../src/features/legal/components/LegalSaveActions';
import { renderDom } from '../dom';

afterEach(() => vi.restoreAllMocks());

const TEXT: LegalDocument = {
  document: 'terms',
  language: 'bg',
  version: '2026-12',
  effective: '2026-12-01',
  markdown: '# Общи условия\n',
};

describe('legal text on a phone (V15)', () => {
  it('has no print control and shares the text through the system sheet', async () => {
    const sheet = vi
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction } as never);
    renderDom(<LegalSaveActions document="terms" text={TEXT} language="bg" />);
    expect(screen.queryByTestId('legal-print')).toBeNull();
    expect(screen.getByTestId('legal-save').textContent).toBe('Сподели или запази');
    fireEvent.click(screen.getByTestId('legal-save'));
    await screen.findByTestId('legal-save-status');
    expect(sheet).toHaveBeenCalledWith({ title: 'terms-2026-12.bg.md', message: TEXT.markdown });
  });

  it('says nothing when the person closes the sheet', async () => {
    const sheet = vi
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.dismissedAction } as never);
    renderDom(<LegalSaveActions document="terms" text={TEXT} language="bg" />);
    fireEvent.click(screen.getByTestId('legal-save'));
    await waitFor(() => {
      expect(sheet).toHaveBeenCalled();
    });
    expect(screen.queryByTestId('legal-save-status')).toBeNull();
  });
});
