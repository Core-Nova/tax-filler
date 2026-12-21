import { useCallback } from 'react';
import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useOpenNotice } from '../hooks/useOpenNotice';
import type { Updates } from '../hooks/useUpdates';
import { momentText } from '../model/settings';
import {
  type NotificationInboxItem,
  UPDATE_TABS,
  type UpdateTab,
  isUnread,
  noticeTarget,
  updatesOf,
} from '../model/updates';
import { LoadGate } from './FirmParts';
import { ChipButton } from './FirmParts';
import { SheetTabBar, SideSheet, type TabSpec } from './SideSheet';

function useTabs(updates: Updates): TabSpec[] {
  const copyOf = useCopy();
  return UPDATE_TABS.map((key) => {
    const fresh = updatesOf(updates.items, key).filter(isUnread).length;
    return {
      key,
      label: copyOf(`firm.updates.tab.${key}`),
      ...(fresh > 0
        ? {
            badge: {
              text: String(fresh),
              spoken: copyOf('firm.updates.newCount', { n: String(fresh) }),
            },
          }
        : {}),
    };
  });
}

/** The title of a notice; a button that opens its record when the notice names one, plain text when it does not. */
function UpdateTitle({
  n,
  onOpen,
}: Readonly<{
  n: NotificationInboxItem;
  onOpen: (n: NotificationInboxItem) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const title = (
    <Text variant="answer">
      {isUnread(n) ? (
        <Text variant="caption" color={colors.brand}>{`${copyOf('firm.updates.new')} `}</Text>
      ) : null}
      {n.title}
    </Text>
  );
  if (!noticeTarget(n)) return title;
  return (
    <Tap
      testID={`update-open-${n.id}`}
      accessibilityRole="link"
      accessibilityLabel={copyOf('firm.updates.openRecord', { title: n.title })}
      onPress={() => {
        onOpen(n);
      }}
    >
      {title}
    </Tap>
  );
}

function UpdateRows({ updates, tab }: { updates: Updates; tab: UpdateTab }) {
  const copyOf = useCopy();
  const colors = useColors();
  const open = useOpenNotice();
  const rows = updatesOf(updates.items, tab);
  const onOpen = useCallback(
    (n: NotificationInboxItem) => {
      if (open(n) && isUnread(n)) void updates.markRead(n.id).catch(() => undefined);
    },
    [open, updates],
  );
  if (rows.length === 0) {
    return <Text testID="updates-empty">{copyOf('firm.updates.empty')}</Text>;
  }
  return (
    <View accessibilityRole="list" style={{ gap: space.md }}>
      {rows.map((n) => (
        <View
          key={n.id}
          accessibilityRole="listitem"
          testID={`update-${n.id}`}
          style={{ gap: space.xs }}
        >
          <UpdateTitle n={n} onOpen={onOpen} />
          <Text>{n.body}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {momentText(n.createdAt)}
          </Text>
          {isUnread(n) ? (
            <ChipButton
              testID={`update-read-${n.id}`}
              label={copyOf('firm.notif.markRead')}
              onPress={() => void updates.markRead(n.id).catch(() => undefined)}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/**
 * Updates in the right side sheet of the wide frame (AF45): the member's in-app notices in All, Team and Clients tabs,
 * each tab with its count of unread ones. The data is the notification inbox the Notifications screen reads (no new
 * route); `updates` is read once by the frame so the opener's count and the sheet agree.
 */
export function UpdatesSheet({
  updates,
  tab,
  onTab,
  onClose,
}: {
  updates: Updates;
  tab: UpdateTab;
  onTab: (tab: UpdateTab) => void;
  onClose: () => void;
}) {
  const copyOf = useCopy();
  const tabs = useTabs(updates);
  return (
    <SideSheet
      testID="updates-sheet"
      title={copyOf('firm.updates.title')}
      onClose={onClose}
      focusKey="updates"
      tabs={
        <SheetTabBar
          tabs={tabs}
          selected={tab}
          label={copyOf('firm.updates.tabs')}
          onSelect={(key) => onTab(key as UpdateTab)}
        />
      }
    >
      <LoadGate load={updates.state} onRetry={updates.reload}>
        {() => <UpdateRows updates={updates} tab={tab} />}
      </LoadGate>
    </SideSheet>
  );
}
