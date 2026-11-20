import { type Colors, radius, size, tileShadow } from '../theme/tokens';

export interface TileState {
  selected?: boolean;
  pressed?: boolean;
  hovered?: boolean;
  disabled?: boolean;
}

/**
 * Look of an answer tile per state (design language, "answer tile"): 64 high, 2px Heather
 * border, radius 12, soft shadow; selected = Indigo border and Lilac wash; pressed = deeper
 * border; disabled = faded. Pure, so the states are unit-tested.
 */
export function tileAppearance(state: TileState, colors: Colors) {
  const { selected, pressed, hovered, disabled } = state;
  const borderColor = pressed
    ? colors.brandPressed
    : selected || hovered
      ? colors.brand
      : colors.outline;
  return {
    minHeight: size.tile,
    width: '100%' as const,
    borderRadius: radius.tile,
    borderWidth: 2,
    borderColor,
    backgroundColor: selected || pressed ? colors.brandTint : colors.surface,
    opacity: disabled ? 0.5 : 1,
    ...tileShadow,
  };
}

/** A quieter choice such as "Not sure": dashed outline, no fill and no shadow, a normal touch target. */
export function secondaryTileAppearance(state: TileState, colors: Colors) {
  const { selected, pressed, hovered, disabled } = state;
  const borderColor = pressed
    ? colors.brandPressed
    : selected || hovered
      ? colors.brand
      : colors.outline;
  return {
    minHeight: size.touchTarget,
    width: '100%' as const,
    borderRadius: radius.tile,
    borderWidth: 1.5,
    borderStyle: 'dashed' as const,
    borderColor,
    backgroundColor: selected || pressed ? colors.brandTint : 'transparent',
    opacity: disabled ? 0.5 : 1,
  };
}
