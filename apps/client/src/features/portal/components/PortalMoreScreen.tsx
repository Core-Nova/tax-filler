import { useRouter } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { SecondaryButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { FirmFrame } from '../../firm/components/FirmParts';
import { NoticesEntry } from '../../portalNotices';
import { MoreLegalLinks } from '../../legal/components/MoreLegalLinks';
import { PushSwitch } from '../../notifications/components/PushSection';
import '../../../i18n/settingsCatalog';

/**
 * The More tab of the portal on a phone (MB13, MB14): Proposals and Account, which no longer have a button in the five-item
 * bar, and the legal links, which the phone layout does not show under every screen. AF15: the switch for push on this
 * phone (new messages and requests from the firm; the push carries no content, only a link), drawn only on a phone while
 * `notifications.push` is on.
 */
export function PortalMoreScreen() {
  const copyOf = useCopy();
  const router = useRouter();
  const { width } = useWindowDimensions();
  return (
    <FirmFrame scroll title={copyOf('portal.tab.more')}>
      <SecondaryButton
        testID="portal-more-proposals"
        label={copyOf('portal.tab.proposals')}
        onPress={() => {
          router.push('/portal/proposals');
        }}
      />
      <SecondaryButton
        testID="portal-more-account"
        label={copyOf('portal.tab.account')}
        onPress={() => {
          router.push('/portal/account');
        }}
      />
      <NoticesEntry />
      <PushSwitch />
      <MoreLegalLinks width={width} />
    </FirmFrame>
  );
}
