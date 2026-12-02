// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import UpdateApp from '../src/app/update-app';
import { storeUrl } from '../src/features/update/model/storeLink';
import { errorText, translate } from '../src/i18n/messages';
import { renderDom } from './dom';

type Seen = { url: string; headers: Record<string, string> };

function apiWith(
  status: number,
  body: unknown,
  extra: Partial<ConstructorParameters<typeof Api>[0]>,
) {
  const seen: Seen[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    seen.push({ url, headers: init?.headers as Record<string, string> });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { api: new Api({ baseUrl: 'http://bff.test', fetchImpl, ...extra }), seen };
}

describe('client version headers', () => {
  it('sends the version and platform on every request', async () => {
    const { api, seen } = apiWith(
      200,
      { flags: {}, revision: 1 },
      {
        clientInfo: { version: '0.1.0', platform: 'android' },
      },
    );
    await api.flags();
    expect(seen[0]?.headers).toMatchObject({
      'x-client-version': '0.1.0',
      'x-client-platform': 'android',
    });
  });

  it('sends no version headers when none are configured', async () => {
    const { api, seen } = apiWith(200, { flags: {}, revision: 1 }, {});
    await api.flags();
    expect(seen[0]?.headers['x-client-version']).toBeUndefined();
    expect(seen[0]?.headers['x-client-platform']).toBeUndefined();
  });
});

describe('426 client_update_required', () => {
  const problem = { status: 426, code: 'client_update_required', requestId: 'r1' };

  it('calls onUpdateRequired and still throws the problem', async () => {
    const onUpdateRequired = vi.fn();
    const { api } = apiWith(426, problem, { onUpdateRequired });
    await expect(api.me()).rejects.toMatchObject({ status: 426, code: 'client_update_required' });
    expect(onUpdateRequired).toHaveBeenCalledTimes(1);
  });

  it('does not call it for other errors', async () => {
    const onUpdateRequired = vi.fn();
    const { api } = apiWith(500, { code: 'upstream_error' }, { onUpdateRequired });
    await expect(api.flags()).rejects.toBeInstanceOf(ApiError);
    expect(onUpdateRequired).not.toHaveBeenCalled();
  });

  it('has text for the code in both languages', () => {
    expect(errorText('bg', 'client_update_required')).toContain('Обнови');
    expect(errorText('en', 'client_update_required')).toContain('Update');
  });
});

describe('UpdateApp screen', () => {
  it('shows the explanation and a reload button on the web', () => {
    renderDom(<UpdateApp />);
    expect(screen.getByTestId('update-title').textContent).toBe(translate('bg', 'update.title'));
    expect(screen.getByTestId('update-body').textContent).toBe(translate('bg', 'update.body'));
    expect(screen.getByTestId('update-action').textContent).toBe(translate('bg', 'update.reload'));
  });
});

describe('store link', () => {
  it('has none on the web, a store page on a phone and takes an override', () => {
    expect(storeUrl('web')).toBeNull();
    expect(storeUrl('android')).toContain('play.google.com');
    expect(storeUrl('ios')).toContain('apps.apple.com');
    expect(storeUrl('ios', { EXPO_PUBLIC_STORE_URL_IOS: 'https://apps.apple.com/app/id1' })).toBe(
      'https://apps.apple.com/app/id1',
    );
  });
});
