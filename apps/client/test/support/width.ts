import { fireEvent } from '@testing-library/react';

/** The width of the window as the app sees it. */
export const setWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  fireEvent(window, new Event('resize'));
};
