import { type Href, useRouter } from 'expo-router';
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
    <FirmFrame title={copyOf('firm.more.title')}>
      <MoreView
        me={me}
        settings={canSeeSettings(me) ? <FirmSettingsSection /> : null}
        onToggleLang={toggle}
        langLabel={t('lang.switch')}
        onSignOut={() => void signOut()}
        onOpenPipelines={
          can(me, 'job.read') ? () => router.push('/firm/pipelines' as Href) : undefined
        }
        onOpenTeam={() => router.push('/firm/team' as Href)}
        onOpenEngagements={
          can(me, 'client.read') ? () => router.push('/firm/engagements' as Href) : undefined
        }
        onOpenRegisters={
          can(me, 'client.read') ? () => router.push('/firm/registers' as Href) : undefined
        }
        onOpenAvailability={
          can(me, 'meeting.write') ? () => router.push('/firm/availability' as Href) : undefined
        }
        records={recordLinks(me).map((key) => ({
          key,
          onOpen: () => router.push(`/firm/${key}` as Href),
        }))}
        onOpenReports={
          can(me, 'report.read') ? () => router.push('/firm/reports' as Href) : undefined
        }
      />
      <WorkspaceSwitcher />
    </FirmFrame>
  );
}
