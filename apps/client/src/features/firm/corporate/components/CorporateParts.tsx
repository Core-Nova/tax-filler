import { type ReactNode, useCallback } from 'react';
import { type TextStyle, View } from 'react-native';
import { LinkButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { formatMoney } from '../../../finish';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { Fact, NoticeLine, Remark } from '../../accounting/components/Parts';
import type { CallNotice } from '../../accounting/model/notices';
import type { CorporateBasis, CorporateDue, CorporateFinding } from '../model/types';
import { type CorporateSection, orderedFindings, placeOf } from '../model/year';

/** What a year lacks, in words; the codes come from accounting-service. */
export function useMissingWord(): (code: string) => string {
  const copyOf = useCopy();
  return useCallback((code) => copyOf(`firm.corp.missing.${code}`, { year: '' }), [copyOf]);
}

/** Why the last call was refused, with what is missing and "Reload" when somebody else changed the year. */
export function CorporateNoticeLine({
  notice,
  onReload,
  testID,
}: Readonly<{ notice: CallNotice | null; onReload?: () => void; testID: string }>) {
  const wordOf = useMissingWord();
  return <NoticeLine notice={notice} wordOf={wordOf} onReload={onReload} testID={testID} />;
}

/** The article a rule comes from, and the word that it still has to be checked against the source. */
export function LawLine({
  legalRef,
  verify,
}: Readonly<{ legalRef: string | null; verify?: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!legalRef && !verify) return null;
  return (
    <Text variant="caption" color={verify ? colors.warning : colors.textSecondary}>
      {[legalRef, verify ? copyOf('firm.corp.verify') : null].filter(Boolean).join(' · ')}
    </Text>
  );
}

/** The first column has the words and most of the width; the others are figures, set to the right. */
const columnWidth = (i: number) => ({ flex: i === 0 ? 3 : 1, padding: space.sm });
const columnAlign = (i: number) =>
  ({ textAlign: i === 0 ? 'left' : 'right' }) as const satisfies TextStyle;

/** An amount with its currency, in the member's language. */
export function useMoney(currency: string): (amount: string) => string {
  const { lang } = useI18n();
  return useCallback((amount) => formatMoney(amount, currency, lang), [currency, lang]);
}

export interface TableRow {
  key: string;
  cells: string[];
  /** Under the first cell. */
  more?: ReactNode;
}

/** Figures side by side: a table while there is room, one block per row with the names of the columns on a phone. */
export function FigureTable({
  label,
  head,
  rows,
  testID,
}: Readonly<{ label: string; head: string[]; rows: TableRow[]; testID: string }>) {
  const colors = useColors();
  const phone = useIsPhone();
  if (phone) {
    return (
      <View accessibilityRole="list" aria-label={label} testID={testID}>
        {rows.map((row) => (
          <View
            key={row.key}
            accessibilityRole="listitem"
            testID={`${testID}-${row.key}`}
            style={{
              paddingVertical: space.sm,
              borderTopWidth: stroke.hairline,
              borderColor: colors.border,
            }}
          >
            <Text variant="label">{row.cells[0]}</Text>
            {row.more}
            {row.cells
              .slice(1)
              .map((cell, i) =>
                cell ? <Fact key={head[i + 1]} label={head[i + 1] ?? ''} value={cell} /> : null,
              )}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View role="table" aria-label={label} testID={testID}>
      <View role="row" style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted }}>
        {head.map((name, i) => (
          <View key={name} role="columnheader" style={columnWidth(i)}>
            <Text variant="caption" style={columnAlign(i)}>
              {name}
            </Text>
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View
          key={row.key}
          role="row"
          testID={`${testID}-${row.key}`}
          style={{
            flexDirection: 'row',
            borderTopWidth: stroke.hairline,
            borderColor: colors.border,
          }}
        >
          {row.cells.map((cell, i) => (
            <View key={head[i]} role="cell" style={columnWidth(i)}>
              <Text variant="label" style={columnAlign(i)}>
                {cell}
              </Text>
              {i === 0 ? row.more : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** What the engine found, what blocks filing first, each with the way to the place where it is corrected. */
export function Findings({
  findings,
  onGo,
  testID = 'corp-findings',
}: Readonly<{
  findings: readonly CorporateFinding[];
  onGo?: (section: CorporateSection) => void;
  testID?: string;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (findings.length === 0) return null;
  return (
    <View style={{ gap: space.sm }} testID={testID}>
      {orderedFindings(findings).map(({ finding, blocks }, i) => {
        const place = placeOf(finding.field);
        return (
          <Remark
            key={`${finding.code}-${finding.ref ?? String(i)}`}
            tone={blocks ? 'error' : 'warning'}
          >
            <Text variant="label" color={blocks ? colors.error : colors.warning}>
              {copyOf(blocks ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
            </Text>
            <Text>{[finding.ref, finding.text[lang]].filter(Boolean).join(': ')}</Text>
            <LawLine legalRef={finding.legalRef} />
            {onGo && place ? (
              <LinkButton
                align="flex-start"
                testID={`corp-finding-go-${String(i)}`}
                label={copyOf('firm.corp.goTo', { section: copyOf(`firm.corp.section.${place}`) })}
                onPress={() => {
                  onGo(place);
                }}
              />
            ) : null}
          </Remark>
        );
      })}
    </View>
  );
}

/** One last day with its article; a day moved by a holiday says so. */
export function DueLine({ due }: Readonly<{ due: CorporateDue }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const last = due.effectiveDue ?? due.due;
  const moved =
    last === due.due ? '' : ` ${copyOf('firm.vat.due.moved', { date: formatDate(due.due, lang) })}`;
  return (
    <View accessibilityRole="listitem" testID={`corp-due-${due.ruleKey}-${due.period}`}>
      <Text variant="label">{`${formatDate(last, lang)} · ${due.title[lang]}${moved}`}</Text>
      <LawLine legalRef={due.legalRef} />
    </View>
  );
}

/** Which rules were used, which of them nobody has confirmed yet and what the engine leaves to a person. */
export function BasisCard({ basis }: Readonly<{ basis: CorporateBasis }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const lists = { verify: basis.verify, notChecked: basis.notChecked };
  return (
    <Section
      id="corp-basis"
      title={copyOf('firm.corp.basis')}
      note={copyOf('firm.corp.basis.pack', { version: basis.packVersion })}
    >
      {Object.entries(lists).map(([name, notes]) =>
        notes.length > 0 ? (
          <View key={name} style={{ gap: space.xs }} testID={`corp-basis-${name}`}>
            <Text variant="label">{copyOf(`firm.corp.basis.${name}`)}</Text>
            <View accessibilityRole="list">
              {notes.map((note) => (
                <View key={note.key} accessibilityRole="listitem">
                  <Text variant="caption">{`• ${note.text[lang]}`}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null,
      )}
    </Section>
  );
}
