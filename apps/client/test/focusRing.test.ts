// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyFocusRing } from '../src/web/focusRing';

const rules = () => {
  const sheet = (document.getElementById('tf-focus-ring') as HTMLStyleElement | null)?.sheet;
  return Array.from(sheet?.cssRules ?? []) as CSSStyleRule[];
};

describe('the keyboard focus ring', () => {
  it('is drawn inside a text field, which a scroller would cut, and outside everything else', () => {
    applyFocusRing('#123456');
    applyFocusRing('#654321');
    expect(document.querySelectorAll('#tf-focus-ring')).toHaveLength(1);
    const [all, fields] = rules();
    expect(all?.selectorText).toBe(':focus-visible');
    expect(all?.style.outline).toContain('3px solid');
    expect(all?.style.getPropertyValue('outline-offset')).toBe('2px');
    expect(fields?.selectorText).toContain('textarea');
    expect(fields?.style.getPropertyValue('outline-offset')).toBe('-3px');
  });
});
