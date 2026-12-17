import { View } from 'react-native';
import type { PackJurisdiction } from '@taxfiller/api-types';
import { Card, LinkButton, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type ReturnGroup, groupReturns, showCountry, showReturns } from '../model/returns';
import type { CaseInfo } from '../../../interview/types';

/**
 * The person's returns by country and year, and the years they may still start. Not drawn for one return and
 * nothing to start, so the home of a person with one Bulgarian return is unchanged. The country is named only when
 * there is more than one (CY17).
 */
export function HomeReturns({
  cases,
  choices,
  onStart,
}: {
  cases: CaseInfo[];
  choices: PackJurisdiction[];
  onStart: (j: PackJurisdiction) => void;
}) {
  const groups = groupReturns(cases);
  const named = showCountry(groups, choices);
  if (!showReturns(groups, choices)) return null;
  return (
    <Card>
      <ReturnsTitle />
      <View accessibilityRole="list" style={{ gap: space.sm }}>
        {groups.map((g) => (
          <ReturnsGroup key={g.country} group={g} named={named} />
        ))}
      </View>
      {choices.length > 0 ? (
        <StartChoices choices={choices} named={named} onStart={onStart} />
      ) : null}
    </Card>
  );
}

function ReturnsTitle() {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={2}>
      {t('home.returns')}
    </Text>
  );
}

function useCountryName() {
  const { t } = useI18n();
  return (code: string) => (t(`country.${code}` as MessageKey) as string | undefined) ?? code;
}

function ReturnsGroup({ group, named }: { group: ReturnGroup; named: boolean }) {
  const colors = useColors();
  const { t } = useI18n();
  const countryName = useCountryName();
  return (
    <View testID={`returns-${group.country}`} style={{ gap: space.xs }}>
      {named ? (
        <Text variant="body" testID={`returns-country-${group.country}`}>
          {countryName(group.country)}
        </Text>
      ) : null}
      {group.cases.map((c) => (
        <View
          key={c.id}
          testID={`return-${group.country}-${c.taxYear}`}
          accessibilityRole="listitem"
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
        >
          <Text variant="answer">{c.taxYear}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {(t(`history.status.${c.status}` as MessageKey) as string | undefined) ?? c.status}
          </Text>
        </View>
      ))}
    </View>
  );
}

function StartChoices({
  choices,
  named,
  onStart,
}: {
  choices: PackJurisdiction[];
  named: boolean;
  onStart: (j: PackJurisdiction) => void;
}) {
  const { t } = useI18n();
  const countryName = useCountryName();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label">{t('home.returns.start')}</Text>
      {choices.map((j) => (
        <LinkButton
          key={`${j.country}/${j.taxYear}`}
          testID={`start-${j.country}-${j.taxYear}`}
          label={named ? `${countryName(j.country)} ${j.taxYear}` : String(j.taxYear)}
          align="flex-start"
          onPress={() => onStart(j)}
        />
      ))}
    </View>
  );
}
