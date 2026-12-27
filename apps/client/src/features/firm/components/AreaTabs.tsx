import { Redirect, useIsFocused, useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Card, LinkButton, Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { breakpoints, radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useFlag } from '../../flags/useFlag';
import { AREA_TABS, type Area, TAB_FLAGS, areaHref, firstTab, tabHref } from '../model/tabAreas';
import { FirmFrame } from './FirmParts';
import { selectedProps } from '../../../components/selectedState';

/** Below the tablet width the tabs of an area become a list that opens each page (AF49). */
export function useIsPhone(): boolean {
  return useWindowDimensions().width < breakpoints.tablet;
}

/** The tabs of an area that are on: a tab of a flag that is off is left out. */
function useTabs(area: Area): readonly string[] {
  const matches = useFlag('billing.statement_matching');
  return AREA_TABS[area].filter((key) => TAB_FLAGS[key] === undefined || matches);
}

/** The tabs side by side, each a link to its own address; the current one is marked. */
function TabStrip({ area, tab }: { area: Area; tab: string }) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const tabs = useTabs(area);
  return (
    <View
      accessibilityRole="navigation"
      accessibilityLabel={copyOf(`firm.area.${area}.title`)}
      testID={`area-tabs-${area}`}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
    >
      {tabs.map((key) => {
        const current = key === tab;
        return (
          <Tap
            key={key}
            testID={`area-tab-${key}`}
            accessibilityRole="link"
            {...selectedProps(current, false, 'link')}
            aria-current={current ? 'page' : undefined}
            onPress={() => router.push(toHref(tabHref(area, key)))}
            style={{
              paddingHorizontal: space.md,
              justifyContent: 'center',
              borderRadius: radius.input,
              backgroundColor: current ? colors.brandTint : 'transparent',
            }}
          >
            <Text variant="label" color={current ? colors.brand : colors.textSecondary}>
              {copyOf(`firm.area.${area}.${key}`)}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * The phone's list of pages of an area: a row each, with a one-line note, that opens the page. The row has no label of its
 * own: its name is the visible title and note, so the name contains the visible text (WCAG 2.5.3).
 */
function PageList({ area }: { area: Area }) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const tabs = useTabs(area);
  return (
    <View style={{ gap: space.sm }} accessibilityRole="list" testID={`area-list-${area}`}>
      {tabs.map((key) => (
        <View key={key} role="listitem">
          <Tap
            testID={`area-row-${key}`}
            accessibilityRole="link"
            onPress={() => router.push(toHref(tabHref(area, key)))}
          >
            <Card>
              <Text variant="answer">{copyOf(`firm.area.${area}.${key}`)}</Text>
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf(`firm.area.${area}.${key}.note`)}
              </Text>
            </Card>
          </Tap>
        </View>
      ))}
    </View>
  );
}

/**
 * The page of one tab. A wide screen shows the area's title and all tabs; a phone shows the tab's own title with a
 * link back to the list (AF49).
 */
export function AreaPage({
  area,
  tab,
  children,
}: {
  area: Area;
  tab: string;
  children: ReactNode;
}) {
  const copyOf = useCopy();
  const router = useRouter();
  const phone = useIsPhone();
  // Each tab is a stack screen (its own history entry); the screens left behind stay mounted, only the focused one shows.
  if (!useIsFocused()) return null;
  if (phone) {
    return (
      <FirmFrame
        title={copyOf(`firm.area.${area}.${tab}`)}
        header={
          <LinkButton
            testID="area-back"
            align="flex-start"
            label={copyOf('firm.area.back', { area: copyOf(`firm.area.${area}.title`) })}
            onPress={() => router.push(toHref(areaHref(area)))}
          />
        }
      >
        {children}
      </FirmFrame>
    );
  }
  return (
    <FirmFrame
      title={copyOf(`firm.area.${area}.title`)}
      header={<TabStrip area={area} tab={tab} />}
    >
      {children}
    </FirmFrame>
  );
}

/** The address of the area itself: the list on a phone, the first tab on a wide screen. */
export function AreaIndex({ area }: { area: Area }) {
  const copyOf = useCopy();
  const phone = useIsPhone();
  if (!phone) return <Redirect href={toHref(tabHref(area, firstTab(area)))} />;
  return (
    <FirmFrame title={copyOf(`firm.area.${area}.title`)}>
      <PageList area={area} />
    </FirmFrame>
  );
}
