// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ReportingErrorBoundary } from '../src/features/errorReporting/components/ReportingErrorBoundary';
import { palette } from '../src/theme/tokens';
import { renderDom } from './dom';

// the consent barrel (reached through the reporter) imports the router
vi.mock('expo-router', () => ({ useRouter: () => ({}) }));

function Broken(): never {
  throw new Error('render failed');
}

describe('error boundary', () => {
  it('reports a render error once and shows an apology instead of a blank screen', () => {
    const report = vi.fn();
    // React logs a caught render error to the console; the test expects it
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderDom(
      <ReportingErrorBoundary colors={palette.light} lang="en" report={report}>
        <Broken />
      </ReportingErrorBoundary>,
    );
    log.mockRestore();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'render failed' }),
      'render',
    );
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
  });

  it('shows the apology in Bulgarian', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderDom(
      <ReportingErrorBoundary colors={palette.light} lang="bg" report={vi.fn()}>
        <Broken />
      </ReportingErrorBoundary>,
    );
    log.mockRestore();
    expect(screen.getByRole('alert').textContent).toContain('Нещо се обърка');
  });

  it('renders its children when nothing fails, and reports nothing', () => {
    const report = vi.fn();
    renderDom(
      <ReportingErrorBoundary colors={palette.light} lang="en" report={report}>
        <span>fine</span>
      </ReportingErrorBoundary>,
    );
    expect(screen.getByText('fine')).toBeTruthy();
    expect(report).not.toHaveBeenCalled();
  });
});
