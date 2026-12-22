import type { SaftReadiness } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useCalls } from '../hooks/useRecordCalls';
import {
  SAFT_CURRENCIES,
  SIZE_CLASSES,
  type SaftForm,
  type SizeClass,
  type StoredSizeClass,
  bridgeNotice,
  byLanguage,
  needsVerify,
  saftBody,
  saftFormFor,
  saftProblem,
} from '../model/bridges';
import { CallNoticeLine, Caption, ChoiceRow, Section } from './FileParts';
import { ChipButton } from './FirmParts';

/** The answer of the check in words: the status line, the sources when no phase is found, and the caveat. */
function ReadinessResult({ result }: { result: SaftReadiness }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const phase = result.phase ?? result.couldBe;
  const missing = (result.missing ?? [])
    .map((fact) => copyOf(`firm.bridge.saft.missing.${fact}`))
    .join(', ');
  const status = copyOf(`firm.bridge.saft.status.${result.status}`, {
    phase: phase ? byLanguage(phase.title, lang) : '',
    period: phase?.firstPeriod ?? result.noLaterThan ?? '',
    missing,
  });
  return (
    <View style={{ gap: space.sm }} accessibilityLiveRegion="polite" testID="saft-result">
      <Text variant="answer" testID="saft-status">
        {status}
      </Text>
      {(result.candidates ?? []).length > 0 ? (
        <View style={{ gap: space.xs }} testID="saft-candidates">
          <Caption text={copyOf('firm.bridge.saft.candidates')} />
          {(result.candidates ?? []).map((c) => (
            <Text key={c.source} variant="caption" color={colors.textSecondary}>
              {copyOf('firm.bridge.saft.candidate', {
                period: c.firstPeriod,
                says: byLanguage(c.says, lang),
              })}
            </Text>
          ))}
        </View>
      ) : null}
      {needsVerify(result) ? (
        <Text color={colors.warning} testID="saft-verify">
          {copyOf('firm.bridge.saft.verify')}
        </Text>
      ) : null}
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.bridge.saft.notAdvice')}
      </Text>
    </View>
  );
}

interface SaftCheckProps {
  clientId: string;
  entityId: string | undefined;
  stored?: StoredSizeClass;
}

function SaftCheck({ clientId, entityId, stored }: SaftCheckProps) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const [form, setForm] = useState<SaftForm>(() => saftFormFor(stored));
  const [shown, setShown] = useState(false);
  const [result, setResult] = useState<SaftReadiness | null>(null);
  const calls = useCalls(() => undefined, bridgeNotice);
  const problem = shown ? saftProblem(form) : null;
  const set = useCallback((patch: Partial<SaftForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setResult(null);
  }, []);
  const check = useCallback(() => {
    setShown(true);
    if (saftProblem(form)) return;
    void calls.run(async () =>
      setResult(await api.saftReadiness(saftBody(clientId, entityId, form))),
    );
  }, [calls, api, clientId, entityId, form]);
  return (
    <View style={{ gap: space.sm }} testID="saft-form">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.bridge.saft')}
      </Text>
      <Caption text={copyOf('firm.bridge.saft.size')} />
      <ChoiceRow
        id="saft-size"
        choices={SIZE_CLASSES.map((c) => ({
          value: c,
          label: copyOf(`firm.bridge.saft.size.${c}`),
        }))}
        value={form.sizeClass}
        onChange={(value) => set({ sizeClass: value as SizeClass })}
      />
      {stored ? (
        <Text variant="caption" color={colors.textSecondary} testID="saft-stored">
          {copyOf('firm.bridge.saft.stored', {
            size: copyOf(`firm.bridge.saft.size.${stored.sizeClass}`),
            asOf: stored.asOf,
          })}
        </Text>
      ) : null}
      <Caption text={copyOf('firm.bridge.saft.vat')} />
      <ChoiceRow
        id="saft-vat"
        choices={[
          { value: 'yes', label: copyOf('firm.bridge.saft.vatYes') },
          { value: 'no', label: copyOf('firm.bridge.saft.vatNo') },
        ]}
        value={form.vat}
        onChange={(value) => set({ vat: value as SaftForm['vat'] })}
        none={copyOf('firm.bridge.saft.vatUnknown')}
      />
      <Field
        testID="saft-revenue"
        label={copyOf('firm.bridge.saft.revenue')}
        value={form.netSalesRevenue}
        onChangeText={(netSalesRevenue) => set({ netSalesRevenue })}
        keyboardType="decimal-pad"
        autoCapitalize="none"
      />
      <Field
        testID="saft-taxes"
        label={copyOf('firm.bridge.saft.taxes')}
        value={form.taxesAndContributions}
        onChangeText={(taxesAndContributions) => set({ taxesAndContributions })}
        keyboardType="decimal-pad"
        autoCapitalize="none"
      />
      <Caption text={copyOf('firm.bridge.saft.currency.label')} />
      <ChoiceRow
        id="saft-currency"
        choices={SAFT_CURRENCIES.map((c) => ({ value: c, label: c }))}
        value={form.currency}
        onChange={(currency) => set({ currency })}
      />
      {problem ? (
        <Text accessibilityRole="alert" testID="saft-problem">
          {copyOf(problem)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="saft-check"
        label={copyOf('firm.bridge.saft.check')}
        disabled={calls.busy}
        onPress={check}
      />
      <CallNoticeLine notice={calls.notice} testID="saft-notice" />
      {result ? <ReadinessResult result={result} /> : null}
    </View>
  );
}

function IndexExport({ clientId }: { clientId: string }) {
  const copyOf = useCopy();
  const platform = usePlatform();
  const { api } = useFirm();
  const calls = useCalls(() => undefined, bridgeNotice);
  return (
    <View style={{ gap: space.sm }}>
      <ChipButton
        testID="files-index-export"
        label={copyOf('firm.bridge.index')}
        disabled={calls.busy || !platform.files.saveBlob}
        onPress={() =>
          void calls.run(async () => {
            const { blob, fileName } = await api.exportFilesIndex(clientId, 'semicolon');
            await platform.files.saveBlob?.(fileName, blob);
          })
        }
      />
      <CallNoticeLine notice={calls.notice} testID="files-index-notice" />
    </View>
  );
}

/**
 * The bookkeeping bridges of a client file (AF41, flag `firm.bookkeeping_bridges`; the card is absent while it is off):
 * the documents index as CSV and the SAF-T readiness check, whose answer carries the `[verify]` caveat of the dates.
 * The check starts from the size class practice-service holds for the entity ([stored]), shown with its date.
 */
export function BridgesCard({ clientId, entityId, stored }: SaftCheckProps) {
  const copyOf = useCopy();
  const on = useFlag('firm.bookkeeping_bridges');
  if (!on) return null;
  return (
    <Section
      id="client-bridges"
      title={copyOf('firm.bridge.card')}
      note={copyOf('firm.bridge.card.note')}
    >
      <IndexExport clientId={clientId} />
      <SaftCheck
        key={`${entityId ?? 'all'}:${stored?.sizeClass ?? ''}:${stored?.asOf ?? ''}`}
        clientId={clientId}
        entityId={entityId}
        stored={stored}
      />
    </Section>
  );
}
