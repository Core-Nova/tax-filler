import type { BffFirmApi } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { useFirm } from '../../hooks/FirmProvider';
import { clientTabHref } from '../../model/clientTabs';
import { titleOf } from '../../model/rows';
import type { Scope } from '../model/scope';

interface MonthOf {
  status: BffFirmApi.components['schemas']['Status'];
  data: { entityId: string; clientId: string; filedBefore: boolean };
}

/** Whose month it is, its state and what follows it (its last day); the same above every section of a month. */
export function MonthHead({
  scope,
  month,
  children,
}: Readonly<{ scope: Scope; month: MonthOf; children: ReactNode }>) {
  const { api } = useFirm();
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { entityId, clientId, filedBefore } = month.data;
  const entity = useLoad(() => api.get('entities', entityId), entityId);
  const back = clientTabHref(clientId, 'accounting', entityId);
  return (
    <View style={{ gap: space.sm }} testID={`${scope}-month-head`}>
      <LinkButton
        align="flex-start"
        testID={`${scope}-month-back`}
        label={copyOf('firm.vat.back')}
        onPress={() => {
          router.push(toHref(back));
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
        {entity.state.status === 'ready' ? (
          <Text variant="answer" testID={`${scope}-month-entity`}>
            {titleOf(entity.state.data)}
          </Text>
        ) : null}
        <StatusChip status={month.status} />
        {children}
      </View>
      {filedBefore && month.status.key !== 'filed' ? (
        <Text variant="caption" color={colors.warning} testID={`${scope}-filed-before`}>
          {copyOf(`firm.${scope}.filedBefore`)}
        </Text>
      ) : null}
    </View>
  );
}
