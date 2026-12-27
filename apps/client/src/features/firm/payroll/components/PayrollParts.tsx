import { type ReactNode, useCallback } from 'react';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { formatMoney } from '../../../finish';
import { useFlag } from '../../../flags/useFlag';
import { NoticeLine } from '../../accounting/components/Parts';
import { CardGate, type Closed, PageGate } from '../../accounting/components/WorkspaceGate';
import { monthLabel } from '../../accounting/model/months';
import type { CallNotice } from '../../accounting/model/notices';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { findingText, missingKey } from '../model/checks';
import type { PayrollCode, PayrollFinding, PayrollLayout } from '../model/types';

function useClosed(): Closed {
  const { me } = useFirm();
  const accounting = useFlag('firm.accounting');
  const payroll = useFlag('firm.payroll');
  if (!accounting || !payroll) return 'off';
  return can(me, 'accounting.payroll.read') ? null : 'forbidden';
}

/** A payroll page, or the sentence that says why it is closed. The services decide on every call as well. */
export function PayrollGate({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PageGate scope="payroll" closed={useClosed()}>
      {children}
    </PageGate>
  );
}

/** The same inside the client's page, which has a frame already. */
export function PayrollCardGate({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <CardGate scope="payroll" closed={useClosed()}>
      {children}
    </CardGate>
  );
}

/** What the codes behind a refusal are said with: the findings of the month and the rules of its year. */
export interface Rules {
  findings: PayrollFinding[];
  layout: PayrollLayout | null;
}
const NO_RULES: Rules = { findings: [], layout: null };

/** Says a code behind a refusal in words: a locked month by its name, a finding in the engine's words, else what is missing. */
export function useWordOf({ findings, layout }: Rules = NO_RULES) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return useCallback(
    (code: string, { key }: CallNotice): string => {
      if (key.endsWith('.payroll_month_locked')) return monthLabel(code);
      const found = key.endsWith('.payroll_blocked')
        ? findingText(code, findings, layout, lang)
        : null;
      return found ?? copyOf(missingKey(code), { n: '' });
    },
    [copyOf, findings, layout, lang],
  );
}

/** Why the last call was refused, with what is behind it and "Reload" when somebody else changed the record. */
export function PayrollNoticeLine({
  notice,
  rules,
  onReload,
  testID,
}: Readonly<{
  notice: CallNotice | null;
  rules?: Rules;
  onReload?: () => void;
  testID: string;
}>) {
  const wordOf = useWordOf(rules);
  return <NoticeLine notice={notice} wordOf={wordOf} onReload={onReload} testID={testID} />;
}

/** The name of a code of the rule pack; without it, that the kind is not known to this version. */
export function useCodeName() {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return useCallback(
    (codes: Pick<PayrollCode, 'code' | 'name'>[] | undefined, code: string): string =>
      codes?.find((c) => c.code === code)?.name[lang] ?? copyOf('firm.payroll.codeUnknown'),
    [copyOf, lang],
  );
}

/** Amounts with the currency of the month, in the language of the screen. */
export function useMoney(currency: string) {
  const { lang } = useI18n();
  return useCallback(
    (amount: string): string => formatMoney(amount, currency, lang),
    [currency, lang],
  );
}

/** A quiet sentence under a control or a heading. */
export function Hint({ children, testID }: Readonly<{ children: string; testID?: string }>) {
  const colors = useColors();
  return (
    <Text variant="caption" color={colors.textSecondary} testID={testID}>
      {children}
    </Text>
  );
}

/** That the list is only a part of what there is. */
export function CutNote({ cut }: Readonly<{ cut: boolean }>) {
  const copyOf = useCopy();
  return cut ? <Hint testID="payroll-cut">{copyOf('firm.payroll.cut')}</Hint> : null;
}
