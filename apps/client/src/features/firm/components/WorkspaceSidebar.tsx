import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { type NavBadges, useNavBadges } from '../hooks/useNavBadges';
import { type NavItem, hrefOf, isCurrent, navGroups } from '../model/workspaceNav';
import { selectedProps } from '../../../components/selectedState';
import { useCovering } from '../hooks/useCovering';
import { usePageFlags } from '../hooks/usePageFlags';
import { CoveringNav } from './CoveringNav';

const SIDEBAR_WIDTH = 232;

function Badge({ item, badges }: { item: NavItem; badges: NavBadges }) {
  const colors = useColors();
  const copyOf = useCopy();
  const count = item.badge ? badges[item.badge] : undefined;
  if (!item.badge || !count) return null;
  return (
    <View
      testID={`nav-badge-${item.key}`}
      accessibilityLabel={copyOf(`firm.nav.badge.${item.badge}`, { count: String(count) })}
      style={{
        minWidth: 24,
        paddingHorizontal: space.sm,
        borderRadius: radius.pill,
        backgroundColor: colors.brandTint,
        alignItems: 'center',
      }}
    >
      <Text variant="caption" color={colors.brand} aria-hidden>
        {String(count)}
      </Text>
    </View>
  );
}

function SidebarItem({
  item,
  current,
  badges,
  onNavigate,
}: {
  item: NavItem;
  current: boolean;
  badges: NavBadges;
  onNavigate: (href: string) => void;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  const count = item.badge ? badges[item.badge] : undefined;
  const name = copyOf(item.label);
  const spoken = count
    ? `${name}, ${copyOf(`firm.nav.badge.${item.badge}`, { count: String(count) })}`
    : name;
  return (
    <Tap
      testID={`nav-${item.key || 'today'}`}
      accessibilityRole="link"
      accessibilityLabel={spoken}
      {...selectedProps(current, false, 'link')}
      aria-current={current ? 'page' : undefined}
      onPress={() => onNavigate(hrefOf(item.key))}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: space.md,
        borderRadius: radius.input,
        backgroundColor: current ? colors.brandTint : 'transparent',
      }}
    >
      <Text variant="label" color={current ? colors.brand : colors.textSecondary}>
        {name}
      </Text>
      <Badge item={item} badges={badges} />
    </Tap>
  );
}

/**
 * The grouped sidebar of the firm workspace on a wide web page: Work, Clients, Money and Firm, then "Covering" while
 * the member covers an absent colleague (AF05).
 */
export function WorkspaceSidebar({
  pathname,
  onNavigate,
  coveringFor = null,
}: {
  pathname: string;
  onNavigate: (href: string) => void;
  /** The colleague (account id) whose routed work the main area shows (`/firm/covering?for=`), if any. */
  coveringFor?: string | null;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  const { me } = useFirm();
  const badges = useNavBadges();
  const covering = useCovering();
  const pages = usePageFlags();
  return (
    <View
      testID="workspace-sidebar"
      accessibilityRole="navigation"
      accessibilityLabel={copyOf('firm.nav.label')}
      style={{
        width: SIDEBAR_WIDTH,
        padding: space.md,
        gap: space.lg,
        backgroundColor: colors.surface,
        borderRightWidth: 1,
        borderColor: colors.border,
      }}
    >
      {navGroups(me, pages).map((group) => (
        <View
          key={group.key}
          accessibilityRole="list"
          accessibilityLabel={copyOf(`firm.nav.group.${group.key}`)}
          style={{ gap: space.xs }}
        >
          <Text variant="caption" color={colors.textSecondary} aria-hidden>
            {copyOf(`firm.nav.group.${group.key}`)}
          </Text>
          {group.items.map((item) => (
            <View key={item.key} accessibilityRole="listitem">
              <SidebarItem
                item={item}
                current={isCurrent(pathname, item.key)}
                badges={badges}
                onNavigate={onNavigate}
              />
            </View>
          ))}
        </View>
      ))}
      <CoveringNav
        rows={covering}
        current={isCurrent(pathname, 'covering') ? coveringFor : null}
        onNavigate={onNavigate}
      />
    </View>
  );
}
