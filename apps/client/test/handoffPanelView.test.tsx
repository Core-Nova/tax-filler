// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HandoffPanel } from '../src/documents/HandoffPanel';
import { renderDom } from './dom';

// Only the date is fixed, so a test gives the same result at any hour; timers stay real.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));

const LINK = 'https://app.test/documents?handoff=abcdefghij';
let docs: { documentId: string }[];
const api = {
  createHandoff: vi.fn(async () => ({
    code: 'c',
    link: LINK,
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  })),
  documents: vi.fn(async () => ({ required: [], documents: docs })),
};

beforeEach(() => {
  docs = [];
  api.createHandoff.mockClear();
});
afterEach(() => vi.useRealTimers());

const props = () => ({
  api: api as never,
  caseId: 'case-1',
  onUploaded: vi.fn(),
  onClose: vi.fn(),
});

describe('HandoffPanel', () => {
  it('shows the QR code, the countdown, the link and the instructions', async () => {
    renderDom(<HandoffPanel {...props()} />);
    await waitFor(() => expect(screen.getByTestId('handoff-qr')).toBeTruthy());
    expect(screen.getByTestId('handoff-countdown').textContent).toContain('5:00');
    expect(screen.getByTestId('handoff-link').textContent).toBe(LINK);
    expect(screen.getByText(/1\. Отвори камерата/)).toBeTruthy();
    expect(api.createHandoff).toHaveBeenCalledWith('case-1');
  });

  it('asks for a new code on "new code" and closes on "close"', async () => {
    const p = props();
    renderDom(<HandoffPanel {...p} />);
    await waitFor(() => screen.getByTestId('handoff-qr'));
    fireEvent.click(screen.getByTestId('handoff-new'));
    await waitFor(() => expect(api.createHandoff).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId('handoff-close'));
    expect(p.onClose).toHaveBeenCalled();
  });

  it('tells the screen when the phone has uploaded', async () => {
    const p = props();
    renderDom(<HandoffPanel {...p} />);
    await waitFor(() => screen.getByTestId('handoff-qr'));
    docs = [{ documentId: 'new' }];
    await waitFor(() => expect(p.onUploaded).toHaveBeenCalled(), { timeout: 6000 });
    expect(screen.getByTestId('handoff-uploaded')).toBeTruthy();
  });
});
