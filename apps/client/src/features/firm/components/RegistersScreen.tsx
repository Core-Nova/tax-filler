import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { nameIn } from '../model/rows';
import { EXPIRY_CHOICES, type RegisterRow, byExpiry, registerRow } from '../model/registers';
import { CallNoticeLine, Caption, MoveButtons, Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

const keep = (p: { status: number }): CallNotice => ({
  key:
    p.status === 409 || p.status === 428
      ? 'firm.eng.conflict'
      : p.status === 403
        ? 'firm.guard.forbidden'
        : 'firm.guard.failed',
  reload: p.status === 409,
});

function ExpiryLine({ row, holder }: { row: RegisterRow; holder: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const tone =
    row.state === 'expired'
      ? colors.error
      : row.state === 'soon'
        ? colors.warning
        : colors.textSecondary;
  return (
    <Text variant="caption" color={tone} testID={`expiry-${row.id}`}>
      {row.expiresOn
        ? copyOf(`firm.reg.expiry.${row.state}`, {
            date: formatDate(row.expiresOn, lang),
            days: String(Math.abs(row.days ?? 0)),
          })
        : copyOf('firm.reg.expiry.none')}
      {holder ? ` · ${holder}` : ''}
    </Text>
  );
}

function Register({ kind }: { kind: 'poa' | 'kep' }) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const entities = useRecords('entities', { limit: 100 });
  const [within, setWithin] = useState<number | undefined>(undefined);
  const type = kind === 'poa' ? 'poas' : 'keps';
  const list = useRecords(
    type,
    { limit: 100, ...(within !== undefined ? { expiringWithin: within } : {}) },
    String(within),
  );
  const calls = useCalls(list.reload, keep);
  const writes = useRecordWrites(type, calls);
  const today = sofiaDay(new Date());
  const rows = byExpiry(itemsOfLoad(list.state).map((r) => registerRow(r, kind, today)));
  return (
    <Section
      id={`register-${kind}`}
      title={copyOf(`firm.reg.${kind}`)}
      note={copyOf(`firm.reg.${kind}Note`)}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      <Caption text={copyOf('firm.reg.within')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {EXPIRY_CHOICES.map((d) => (
          <ChipButton
            key={String(d)}
            testID={`${kind}-within-${d ?? 'all'}`}
            label={
              d === undefined
                ? copyOf('firm.pipeline.filter.all')
                : d === 0
                  ? copyOf('firm.reg.expired')
                  : copyOf('firm.reg.days', { n: String(d) })
            }
            selected={within === d}
            onPress={() => setWithin(d)}
          />
        ))}
      </View>
      {rows.length === 0 ? (
        <Text color={colors.textSecondary} testID={`${kind}-empty`}>
          {copyOf('firm.reg.empty')}
        </Text>
      ) : null}
      {rows.map((row) => (
        <View key={row.id} testID={`${kind}-${row.id}`} style={{ gap: space.xs }}>
          <Text variant="answer">
            {row.detail ? copyOf(`firm.reg.scope.${row.detail}`) : copyOf(`firm.reg.${kind}`)}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {[
              row.entityId ? nameIn(itemsOfLoad(entities.state), row.entityId) : '',
              row.statusLabel,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <ExpiryLine row={row} holder={row.holderId ? directory.memberName(row.holderId) : ''} />
          <MoveButtons
            record={row.record}
            busy={calls.busy}
            label={(a) => a.label ?? copyOf(`firm.reg.move.${a.key}`)}
            onMove={(r, a, input) => void writes.move(r, a, input)}
          />
        </View>
      ))}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID={`${kind}-notice`} />
    </Section>
  );
}

/** Powers of attorney and KEP certificates with the expiry filter and the moves the server offers (AF33). */
export function RegistersScreen() {
  const copyOf = useCopy();
  return (
    <FirmFrame title={copyOf('firm.reg.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Register kind="poa" />
        <Register kind="kep" />
      </ScrollView>
    </FirmFrame>
  );
}
