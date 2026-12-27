import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { canPrint, printHide, printPage, printSection, printThePage } from '../../../../web/print';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { Remark } from '../../accounting/components/Parts';
import { plainAmount } from '../../accounting/model/amounts';
import type { CorporateLine, CorporateResult } from '../model/types';
import { type CorporateSection, paperParts } from '../model/year';
import { BasisCard, Findings, LawLine } from './CorporateParts';

/** Where the line stands in the form, and whether a person gave the amount or a rule did. */
function LineOrigin({ line }: Readonly<{ line: CorporateLine }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const parts = [
    line.formRow ? copyOf('firm.corp.line.row', { n: line.formRow }) : null,
    line.formCode ? copyOf('firm.corp.line.code', { n: line.formCode }) : null,
    copyOf(line.entered ? 'firm.corp.line.entered' : 'firm.corp.line.computed'),
    line.difference ? copyOf(`firm.corp.group.${line.difference}`) : null,
  ];
  return (
    <>
      <Text variant="caption" color={colors.textSecondary}>
        {parts.filter(Boolean).join(' · ')}
      </Text>
      <Text variant="caption">{line.explanation[lang]}</Text>
      <LawLine legalRef={line.legalRef} verify={line.verify} />
    </>
  );
}

/** One line of the paper: the figure it starts from, the percent and the result, with the rule under the name. */
function PaperLine({ line }: Readonly<{ line: CorporateLine }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const phone = useIsPhone();
  const { lang } = useI18n();
  const name = line.ref ? `${line.name[lang]}: ${line.ref}` : line.name[lang];
  const source = plainAmount(line.source ?? undefined, lang);
  const percent = line.percent ? `${line.percent}%` : '';
  const amount = plainAmount(line.amount, lang);
  const cell = { flex: 1, padding: space.sm };
  const right = { textAlign: 'right' as const };
  const row = { borderTopWidth: stroke.hairline, borderColor: colors.border };
  const from = [source, percent].filter(Boolean).join(' × ');
  const testID = `corp-line-${line.section}-${line.key}`;
  if (phone) {
    return (
      <View
        accessibilityRole="listitem"
        testID={testID}
        style={{ ...row, paddingVertical: space.sm, gap: 2 }}
      >
        <Text variant="label">{name}</Text>
        <Text variant="answer">{amount}</Text>
        {from ? <Text variant="caption">{copyOf('firm.corp.line.from', { from })}</Text> : null}
        <LineOrigin line={line} />
      </View>
    );
  }
  return (
    <View role="row" testID={testID} style={{ ...row, flexDirection: 'row' }}>
      <View role="cell" style={{ flex: 4, padding: space.sm }}>
        <Text variant="label">{name}</Text>
        <LineOrigin line={line} />
      </View>
      {[source, percent, amount].map((text, i) => (
        <View key={COLUMNS[i + 1]} role="cell" style={cell}>
          <Text variant="label" style={right}>
            {text}
          </Text>
        </View>
      ))}
    </View>
  );
}

const COLUMNS = ['name', 'source', 'percent', 'amount'];

function PaperPart({
  section,
  lines,
}: Readonly<{ section: CorporateLine['section']; lines: CorporateLine[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const phone = useIsPhone();
  const title = copyOf(`firm.corp.paper.${section}`);
  // the same key can stand twice in a part (two fines), so the place is a part of the key
  const rows = lines.map((line, i) => <PaperLine key={`${line.key}-${String(i)}`} line={line} />);
  return (
    <View {...printSection}>
      <Section id={`corp-paper-${section}`} title={title}>
        {phone ? (
          <View accessibilityRole="list">{rows}</View>
        ) : (
          <View role="table" aria-label={title}>
            <View role="row" style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted }}>
              {COLUMNS.map((name, i) => (
                <View
                  key={name}
                  role="columnheader"
                  style={{ flex: i === 0 ? 4 : 1, padding: space.sm }}
                >
                  <Text variant="caption" style={{ textAlign: i === 0 ? 'left' : 'right' }}>
                    {copyOf(`firm.corp.line.${name}`)}
                  </Text>
                </View>
              ))}
            </View>
            {rows}
          </View>
        )}
      </Section>
    </View>
  );
}

/** The working paper of one computation, line by line, as it is read, checked and printed. It is no form of the authority. */
export function WorkingPaper({
  result,
  heading,
  onGo,
}: Readonly<{
  result: CorporateResult;
  /** Whose paper it is and of when, on top of the printed page. */
  heading: string;
  onGo?: (section: CorporateSection) => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View {...printPage} style={{ gap: space.md }} testID="corp-paper">
      <Text variant="answer" accessibilityRole="header" aria-level={2} testID="corp-paper-heading">
        {heading}
      </Text>
      <Remark tone="info" testID="corp-paper-note">
        <Text variant="label">{result.fileNote[lang]}</Text>
        <Text variant="caption">
          {copyOf('firm.corp.currency', { currency: result.basis.currency })}
        </Text>
      </Remark>
      {canPrint ? (
        <View {...printHide} style={{ alignSelf: 'flex-start' }}>
          <SecondaryButton
            testID="corp-paper-print"
            label={copyOf('firm.corp.print')}
            onPress={printThePage}
          />
        </View>
      ) : null}
      <Findings findings={result.result.findings} {...(onGo ? { onGo } : {})} />
      {paperParts(result.result.workingPaper).map(({ section, lines }) => (
        <PaperPart key={section} section={section} lines={lines} />
      ))}
      <BasisCard basis={result.basis} />
    </View>
  );
}
