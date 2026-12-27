import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { ChipButton } from '../../components/FirmParts';
import { useOpenRecord } from '../../hooks/useOpenRecord';
import { type EntryFormState, useEntryForm } from '../hooks/useEntryForm';
import { fire } from '../../accounting/hooks/useCalls';
import { amountColumns, amountsWith, documentTypesOf, operationKindsOf } from '../model/entryDraft';
import { reasonKey } from '../model/reasons';
import type { Ledger, VatEntry, VatLayout } from '../model/types';
import { CodeField } from '../../accounting/components/CodeField';
import { TwinButton } from './EntryRow';
import { Remark } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

interface EntryFormProps {
  periodId: string;
  ledger: Ledger;
  layout: VatLayout;
  entry: VatEntry | null;
  editable: boolean;
  onDone: (entry: VatEntry | null) => void;
  onReload: () => void;
}

type PartProps = Readonly<EntryFormProps & { form: EntryFormState }>;

const TEXTS = ['partnerId', 'partnerName', 'subject'] as const;
const DAYS = ['documentDate', 'taxEventDate'] as const;

/** What a person has to look at before the row counts: the reasons of a proposal, a twin, the document it came from. */
function EntryRemarks({ entry, form, editable }: PartProps) {
  const copyOf = useCopy();
  const openRecord = useOpenRecord();
  if (!entry) return null;
  const { needsPerson, duplicates, acceptDuplicate, documentId, source } = entry.data;
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="caption">{copyOf(`firm.vat.source.${source}`)}</Text>
      {documentId ? (
        <LinkButton
          align="flex-start"
          testID="vat-entry-document"
          label={copyOf('firm.vat.entry.document')}
          onPress={() => {
            openRecord('files', documentId);
          }}
        />
      ) : null}
      {needsPerson.length > 0 && entry.status.key === 'draft' ? (
        <Remark tone="warning" testID="vat-entry-reasons">
          <Text variant="label">{copyOf('firm.vat.entry.check')}</Text>
          {needsPerson.map((code) => (
            <Text key={code} variant="label">{`• ${copyOf(reasonKey(code))}`}</Text>
          ))}
        </Remark>
      ) : null}
      {duplicates > 0 && !acceptDuplicate ? (
        <Remark tone="warning" testID="vat-entry-duplicate">
          <Text variant="label">
            {copyOf('firm.vat.entry.duplicate', { n: String(duplicates) })}
          </Text>
          {editable ? (
            <ChipButton
              testID="vat-entry-keep-twin"
              label={copyOf('firm.vat.entry.keepTwin')}
              disabled={form.calls.busy}
              onPress={() => {
                fire(form.keepTwin());
              }}
            />
          ) : null}
        </Remark>
      ) : null}
    </View>
  );
}

function DocumentFields({ form, layout, ledger, editable }: PartProps) {
  const copyOf = useCopy();
  const { draft, set, problems } = form;
  const wrongType = problems.documentType;
  return (
    <>
      <CodeField
        id="vat-edit-documentType"
        label={copyOf('firm.vat.field.documentType')}
        codes={documentTypesOf(layout, ledger)}
        value={draft.documentType}
        onChange={(documentType) => {
          set({ documentType });
        }}
        {...(wrongType ? { error: copyOf(`firm.vat.wrong.${wrongType}`) } : {})}
      />
      <Field
        testID="vat-edit-documentNumber"
        label={copyOf('firm.vat.field.documentNumber')}
        value={draft.documentNumber}
        editable={editable}
        maxLength={40}
        onChangeText={(documentNumber) => {
          set({ documentNumber });
        }}
      />
      {DAYS.map((name) => (
        <Field
          key={name}
          testID={`vat-edit-${name}`}
          label={copyOf(`firm.vat.field.${name}`)}
          hint={copyOf('firm.vat.day.hint')}
          value={draft[name]}
          editable={editable}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
          {...(problems[name] ? { error: copyOf('firm.vat.wrong.date') } : {})}
        />
      ))}
      {TEXTS.map((name) => (
        <Field
          key={name}
          testID={`vat-edit-${name}`}
          label={copyOf(`firm.vat.field.${name}`)}
          value={draft[name]}
          editable={editable}
          maxLength={name === 'partnerId' ? 20 : 200}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
        />
      ))}
    </>
  );
}

function AmountFields({ form, layout, ledger, editable }: PartProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { draft, set, problems } = form;
  return (
    <>
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.vat.entry.amounts', { currency: layout.currency })}
      </Text>
      {amountColumns(layout, ledger).map((c) => (
        <Field
          key={c.column}
          testID={`vat-edit-amount-${c.column}`}
          label={`${copyOf('firm.vat.column', { n: c.column })} · ${c.name[lang]}`}
          value={draft.amounts[c.column] ?? ''}
          editable={editable}
          onChangeText={(value) => {
            set({ amounts: amountsWith(layout[ledger], draft.amounts, [c.column, value], lang) });
          }}
          {...(problems[`amount:${c.column}`] ? { error: copyOf('firm.vat.wrong.amount') } : {})}
        />
      ))}
    </>
  );
}

/** The rarer fields: the kind of operation, the expense (purchases) and the branch. */
function MoreFields({ form, layout, ledger, editable }: PartProps) {
  const copyOf = useCopy();
  const { draft, set, problems } = form;
  return (
    <>
      <CodeField
        id="vat-edit-operationKind"
        label={copyOf('firm.vat.field.operationKind')}
        codes={operationKindsOf(layout, ledger)}
        value={draft.operationKind}
        onChange={(operationKind) => {
          set({ operationKind });
        }}
      />
      {ledger === 'purchases' ? (
        <CodeField
          id="vat-edit-expenseKind"
          label={copyOf('firm.vat.field.expenseKind')}
          codes={layout.expenseKinds}
          value={draft.expenseKind}
          onChange={(expenseKind) => {
            set({ expenseKind });
          }}
        />
      ) : null}
      <Field
        testID="vat-edit-branch"
        label={copyOf('firm.vat.field.branch')}
        value={draft.branch}
        editable={editable}
        onChangeText={(branch) => {
          set({ branch });
        }}
        {...(problems.branch ? { error: copyOf('firm.vat.wrong.number') } : {})}
      />
    </>
  );
}

/** Ready, excluded or draft again, as the service offers it, and the deletion of a row. */
function EntryMoves({ entry, form }: PartProps) {
  const copyOf = useCopy();
  if (!entry) return null;
  const { busy } = form.calls;
  const removable = entry.actions.some((a) => a.kind === 'delete');
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {entry.actions
          .filter((a) => a.kind === 'transition')
          .map((a) => (
            <ChipButton
              key={a.key}
              testID={`vat-entry-${a.key}`}
              label={a.label ?? copyOf(`firm.vat.bulk.${a.key}`)}
              disabled={busy}
              onPress={() => {
                fire(form.move(a.to ?? a.key));
              }}
            />
          ))}
      </View>
      {removable ? (
        <DangerAction
          compact
          testID="vat-entry-delete"
          label={copyOf('firm.vat.entry.delete')}
          message={copyOf('firm.vat.entry.delete.what')}
          disabled={busy}
          onConfirm={() => {
            fire(form.remove());
          }}
        />
      ) : null}
    </View>
  );
}

/** One ledger row in full, to correct it or to accept what was proposed from a document. */
export function EntryForm(props: Readonly<EntryFormProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  const form = useEntryForm(props);
  const parts = { ...props, form };
  const { calls } = form;
  return (
    <View style={{ gap: space.md }} testID="vat-entry-form">
      {props.editable ? null : (
        <Text variant="label" color={colors.textSecondary} testID="vat-entry-locked">
          {copyOf('firm.vat.entry.locked')}
        </Text>
      )}
      <EntryRemarks {...parts} />
      <DocumentFields {...parts} />
      <AmountFields {...parts} />
      <MoreFields {...parts} />
      <VatNoticeLine notice={calls.notice} onReload={props.onReload} testID="vat-entry-notice" />
      <TwinButton
        notice={calls.notice}
        busy={calls.busy}
        onPress={() => {
          fire(form.save(true));
        }}
      />
      {props.editable ? (
        <>
          <PrimaryButton
            testID="vat-entry-save"
            label={copyOf('firm.vat.entry.save')}
            loading={calls.busy}
            onPress={() => {
              fire(form.save());
            }}
          />
          <EntryMoves {...parts} />
        </>
      ) : null}
    </View>
  );
}
