/**
 * Test stand-in for react-native-svg: the same element names as plain SVG DOM, which is what
 * the package renders on web. The package itself loads native code and cannot run under Node.
 */
import type { ComponentProps } from 'react';

const el =
  <T extends keyof React.JSX.IntrinsicElements>(tag: T) =>
  (props: ComponentProps<T>) => {
    const Tag = tag as 'g';
    return <Tag {...(props as object)} />;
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
