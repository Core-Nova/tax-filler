import { Platform, Share } from 'react-native';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultAdapters } from '../../src/platform/defaultAdapters';
import { createDefaultOAuth } from '../../src/platform/defaultOAuth';
import { saveTextFile } from '../../src/features/account/api/saveFile';
import { LegalFooter } from '../../src/features/legal/components/LegalFooter';
import { useFrameMode } from '../../src/features/questionnaire/hooks/useFrameMode';
import { useFileDrop } from '../../src/features/documents/hooks/useFileDrop';
import {
  subscribeConnection,
  subscribeOnline,
} from '../../src/features/questionnaire/api/connectivity';
import { netInfoListeners } from '../stubs/netinfo';
import { createElement } from 'react';

afterEach(() => vi.restoreAllMocks());

function FrameModeProbe() {
  return createElement('span', null, useFrameMode());
}

function FileDropProbe({ seen }: { seen: ReturnType<typeof useFileDrop>[] }) {
  seen.push(useFileDrop(() => undefined, true));
  return null;
}

function emit(state: { isConnected: boolean | null; isInternetReachable: boolean | null }): void {
  [...netInfoListeners].forEach((listener) => listener(state));
}

describe('the native project picks the phone files, as Metro does', () => {
  it('reports a phone', () => {
    expect(['android', 'ios']).toContain(Platform.OS);
    expect(Platform.select({ android: 'a', ios: 'i', default: 'd' })).toBe('a');
    expect(Platform.select({ native: 'n', default: 'd' })).toBe('n');
  });

  it('takes defaultAdapters.native and defaultOAuth.native', () => {
    const adapters = createDefaultAdapters();
    expect(adapters.secureStorage.persistent).toBe(true);
    expect(adapters.push.platform).toBe('android');
    expect(createDefaultOAuth().available).toBe(true);
  });

  it('keeps the phone layout and shows no legal footer', () => {
    expect(renderToStaticMarkup(createElement(FrameModeProbe))).toBe('<span>phone</span>');
    expect(LegalFooter()).toBeNull();
  });

  it('has no drop area for files', () => {
    const seen: ReturnType<typeof useFileDrop>[] = [];
    renderToStaticMarkup(createElement(FileDropProbe, { seen }));
    expect(seen[0]).toMatchObject({ dragging: false, over: false });
  });
});

describe('saving a text file on the phone: the system share sheet', () => {
  it('shares the text under the file name', async () => {
    const sheet = vi
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction } as never);
    expect(await saveTextFile('export.json', '{}')).toBe('shared');
    expect(sheet).toHaveBeenCalledWith({ title: 'export.json', message: '{}' });
  });

  it('answers cancelled when the sheet is dismissed', async () => {
    vi.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction } as never);
    expect(await saveTextFile('export.json', '{}')).toBe('cancelled');
  });
});

describe('connectivity on the phone (NetInfo)', () => {
  it('calls back once each time the connection returns, not at start', () => {
    const onOnline = vi.fn();
    const stop = subscribeOnline(onOnline);
    emit({ isConnected: true, isInternetReachable: true });
    expect(onOnline).not.toHaveBeenCalled();
    emit({ isConnected: false, isInternetReachable: false });
    emit({ isConnected: true, isInternetReachable: null });
    expect(onOnline).toHaveBeenCalledTimes(1);
    stop();
    expect(netInfoListeners.size).toBe(0);
  });

  it('reports online and offline, treating a reachable-unknown connection as online', () => {
    const seen: boolean[] = [];
    const stop = subscribeConnection((online) => seen.push(online));
    emit({ isConnected: true, isInternetReachable: null });
    emit({ isConnected: true, isInternetReachable: false });
    emit({ isConnected: null, isInternetReachable: null });
    expect(seen).toEqual([true, false, false]);
    stop();
  });
});
