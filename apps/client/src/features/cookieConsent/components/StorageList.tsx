import { View } from 'react-native';
import { Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { STORAGE_INVENTORY, type StorageEntry } from '../model/storageInventory';

function StorageRow({ entry }: { entry: StorageEntry }) {
  const { t } = useI18n();
  const colors = useColors();
  const purpose = t(`cookies.storage.${entry.id}.purpose` as MessageKey);
  const lifetime = t(`cookies.storage.${entry.id}.lifetime` as MessageKey);
  return (
    <View testID={`cookie-storage-${entry.id}`} style={{ gap: space.xs }}>
      <Text variant="answer">{entry.names.join(' / ')}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t(`cookies.storage.kind.${entry.kind}` as MessageKey)}
        {', '}
        {t(`cookies.storage.by.${entry.setBy}` as MessageKey)}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {purpose}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {lifetime}
      </Text>
    </View>
  );
}

/** What the web app keeps in the browser: name, kind, who sets it, purpose and lifetime, from `STORAGE_INVENTORY`. */
export function StorageList() {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View testID="cookie-storage" style={{ gap: space.md }}>
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {t('cookies.storage.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('cookies.storage.intro')}
      </Text>
      {STORAGE_INVENTORY.map((entry) => (
        <StorageRow key={entry.id} entry={entry} />
      ))}
      <Text variant="caption" color={colors.textSecondary}>
        {t('cookies.storage.memory')}
      </Text>
    </View>
  );
}
