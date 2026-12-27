import type { FirmMe } from '@taxfiller/api-types';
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
import { CoveringCard } from './CoveringNav';
import { useCovering } from '../hooks/useCovering';
import { usePageFlags } from '../hooks/usePageFlags';
import type { PageOn } from '../model/pageFlags';
import { useCrmOn } from '../hooks/useCrmOn';
import { seesPayroll } from '../payroll/model/access';
import { seesBooks } from '../books/model/access';
import { seesAccounting } from '../vat/model/access';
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

/** The record screens of More: the VAT and payroll months, the books and the onboarding board first where they are on (as the sidebar). */
function moreRecords(me: FirmMe, crmOn: boolean, pages: PageOn): string[] {
  const vat = seesAccounting(me, pages) ? ['vat'] : [];
  const payroll = seesPayroll(me, pages) ? ['payroll'] : [];
  const books = seesBooks(me, pages) ? ['books'] : [];
  return [
    ...vat,
    ...payroll,
    ...books,
    ...(crmOn ? ['onboarding'] : []),
    ...recordLinks(me, pages),
  ];
}

/**
 * The More tab. "Covering" (AF05) leads to the work routed to the member while a colleague is away; onboarding needs
 * `client.read` (as in the sidebar) and the practice-service flag `firm.crm`.
 */
export function MoreScreen() {
  const { me } = useFirm();
  const { signOut } = useAuth();
  const { t, toggle } = useI18n();
  const copyOf = useCopy();
  const router = useRouter();
  const covering = useCovering();
  const pages = usePageFlags();
  const crmOn = useCrmOn(can(me, 'client.read'));
  return (
    <FirmFrame scroll title={copyOf('firm.more.title')}>
      <MoreView
        me={me}
        covering={
          <CoveringCard
            rows={covering}
            onOpen={(href) => {
              router.push(toHref(href));
            }}
          />
        }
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
        records={moreRecords(me, crmOn, pages).map((key) => ({
          key,
          onOpen: () => router.push(toHref(`/firm/${key}`)),
        }))}
        onOpenReports={can(me, 'report.read') ? () => router.push('/firm/reports') : undefined}
      />
      <WorkspaceSwitcher />
    </FirmFrame>
  );
}
