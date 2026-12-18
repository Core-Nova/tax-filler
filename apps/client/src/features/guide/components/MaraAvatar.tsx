import { View } from 'react-native';
import { useTheme } from '../../../providers';
import Svg, { ClipPath, Circle, Defs, Ellipse, G, Path } from 'react-native-svg';
import {
  AVATAR_COLORS,
  AVATAR_PATHS,
  AVATAR_VIEW_BOX,
  type AvatarSize,
  type AvatarVariant,
  variantFor,
} from '../model/mara';

/**
 * Mara's illustrated avatar. Decorative by default (the guide's words sit next to it);
 * pass `label` where the picture itself must be announced.
 */
export function MaraAvatar({
  size = 56,
  variant,
  label,
  testID,
}: {
  size?: AvatarSize;
  /** Defaults to the system colour scheme. */
  variant?: AvatarVariant;
  label?: string;
  testID?: string;
}) {
  const { scheme } = useTheme();
  const c = AVATAR_COLORS[variant ?? variantFor(scheme)];
  const p = AVATAR_PATHS;
  return (
    <View
      testID={testID}
      accessible={Boolean(label)}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      aria-hidden={label ? undefined : true}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox={AVATAR_VIEW_BOX}>
        <Defs>
          <ClipPath id={`mara-clip-${size}`}>
            <Circle cx={48} cy={48} r={48} />
          </ClipPath>
        </Defs>
        <Circle cx={48} cy={48} r={48} fill={c.disc} />
        <G clipPath={`url(#mara-clip-${size})`}>
          <Path d={p.hairBack} fill={c.hair} />
          <Path d={p.shirt} fill={c.shirt} />
          <Path d={p.neck} fill={c.skinShade} />
          <Path d={p.neckline} fill={c.skin} />
          <Ellipse cx={48} cy={46} rx={16} ry={19} fill={c.skin} />
          <Path d={p.fringe} fill={c.hair} />
          <Circle cx={37} cy={52} r={3} fill={c.cheek} opacity={0.5} />
          <Circle cx={59} cy={52} r={3} fill={c.cheek} opacity={0.5} />
          <Ellipse cx={41} cy={47} rx={1.8} ry={2.2} fill={c.eye} />
          <Ellipse cx={55} cy={47} rx={1.8} ry={2.2} fill={c.eye} />
          <Path d={p.smile} stroke={c.mouth} strokeWidth={1.8} strokeLinecap="round" fill="none" />
          <Circle cx={32} cy={54} r={1.8} fill={c.earring} />
        </G>
      </Svg>
    </View>
  );
}
