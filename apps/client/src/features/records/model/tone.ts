import type { RecordStatus } from '@taxfiller/api-types';
import type { Colors } from '../../../theme/tokens';

/** Chip colours for a status tone: text and tinted background, both from the theme. */
export function toneColor(tone: RecordStatus['tone'], colors: Colors): { fg: string; bg: string } {
  switch (tone) {
    case 'info':
      return { fg: colors.brand, bg: colors.brandTint };
    case 'success':
      return { fg: colors.success, bg: colors.surface };
    case 'warning':
      return { fg: colors.warning, bg: colors.goodNewsTint };
    case 'danger':
      return { fg: colors.error, bg: colors.surface };
    default:
      return { fg: colors.textSecondary, bg: colors.surface };
  }
}
