import type { AdvanceTaxKind } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { secondaryTileAppearance } from '../../../components/answerTileStyle';
import { Announcement } from '../../../components/announcer';
import { Card, Field, LinkButton, Tap, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { kindGroups, kindHelp, searchKinds } from '../model/kinds';
import { percentWords } from '../model/words';

interface KindText {
  name: string;
  help: string;
  expenses: string;
}

/** The name of a kind, everyday words for it (may be empty) and its statutory expenses. */
function useKindText(kind: AdvanceTaxKind, country: string): KindText {
  const { lang } = useI18n();
  const copyOf = useCopy();
  return {
    name: localText(kind.name, lang),
    help: kindHelp(country, kind.code, lang),
    expenses: copyOf('advanceTax.expenses', { percent: percentWords(kind.expensePercent, lang) }),
  };
}

function KindWords({ text }: Readonly<{ text: KindText }>) {
  const colors = useColors();
  const { name, help, expenses } = text;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="answer">{name}</Text>
      {help ? <Text variant="label">{help}</Text> : null}
      <Text variant="caption" color={colors.textSecondary}>
        {expenses}
      </Text>
    </View>
  );
}

function KindOption({
  kind,
  country,
  onPick,
}: Readonly<{ kind: AdvanceTaxKind; country: string; onPick: () => void }>) {
  const colors = useColors();
  const text = useKindText(kind, country);
  return (
    <Tap
      testID={`kind-${kind.code}`}
      accessibilityRole="button"
      accessibilityLabel={[text.name, text.help, text.expenses].filter((t) => t !== '').join(' ')}
      onPress={onPick}
      style={(s) => [
        secondaryTileAppearance(
          { selected: false, pressed: s.pressed, hovered: false, disabled: false },
          colors,
        ),
        { padding: space.lg, justifyContent: 'center' },
      ]}
    >
      <KindWords text={text} />
    </Tap>
  );
}

function ChosenKind({
  kind,
  country,
  onChange,
}: Readonly<{ kind: AdvanceTaxKind; country: string; onChange: () => void }>) {
  const copyOf = useCopy();
  return (
    <Card testID="income-kind">
      <KindWords text={useKindText(kind, country)} />
      <LinkButton
        testID="income-change-kind"
        align="flex-start"
        label={copyOf('advanceTax.income.changeKind')}
        onPress={onChange}
      />
    </Card>
  );
}

/** The chosen kind, or the list to choose from with a search over plain words. */
export function KindPicker({
  kinds,
  country,
  chosen,
  missing,
  onChoose,
}: Readonly<{
  kinds: AdvanceTaxKind[];
  country: string;
  chosen: string | null;
  /** The person pressed "Save" without choosing. */
  missing: boolean;
  onChoose: (code: string | null) => void;
}>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [query, setQuery] = useState('');
  const kind = kinds.find((k) => k.code === chosen);
  if (kind) {
    return (
      <ChosenKind
        kind={kind}
        country={country}
        onChange={() => {
          onChoose(null);
        }}
      />
    );
  }
  const found = searchKinds(kinds, query, country);
  const count = copyOf('advanceTax.income.found', { count: String(found.length) });
  return (
    <View style={{ gap: space.lg }}>
      <Field
        testID="income-search"
        label={copyOf('advanceTax.income.search')}
        {...(missing ? { error: copyOf('advanceTax.income.chooseKind') } : {})}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />
      <Announcement message={query ? count : null} />
      {found.length === 0 ? (
        <Text testID="income-no-kind">{copyOf('advanceTax.income.noKind')}</Text>
      ) : null}
      {kindGroups(found).map((group) => (
        <View key={group.key} style={{ gap: space.md }}>
          <Text variant="label" accessibilityRole="header" aria-level={3}>
            {localText(group.kinds[0]?.groupName, lang)}
          </Text>
          {group.kinds.map((k) => (
            <KindOption
              key={k.code}
              kind={k}
              country={country}
              onPick={() => {
                onChoose(k.code);
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
