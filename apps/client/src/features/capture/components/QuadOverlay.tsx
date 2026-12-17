import { StyleSheet } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { fixed } from '../../../theme/tokens';
import type { Quad } from '../model/types';

/** The found page, outlined over the live preview. Decorative: the spoken hint carries the state. */
export function QuadOverlay({ quad, label }: { quad: Quad | null; label: string }) {
  if (!quad) return null;
  const points = quad.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <Svg
      testID="scan-outline"
      accessibilityLabel={label}
      accessibilityRole="image"
      style={StyleSheet.absoluteFill}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      pointerEvents="none"
    >
      <Polygon
        points={points}
        fill={fixed.scanOutlineFill}
        stroke={fixed.scanOutline}
        strokeWidth={0.008}
      />
    </Svg>
  );
}
