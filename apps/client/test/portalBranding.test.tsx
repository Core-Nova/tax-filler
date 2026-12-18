// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PortalBrandingView, previewOf } from '../src/features/firm/components/PortalBrandingCard';
import {
  brandingProblemOf,
  sendBrandingChange,
} from '../src/features/firm/hooks/usePortalBranding';
import { ApiError } from '../src/api/client';
import { InvoicesScreen } from '../src/features/portal/components/InvoicesScreen';
import { BrandBar, EntityPicker } from '../src/features/portal/components/PortalHeader';
import { PortalProvider } from '../src/features/portal/hooks/PortalProvider';
import {
  AA_TEXT,
  contrastRatio,
  headerColours,
  logoUri,
  onColourFor,
} from '../src/features/portal/model/branding';
import {
  ENTITY_CHOICE_KEY,
  currentEntity,
  parseRecentEntities,
  rememberEntity,
} from '../src/features/portal/model/entities';
import { JoinPortalScreen } from '../src/features/portalInvite/components/JoinPortalScreen';
import { firmFromParam } from '../src/features/portalInvite/model/branding';
import { resolveLink } from '../src/features/links/model/deepLink';
import { createMemoryStore } from '../src/features/questionnaire/model/keyValueStore';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { CLIENT_A, CLIENT_B, entity, fakePortalApi, page } from './portalFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const FIRM_ID = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';

afterEach(() => setFlagOverride('portal.entity_switcher', undefined));

describe('accent contrast (AF27)', () => {
  it('the chosen text colour reaches WCAG AA on every accent it accepts; a mid grey is refused', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(onColourFor('#1f5f8b')).toMatchObject({ text: '#ffffff', ok: true });
    expect(onColourFor('#ffd400')).toMatchObject({ text: '#111111', ok: true });
    expect(onColourFor('#777777')?.ok).toBe(false);
    expect(onColourFor('blue')).toBeNull();
    for (let v = 0; v < 256; v += 5) {
      const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
      const on = onColourFor(hex);
      if (on?.ok) expect(contrastRatio(hex, on.text)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('the header keeps a stored pair only when it reaches AA; the logo only as a PNG or JPEG data address', () => {
    expect(headerColours({ accentColour: '#1f5f8b', onAccentColour: '#ffffff' })).toEqual({
      background: '#1f5f8b',
      text: '#ffffff',
    });
    expect(headerColours({ accentColour: '#777777', onAccentColour: '#ffffff' })).toBeNull();
    expect(headerColours({ accentColour: '#1f5f8b' })).toBeNull();
    expect(logoUri({ logo: PNG })).toBe(PNG);
    expect(logoUri({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).toBeNull();
    expect(logoUri({ logo: 'https://example.test/logo.png' })).toBeNull();
  });
});

describe('the remembered entity (AF27)', () => {
  const a = entity('Alpha', CLIENT_A);
  const b = entity('Beta', CLIENT_B);

  it('opens on the latest choice the contact still has, else the first', () => {
    expect(currentEntity([a, b], ['gone', b.id])).toBe(b);
    expect(currentEntity([a, b], [])).toBe(a);
    expect(rememberEntity(['x', 'y'], 'y')).toEqual(['y', 'x']);
    expect(
      rememberEntity(
        Array.from({ length: 25 }, (_, i) => `id${i}`),
        'new',
      ),
    ).toHaveLength(20);
    expect(parseRecentEntities('not json')).toEqual([]);
    expect(parseRecentEntities('["a", 1, "b"]')).toEqual(['a', 'b']);
  });

  it('with the switcher on, the header picks the entity, screens read it and the device keeps it', async () => {
    setFlagOverride('portal.entity_switcher', true);
    const store = createMemoryStore();
    await store.set(ENTITY_CHOICE_KEY, JSON.stringify([b.id]));
    const invoices = vi.fn(async () => page([]));
    const api = fakePortalApi({ invoices });
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <PortalProvider api={api} entities={[a, b]} store={store}>
          <EntityPicker />
          <InvoicesScreen />
        </PortalProvider>
      </PlatformProvider>,
    );
    await waitFor(() =>
      expect(invoices).toHaveBeenLastCalledWith(null, { client: CLIENT_B, entity: b.id }),
    );
    expect(dom.getByTestId(`portal-entity-${b.id}`).getAttribute('aria-selected')).not.toBe(
      'false',
    );
    fireEvent.click(dom.getByTestId(`portal-entity-${a.id}`));
    await waitFor(() =>
      expect(invoices).toHaveBeenLastCalledWith(null, { client: CLIENT_A, entity: a.id }),
    );
    expect(JSON.parse((await store.get(ENTITY_CHOICE_KEY)) ?? '[]')).toEqual([a.id, b.id]);
  });

  it('with the switcher off there is no header picker and nothing is narrowed by entity', async () => {
    const invoices = vi.fn(async () => page([]));
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <PortalProvider
          api={fakePortalApi({ invoices })}
          entities={[a, b]}
          store={createMemoryStore()}
        >
          <EntityPicker />
          <InvoicesScreen />
        </PortalProvider>
      </PlatformProvider>,
    );
    await waitFor(() => expect(invoices).toHaveBeenCalled());
    expect(dom.queryByTestId('portal-entity-picker')).toBeNull();
    expect(invoices).toHaveBeenLastCalledWith(null, { client: CLIENT_A, entity: undefined });
  });
});

describe('the firm branding in the portal (AF27)', () => {
  it('shows the name on the accent with its text colour, and nothing when the firm set nothing', () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    const { unmount } = renderDom(
      <BrandBar
        branding={{
          displayName: 'Example Books',
          accentColour: '#1f5f8b',
          onAccentColour: '#ffffff',
          logo: PNG,
        }}
      />,
    );
    expect(dom.getByTestId('portal-brand-name').textContent).toBe('Example Books');
    expect(dom.getByTestId('portal-brand-logo')).toBeTruthy();
    unmount();
    renderDom(<BrandBar branding={null} />);
    expect(dom.queryByTestId('portal-brand')).toBeNull();
  });
});

describe('the branding settings (AF27)', () => {
  const stored = { displayName: 'Example Books', accentColour: '#1f5f8b', version: 2 };

  it('previews the header and refuses a colour without AA contrast before saving', () => {
    expect(previewOf(' Example ', '#ffd400', { version: 1 })).toEqual({
      displayName: 'Example',
      accentColour: '#ffd400',
      onAccentColour: '#111111',
    });
    expect(previewOf('', '#777777', { version: 1 })).toEqual({});
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    const onChange = vi.fn();
    renderDom(
      <PlatformProvider adapters={createFakePlatform()}>
        <PortalBrandingView
          branding={stored}
          saving={false}
          saved={false}
          problem={null}
          onChange={onChange}
        />
      </PlatformProvider>,
    );
    expect(dom.getByTestId('brand-contrast').textContent).toContain('6.8:1');
    fireEvent.change(dom.getByTestId('brand-colour'), { target: { value: '#777777' } });
    expect(dom.getByTestId('brand-contrast-low')).toBeTruthy();
    fireEvent.click(dom.getByTestId('brand-save'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(dom.getByTestId('brand-colour'), { target: { value: '#ffd400' } });
    fireEvent.click(dom.getByTestId('brand-save'));
    expect(onChange).toHaveBeenCalledWith({
      kind: 'text',
      body: { displayName: 'Example Books', accentColour: '#ffd400' },
    });
  });

  it('sends a logo as base64 and reads the field code of a refusal', async () => {
    const request = vi.fn(async () => stored);
    await sendBrandingChange({ request } as never, {
      kind: 'logo',
      contentType: 'image/png',
      bytes: new Uint8Array([137, 80, 78, 71]),
    });
    expect(request).toHaveBeenCalledWith('PUT', '/api/firm/v1/branding/logo', {
      contentType: 'image/png',
      data: 'iVBORw==',
    });
    const refused = new ApiError(400, 'validation_failed', undefined, [
      { field: 'accentColour', code: 'low_contrast' },
    ]);
    expect(brandingProblemOf(refused)).toBe('low_contrast');
    expect(brandingProblemOf(new Error('x'))).toBe('generic');
  });
});

describe('the invitation landing (AF27)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async (url: string) => {
      const path = new URL(url).pathname;
      if (path === `/api/v1/portal-branding/${FIRM_ID}`) {
        return new Response(JSON.stringify({ displayName: 'Example Books', logo: PNG }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ code: 'unauthenticated' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    });
  });

  it('keeps the firm of the link and shows its branding before the person signs in', async () => {
    expect(resolveLink(`/portal/invitations/accept?code=abcdef123&firm=${FIRM_ID}`)).toBe(
      `/join-portal?code=abcdef123&firm=${FIRM_ID}`,
    );
    expect(resolveLink('/portal/invitations/accept?code=abcdef123&firm=../x')).toBe(
      '/join-portal?code=abcdef123',
    );
    expect(firmFromParam(FIRM_ID.toUpperCase())).toBe(FIRM_ID);
    expect(firmFromParam('nope')).toBeNull();
    renderDom(<JoinPortalScreen code="abcdef123" firm={FIRM_ID} />);
    await waitFor(() => expect(dom.getByTestId('join-portal-from')).toBeTruthy());
    expect(dom.getByTestId('join-portal-from').textContent).toContain('Example Books');
    expect(dom.getByTestId('join-portal-sign-in')).toBeTruthy();
  });
});
