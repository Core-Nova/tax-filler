/**
 * Test stand-in for react-native-svg: the same element names as plain SVG DOM, which is what
 * the package renders on web. The package itself loads native code and cannot run under Node.
 */
import type { ComponentProps } from 'react';

const el =
  <T extends keyof React.JSX.IntrinsicElements>(tag: T) =>
  (props: ComponentProps<T>) => {
    const Tag = tag as 'g';
    // React Native props that the DOM does not know: testID becomes data-testid, the others are dropped
    const { testID, accessibilityLabel, accessibilityRole, ...rest } = props as Record<
      string,
      unknown
    >;
    const dom: Record<string, unknown> = { ...rest };
    if (testID !== undefined) dom['data-testid'] = testID;
    if (accessibilityLabel !== undefined) dom['aria-label'] = accessibilityLabel;
    if (accessibilityRole === 'image') dom.role = 'img';
    return <Tag {...(dom as object)} />;
  };

export default el('svg');
export const Svg = el('svg');
export const Circle = el('circle');
export const Ellipse = el('ellipse');
export const Path = el('path');
export const G = el('g');
export const Defs = el('defs');
export const ClipPath = el('clipPath');
export const Rect = el('rect');
export const Polygon = el('polygon');
