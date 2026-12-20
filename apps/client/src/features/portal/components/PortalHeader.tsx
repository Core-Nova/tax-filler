import { Image, ScrollView, View } from 'react-native';
import {
  RememberedNote,
  keepsChoiceInBrowser,
  rememberedNoteId,
} from '../../../components/RememberedNote';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { usePortal } from '../hooks/PortalProvider';
import { headerColours, hasBranding, logoUri } from '../model/branding';
import type { PortalBranding } from '../model/types';

const LOGO_HEIGHT = 32;
const LOGO_MAX_WIDTH = 160;

/**
 * AF27: the firm's name and logo on its accent colour. The text colour is the one practice-service chose for WCAG AA
 * on that accent; without a valid pair the bar keeps the app's own colours. Nothing when the firm set nothing.
 */
export function BrandBar({ branding }: { branding: PortalBranding | null }) {
  const colors = useColors();
  if (!hasBranding(branding)) return null;
  const pair = headerColours(branding);
  const logo = logoUri(branding);
  const name = branding?.displayName;
  return (
    <View
      testID="portal-brand"
      role="banner"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
        backgroundColor: pair?.background ?? colors.surface,
      }}
    >
      {logo ? (
        <Image
          testID="portal-brand-logo"
          source={{ uri: logo }}
          accessibilityLabel={name ?? ''}
          resizeMode="contain"
          style={{ height: LOGO_HEIGHT, width: LOGO_MAX_WIDTH }}
        />
      ) : null}
      {name ? (
        <Text testID="portal-brand-name" variant="answer" color={pair?.text ?? colors.text}>
          {name}
        </Text>
      ) : null}
    </View>
  );
}

/** AF27: which entity the portal shows; one chip per entity, only with the switcher on and several entities. */
export function EntityPicker() {
  const { entities, entity, entitySwitchable, chooseEntity } = usePortal();
  const colors = useColors();
  const copyOf = useCopy();
  if (!entitySwitchable) return null;
  return (
    <View
      style={{ gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.sm }}
      testID="portal-entity-picker"
    >
      <Text variant="caption" color={colors.textSecondary} nativeID="portal-entity-label">
        {copyOf('portal.entity.label')}
      </Text>
      <ScrollView
        horizontal
        accessibilityRole="radiogroup"
        aria-labelledby="portal-entity-label"
        aria-describedby={keepsChoiceInBrowser() ? rememberedNoteId('portal-entity') : undefined}
        contentContainerStyle={{ gap: space.sm }}
      >
        {entities.map((e) => (
          <ChipButton
            key={e.id}
            testID={`portal-entity-${e.id}`}
            label={e.name}
            selected={e.id === entity?.id}
            onPress={() => chooseEntity(e.id)}
          />
        ))}
      </ScrollView>
      <RememberedNote control="portal-entity" />
    </View>
  );
}

/** The top of every portal screen: the firm's branding and the entity switcher. */
export function PortalHeader({ branding }: { branding: PortalBranding | null }) {
  return (
    <View>
      <BrandBar branding={branding} />
      <EntityPicker />
    </View>
  );
}
