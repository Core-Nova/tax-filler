import { View } from 'react-native';
import type { PackJurisdiction } from '@taxfiller/api-types';
import { Card, LinkButton, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import {
  type ReturnGroup,
  type ReturnState,
  groupReturns,
  reasonKey,
  showCountry,
  showReturns,
  stateOf,
} from '../model/returns';
import { fill } from '../../../documents/logic';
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
  onOpen,
  states,
}: {
  cases: CaseInfo[];
  choices: PackJurisdiction[];
  onStart: (j: PackJurisdiction) => void;
  onOpen?: (caseId: string) => void;
  /** The server's status and reason of each return (`HomeView.returns`); without it only the status word shows. */
  states?: ReturnState[] | undefined;
}) {
  const groups = groupReturns(cases);
  const named = showCountry(groups, choices);
  if (!showReturns(groups, choices)) return null;
  return (
    <Card>
      <ReturnsTitle />
      <View accessibilityRole="list" style={{ gap: space.sm }}>
        {groups.map((g) => (
          <ReturnsGroup key={g.country} group={g} named={named} onOpen={onOpen} states={states} />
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

function ReturnsGroup({
  group,
  named,
  onOpen,
  states,
}: {
  group: ReturnGroup;
  named: boolean;
  onOpen: ((caseId: string) => void) | undefined;
  states: ReturnState[] | undefined;
}) {
  const countryName = useCountryName();
  return (
    <View testID={`returns-${group.country}`} style={{ gap: space.xs }}>
      {named ? (
        <Text variant="body" testID={`returns-country-${group.country}`}>
          {countryName(group.country)}
        </Text>
      ) : null}
      {group.cases.map((c) => (
        <ReturnRow
          key={c.id}
          country={group.country}
          info={c}
          state={stateOf(states, c.id)}
          onOpen={onOpen}
        />
      ))}
    </View>
  );
}

function ReturnRow({
  country,
  info: c,
  state,
  onOpen,
}: {
  country: string;
  info: CaseInfo;
  state: ReturnState | undefined;
  onOpen: ((caseId: string) => void) | undefined;
}) {
  const colors = useColors();
  const { t } = useI18n();
  // the status word comes from the server's status when it sent one, else from the case itself
  const status = state?.status ?? c.status;
  const word = (t(`history.status.${status}` as MessageKey) as string | undefined) ?? status;
  const key = reasonKey(state, (k) => (t(k as MessageKey) as string | undefined) !== undefined);
  const reason = key
    ? fill(t(key as MessageKey) as string, { count: String(state?.reason.count ?? 0) })
    : null;
  return (
    <View
      testID={`return-${country}-${c.taxYear}`}
      accessibilityRole="listitem"
      style={{ gap: space.xs }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        {onOpen ? (
          <LinkButton
            testID={`open-return-${country}-${c.taxYear}`}
            label={String(c.taxYear)}
            align="flex-start"
            onPress={() => onOpen(c.id)}
          />
        ) : (
          <Text variant="answer">{c.taxYear}</Text>
        )}
        <Text
          variant="caption"
          color={colors.textSecondary}
          testID={`return-status-${country}-${c.taxYear}`}
        >
          {word}
        </Text>
      </View>
      {reason ? (
        <Text
          variant="caption"
          color={colors.textSecondary}
          testID={`return-reason-${country}-${c.taxYear}`}
        >
          {reason}
        </Text>
      ) : null}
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
