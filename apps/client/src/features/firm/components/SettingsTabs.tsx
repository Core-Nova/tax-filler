import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useLoad } from '../../../api/query/useLoad';
import { canSeeSettings } from '../model/more';
import type { SettingsTab } from '../model/tabAreas';
import { AreaPage } from './AreaTabs';
import { AutomationSettings } from './AutomationSettings';
import { CapacitySettings } from './CapacitySettings';
import { ErasureEntry } from './ErasureEntry';
import { FirmDefaults } from './FirmDefaults';
import { FirmExportCard } from './FirmExportCard';
import { FirmMailCard } from './FirmMailCard';
import { FirmTermsCard } from './FirmTermsCard';
import { LegalDetailsCard } from './LegalDetailsCard';
import { FirstReplyCard } from './FirstReplySetting';
import { SettingsCard } from './MoreView';
import { StatementMatchingSetting } from './StatementMatchingSetting';
import { PortalBrandingCard } from './PortalBrandingCard';
import { RolesTab } from './RolesTab';
import { PublicPageCard } from '../../publicPageSettings';
import { TimeSettingsCard } from './TimeSettingsCard';

/** A card with a sentence and links to the existing screens that hold the thing (a tab with no settings of its own). */
function PointerCard({
  note,
  links,
  testID,
}: {
  note: string;
  links: { key: string; label: string; href: string }[];
  testID: string;
}) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={testID}>
        <Text color={colors.textSecondary}>{note}</Text>
        {links.map((link) => (
          <LinkButton
            key={link.key}
            testID={`${testID}-${link.key}`}
            align="flex-start"
            label={link.label}
            onPress={() => router.push(toHref(link.href))}
          />
        ))}
      </View>
    </Card>
  );
}

function Profile() {
  const { api } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firm(), lang);
  return (
    <>
      <SettingsCard settings={state} onRetry={reload} />
      <StatementMatchingSetting />
      <FirmTermsCard />
      <LegalDetailsCard />
      <ErasureEntry />
    </>
  );
}

function Team() {
  const copyOf = useCopy();
  const directory = useDirectory();
  return (
    <>
      <CapacitySettings people={directory.people} />
      <PointerCard
        testID="settings-team"
        note={copyOf('firm.area.settings.team.note')}
        links={[{ key: 'open', label: copyOf('firm.area.settings.teamOpen'), href: '/firm/team' }]}
      />
    </>
  );
}

function Timesheets() {
  const copyOf = useCopy();
  const directory = useDirectory();
  return (
    <>
      <TimeSettingsCard people={directory.people} />
      <PointerCard
        testID="settings-timesheets"
        note={copyOf('firm.area.settings.timesheets.note')}
        links={[{ key: 'open', label: copyOf('firm.time.title'), href: '/firm/time' }]}
      />
    </>
  );
}

function Notifications() {
  const copyOf = useCopy();
  return (
    <>
      <FirmDefaults />
      <PointerCard
        testID="settings-notifications"
        note={copyOf('firm.area.settings.notifications.note')}
        links={[
          {
            key: 'open',
            label: copyOf('firm.area.settings.notificationsOpen'),
            href: '/firm/notifications',
          },
        ]}
      />
    </>
  );
}

/** The rule editor, then the screens that hold the other automatic work (recurring jobs, templates). */
function Automations() {
  const copyOf = useCopy();
  const catalogueOn = useFlag('firm.service_catalogue');
  return (
    <>
      <AutomationSettings />
      <PointerCard
        testID="settings-automations-more"
        note={copyOf('firm.area.settings.automationsNote')}
        links={[
          {
            key: 'recurring',
            label: copyOf('firm.area.settings.automationsRecurring'),
            href: '/firm/recurring',
          },
          {
            key: 'templates',
            label: copyOf('firm.area.settings.automationsTemplates'),
            href: '/firm/templates',
          },
          ...(catalogueOn
            ? [
                {
                  key: 'service-catalogue',
                  label: copyOf('firm.cat.settings'),
                  href: '/firm/service-catalogue',
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

function Portal() {
  const copyOf = useCopy();
  return (
    <>
      <PortalBrandingCard />
      <PublicPageCard />
      <PointerCard
        testID="settings-security"
        note={copyOf('firm.area.settings.securityNote')}
        links={[
          { key: 'log', label: copyOf('firm.area.settings.securityLog'), href: '/firm/access-log' },
        ]}
      />
      <FirmExportCard />
    </>
  );
}

const BODIES: Record<SettingsTab, () => ReactNode> = {
  profile: () => <Profile />,
  team: () => <Team />,
  roles: () => <RolesTab />,
  timesheets: () => <Timesheets />,
  inboxes: () => (
    <>
      <FirmMailCard />
      <FirstReplyCard />
    </>
  ),
  notifications: () => <Notifications />,
  automations: () => <Automations />,
  portal: () => <Portal />,
};

/** Tabs every member may open (read only for those who do not manage the firm): the roles matrix. */
const OPEN_TO_EVERY_MEMBER: ReadonlySet<SettingsTab> = new Set<SettingsTab>(['roles']);

/**
 * One tab of the firm settings, at `/firm/settings/<tab>` (AF49). Settings are for those who manage the firm; anyone
 * else is told so. Every tab shows the cards the client already has; where there is no setting yet (portal security)
 * the tab says so and links the screen that exists. Automations holds the rule editor (automation.manage).
 */
export function SettingsTabScreen({ tab }: { tab: SettingsTab }) {
  const { me } = useFirm();
  const copyOf = useCopy();
  return (
    <AreaPage area="settings" tab={tab}>
      {canSeeSettings(me) || OPEN_TO_EVERY_MEMBER.has(tab) ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
        >
          {BODIES[tab]()}
        </ScrollView>
      ) : (
        <Text testID="settings-no-manage">{copyOf('firm.area.settings.noManage')}</Text>
      )}
    </AreaPage>
  );
}
