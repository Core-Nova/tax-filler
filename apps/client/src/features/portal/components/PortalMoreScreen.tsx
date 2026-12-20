import { useRouter } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { SecondaryButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { FirmFrame } from '../../firm/components/FirmParts';
import { LegalLinks } from '../../legal/components/LegalLinks';
import { showsLegalLinksInMore } from '../../legal/model/footerVisibility';

/**
 * The More tab of the portal on a phone (MB13, MB14): Proposals and Account, which no longer have a button in the five-item
 * bar, and the legal links, which the phone layout does not show under every screen.
 */
export function PortalMoreScreen() {
  const copyOf = useCopy();
  const router = useRouter();
  const { width } = useWindowDimensions();
  return (
    <FirmFrame title={copyOf('portal.tab.more')}>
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
      {showsLegalLinksInMore(width) ? <LegalLinks /> : null}
    </FirmFrame>
  );
}
