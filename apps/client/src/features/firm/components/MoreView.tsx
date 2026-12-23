import type { FirmMe, FirmSettings } from '@taxfiller/api-types';
import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { Load } from '../../../api/query/useLoad';
import { MoreLegalLinks } from '../../legal/components/MoreLegalLinks';
import { PartialNote } from './FirmParts';

function SettingRow({ label, value }: { label: string; value: string | undefined }) {
  const colors = useColors();
  if (!value) return null;
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" color={colors.textSecondary}>
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

/** The firm settings as a read-only summary (changing them is for a computer). */
export function SettingsCard({
  settings,
  onRetry,
}: {
  settings: Load<FirmSettings>;
  onRetry: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="firm-settings">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.more.settings')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.more.settingsNote')}
        </Text>
        {settings.status === 'error' ? <PartialNote name="settings" onRetry={onRetry} /> : null}
        {settings.status === 'ready' ? (
          <>
            <SettingRow label={copyOf('firm.more.settings.name')} value={settings.data.name} />
            <SettingRow
              label={copyOf('firm.more.settings.language')}
              value={
                settings.data.defaultLanguage
                  ? copyOf(`firm.more.language.${settings.data.defaultLanguage}`)
                  : undefined
              }
            />
            <SettingRow
              label={copyOf('firm.more.settings.timezone')}
              value={settings.data.timezone}
            />
            <SettingRow
              label={copyOf('firm.more.settings.mailDomain')}
              value={settings.data.mailDomain}
            />
          </>
        ) : null}
      </View>
    </Card>
  );
}

/** The More tab: who is signed in, the firm settings summary for those who manage the firm, language and sign out. */
export function MoreView({
  me,
  settings,
  onToggleLang,
  langLabel,
  onSignOut,
  onOpenPipelines,
  onOpenReports,
  onOpenTeam,
  onOpenEngagements,
  onOpenRegisters,
  onOpenAvailability,
  covering,
  records,
}: {
  me: FirmMe;
  /** The "Covering" card (AF05): renders nothing when the member covers nobody. */
  covering?: ReactNode;
  /** The firm settings card, for members who manage the firm; null for the rest. */
  settings: ReactNode;
  onToggleLang: () => void;
  langLabel: string;
  onSignOut: () => void;
  /** Opens the pipeline board; absent when the member may not read jobs. */
  onOpenPipelines?: (() => void) | undefined;
  /** Opens the reports; absent without `report.read`. */
  onOpenReports?: (() => void) | undefined;
  /** Opens team and cover (every member may read it). */
  onOpenTeam?: (() => void) | undefined;
  /** Opens services, engagements and proposals; absent without `client.read`. */
  onOpenEngagements?: (() => void) | undefined;
  /** Opens the power-of-attorney and KEP registers; absent without `client.read`. */
  onOpenRegisters?: (() => void) | undefined;
  /** Opens the hours and rules of the client booking link (AF17); absent without `meeting.write`. */
  onOpenAvailability?: (() => void) | undefined;
  /** The record screens of the records pack (documents, AML, billing, time, ...): a button each, labelled `firm.more.<key>`. */
  records?: { key: string; onOpen: () => void }[] | undefined;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { width } = useWindowDimensions();
  return (
    <View style={{ gap: space.md }}>
      <Card>
        <View style={{ gap: space.xs }} testID="more-member">
          <Text variant="answer">
            {copyOf('firm.more.signedInAs', { name: me.displayName ?? copyOf('firm.more.member') })}
          </Text>
          {me.firm ? (
            <Text color={colors.textSecondary}>
              {copyOf('firm.more.firm', { name: me.firm.name })}
            </Text>
          ) : null}
        </View>
      </Card>
      {covering}
      {onOpenPipelines ? (
        <SecondaryButton
          testID="more-pipelines"
          label={copyOf('firm.more.pipelines')}
          onPress={onOpenPipelines}
        />
      ) : null}
      {onOpenReports ? (
        <SecondaryButton
          testID="more-reports"
          label={copyOf('firm.more.reports')}
          onPress={onOpenReports}
        />
      ) : null}
      {onOpenTeam ? (
        <SecondaryButton testID="more-team" label={copyOf('firm.more.team')} onPress={onOpenTeam} />
      ) : null}
      {onOpenEngagements ? (
        <SecondaryButton
          testID="more-engagements"
          label={copyOf('firm.more.engagements')}
          onPress={onOpenEngagements}
        />
      ) : null}
      {onOpenRegisters ? (
        <SecondaryButton
          testID="more-registers"
          label={copyOf('firm.more.registers')}
          onPress={onOpenRegisters}
        />
      ) : null}
      {onOpenAvailability ? (
        <SecondaryButton
          testID="more-availability"
          label={copyOf('firm.more.availability')}
          onPress={onOpenAvailability}
        />
      ) : null}
      {(records ?? []).map((r) => (
        <SecondaryButton
          key={r.key}
          testID={`more-${r.key}`}
          label={copyOf(`firm.more.${r.key}`)}
          onPress={r.onOpen}
        />
      ))}
      {settings}
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.more.laterNote')}
      </Text>
      <LinkButton testID="more-lang" label={langLabel} onPress={onToggleLang} />
      <SignOutAction
        testID="more-sign-out"
        label={copyOf('firm.more.signOut')}
        onSignOut={onSignOut}
      />
      <MoreLegalLinks width={width} />
    </View>
  );
}
