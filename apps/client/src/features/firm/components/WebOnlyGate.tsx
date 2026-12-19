import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useNarrow } from '../hooks/useNarrow';
import { webAddress } from '../model/webLink';
import { FirmFrame } from './FirmParts';

/** The note that takes the place of a board, bulk view or heavy table on a phone: why, and a link to send to a computer. */
function OpenOnComputer({
  screen,
  path,
  back,
}: {
  screen: string;
  path: string;
  back?: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { share } = usePlatform();
  const name = copyOf(`firm.phone.screen.${screen}`);
  const url = webAddress(path);
  return (
    <FirmFrame title={name}>
      <Card>
        <View style={{ gap: space.md }} testID="web-only-note">
          <Text variant="answer" accessibilityRole="header" aria-level={2}>
            {copyOf('firm.phone.web.title')}
          </Text>
          <Text>{copyOf('firm.phone.web.body', { screen: name })}</Text>
          <Text variant="caption" color={colors.textSecondary} testID="web-only-url">
            {copyOf('firm.phone.web.address', { url })}
          </Text>
          <LinkButton
            testID="web-only-share"
            align="flex-start"
            label={copyOf('firm.phone.web.share')}
            accessibilityLabel={copyOf('firm.phone.web.shareLabel', { screen: name })}
            onPress={() => void share.share({ url, title: name })}
          />
          {back ? (
            <LinkButton
              testID="web-only-back"
              align="flex-start"
              label={copyOf('firm.phone.web.back')}
              onPress={back}
            />
          ) : null}
        </View>
      </Card>
    </FirmFrame>
  );
}

/**
 * Wraps a firm screen that stays on the web (ADR 0001: boards, bulk document views, heavy tables): on a phone-sized
 * window it shows the "open on a computer" note instead of a cramped layout; wider, the screen itself.
 */
export function WebOnlyGate({
  screen,
  path,
  back,
  children,
}: {
  /** Key under `firm.phone.screen.<screen>`. */
  screen: string;
  /** The route on the web app, e.g. `/firm/pipelines`. */
  path: string;
  back?: () => void;
  children: ReactNode;
}) {
  const narrow = useNarrow();
  if (!narrow) return <>{children}</>;
  return <OpenOnComputer screen={screen} path={path} {...(back ? { back } : {})} />;
}
