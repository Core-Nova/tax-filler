// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useReducer } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { FrameInset, contentWidthOf, useInFrame } from '../src/components/contentWidth';
import {
  TAXPAYER_NAV,
  TaxpayerFrameView,
  framesPath,
  isCurrentNav,
  showsTaxpayerFrame,
} from '../src/features/taxpayerFrame';
import { frameModeFor } from '../src/features/questionnaire/model/frameLayout';
import { breakpoints, size } from '../src/theme/tokens';
import { renderDom } from './dom';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), navigate: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));

const base = { width: 1280, os: 'web', pathname: '/', signedIn: true, elsewhere: false };

describe('where the taxpayer frame is drawn (DM08)', () => {
  it('lists the return in order, then the account and help', () => {
    expect(TAXPAYER_NAV.map((i) => i.href)).toEqual([
      '/',
      '/interview',
      '/documents',
      '/details',
      '/review',
      '/prepared',
      '/account',
      '/help',
    ]);
  });

  it.each([
    ['/', true],
    ['/interview', true],
    ['/interview/S2', true],
    ['/documents', true],
    ['/documents/d1/check', true],
    ['/review', true],
    ['/account/security', true],
    ['/help/what-is-a-relief', true],
    ['/history', true],
    ['/documents/camera', false],
    ['/firm', false],
    ['/firm/inbox', false],
    ['/portal', false],
    ['/sign-up', false],
    ['/interviewer', false],
  ])('frames %s: %s', (pathname, framed) => {
    expect(framesPath(pathname)).toBe(framed);
  });

  it('is drawn on the web from the desktop width for a signed-in taxpayer only', () => {
    expect(showsTaxpayerFrame(base)).toBe(true);
    expect(showsTaxpayerFrame({ ...base, width: breakpoints.desktop })).toBe(true);
    expect(showsTaxpayerFrame({ ...base, width: breakpoints.desktop - 1 })).toBe(false);
    expect(showsTaxpayerFrame({ ...base, os: 'android' })).toBe(false);
    expect(showsTaxpayerFrame({ ...base, signedIn: false })).toBe(false);
    expect(showsTaxpayerFrame({ ...base, elsewhere: true })).toBe(false);
    expect(showsTaxpayerFrame({ ...base, pathname: '/firm' })).toBe(false);
  });

  it('marks Home current only on the home page, other entries also below them', () => {
    expect(isCurrentNav('/', '/')).toBe(true);
    expect(isCurrentNav('/interview/S2', '/')).toBe(false);
    expect(isCurrentNav('/interview/S2', '/interview')).toBe(true);
    expect(isCurrentNav('/account/security', '/account')).toBe(true);
  });
});

describe('room inside the frame', () => {
  it('takes the sidebar off the window width', () => {
    expect(contentWidthOf(1400, size.sidebar)).toBe(1400 - size.sidebar);
    expect(contentWidthOf(100, size.sidebar)).toBe(0);
  });

  it('gives the interview its three columns only when the room beside the sidebar has them', () => {
    expect(frameModeFor(contentWidthOf(breakpoints.frame + size.sidebar, size.sidebar))).toBe(
      'desktop',
    );
    expect(frameModeFor(contentWidthOf(1280, size.sidebar))).toBe('tablet');
  });
});

/** What a screen inside learns from the frame: whether it sits in one (and so lays out beside a sidebar). */
function Width() {
  return <Text testID="width">{useInFrame() ? 'framed' : 'alone'}</Text>;
}

/** The frame of a tablet that is turned: framed first, then not, and so on with each press. */
function TurnedFrame() {
  const [framed, turn] = useReducer((on: boolean) => !on, true);
  return (
    <>
      <Pressable testID="turn" onPress={turn} />
      <TaxpayerFrameView framed={framed} pathname="/" onNavigate={vi.fn()} onSignOut={vi.fn()}>
        <TextInput testID="typed" />
      </TaxpayerFrameView>
    </>
  );
}

describe('the frame as drawn', () => {
  it('shows the sidebar, the top bar and the main landmark, with the current page marked', () => {
    const onNavigate = vi.fn();
    renderDom(
      <TaxpayerFrameView
        framed
        pathname="/interview/S2"
        onNavigate={onNavigate}
        onSignOut={vi.fn()}
      >
        <Width />
      </TaxpayerFrameView>,
    );
    expect(screen.getByTestId('taxpayer-sidebar')).toBeTruthy();
    expect(screen.getByTestId('taxpayer-top-bar')).toBeTruthy();
    expect(screen.getByTestId('taxpayer-top-section').textContent).toBe('Въпроси');
    expect(screen.getByTestId('taxpayer-nav-questions').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('taxpayer-nav-home').getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByTestId('taxpayer-sign-out')).toBeTruthy();
    fireEvent.click(screen.getByTestId('taxpayer-nav-documents'));
    expect(onNavigate).toHaveBeenCalledWith('/documents');
    expect(screen.getByTestId('width').textContent).toBe('framed');
  });

  it('draws nothing beside the page when not framed, and the page keeps the whole width', () => {
    renderDom(
      <TaxpayerFrameView framed={false} pathname="/firm" onNavigate={vi.fn()} onSignOut={vi.fn()}>
        <Width />
      </TaxpayerFrameView>,
    );
    expect(screen.queryByTestId('taxpayer-sidebar')).toBeNull();
    expect(screen.queryByTestId('taxpayer-top-bar')).toBeNull();
    expect(screen.queryByRole('main')).toBeNull();
    expect(screen.getByTestId('width').textContent).toBe('alone');
  });

  it('keeps the page inside when the frame comes and goes: a turned tablet loses no typed text', () => {
    renderDom(<TurnedFrame />);
    const input = screen.getByTestId('typed');
    expect(screen.getByRole('main').id).toBe('main-content');
    for (const landmarks of [0, 1]) {
      fireEvent.click(screen.getByTestId('turn'));
      expect(screen.getByTestId('typed')).toBe(input);
      expect(screen.queryAllByRole('main')).toHaveLength(landmarks);
    }
  });

  it('tells the screens inside that they sit in a frame', () => {
    renderDom(
      <FrameInset inset={200}>
        <Width />
      </FrameInset>,
    );
    expect(screen.getByTestId('width').textContent).toBe('framed');
  });
});
