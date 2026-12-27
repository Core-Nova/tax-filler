import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { clientTabHref } from '../../model/clientTabs';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import type { MoveInput, OfferedMove } from '../../accounting/model/monthMoves';
import { isEditable } from '../model/access';
import { useCorporateApi, useCorporateCalls } from '../hooks/useCorporateApi';
import type { CorporateSummary, CorporateYearView } from '../model/types';
import { type CorporateSection, stepsOf } from '../model/year';
import { DueLine, Findings, useMoney } from './CorporateParts';
import { YearMoves } from './YearMoves';

interface OverviewProps {
  view: CorporateYearView;
  /** Null while the rule pack of the year has no company tax: then there is nothing to compute. */
  hasRules: boolean;
  onGo: (section: CorporateSection) => void;
  onReload: () => void;
}

/** The writes of the overview: compute, take over what the year before left, move, delete. */
function useYearActions({ view, onReload }: Pick<OverviewProps, 'view' | 'onReload'>) {
  const api = useCorporateApi();
  const router = useRouter();
  const calls = useCorporateCalls();
  const { run } = calls;
  const { id, version, data } = view.year;
  const command = useCallback(
    async (name: 'compute' | 'carry') => {
      const done = await run(() => api[name](id, version));
      if (done) onReload();
    },
    [run, api, id, version, onReload],
  );
  const move = useCallback(
    async (offered: OfferedMove, input: MoveInput) => {
      const done = await run(() => api.move(id, offered.to, input, version));
      if (done) onReload();
    },
    [run, api, id, version, onReload],
  );
  const remove = useCallback(async () => {
    const done = await run(() => api.remove(id, version));
    if (done) router.replace(toHref(clientTabHref(data.clientId, 'accounting', data.entityId)));
  }, [run, api, id, version, router, data.clientId, data.entityId]);
  return { calls, command, move, remove };
}

/** The figures a person looks for first. */
const FIGURES = [
  'accountingResult',
  'taxProfit',
  'taxLoss',
  'annualTax',
  'advancesPaid',
  'expenseTax',
  'interest',
  'overpaid',
] as const satisfies readonly (keyof CorporateSummary)[];
/** Always shown; the others only when there is an amount. */
const ALWAYS = ['accountingResult', 'annualTax'];

function Totals({ view }: Readonly<{ view: CorporateYearView }>) {
  const copyOf = useCopy();
  const { result } = view;
  const money = useMoney(result?.basis.currency ?? '');
  if (!result) return <Text testID="corp-no-result">{copyOf('firm.corp.notComputed')}</Text>;
  const { summary } = result.result;
  return (
    <>
      <Text variant="answer" testID="corp-total">
        {copyOf('firm.corp.totalDue', { amount: money(summary.totalDue) })}
      </Text>
      {FIGURES.filter((name) => ALWAYS.includes(name) || summary[name] !== '0.00').map((name) => (
        <Fact
          key={name}
          label={copyOf(`firm.corp.summary.${name}`)}
          value={money(summary[name])}
          testID={`corp-summary-${name}`}
        />
      ))}
    </>
  );
}

/** What stops the year or needs a look, each with the way to it. */
function Missing({
  view,
  editable,
  busy,
  onGo,
  onCarry,
}: Readonly<{
  view: CorporateYearView;
  editable: boolean;
  busy: boolean;
  onGo: (section: CorporateSection) => void;
  onCarry: () => void;
}>) {
  const copyOf = useCopy();
  const before = String(view.year.data.taxYear - 1);
  return (
    <>
      {view.missing.map(({ code, blocking }) => (
        <Remark key={code} tone={blocking ? 'error' : 'warning'} testID={`corp-missing-${code}`}>
          <Text variant="label">
            {copyOf(blocking ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
          </Text>
          <Text>{copyOf(`firm.corp.missing.${code}`, { year: before })}</Text>
          {code === 'statements' ? (
            <LinkButton
              align="flex-start"
              testID="corp-to-figures"
              label={copyOf('firm.corp.goTo', { section: copyOf('firm.corp.section.figures') })}
              onPress={() => {
                onGo('figures');
              }}
            />
          ) : null}
          {code === 'opening_differs' && editable ? (
            <SecondaryButton
              testID="corp-carry"
              label={copyOf('firm.corp.carry', { year: before })}
              disabled={busy}
              onPress={onCarry}
            />
          ) : null}
        </Remark>
      ))}
    </>
  );
}

function Steps({ view }: Readonly<{ view: CorporateYearView }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const { checked, approved, closed, filed, reopenReason, computed } = view.year.data;
  const facts = { computed, checked, approved, closed };
  return (
    <Section id="corp-steps" title={copyOf('firm.corp.steps')}>
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {stepsOf(view).map(({ key, done }, i) => (
          <View key={key} accessibilityRole="listitem" testID={`corp-step-${key}`}>
            <Text variant="label" color={done ? colors.success : colors.text}>
              {[
                `${String(i + 1)}.`,
                copyOf(`firm.corp.step.${key}`),
                `(${copyOf(done ? 'firm.corp.step.done' : 'firm.corp.step.ahead')})`,
              ].join(' ')}
            </Text>
          </View>
        ))}
      </View>
      {Object.entries(facts).map(([name, step]) =>
        step ? (
          <Fact
            key={name}
            label={copyOf(`firm.corp.done.${name}`)}
            value={`${memberName(step.by)}, ${formatDate(step.at, lang)}`}
          />
        ) : null,
      )}
      {filed ? (
        <Fact
          label={copyOf('firm.corp.done.filed')}
          value={`${filed.incomingNumber}, ${formatDate(filed.date, lang)}`}
        />
      ) : null}
      {reopenReason ? (
        <Fact label={copyOf('firm.corp.done.reopened')} value={reopenReason} />
      ) : null}
    </Section>
  );
}

const BY_HAND = ['return', 'statistics', 'pay', 'publish'];

/** The last days of the year and what a person does outside the product. The days are the rule pack's. */
function ByHand({ view }: Readonly<{ view: CorporateYearView }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { result } = view;
  return (
    <Section
      id="corp-by-hand"
      title={copyOf('firm.corp.byHand')}
      note={copyOf('firm.corp.byHand.note')}
    >
      {result ? (
        <>
          <Text variant="label" testID="corp-file-note">
            {result.fileNote[lang]}
          </Text>
          <View accessibilityRole="list" style={{ gap: space.sm }} testID="corp-due">
            {result.result.due.map((due) => (
              <DueLine key={`${due.ruleKey}-${due.period}`} due={due} />
            ))}
          </View>
        </>
      ) : (
        <Text variant="label">{copyOf('firm.corp.byHand.noDates')}</Text>
      )}
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {BY_HAND.map((what) => (
          <View key={what} accessibilityRole="listitem">
            <Text variant="caption">
              {[
                '•',
                copyOf(`firm.corp.byHand.${what}`, { form: result?.returnForm ?? '1010' }),
              ].join(' ')}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

/** The first section: the tax owed, what stops the year, the steps and days, and what can be done now. */
export function OverviewPanel({ view, hasRules, onGo, onReload }: Readonly<OverviewProps>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const { calls, command, move, remove } = useYearActions({ view, onReload });
  const { year, result } = view;
  const editable = isEditable(year, me);
  const stale = year.data.computed?.stale === true;
  const mayCompute = editable && hasRules && year.data.statements !== null;
  const waits = mayCompute && (result === null || stale);
  const Compute = waits ? PrimaryButton : SecondaryButton;
  const deletable = year.actions.some((a) => a.kind === 'delete');
  return (
    <View style={{ gap: space.md }} testID="corp-overview">
      <Section id="corp-summary" title={copyOf('firm.corp.summary')}>
        {hasRules ? null : (
          <Remark tone="warning" testID="corp-no-rules">
            <Text>{copyOf('firm.corp.noRules')}</Text>
          </Remark>
        )}
        <Totals view={view} />
        {stale ? (
          <Remark tone="warning" testID="corp-stale">
            <Text>{copyOf('firm.corp.stale')}</Text>
          </Remark>
        ) : null}
        <Missing
          view={view}
          editable={editable}
          busy={calls.busy}
          onGo={onGo}
          onCarry={() => {
            fire(command('carry'));
          }}
        />
        {mayCompute ? (
          <Compute
            testID="corp-compute"
            label={copyOf(result ? 'firm.corp.computeAgain' : 'firm.corp.compute')}
            disabled={calls.busy}
            onPress={() => {
              fire(command('compute'));
            }}
          />
        ) : null}
        {result ? (
          <>
            <Findings findings={result.result.findings} onGo={onGo} />
            <LinkButton
              align="flex-start"
              testID="corp-to-paper"
              label={copyOf('firm.corp.goTo', { section: copyOf('firm.corp.section.paper') })}
              onPress={() => {
                onGo('paper');
              }}
            />
          </>
        ) : null}
      </Section>
      <Steps view={view} />
      <YearMoves
        key={year.version}
        year={year}
        busy={calls.busy}
        quiet={waits}
        notice={calls.notice}
        onMove={(offered, input) => {
          fire(move(offered, input));
        }}
        onReload={onReload}
      />
      <ByHand view={view} />
      {deletable ? (
        <DangerAction
          compact
          testID="corp-delete"
          label={copyOf('firm.corp.delete')}
          message={copyOf('firm.corp.delete.what')}
          busy={calls.busy}
          disabled={calls.busy}
          onConfirm={() => {
            fire(remove());
          }}
        />
      ) : null}
    </View>
  );
}
