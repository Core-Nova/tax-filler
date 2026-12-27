import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { usePickVatFiles } from '../hooks/useVatFiles';
import { isZero, plainAmount } from '../../accounting/model/amounts';
import { amountColumns } from '../model/entryDraft';
import { monthLabel } from '../../accounting/model/months';
import type {
  Ledger,
  VatImport,
  VatImportPreview,
  VatLayout,
  VatPreviewLedger,
  VatSourceFile,
} from '../model/types';
import { FindingList } from './ChecksPanel';
import { Remark } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

const LEDGERS: Ledger[] = ['sales', 'purchases'];
/** Rows of the file shown in the preview; the sums are of all of them. */
const ROWS_SHOWN = 20;

/** The sums of a ledger now and after the import, a line per column that has an amount. */
function SumsTable({
  ledger,
  sums,
  layout,
}: Readonly<{ ledger: Ledger; sums: VatPreviewLedger; layout: VatLayout }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const columns = amountColumns(layout, ledger).filter(
    (c) => !isZero(sums.now.totals[c.column]) || !isZero(sums.after.totals[c.column]),
  );
  if (columns.length === 0) return null;
  const line = { flexDirection: 'row', borderTopWidth: stroke.hairline } as const;
  return (
    <View role="table" aria-label={copyOf('firm.vat.import.sums')}>
      <View role="row" style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted }}>
        {(['column', 'now', 'after'] as const).map((key) => (
          <View
            key={key}
            role="columnheader"
            style={{ flex: key === 'column' ? 2 : 1, padding: space.sm }}
          >
            <Text variant="caption">{copyOf(`firm.vat.import.${key}`)}</Text>
          </View>
        ))}
      </View>
      {columns.map((c) => (
        <View key={c.column} role="row" style={{ ...line, borderColor: colors.border }}>
          <View role="cell" style={{ flex: 2, padding: space.sm }}>
            <Text variant="caption">
              {`${copyOf('firm.vat.column', { n: c.column })} · ${c.name[lang]}`}
            </Text>
          </View>
          {(['now', 'after'] as const).map((key) => (
            <View key={key} role="cell" style={{ flex: 1, padding: space.sm }}>
              <Text variant="label" testID={`vat-import-${ledger}-${key}-${c.column}`}>
                {plainAmount(sums[key].totals[c.column], lang) || '0'}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** What one ledger gets: how many rows, how many are there already, the sums and the first rows. */
function PreviewLedger({
  ledger,
  sums,
  layout,
}: Readonly<{ ledger: Ledger; sums: VatPreviewLedger; layout: VatLayout }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (sums.rowsInFile === 0) {
    return (
      <Text variant="label" testID={`vat-import-${ledger}-none`}>
        {copyOf(`firm.vat.import.none.${ledger}`)}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.sm }} testID={`vat-import-${ledger}`}>
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf(`firm.vat.section.${ledger}`)}
      </Text>
      <Text>{copyOf('firm.vat.import.rows', { n: String(sums.rowsInFile) })}</Text>
      {sums.alreadyThere > 0 ? (
        <Text color={colors.warning} testID={`vat-import-${ledger}-twins`}>
          {copyOf('firm.vat.import.twins', { n: String(sums.alreadyThere) })}
        </Text>
      ) : null}
      <SumsTable ledger={ledger} sums={sums} layout={layout} />
      <View accessibilityRole="list" style={{ gap: 2 }}>
        {sums.rows.slice(0, ROWS_SHOWN).map((row) => (
          <View key={row.number} accessibilityRole="listitem">
            <Text variant="caption" color={row.alreadyThere ? colors.warning : colors.text}>
              {[
                copyOf('firm.vat.at.row', { n: String(row.number) }),
                `${row.documentType} ${row.documentNumber}`,
                row.partnerName ?? row.partnerId ?? '',
                row.alreadyThere ? copyOf('firm.vat.mark.duplicate') : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        ))}
      </View>
      {sums.rowsInFile > ROWS_SHOWN ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.vat.import.moreRows', {
            n: String(Math.min(ROWS_SHOWN, sums.rows.length)),
            all: String(sums.rowsInFile),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function Preview({ preview, layout }: Readonly<{ preview: VatImportPreview; layout: VatLayout }>) {
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.md }} testID="vat-import-preview">
      <Text>
        {copyOf('firm.vat.import.of', {
          month: preview.period ? monthLabel(preview.period) : '–',
          number: preview.vatNumber ?? '–',
          name: preview.registrantName ?? '–',
        })}
      </Text>
      {preview.refusals.map((code) => (
        <Remark key={code} tone="error" testID={`vat-import-refused-${code}`}>
          <Text>{copyOf(`firm.vat.problem.${code}`)}</Text>
        </Remark>
      ))}
      {preview.comparedAll ? null : (
        <Remark tone="warning" testID="vat-import-partial">
          <Text>{copyOf('firm.vat.import.partial')}</Text>
        </Remark>
      )}
      {LEDGERS.map((ledger) => (
        <PreviewLedger key={ledger} ledger={ledger} sums={preview[ledger]} layout={layout} />
      ))}
      {preview.findings.length > 0 ? (
        <>
          <Text variant="answer" accessibilityRole="header" aria-level={3}>
            {copyOf('firm.vat.import.findings')}
          </Text>
          <FindingList findings={preview.findings} />
        </>
      ) : null}
    </View>
  );
}

interface ImportProps {
  periodId: string;
  layout: VatLayout;
  onImported: () => void;
  onClose: () => void;
}

/** The files a person chose, what they would change, and what was read once they agreed. */
function useImport({ periodId, onImported }: ImportProps) {
  const api = useAccountingApi();
  const pick = usePickVatFiles();
  const calls = useVatCalls();
  const { run } = calls;
  const [files, setFiles] = useState<VatSourceFile[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const [preview, setPreview] = useState<VatImportPreview | null>(null);
  const [result, setResult] = useState<VatImport | null>(null);
  const choose = useCallback(async () => {
    const picked = await pick();
    if (!picked) return;
    setPreview(null);
    setResult(null);
    if ('refused' in picked) {
      setRefused(picked.refused);
      return;
    }
    setRefused(null);
    setFiles(picked.files);
    const done = await run(() => api.previewImport(periodId, picked.files));
    if (done) setPreview(done.value);
  }, [pick, run, api, periodId]);
  const confirm = useCallback(async () => {
    const done = await run(() => api.importFiles(periodId, files));
    if (!done) return;
    setPreview(null);
    setResult(done.value);
    onImported();
  }, [run, api, periodId, files, onImported]);
  return { calls, files, refused, preview, result, choose, confirm };
}

/**
 * Ledgers from another program: the person chooses the files, sees what the month becomes, and only then agrees. Nothing
 * is stored before that, and the files themselves are not kept.
 */
export function ImportPanel(props: Readonly<ImportProps>) {
  const copyOf = useCopy();
  const work = useImport(props);
  const { calls, preview, result, refused } = work;
  return (
    <Section
      id="vat-import"
      title={copyOf('firm.vat.import.title')}
      note={copyOf('firm.vat.import.note')}
    >
      <SecondaryButton
        testID="vat-import-pick"
        label={copyOf(preview ? 'firm.vat.import.other' : 'firm.vat.import.pick')}
        disabled={calls.busy && !preview}
        onPress={() => {
          fire(work.choose());
        }}
      />
      {work.files.length > 0 ? (
        <Text variant="caption">{work.files.map((f) => f.name).join(', ')}</Text>
      ) : null}
      {refused ? (
        <Text accessibilityRole="alert" testID="vat-import-refused">
          {copyOf(`firm.vat.import.refused.${refused}`)}
        </Text>
      ) : null}
      <VatNoticeLine notice={calls.notice} testID="vat-import-notice" />
      {preview ? <Preview preview={preview} layout={props.layout} /> : null}
      {preview && preview.refusals.length === 0 ? (
        <PrimaryButton
          testID="vat-import-confirm"
          label={copyOf('firm.vat.import.confirm')}
          loading={calls.busy}
          onPress={() => {
            fire(work.confirm());
          }}
        />
      ) : null}
      {result ? (
        <Remark tone="success" testID="vat-import-done">
          <Text>
            {copyOf(result.duplicates > 0 ? 'firm.vat.import.doneTwins' : 'firm.vat.import.done', {
              n: String(result.entries),
              twins: String(result.duplicates),
            })}
          </Text>
        </Remark>
      ) : null}
      <LinkButton
        align="flex-start"
        testID="vat-import-close"
        label={copyOf('firm.vat.import.close')}
        onPress={props.onClose}
      />
    </Section>
  );
}
