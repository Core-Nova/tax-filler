/**
 * Structure-level check for large text (R08): a box that holds text and has a fixed height
 * (not min or percentage) clips or overlaps when the font grows. jsdom does no layout, so the
 * test reads the styles that react-native-web wrote: the inline style and the computed one.
 */
export function clippedBoxes(root: HTMLElement): string[] {
  const found: string[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    if ((el.textContent ?? '').trim() === '') continue;
    if (['SCRIPT', 'STYLE', 'svg'].includes(el.tagName)) continue;
    const css = getComputedStyle(el);
    const fixed = [el.style.height, css.height, el.style.maxHeight, css.maxHeight].some((v) =>
      /^\d+(\.\d+)?px$/.test(v),
    );
    // a scroll view has a bounded height by design: its content scrolls
    const scrolls = /auto|scroll/.test(`${css.overflowY} ${el.style.overflowY}`);
    if (fixed && !scrolls)
      found.push(
        `${el.tagName.toLowerCase()}[${el.dataset.testid ?? ''}] ${el.textContent?.slice(0, 30)}`,
      );
  }
  return found;
}
