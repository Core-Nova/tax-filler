import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { ChoiceRow } from '../../components/FileParts';
import { ChipButton } from '../../components/FirmParts';
import { plainAmount } from '../../accounting/model/amounts';
import type { Draft } from '../model/drafts';
import type { AdjustmentOption, CorporateLayout, CorporateOption } from '../model/types';
import { adjustmentGroups, assetLines } from '../model/year';
import { BooksOfYear } from './BooksOfYear';
import { FigureTable, LawLine } from './CorporateParts';
import type { FormWords } from './DraftForm';
import { YearForm, type YearWork } from './YearForm';

type PanelProps = Readonly<{ work: YearWork }>;

/** The codes of the rule pack as choices, with the percent where a code has one. */
export function useChoices() {
  const { lang } = useI18n();
  return useCallback(
    (options: readonly CorporateOption[]) =>
      options.map((o) => ({
        value: o.code,
        label: withPercent(o.name[lang], o.percent),
      })),
    [lang],
  );
}

/** The explanation and article of the code a row has. */
function OptionNote({
  options,
  code,
}: Readonly<{ options: readonly CorporateOption[]; code: string | undefined }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const option = options.find((o) => o.code === code);
  if (!option) return null;
  return (
    <View>
      {option.explanation ? (
        <Text variant="caption" color={colors.textSecondary}>
          {option.explanation[lang]}
        </Text>
      ) : null}
      <LawLine legalRef={option.legalRef} />
    </View>
  );
}

/** The figures of the yearly statements, donations, borrowings and a tax relief. */
export function FiguresPanel({ work }: PanelProps) {
  const choices = useChoices();
  const { entityKinds, donationKinds } = work.layout;
  const words: FormWords = {
    choicesOf: (part) => choices(part === 'kind' ? entityKinds : donationKinds),
    underTitle: (_, draft) => <OptionNote options={donationKinds} code={draft.kind} />,
    filler: { statements: (fill) => <BooksOfYear work={work} onFill={fill} /> },
  };
  return <YearForm work={work} form="figures" words={words} />;
}

/** The adjustments the rule pack knows, one group at a time; the ones the engine computes say so. */
function AdjustmentPicker({
  work,
  onAdd,
}: Readonly<{ work: YearWork; onAdd: (given: Draft) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const groups = useMemo(() => adjustmentGroups(work.layout), [work.layout]);
  const [group, setGroup] = useState<string>(groups[0]?.group ?? '');
  const shown = groups.find((g) => g.group === group);
  return (
    <View style={{ gap: space.sm }} testID="corp-picker">
      <Text variant="label">{copyOf('firm.corp.picker')}</Text>
      <ChoiceRow
        id="corp-group"
        choices={groups.map((g) => ({
          value: g.group,
          label: copyOf(`firm.corp.group.${g.group}`),
        }))}
        value={group}
        onChange={setGroup}
      />
      {shown ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(`firm.corp.group.${shown.group}.what`)}
        </Text>
      ) : null}
      <View accessibilityRole="list">
        {shown?.options.map((option) => (
          <View
            key={option.code}
            accessibilityRole="listitem"
            testID={`corp-option-${option.code}`}
            style={{
              gap: space.xs,
              paddingVertical: space.md,
              borderTopWidth: stroke.hairline,
              borderColor: colors.border,
            }}
          >
            <Text variant="label">{option.name[lang]}</Text>
            <Text variant="caption">{option.explanation[lang]}</Text>
            <LawLine legalRef={option.legalRef} verify={option.verify} />
            {option.enter.length === 0 ? (
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf('firm.corp.picker.computed')}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {option.enter.map((direction) => (
                <ChipButton
                  key={direction}
                  testID={`corp-add-${option.code}-${direction}`}
                  label={copyOf(`firm.corp.direction.${direction}`)}
                  accessibilityLabel={[
                    copyOf(`firm.corp.direction.${direction}`),
                    option.name[lang],
                  ].join(': ')}
                  onPress={() => {
                    onAdd({ code: option.code, direction });
                  }}
                />
              ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const adjustmentOf = (layout: CorporateLayout, draft: Draft): AdjustmentOption | undefined =>
  layout.adjustments.find((a) => a.code === draft.code);

/** What is added to and taken from the accounting result; the names, explanations and articles are the rule pack's. */
export function AdjustmentsPanel({ work }: PanelProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { layout } = work;
  const words: FormWords = {
    titleOf: (_, draft) => {
      const direction = copyOf(`firm.corp.direction.${draft.direction ?? ''}`);
      return `${direction}: ${adjustmentOf(layout, draft)?.name[lang] ?? draft.code ?? ''}`;
    },
    underTitle: (_, draft) => {
      const option = adjustmentOf(layout, draft);
      return option ? <LawLine legalRef={option.legalRef} verify={option.verify} /> : null;
    },
    adder: (_, add) => <AdjustmentPicker work={work} onAdd={add} />,
  };
  return <YearForm work={work} form="adjustments" words={words} />;
}

/** An amount for a table, or a dash while it is not known. */
const amountOr = (amount: string | null, lang: 'bg' | 'en'): string =>
  amount === null ? '–' : plainAmount(amount, lang);

/** Accounting and tax depreciation of each asset side by side, as of the last computation. */
function DepreciationTable({ work }: PanelProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { year, result } = work.view;
  if (!result)
    return <Text testID="corp-depreciation-none">{copyOf('firm.corp.notComputed')}</Text>;
  const { lines, accounting, tax, difference } = assetLines(year.data, result.result.assets);
  const rows = lines.map((line) => ({
    key: line.ref,
    cells: [
      line.ref,
      amountOr(line.accounting, lang),
      amountOr(line.tax, lang),
      amountOr(line.difference, lang),
      amountOr(line.left, lang),
    ],
  }));
  const totals = {
    key: 'total',
    cells: [
      copyOf('firm.corp.total'),
      amountOr(accounting, lang),
      amountOr(tax, lang),
      amountOr(difference, lang),
      '',
    ],
  };
  return (
    <FigureTable
      testID="corp-depreciation"
      label={copyOf('firm.corp.depreciation')}
      head={['asset', 'accounting', 'tax', 'difference', 'left'].map((name) =>
        copyOf(`firm.corp.depreciation.${name}`),
      )}
      rows={[...rows, totals]}
    />
  );
}

const categoryOf = (layout: CorporateLayout, draft: Draft) =>
  layout.assetCategories.find((c) => c.code === draft.category);

/** A name with its yearly percent, where it has one. */
const withPercent = (name: string, percent: string | null): string =>
  percent === null ? name : `${name} (${percent}%)`;

/** The assets of the tax plan. */
export function AssetsPanel({ work }: PanelProps) {
  const { lang } = useI18n();
  const { assetCategories } = work.layout;
  const words: FormWords = {
    choicesOf: (_, field, draft) =>
      field === 'category'
        ? assetCategories.map((c) => ({
            value: c.code,
            label: withPercent(`${c.code} – ${c.name[lang]}`, c.percent),
          }))
        : (categoryOf(work.layout, draft)?.options.map((o) => ({
            value: o.code,
            label: withPercent(o.name[lang], o.percent),
          })) ?? []),
    // the length of a right of use counts only where the category has no percent of its own
    hides: (_, field, draft) =>
      field === 'limitedYears' && categoryOf(work.layout, draft)?.percent !== null,
    titleOf: (_, draft) => draft.ref ?? '',
    above: { assets: <DepreciationTable work={work} /> },
  };
  return <YearForm work={work} form="assets" words={words} />;
}

/** The register of losses after the year. */
function LossTable({ work }: PanelProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const losses = work.view.result?.result.losses ?? [];
  if (losses.length === 0) return null;
  return (
    <FigureTable
      testID="corp-loss-table"
      label={copyOf('firm.corp.part.losses')}
      head={['year', 'open', 'used', 'left', 'until'].map((n) => copyOf(`firm.corp.loss.${n}`))}
      rows={losses.map((loss) => ({
        key: `${String(loss.year)}${loss.foreign ? '-foreign' : ''}`,
        cells: [
          loss.foreign
            ? copyOf('firm.corp.loss.foreign', { year: String(loss.year) })
            : String(loss.year),
          plainAmount(loss.open, lang),
          plainAmount(loss.used, lang),
          plainAmount(loss.left, lang),
          loss.expired ? copyOf('firm.corp.loss.expired') : String(loss.usableUntil ?? '–'),
        ],
      }))}
    />
  );
}

/** The temporary differences after the year: what was open, what came and went, and what stays. */
function DifferenceTable({ work }: PanelProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const differences = work.view.result?.result.differences ?? [];
  if (differences.length === 0) return null;
  return (
    <FigureTable
      testID="corp-difference-table"
      label={copyOf('firm.corp.part.openDifferences')}
      head={['name', 'opening', 'added', 'reversed', 'closing'].map((n) =>
        copyOf(`firm.corp.difference.${n}`),
      )}
      rows={differences.map((d) => ({
        key: d.code,
        cells: [
          d.name[lang],
          ...[d.opening, d.added, d.reversed, d.closing].map((a) => plainAmount(a, lang)),
        ],
      }))}
    />
  );
}

/** What earlier years left: tax losses and temporary differences. Closing a year hands both to the next one. */
export function LossesPanel({ work }: PanelProps) {
  const { lang } = useI18n();
  const temporary = work.layout.adjustments.filter((a) => a.kind === 'TEMPORARY');
  const words: FormWords = {
    choicesOf: () => temporary.map((a) => ({ value: a.code, label: a.name[lang] })),
    above: {
      losses: <LossTable work={work} />,
      openDifferences: <DifferenceTable work={work} />,
    },
  };
  return <YearForm work={work} form="losses" words={words} />;
}

const METHODS = ['FLAT', 'UNITS'];

/** The ways to find the private share of an asset; the flat one only for a kind the act gives a percent for. */
const methodsOf = (kinds: readonly CorporateOption[], draft: Draft): string[] =>
  METHODS.filter((m) => m !== 'FLAT' || kinds.find((k) => k.code === draft.kind)?.percent !== null);

/** The expenses taxed on their own: representative, social in kind and private use of the company's assets. */
export function ExpensesPanel({ work }: PanelProps) {
  const copyOf = useCopy();
  const choices = useChoices();
  const { socialKinds, useKinds } = work.layout;
  const kinds: Partial<Record<string, CorporateOption[]>> = {
    social: socialKinds,
    personalUse: useKinds,
  };
  const words: FormWords = {
    choicesOf: (part, field, draft) =>
      field === 'method'
        ? methodsOf(useKinds, draft).map((m) => ({
            value: m,
            label: copyOf(`firm.corp.method.${m}`),
          }))
        : choices(kinds[part] ?? []),
    hides: (part, field, draft) =>
      part === 'personalUse' && field.endsWith('Units') && draft.method !== 'UNITS',
    underTitle: (part, draft) => <OptionNote options={kinds[part] ?? []} code={draft.kind} />,
  };
  return <YearForm work={work} form="expenses" words={words} />;
}
