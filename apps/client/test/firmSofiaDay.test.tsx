// @vitest-environment jsdom
import { screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { DocumentsScreen } from '../src/features/firm/components/DocumentsScreen';
import { PenaltiesScreen } from '../src/features/firm/components/PenaltiesScreen';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { fakeApi, renderFirm } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const SRC = join(__dirname, '..', 'src');

/** Half past midnight on 1 January in Sofia, still 31 December in UTC. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T22:30:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('the firm screens count days in Sofia, as the services do', () => {
  it('offers the new year for documents from midnight in Sofia', async () => {
    renderFirm(
      <PlatformProvider adapters={createFakePlatform()}>
        <DocumentsScreen onOpen={vi.fn()} />
      </PlatformProvider>,
      fakeApi(),
    );
    await waitFor(() => dom.getByTestId('doc-year-2027'));
    expect(dom.queryByTestId('doc-year-2024')).toBeNull();
  });

  it('opens the penalties on the new year', async () => {
    const penalties = vi.fn(() => Promise.resolve({ rules: [] }));
    renderFirm(<PenaltiesScreen />, fakeApi({ penalties } as unknown as Partial<FirmApi>));
    await waitFor(() => {
      expect(penalties).toHaveBeenCalledWith(2027);
    });
  });

  it('no screen takes today from UTC', () => {
    const utcToday =
      /isoDay\(\s*(?:new Date\(\)|now\(\))\s*\)|new Date\(\)\.toISOString\(\)\.slice\(0, ?(?:10|7|4)\)/;
    const found = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .filter((name) => utcToday.test(readFileSync(join(SRC, name), 'utf8')));
    expect(found).toEqual([]);
  });
});
