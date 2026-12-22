import { useRouter } from 'expo-router';
import { SecondaryButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useFlag } from '../../flags/useFlag';
import { NOTICES_PATH } from '../model/notices';

/** The portal's row to the Notifications page (AF61); hidden while `portal.notices_page` is off. */
export function NoticesEntry() {
  const on = useFlag('portal.notices_page');
  const router = useRouter();
  const copyOf = useCopy();
  if (!on) return null;
  return (
    <SecondaryButton
      testID="portal-more-notices"
      label={copyOf('portal.notices.title')}
      onPress={() => {
        router.push(toHref(NOTICES_PATH));
      }}
    />
  );
}
