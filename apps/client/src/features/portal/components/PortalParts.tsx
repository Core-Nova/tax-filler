import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import type { Load } from '../../firm/hooks/useLoad';
import { ChipButton, LoadGate } from '../../firm/components/FirmParts';
import { usePortal } from '../hooks/PortalProvider';
import { groupLabel, clientIds } from '../model/entities';
import { isClientRequired, isComingSoon } from '../model/problems';

/** A neutral state for what the firm's services do not offer to the portal yet; not an error. */
export function ComingSoon({ name }: { name: string }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`soon-${name}`}>
        <Text variant="answer">{copyOf('portal.soon.title')}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.soon.text')}
        </Text>
      </View>
    </Card>
  );
}

/** Pick which client group the screens show (one chip per group); only shown when the contact has several. */
export function EntitySwitcher() {
  const { entities, client, switchable, chooseClient } = usePortal();
  const colors = useColors();
  const copyOf = useCopy();
  if (!switchable) return null;
  return (
    <View style={{ gap: space.xs }} testID="entity-switcher">
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('portal.switcher.label')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {clientIds(entities).map((id) => (
          <ChipButton
            key={id}
            testID={`switch-${id}`}
            label={groupLabel(entities, id)}
            selected={id === client}
            onPress={() => chooseClient(id)}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * `LoadGate` for portal reads: 501 `not_implemented` is "coming soon", 400 `client_required` asks to choose a
 * client group, every other failure offers "try again".
 */
export function PortalGate<T>({
  load,
  name,
  onRetry,
  children,
}: {
  load: Load<T>;
  name: string;
  onRetry: () => void;
  children: (data: T) => ReactNode;
}) {
  const copyOf = useCopy();
  if (load.status === 'error' && isComingSoon(load.code)) return <ComingSoon name={name} />;
  if (load.status === 'error' && isClientRequired(load.code)) {
    return <Text testID="client-required">{copyOf('portal.switcher.required')}</Text>;
  }
  return (
    <LoadGate load={load} onRetry={onRetry}>
      {children}
    </LoadGate>
  );
}
