import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { yearChoices } from '../model/documents';
import { penaltyRows, riskRows } from '../model/settings';
import { DeadlineGenerationCard } from './DeadlineGenerationCard';
import { ChoiceRow, Section } from './FileParts';
import { FirmFrame } from './FirmParts';

/** The filing deadlines of a year with the fine of each rule; amounts the rule pack does not know say "not set" (AF42). */
export function PenaltiesScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api } = useFirm();
  const years = yearChoices(sofiaDay(new Date()));
  const [year, setYear] = useState(years[0] ?? 2026);
  const view = useLoad(() => api.penalties(year), `${lang}|${year}`);
  const risk = useLoad(
    () => api.list('deadlines', { status: 'upcoming', sort: '-risk', limit: 20 }),
    `${lang}|risk`,
  );
  const riskList = risk.state.status === 'ready' ? riskRows(risk.state.data.items) : [];
  const rows = view.state.status === 'ready' ? penaltyRows(view.state.data.rules, lang) : [];
  const currency = view.state.status === 'ready' ? (view.state.data.currency ?? '') : '';
  const amount = useCallback(
    (value: string | undefined) =>
      value === undefined ? copyOf('firm.pen.notSet') : `${value} ${currency}`.trim(),
    [copyOf, currency],
  );
  return (
    <FirmFrame title={copyOf('firm.pen.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <DeadlineGenerationCard year={year} onChanged={risk.reload} />
        {riskList.length > 0 ? (
          <Section
            id="deadline-risk"
            title={copyOf('firm.pen.risk')}
            note={copyOf('firm.pen.riskNote')}
          >
            {riskList.map((r) => (
              <View key={r.id} testID={`risk-${r.id}`} style={{ gap: space.xs }}>
                <Text variant="answer">{r.title}</Text>
                <Text variant="caption" color={colors.textSecondary}>
                  {copyOf('firm.pen.due', { date: formatDate(r.due, lang) })}
                </Text>
                {r.max === undefined ? (
                  <Text
                    variant="caption"
                    color={colors.textSecondary}
                    testID={`risk-unknown-${r.id}`}
                  >
                    {copyOf('firm.pen.riskUnknown')}
                  </Text>
                ) : (
                  <Text variant="caption" testID={`risk-max-${r.id}`}>
                    {copyOf(r.verify ? 'firm.pen.riskMaxVerify' : 'firm.pen.riskMax', {
                      amount: `${r.max} ${r.currency}`.trim(),
                    })}
                  </Text>
                )}
                {r.legalRef ? (
                  <Text variant="caption" color={colors.textSecondary}>
                    {copyOf('firm.pen.riskBasis', { ref: r.legalRef })}
                  </Text>
                ) : null}
              </View>
            ))}
          </Section>
        ) : null}
        <Section
          id="penalties"
          title={copyOf('firm.pen.rules', { year: String(year) })}
          note={copyOf('firm.pen.note')}
          failed={view.state.status === 'error'}
          onRetry={view.reload}
        >
          <ChoiceRow
            id="pen-year"
            choices={years.map((y) => ({ value: String(y), label: String(y) }))}
            value={String(year)}
            onChange={(v) => setYear(Number(v))}
          />
          {view.state.status === 'ready' && rows.length === 0 ? (
            <Text testID="pen-empty" color={colors.textSecondary}>
              {copyOf('firm.pen.empty')}
            </Text>
          ) : null}
          {rows.map((r) => (
            <View key={r.key} testID={`pen-${r.key}`} style={{ gap: space.xs }}>
              <Text variant="answer">{`${r.title} · ${r.period}`}</Text>
              <Text variant="caption" color={colors.textSecondary}>
                {`${copyOf('firm.pen.due', { date: formatDate(r.due, lang) })}${r.legalRef ? ` · ${r.legalRef}` : ''}`}
              </Text>
              {r.hasPenalty ? (
                <Text variant="caption" testID={`pen-amounts-${r.key}`}>
                  {copyOf('firm.pen.amounts', {
                    min: amount(r.min),
                    max: amount(r.max),
                    repeat: amount(r.repeatMax),
                  })}
                </Text>
              ) : (
                <Text variant="caption" color={colors.textSecondary} testID={`pen-none-${r.key}`}>
                  {copyOf('firm.pen.noFine')}
                </Text>
              )}
              {r.verify ? (
                <Text variant="caption" color={colors.warning} testID={`pen-verify-${r.key}`}>
                  {copyOf('firm.pen.verify')}
                </Text>
              ) : null}
            </View>
          ))}
        </Section>
      </ScrollView>
    </FirmFrame>
  );
}
