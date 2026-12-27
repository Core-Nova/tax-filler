import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Card, LinkButton, Tap, Text } from '../../../components/ui';
import { selectedProps } from '../../../components/selectedState';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { FirmClientChat } from '../../chat/components/FirmClientChat';
import { useFirm } from '../hooks/FirmProvider';
import { type ClientTab, clientTabHref, tabLinks, tabsFor } from '../model/clientTabs';
import { can } from '../model/more';

interface TabNavProps {
  clientId: string;
  /** The company chosen in the switch (empty: all); a tab link keeps it. */
  company: string;
  /** The number shown on the Work tab (open work), none when 0. */
  workCount: number;
}

/** The label of a tab, with the number of jobs on Work. */
function TabLabel({
  tab,
  count,
  current,
}: Readonly<{ tab: ClientTab; count: number; current: boolean }>) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Text variant="label" color={current ? colors.brand : colors.textSecondary}>
      {tab === 'work' && count > 0
        ? copyOf('firm.client.tab.withCount', {
            tab: copyOf('firm.client.tab.work'),
            n: String(count),
          })
        : copyOf(`firm.client.tab.${tab}`)}
    </Text>
  );
}

/** The client's tabs side by side on a wide screen, each a link to its own address; the current one is marked. */
export function ClientTabStrip({
  clientId,
  company,
  workCount,
  tab,
}: Readonly<TabNavProps & { tab: ClientTab }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  return (
    <View
      accessibilityRole="navigation"
      accessibilityLabel={copyOf('firm.client.tab.nav')}
      testID="client-tabs"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
    >
      {tabsFor(me).map((key) => {
        const current = key === tab;
        return (
          <Tap
            key={key}
            testID={`client-tab-${key}`}
            accessibilityRole="link"
            {...selectedProps(current, false, 'link')}
            aria-current={current ? 'page' : undefined}
            onPress={() => {
              router.push(toHref(clientTabHref(clientId, key, company)));
            }}
            style={{
              paddingHorizontal: space.md,
              justifyContent: 'center',
              borderRadius: radius.input,
              backgroundColor: current ? colors.brandTint : 'transparent',
            }}
          >
            <TabLabel tab={key} count={workCount} current={current} />
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * On a phone: the tabs as a list of pages, a row each with a one-line note, that opens the page. Each row is a list item
 * (axe `aria-required-children`) and its name is its visible title and note (WCAG 2.5.3).
 */
export function ClientPageList({ clientId, company, workCount }: Readonly<TabNavProps>) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const { me } = useFirm();
  return (
    <View style={{ gap: space.sm }} accessibilityRole="list" testID="client-page-list">
      {tabsFor(me).map((key) => (
        <View key={key} accessibilityRole="listitem">
          <Tap
            testID={`client-row-${key}`}
            accessibilityRole="link"
            onPress={() => {
              router.push(toHref(clientTabHref(clientId, key, company)));
            }}
          >
            <Card>
              <TabLabel tab={key} count={workCount} current={false} />
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf(`firm.client.tab.${key}.note`)}
              </Text>
            </Card>
          </Tap>
        </View>
      ))}
    </View>
  );
}

/** On a phone, a tab's page leads back to the client's own page (the list of pages and the summary). */
export function ClientTabBack({ onBack }: Readonly<{ onBack: () => void }>) {
  const copyOf = useCopy();
  return (
    <LinkButton
      testID="client-tab-back"
      align="flex-start"
      label={copyOf('firm.client.tab.back')}
      onPress={onBack}
    />
  );
}

/** Under a tab's cards: the conversation on Messages, and links to the firm-wide screens with more of the same. */
export function TabExtras({
  clientId,
  tab,
  company,
}: Readonly<{
  clientId: string;
  tab: ClientTab;
  company: string;
}>) {
  const { me } = useFirm();
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const links = tabLinks(me, clientId, tab, company);
  return (
    <View style={{ gap: space.md }} testID={`client-extras-${tab}`}>
      {tab === 'messages' && can(me, 'mail.read') ? <FirmClientChat clientId={clientId} /> : null}
      {tab === 'messages' && !can(me, 'mail.read') ? (
        <Text color={colors.textSecondary} testID="client-messages-none">
          {copyOf('firm.client.messages.none')}
        </Text>
      ) : null}
      {links.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {links.map((link) => (
            <LinkButton
              key={link.key}
              testID={`client-link-${link.key}`}
              align="flex-start"
              label={copyOf(link.label)}
              onPress={() => {
                router.push(toHref(link.href));
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
