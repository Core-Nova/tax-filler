import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { BrandBar } from '../../portal/components/PortalHeader';
import { onColourFor } from '../../portal/model/branding';
import type { PortalBranding } from '../../portal/model/types';
import { useCopy } from '../hooks/useCopy';
import { ChipButton } from './FirmParts';
import {
  type BrandingChange,
  type FirmBranding,
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  usePortalBranding,
} from '../hooks/usePortalBranding';

/** Problem codes with their own text; anything else reads as the generic one. */
const KNOWN_PROBLEMS = new Set(['low_contrast', 'too_large', 'type_mismatch', 'unsupported_type']);

/** How the portal header will look with the values typed so far (the text colour as practice-service picks it). */
export function previewOf(name: string, colour: string, branding: FirmBranding): PortalBranding {
  const preview: PortalBranding = {};
  if (name.trim()) preview.displayName = name.trim();
  const on = onColourFor(colour);
  if (on?.ok) {
    preview.accentColour = colour.toLowerCase();
    preview.onAccentColour = on.text as NonNullable<PortalBranding['onAccentColour']>;
  }
  const logo = branding.logo;
  if (logo) preview.logo = `data:${logo.contentType};base64,${logo.data}`;
  return preview;
}

function ContrastLine({ colour }: { colour: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const on = onColourFor(colour);
  if (!on) return null;
  if (!on.ok) {
    return (
      <Text testID="brand-contrast-low" color={colors.error} accessibilityRole="alert">
        {copyOf('firm.brand.contrastLow')}
      </Text>
    );
  }
  return (
    <Text testID="brand-contrast" variant="caption" color={colors.textSecondary}>
      {copyOf('firm.brand.contrast', { ratio: on.ratio.toFixed(1) })}
    </Text>
  );
}

/** The name, colour and logo of the firm's client portal (AF27), with a preview of the header. */
export function PortalBrandingView({
  branding,
  saving,
  saved,
  problem,
  onChange,
}: {
  branding: FirmBranding;
  saving: boolean;
  saved: boolean;
  problem: string | null;
  onChange: (change: BrandingChange) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const platform = usePlatform();
  const [name, setName] = useState(branding.displayName ?? '');
  const [colour, setColour] = useState(branding.accentColour ?? '');
  const [localProblem, setLocalProblem] = useState<string | null>(null);
  useEffect(() => {
    setName(branding.displayName ?? '');
    setColour(branding.accentColour ?? '');
  }, [branding.displayName, branding.accentColour]);

  const colourOk = colour === '' || Boolean(onColourFor(colour)?.ok);
  const save = useCallback(() => {
    setLocalProblem(null);
    onChange({
      kind: 'text',
      body: { displayName: name.trim() || null, accentColour: colour || null },
    });
  }, [onChange, name, colour]);

  const pickLogo = useCallback(async () => {
    setLocalProblem(null);
    const file = await platform.files.pickFile({ accept: LOGO_TYPES });
    if (!file) return;
    const type = LOGO_TYPES.find((t) => t === file.type);
    if (!type) return setLocalProblem('unsupported_type');
    if (file.size > LOGO_MAX_BYTES) return setLocalProblem('too_large');
    onChange({ kind: 'logo', contentType: type, bytes: await platform.files.readBytes(file) });
  }, [platform, onChange]);

  const shown = localProblem ?? problem;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="portal-branding-settings">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.brand.title')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.brand.note')}
        </Text>
        <Field
          testID="brand-name"
          label={copyOf('firm.brand.name')}
          value={name}
          maxLength={80}
          onChangeText={setName}
        />
        <Field
          testID="brand-colour"
          label={copyOf('firm.brand.colour')}
          value={colour}
          maxLength={7}
          autoCapitalize="none"
          onChangeText={setColour}
        />
        <ContrastLine colour={colour} />
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.brand.preview')}
        </Text>
        <BrandBar branding={previewOf(name, colour, branding)} />
        <PrimaryButton
          testID="brand-save"
          label={copyOf('firm.brand.save')}
          disabled={!colourOk}
          loading={saving}
          onPress={save}
        />
        <Text variant="label" color={colors.textSecondary}>
          {copyOf('firm.brand.logo')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.brand.logoNote')}
        </Text>
        <ChipButton
          testID="brand-logo-pick"
          label={copyOf('firm.brand.logoPick')}
          disabled={saving}
          onPress={() => void pickLogo()}
        />
        {branding.logo ? (
          <ChipButton
            testID="brand-logo-remove"
            label={copyOf('firm.brand.logoRemove')}
            disabled={saving}
            onPress={() => onChange({ kind: 'removeLogo' })}
          />
        ) : null}
        {shown ? (
          <Text testID="brand-problem" color={colors.error} accessibilityRole="alert">
            {copyOf(`firm.brand.problem.${KNOWN_PROBLEMS.has(shown) ? shown : 'generic'}`)}
          </Text>
        ) : null}
        {saved && !shown ? (
          <>
            <Text testID="brand-saved" variant="caption">
              {copyOf('firm.brand.saved')}
            </Text>
            <Announcement message={copyOf('firm.brand.saved')} />
          </>
        ) : null}
      </View>
    </Card>
  );
}

/** More tab: shown to members who manage the firm while `firm.portal_branding` is on for it. */
export function PortalBrandingCard() {
  const { branding, saving, saved, problem, change } = usePortalBranding();
  if (!branding) return null;
  return (
    <PortalBrandingView
      branding={branding}
      saving={saving}
      saved={saved}
      problem={problem}
      onChange={change}
    />
  );
}
