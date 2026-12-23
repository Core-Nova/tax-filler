import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useAuth, useI18n } from '../../../providers';
import { WorkspaceSwitcher } from '../../workspace/components/WorkspaceSwitcher';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../../../api/query/useLoad';
import { can, canSeeSettings, recordLinks } from '../model/more';
import { BillingSettingsCard } from './BillingSettingsCard';
import { FirmMailCard } from './FirmMailCard';
import { FirmFrame } from './FirmParts';
import { MoreView, SettingsCard } from './MoreView';
import { PortalBrandingCard } from './PortalBrandingCard';

function FirmSettingsSection() {
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.firm(), lang);
  return (
    <>
      <SettingsCard settings={state} onRetry={reload} />
      <BillingSettingsCard />
      <FirmMailCard />
      {can(me, 'firm.manage') ? <PortalBrandingCard /> : null}
    </>
  );
}

/** The More tab. Work, documents, time, approvals, billing and team are later items of the phone plan. */
export function MoreScreen() {
  const { me } = useFirm();
  const { signOut } = useAuth();
  const { t, toggle } = useI18n();
  const copyOf = useCopy();
  const router = useRouter();
  return (
    <FirmFrame scroll title={copyOf('firm.more.title')}>
      <MoreView
        me={me}
        settings={canSeeSettings(me) ? <FirmSettingsSection /> : null}
        onToggleLang={toggle}
        langLabel={t('lang.switch')}
        onSignOut={() => void signOut()}
        onOpenPipelines={can(me, 'job.read') ? () => router.push('/firm/pipelines') : undefined}
        onOpenTeam={() => router.push('/firm/team')}
        onOpenEngagements={
          can(me, 'client.read') ? () => router.push('/firm/engagements') : undefined
        }
        onOpenRegisters={can(me, 'client.read') ? () => router.push('/firm/registers') : undefined}
        onOpenAvailability={
          can(me, 'meeting.write') ? () => router.push('/firm/availability') : undefined
        }
        records={recordLinks(me).map((key) => ({
          key,
          onOpen: () => router.push(toHref(`/firm/${key}`)),
        }))}
        onOpenReports={can(me, 'report.read') ? () => router.push('/firm/reports') : undefined}
      />
      <WorkspaceSwitcher />
    </FirmFrame>
  );
}
