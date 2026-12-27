import { View } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Section } from '../../components/FileParts';
import { missingKey } from '../model/months';
import { orderedFindings } from '../model/returnCells';
import type { Ledger, VatFinding, VatMissing, VatMonthView, VatNote } from '../model/types';
import { Remark } from './VatParts';

/** A place in the workspace a finding or a missing thing leads to. */
export interface VatPlace {
  ledger?: Ledger;
  entryId?: string;
  /** Opens the ledger on its drafts, or on its twins. */
  only?: 'draft' | 'duplicates';
  section?: 'return' | 'files';
}

type Go = (place: VatPlace) => void;

const asLedger = (name: string | null | undefined): Ledger | undefined => {
  const lower = name?.toLowerCase();
  return lower === 'sales' || lower === 'purchases' ? lower : undefined;
};

/** Where in the files or the ledgers a finding points, in words. */
function FindingPlace({ finding }: Readonly<{ finding: VatFinding }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const ledger = asLedger(finding.ledger);
  const parts = [
    ledger ? copyOf(`firm.vat.section.${ledger}`) : null,
    finding.row ? copyOf('firm.vat.at.row', { n: String(finding.row) }) : null,
    finding.column ? copyOf('firm.vat.at.column', { n: finding.column }) : null,
    finding.cell ? copyOf('firm.vat.at.cell', { n: finding.cell }) : null,
    finding.legalRef ?? null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <Text variant="caption" color={colors.textSecondary}>
      {parts.join(' · ')}
    </Text>
  );
}

function FindingRow({ finding, onGo }: Readonly<{ finding: VatFinding; onGo: Go | undefined }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const blocks = finding.severity === 'blocks_filing';
  const ledger = asLedger(finding.ledger);
  const { entryId } = finding;
  return (
    <Remark tone={blocks ? 'error' : 'warning'}>
      <Text variant="label" color={blocks ? colors.error : colors.warning}>
        {copyOf(blocks ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
      </Text>
      <Text>{finding.text[lang]}</Text>
      <FindingPlace finding={finding} />
      {onGo && entryId ? (
        <LinkButton
          align="flex-start"
          testID={`vat-finding-go-${entryId}`}
          label={copyOf('firm.vat.finding.go')}
          onPress={() => {
            onGo({ entryId, ...(ledger ? { ledger } : {}) });
          }}
        />
      ) : null}
      {onGo && !entryId && finding.cell ? (
        <LinkButton
          align="flex-start"
          testID={`vat-finding-cell-${finding.cell}`}
          label={copyOf('firm.vat.finding.goCell')}
          onPress={() => {
            onGo({ section: 'return' });
          }}
        />
      ) : null}
    </Remark>
  );
}

/** The findings of a return or of a read file, as a list; `onGo` opens the row a finding points to. */
export function FindingList({ findings, onGo }: Readonly<{ findings: VatFinding[]; onGo?: Go }>) {
  return (
    <View accessibilityRole="list" style={{ gap: space.sm }} testID="vat-findings">
      {findings.map((finding, i) => (
        <View
          key={`${finding.code}-${String(i)}`}
          accessibilityRole="listitem"
          testID={`vat-finding-${String(i)}`}
        >
          <FindingRow finding={finding} onGo={onGo} />
        </View>
      ))}
    </View>
  );
}

const PLACE_OF: Record<string, VatPlace> = {
  draft_entries: { only: 'draft' },
  duplicate_entries: { only: 'duplicates' },
};

/** The ledger a missing thing is in: sales when it has such rows, else purchases. */
function ledgerOf(code: string, view: VatMonthView): Ledger {
  const { sales } = view;
  const found = code === 'draft_entries' ? (sales.counts.draft ?? 0) : sales.duplicates;
  return found > 0 ? 'sales' : 'purchases';
}

function MissingRow({
  item,
  view,
  onGo,
}: Readonly<{ item: VatMissing; view: VatMonthView; onGo: Go }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const place = PLACE_OF[item.code];
  return (
    <Remark tone={item.blocking ? 'error' : 'warning'} testID={`vat-missing-${item.code}`}>
      <Text variant="label" color={item.blocking ? colors.error : colors.warning}>
        {copyOf(item.blocking ? 'firm.vat.finding.blocks' : 'firm.vat.finding.warns')}
      </Text>
      <Text>{copyOf(missingKey(item.code), { n: String(item.count) })}</Text>
      {place ? (
        <LinkButton
          align="flex-start"
          testID={`vat-missing-go-${item.code}`}
          label={copyOf('firm.vat.missing.go')}
          onPress={() => {
            onGo({ ...place, ledger: ledgerOf(item.code, view) });
          }}
        />
      ) : null}
    </Remark>
  );
}

function NoteList({ notes, testID }: Readonly<{ notes: VatNote[]; testID: string }>) {
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }} accessibilityRole="list" testID={testID}>
      {notes.map((note) => (
        <View key={note.key} accessibilityRole="listitem">
          <Text variant="label">{`• ${note.text[lang]}`}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The checks of a month: what is missing, what the return found (blocking first, each with its row), and then, plainly,
 * what the rules are not sure of and what nobody checked.
 */
export function ChecksPanel({
  view,
  onGo,
  onRetry,
}: Readonly<{ view: VatMonthView; onGo: Go; onRetry: () => void }>) {
  const copyOf = useCopy();
  const findings = orderedFindings(view.return);
  const clean = view.missing.length === 0 && findings.length === 0 && view.return !== null;
  return (
    <View style={{ gap: space.md }} testID="vat-checks">
      {view.engineProblem ? (
        <Remark tone="error" testID="vat-engine-problem">
          <Text>{copyOf('firm.vat.engine.failed')}</Text>
          <SecondaryButton
            testID="vat-engine-retry"
            label={copyOf('firm.partialRetry')}
            onPress={onRetry}
          />
        </Remark>
      ) : null}
      {clean ? (
        <Remark tone="success" testID="vat-checks-clean">
          <Text>{copyOf('firm.vat.checks.clean')}</Text>
        </Remark>
      ) : null}
      {view.missing.length > 0 ? (
        <Section id="vat-missing" title={copyOf('firm.vat.checks.missing')}>
          {view.missing.map((item) => (
            <MissingRow key={item.code} item={item} view={view} onGo={onGo} />
          ))}
        </Section>
      ) : null}
      {findings.length > 0 ? (
        <Section id="vat-found" title={copyOf('firm.vat.checks.found')}>
          <FindingList findings={findings} onGo={onGo} />
        </Section>
      ) : null}
      {view.return && view.return.verify.length > 0 ? (
        <Section
          id="vat-verify"
          title={copyOf('firm.vat.checks.verify')}
          note={copyOf('firm.vat.checks.verify.note')}
        >
          <NoteList notes={view.return.verify} testID="vat-verify-list" />
        </Section>
      ) : null}
      {view.return && view.return.notChecked.length > 0 ? (
        <Section
          id="vat-not-checked"
          title={copyOf('firm.vat.checks.notChecked')}
          note={copyOf('firm.vat.checks.notChecked.note')}
        >
          <NoteList notes={view.return.notChecked} testID="vat-not-checked-list" />
        </Section>
      ) : null}
    </View>
  );
}
