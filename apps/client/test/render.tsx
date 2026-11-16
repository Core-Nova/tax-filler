import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Providers } from '../src/providers';

/** Renders a component inside the app providers (Bulgarian, light) and returns its HTML. */
export function html(element: ReactElement): string {
  return renderToStaticMarkup(<Providers>{element}</Providers>);
}

/** Counts non-overlapping occurrences of a substring. */
export function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}
