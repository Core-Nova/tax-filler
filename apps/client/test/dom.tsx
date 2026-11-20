import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach } from 'vitest';
import { Providers } from '../src/providers';

afterEach(cleanup);

/** Renders into jsdom inside the app providers (Bulgarian, light); for tests with real key and click events. */
export function renderDom(element: ReactElement) {
  return render(<Providers>{element}</Providers>);
}
