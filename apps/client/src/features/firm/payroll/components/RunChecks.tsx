import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { NoteList, Remark } from '../../accounting/components/Parts';
import { Section } from '../../components/FileParts';
import { clientTabHref } from '../../model/clientTabs';
import { blocks, missingKey, orderedFindings } from '../model/checks';
import type { RunWork } from '../model/sections';
import type { EngineNote, PayrollFinding, PayrollLayout } from '../model/types';

/** Where in declaration 1 a finding is: the number of the field and what the field holds. */
function fieldPlace(
  field: string | null,
  layout: PayrollLayout | null,
  copyOf: ReturnType<typeof useCopy>,
  lang: 'bg' | 'en',
): string {
  if (!field) return '';
  const known = layout?.declaration1.find((f) => f.field === field);
  return known
    ? copyOf('firm.payroll.at.fieldNamed', { n: field, name: known.name[lang] })
    : copyOf('firm.payroll.at.field', { n: field });
}

/** One finding in the engine's words: whether it blocks, whose payslip it is about, and its ground in the law. */
export function FindingRow({
  finding,
  name,
  layout,
  onGo,
}: Readonly<{
  finding: PayrollFinding;
  name: string;
  /** Names the field of declaration 1; without it only the number is said. */
  layout: PayrollLayout | null;
  onGo: (() => void) | null;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const blocking = blocks(finding);
  const place = [
    name,
    fieldPlace(finding.field, layout, copyOf, lang),
    finding.legalRef ?? '',
  ].filter(Boolean);
  return (
    <Remark tone={blocking ? 'error' : 'warning'}>
      <Text variant="label" color={blocking ? colors.error : colors.warning}>
        {copyOf(blocking ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
      </Text>
      <Text>{finding.text[lang]}</Text>
      {place.length > 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {place.join(' · ')}
        </Text>
      ) : null}
      {onGo ? (
        <LinkButton
          align="flex-start"
          testID={`payroll-finding-go-${finding.code}-${finding.ref ?? ''}`}
          label={copyOf('firm.payroll.finding.go')}
          onPress={onGo}
        />
      ) : null}
    </Remark>
  );
}

/** What the rules are not sure of and what nobody checked; never left out, also when there is nothing else to say. */
export function EngineNotes({
  verify,
  notChecked,
  id,
}: Readonly<{ verify: EngineNote[]; notChecked: EngineNote[]; id: string }>) {
  const copyOf = useCopy();
  return (
    <>
      {verify.length > 0 ? (
        <Section
          id={`${id}-verify`}
          title={copyOf('firm.vat.checks.verify')}
          note={copyOf('firm.vat.checks.verify.note')}
        >
          <NoteList notes={verify} testID={`${id}-verify-list`} />
        </Section>
      ) : null}
      {notChecked.length > 0 ? (
        <Section
          id={`${id}-unchecked`}
          title={copyOf('firm.vat.checks.notChecked')}
          note={copyOf('firm.payroll.checks.notChecked.note')}
        >
          <NoteList notes={notChecked} testID={`${id}-unchecked-list`} />
        </Section>
      ) : null}
    </>
  );
}

function MissingList({ work }: Readonly<{ work: RunWork }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { missing, run } = work.view;
  if (missing.length === 0) return null;
  const { clientId, entityId } = run.data;
  return (
    <Section id="payroll-missing" title={copyOf('firm.payroll.checks.missing')}>
      {missing.map((m) => (
        <Remark
          key={m.code}
          tone={m.blocking ? 'error' : 'warning'}
          testID={`payroll-missing-${m.code}`}
        >
          <Text variant="label" color={m.blocking ? colors.error : colors.warning}>
            {copyOf(m.blocking ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
          </Text>
          <Text>{copyOf(missingKey(m.code), { n: String(m.count) })}</Text>
        </Remark>
      ))}
      <LinkButton
        align="flex-start"
        testID="payroll-to-people"
        label={copyOf('firm.payroll.checks.people')}
        onPress={() => {
          router.push(toHref(clientTabHref(clientId, 'accounting', entityId)));
        }}
      />
    </Section>
  );
}

/** Everything that stops the month or asks for attention, each with the way to where it is put right. */
export function RunChecks({ work }: Readonly<{ work: RunWork }>) {
  const copyOf = useCopy();
  const { view, go, layout } = work;
  const findings = orderedFindings(view.findings);
  const names = new Map(view.payslips.map((p) => [p.ref, p.personName]));
  return (
    <View style={{ gap: space.md }}>
      <MissingList work={work} />
      <Section id="payroll-findings" title={copyOf('firm.payroll.checks.found')}>
        {view.run.data.computed ? null : <Text>{copyOf('firm.payroll.checks.notComputed')}</Text>}
        {view.run.data.computed && findings.length === 0 ? (
          <Text testID="payroll-checks-clean">{copyOf('firm.vat.checks.clean')}</Text>
        ) : null}
        {findings.map((f, i) => {
          const { ref } = f;
          return (
            <FindingRow
              key={`${f.code}-${ref ?? ''}-${String(i)}`}
              finding={f}
              name={ref ? (names.get(ref) ?? '') : ''}
              layout={layout}
              onGo={
                ref && names.has(ref)
                  ? () => {
                      go({ section: 'payslips', ref });
                    }
                  : null
              }
            />
          );
        })}
      </Section>
      <EngineNotes id="payroll-checks" verify={view.verify} notChecked={view.notChecked} />
    </View>
  );
}
