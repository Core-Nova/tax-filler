import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { plainAmount } from '../../accounting/model/amounts';
import type { CorporateCalls } from '../api/corporateApi';
import { useCorporateApi, useCorporateCalls } from '../hooks/useCorporateApi';
import type { Drafts, FormPart, Values } from '../model/drafts';
import {
  FORMS,
  advancesInput,
  dividendDrafts,
  forecastDrafts,
  sizeDrafts,
  sizeInput,
  withholdingInput,
} from '../model/forms';
import type { AdvancesResult, SizeResult, WithholdingResult } from '../model/types';
import { BasisCard, DueLine, FigureTable, Findings, LawLine, useMoney } from './CorporateParts';
import { DraftForm, type FormWords } from './DraftForm';
import { useChoices } from './InputPanels';
import { YearForm, type YearWork } from './YearForm';

/** A check nobody stores: the figures, the button and the answer under it. Every member who reads the year may ask. */
function CheckForm<T>({
  id,
  parts,
  initial,
  words,
  ask,
  children,
}: Readonly<{
  id: string;
  parts: readonly FormPart[];
  initial: Drafts;
  words?: FormWords;
  ask: (api: CorporateCalls, values: Values) => Promise<T>;
  children: (answer: T) => ReactNode;
}>) {
  const api = useCorporateApi();
  const copyOf = useCopy();
  const calls = useCorporateCalls();
  const { run } = calls;
  const [answer, setAnswer] = useState<{ value: T } | null>(null);
  const check = useCallback(
    async (values: Values) => {
      const done = await run(() => ask(api, values));
      setAnswer(done ?? null);
    },
    [run, ask, api],
  );
  return (
    <View style={{ gap: space.md }}>
      <Remark tone="info" testID={`${id}-notStored`}>
        <Text variant="label">{copyOf('firm.corp.notStored')}</Text>
      </Remark>
      <DraftForm
        id={id}
        parts={parts}
        initial={initial}
        submitLabel={copyOf('firm.corp.check')}
        editable
        busy={calls.busy}
        notice={calls.notice}
        {...(words ? { words } : {})}
        onSubmit={(values) => {
          fire(check(values));
        }}
      />
      <View aria-live="polite" style={{ gap: space.md }} testID={`${id}-answer`}>
        {answer ? children(answer.value) : null}
      </View>
    </View>
  );
}

/** Whether the forecast is too low for the profile the year has now, and until when it can be changed. */
function ForecastReview({ answer }: Readonly<{ answer: AdvancesResult }>) {
  const copyOf = useCopy();
  const { review } = answer.result;
  const money = useMoney(answer.basis.currency);
  if (!review) return null;
  const change = review.changeBy;
  return (
    <Remark tone={review.changeAdvised ? 'warning' : 'success'} testID="corp-review">
      <Text variant="label">
        {copyOf(review.changeAdvised ? 'firm.corp.review.low' : 'firm.corp.review.fine')}
      </Text>
      <Fact label={copyOf('firm.corp.review.expectedTax')} value={money(review.expectedTax)} />
      <Fact label={copyOf('firm.corp.review.declared')} value={money(review.declared)} />
      {review.changeAdvised ? (
        <Fact label={copyOf('firm.corp.review.base')} value={money(review.interestBase)} />
      ) : null}
      {review.changeAdvised && change ? <DueLine due={change} /> : null}
    </Remark>
  );
}

function AdvancesAnswer({ answer }: Readonly<{ answer: AdvancesResult }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { result, basis } = answer;
  const money = useMoney(basis.currency);
  return (
    <>
      <Section id="corp-instalments" title={copyOf('firm.corp.instalments')}>
        {result.reason ? <Text testID="corp-instalments-why">{result.reason[lang]}</Text> : null}
        <LawLine legalRef={result.legalRef} />
        <Fact label={copyOf('firm.corp.instalments.tax')} value={money(result.forecastTax)} />
        <Fact label={copyOf('firm.corp.instalments.total')} value={money(result.total)} />
        <View accessibilityRole="list" style={{ gap: space.sm }}>
          {result.declaration ? <DueLine due={result.declaration} /> : null}
        </View>
        {result.instalments.length > 0 ? (
          <FigureTable
            testID="corp-instalment-table"
            label={copyOf('firm.corp.instalments')}
            head={['period', 'due', 'amount'].map((n) => copyOf(`firm.corp.instalments.${n}`))}
            rows={result.instalments.map((i) => ({
              key: i.period,
              cells: [
                i.period,
                formatDate(i.due.effectiveDue ?? i.due.due, lang),
                plainAmount(i.amount, lang),
              ],
            }))}
          />
        ) : null}
      </Section>
      <ForecastReview answer={answer} />
      <Findings findings={result.findings} testID="corp-advances-findings" />
      <BasisCard basis={basis} />
    </>
  );
}

/** The advance instalments: what was declared and paid (stored), and the check of a forecast (not stored). */
export function AdvancesPanel({ work }: Readonly<{ work: YearWork }>) {
  const { lang } = useI18n();
  const { view, layout, companyYears } = work;
  const { data } = view.year;
  const taxProfit = view.result?.result.summary.taxProfit ?? null;
  const initial = useMemo(
    () => forecastDrafts(data, companyYears, taxProfit, lang),
    [data, companyYears, taxProfit, lang],
  );
  const ask = useCallback(
    (api: CorporateCalls, values: Values) =>
      api.advances(data.taxYear, advancesInput(data.entityKind, values)),
    [data.taxYear, data.entityKind],
  );
  const words: FormWords = {
    choicesOf: () => layout.instalments.map((i) => ({ value: i.kind, label: i.name[lang] })),
  };
  return (
    <View style={{ gap: space.xl }}>
      <YearForm work={work} form="advances" words={words} />
      <CheckForm id="corp-forecast" parts={FORMS.forecast} initial={initial} ask={ask}>
        {(answer) => <AdvancesAnswer answer={answer} />}
      </CheckForm>
    </View>
  );
}

function WithholdingAnswer({ answer }: Readonly<{ answer: WithholdingResult }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { result, basis } = answer;
  const money = useMoney(basis.currency);
  const heads = ['payment', 'amount', 'percent', 'tax', 'net'];
  return (
    <>
      <Findings findings={result.findings} testID="corp-withholding-findings" />
      <Section
        id="corp-withholding"
        title={copyOf('firm.corp.withholding')}
        note={copyOf('firm.corp.currency', { currency: basis.currency })}
      >
        <FigureTable
          testID="corp-withholding-table"
          label={copyOf('firm.corp.withholding')}
          head={heads.map((n) => copyOf(`firm.corp.withholding.${n}`))}
          rows={[
            ...result.payments.map((p) => ({
              key: p.ref,
              cells: [
                `${p.ref}. ${p.name[lang]} (${p.period})`,
                plainAmount(p.amount, lang),
                `${p.percent}%`,
                plainAmount(p.tax, lang),
                plainAmount(p.net, lang),
              ],
              more: (
                <>
                  <Text variant="caption" color={colors.textSecondary}>
                    {p.explanation[lang]}
                  </Text>
                  <LawLine legalRef={p.legalRef} />
                </>
              ),
            })),
            {
              key: 'total',
              cells: [
                copyOf('firm.corp.total'),
                plainAmount(result.amount, lang),
                '',
                plainAmount(result.tax, lang),
                plainAmount(result.net, lang),
              ],
            },
          ]}
        />
        {result.periods.map((period) => (
          <View key={period.period} style={{ gap: space.xs }}>
            <Text variant="label">
              {copyOf('firm.corp.withholding.quarter', {
                period: period.period,
                tax: money(period.tax),
              })}
            </Text>
            <View accessibilityRole="list" style={{ gap: space.xs }}>
              {period.due.map((due) => (
                <DueLine key={due.ruleKey} due={due} />
              ))}
            </View>
          </View>
        ))}
        {result.yearly?.length ? (
          <View style={{ gap: space.xs }} testID="corp-withholding-yearly">
            <Text variant="label">{copyOf('firm.corp.withholding.yearly')}</Text>
            <View accessibilityRole="list" style={{ gap: space.xs }}>
              {result.yearly.map((due) => (
                <DueLine key={due.ruleKey} due={due} />
              ))}
            </View>
          </View>
        ) : null}
        <Text variant="caption">{copyOf('firm.corp.withholding.byHand')}</Text>
      </Section>
      <BasisCard basis={basis} />
    </>
  );
}

/** The withholding tax on dividends and on income of foreign persons. */
export function DividendsPanel({ work }: Readonly<{ work: YearWork }>) {
  const choices = useChoices();
  const { taxYear } = work.view.year.data;
  const [initial] = useState(dividendDrafts);
  const ask = useCallback(
    (api: CorporateCalls, values: Values) => api.withholding(taxYear, withholdingInput(values)),
    [taxYear],
  );
  const words: FormWords = { choicesOf: () => choices(work.layout.paymentKinds) };
  return (
    <CheckForm
      id="corp-dividends"
      parts={FORMS.dividends}
      initial={initial}
      ask={ask}
      words={words}
    >
      {(answer) => <WithholdingAnswer answer={answer} />}
    </CheckForm>
  );
}

function SizeAnswer({ answer }: Readonly<{ answer: SizeResult }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { result, basis } = answer;
  const { audit } = result;
  return (
    <>
      <Section id="corp-size-result" title={copyOf('firm.corp.size')}>
        <Text variant="answer" testID="corp-size-name">
          {result.name[lang]}
        </Text>
        <LawLine legalRef={result.legalRef} />
        <Fact label={copyOf('firm.corp.size.prepares')} value={result.prepares[lang]} />
        <Fact label={copyOf('firm.corp.size.publishes')} value={result.publishes[lang]} />
      </Section>
      <Remark tone={audit.required ? 'warning' : 'success'} testID="corp-audit">
        <Text variant="label">
          {copyOf(audit.required ? 'firm.corp.audit.required' : 'firm.corp.audit.none')}
        </Text>
        <Text>{audit.explanation[lang]}</Text>
        <LawLine legalRef={audit.legalRef} />
      </Remark>
      <Findings findings={result.findings} testID="corp-size-findings" />
      <BasisCard basis={basis} />
    </>
  );
}

/** The size category of the company and whether its statements need an audit. */
export function SizePanel({ work }: Readonly<{ work: YearWork }>) {
  const choices = useChoices();
  const { lang } = useI18n();
  const { data } = work.view.year;
  const initial = useMemo(
    () => sizeDrafts(data, work.companyYears, lang),
    [data, work.companyYears, lang],
  );
  const ask = useCallback(
    (api: CorporateCalls, values: Values) =>
      api.size(data.taxYear, sizeInput(data.entityKind, values)),
    [data.taxYear, data.entityKind],
  );
  const words: FormWords = { choicesOf: () => choices(work.layout.sizes) };
  return (
    <CheckForm id="corp-size" parts={FORMS.size} initial={initial} ask={ask} words={words}>
      {(answer) => <SizeAnswer answer={answer} />}
    </CheckForm>
  );
}
