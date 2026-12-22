import type { FirmScreen, RecordType } from '@taxfiller/api-types';
import type { ReactNode, Ref } from 'react';
import { FlatList, View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { OverviewSection } from '../model/overview';
import { type ClientTab, tabSections } from '../model/clientTabs';
import { rowOf } from '../model/rows';
import { PartialNote, RowCard } from './FirmParts';

interface SectionProps {
  section: OverviewSection;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
}

function SectionBody({ section, onRetry, onOpen }: SectionProps) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (section.partial) return <PartialNote name={section.key} onRetry={onRetry} />;
  if (section.items.length === 0) return <Text>{copyOf('firm.client.empty')}</Text>;
  return (
    <>
      {section.items.map((item) => {
        const { type } = section;
        const note = section.key === 'group' ? item.data.riskNote : undefined;
        return (
          <View key={item.id} style={{ gap: space.sm }}>
            <RowCard
              row={rowOf(item, lang)}
              {...(type ? { onOpen: () => onOpen(type, item.id) } : {})}
            />
            {typeof note === 'string' && note ? (
              <Text color={colors.warning} testID="client-risk">
                {copyOf('firm.client.risk', { note })}
              </Text>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

/** One tab of a client: its lists (the group, companies, people, work, invoices) as stacked sections, then its cards. */
export function ClientOverviewView({
  screen,
  tab,
  onRetry,
  onOpen,
  entityId,
  header,
  footer,
  listRef,
}: {
  screen: FirmScreen;
  tab: ClientTab;
  onRetry: () => void;
  onOpen: (type: RecordType, id: string) => void;
  /** Show only this company's people, facts, jobs, requests and invoices. */
  entityId?: string | undefined;
  header?: ReactNode;
  footer?: ReactNode;
  listRef?: Ref<FlatList>;
}) {
  const copyOf = useCopy();
  return (
    <FlatList
      ref={listRef}
      testID="client-sections"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      data={tabSections(screen, tab, entityId)}
      ListHeaderComponent={
        header ? <View style={{ paddingBottom: space.md }}>{header}</View> : undefined
      }
      ListFooterComponent={
        footer ? <View style={{ paddingTop: space.md }}>{footer}</View> : undefined
      }
      keyExtractor={(section) => section.key}
      renderItem={({ item }) => (
        <Card>
          <View style={{ gap: space.sm }} testID={`client-${item.key}`}>
            <Text variant="answer" accessibilityRole="header" aria-level={2}>
              {copyOf(`firm.client.section.${item.key}`)}
            </Text>
            <SectionBody section={item} onRetry={onRetry} onOpen={onOpen} />
          </View>
        </Card>
      )}
    />
  );
}
