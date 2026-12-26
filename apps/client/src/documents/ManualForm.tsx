import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ApiError } from '../api/client';
import type { Api } from '../api/client';
import { AnswerTile } from '../components/AnswerTile';
import { Field, LinkButton, PrimaryButton, Text } from '../components/ui';
import { localText } from '../interview/logic';
import { useAuth, useColors, useI18n } from '../providers';
import { space } from '../theme/tokens';
import { NOTE_FIELD, buildManualPayload, inputsFromValues, isChoice, newDocumentId } from './logic';
import { FoundText } from './FoundText';
import type { ProposalField } from './types';
import { useDocumentText } from './useDocumentText';

type FormApi = Pick<Api, 'documentFields' | 'proposal' | 'documentValues' | 'submitManual'>;

/** The recognised text of the document being typed, offered above the inputs. */
function TextToCopy(
  props: Readonly<{
    caseId: string;
    documentId: string;
    fields: readonly ProposalField[];
    inputs: Readonly<Record<string, string>>;
    focused: string | undefined;
    onFill: (key: string, value: string) => void;
  }>,
) {
  const { api } = useAuth();
  const text = useDocumentText(api, props.caseId, props.documentId);
  return (
    <FoundText
      text={text}
      fields={props.fields}
      inputs={props.inputs}
      focused={props.focused}
      onFill={props.onFill}
    />
  );
}

/** The field list of a document type: from the server's definition, else from a proposal, else a note. */
async function loadFields(
  api: FormApi,
  caseId: string,
  docType: string,
  documentId: string,
): Promise<ProposalField[]> {
  try {
    const def = await api.documentFields(caseId, docType);
    if (def.fields.length > 0) {
      return def.fields.map((f) => ({ ...f, value: null, confidence: 0 }));
    }
  } catch {
    // fall through to the proposal
  }
  try {
    const p = await api.proposal(caseId, documentId);
    if (p.fields.length > 0) return p.fields;
  } catch {
    // fall through to the note
  }
  return [NOTE_FIELD];
}

/** The fields, and when a document is edited, its stored values as inputs (empty when they cannot be read). */
async function loadForm(
  api: FormApi,
  props: {
    caseId: string;
    docType: string;
    documentId: string;
    editing: boolean;
    lang: 'bg' | 'en';
  },
): Promise<{ fields: ProposalField[]; inputs: Record<string, string> }> {
  const fields = await loadFields(api, props.caseId, props.docType, props.documentId);
  if (!props.editing) return { fields, inputs: {} };
  try {
    const stored = await api.documentValues(props.caseId, props.documentId);
    return { fields, inputs: inputsFromValues(fields, stored.values, props.lang) };
  } catch {
    return { fields, inputs: {} };
  }
}

/** A `choice` field: its options as answer buttons, one selected, announced as a group. */
function ChoiceField({
  field,
  value,
  error,
  onPick,
}: {
  field: ProposalField;
  value: string;
  error: string | undefined;
  onPick: (value: string) => void;
}) {
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const label = localText(field.label, lang) || field.key;
  return (
    <View style={{ gap: space.sm }} testID={`manual-${field.key}`}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={3}>
        {label}
      </Text>
      <View style={{ gap: space.md }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {(field.options ?? []).map((o) => (
          <AnswerTile
            key={o.value}
            testID={`manual-${field.key}-${o.value}`}
            label={localText(o.label, lang) || o.value}
            selected={value === o.value}
            onPress={() => onPick(o.value)}
          />
        ))}
      </View>
      {error ? (
        <Text color={colors.error} accessibilityRole="alert">
          {errorText(error)}
        </Text>
      ) : (
        <Text variant="caption" color={colors.textSecondary}>
          {t('manual.choose')}
        </Text>
      )}
    </View>
  );
}

/** One field of the typing form. */
function ManualField({
  field,
  value,
  error,
  onChange,
  onFocus,
}: {
  field: ProposalField;
  value: string;
  error: string | undefined;
  onChange: (key: string, value: string) => void;
  onFocus: (key: string) => void;
}) {
  const { t, lang, errorText } = useI18n();
  if (isChoice(field)) {
    return (
      <ChoiceField
        field={field}
        value={value}
        error={error}
        onPick={(v) => onChange(field.key, v)}
      />
    );
  }
  const isNote = field.key === NOTE_FIELD.key && !field.label;
  return (
    <Field
      testID={`manual-${field.key}`}
      label={isNote ? t('manual.note') : localText(field.label, lang) || field.key}
      value={value}
      onChangeText={(v) => onChange(field.key, v)}
      onFocus={() => {
        onFocus(field.key);
      }}
      multiline={field.key === NOTE_FIELD.key}
      {...(error ? { error: errorText(error) } : {})}
    />
  );
}

export interface ManualFormProps {
  caseId: string;
  docType: string;
  docTitle: string;
  /** The document being replaced or edited; a new document gets a fresh id. */
  existingDocumentId: string | undefined;
  /** Open an existing typed document: its stored values fill the form. */
  editing?: boolean;
  /** Offer the text the scan read in this document (one whose kind was not recognised). */
  offerText?: boolean;
  /** Back to the previous step of the sheet; absent when the form is the first step. */
  onBack?: (() => void) | undefined;
  onSaved: (docType: string) => void;
  api: FormApi;
  lang: 'bg' | 'en';
}

/**
 * "Type the values": one input per field of the document type (a choice field is a set of answer
 * buttons), saved as a document typed by hand. Used to add a document you do not have, to replace one
 * that could not be read, and to edit one typed earlier.
 */
export function ManualForm(props: ManualFormProps) {
  const {
    api,
    caseId,
    docType,
    docTitle,
    existingDocumentId,
    editing = false,
    offerText = false,
    lang,
    onSaved,
  } = props;
  const { t, errorText } = useI18n();
  const colors = useColors();
  const [documentId] = useState(() => existingDocumentId ?? newDocumentId());
  const [fields, setFields] = useState<ProposalField[] | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void loadForm(api, { caseId, docType, documentId, editing, lang }).then((loaded) => {
      if (!live) return;
      setFields(loaded.fields);
      setInputs(loaded.inputs);
    });
    return () => {
      live = false;
    };
    // the language only decides how amounts are written at the start
  }, [api, caseId, docType, documentId, editing]);

  const change = useCallback((key: string, value: string) => {
    setInputs((s) => ({ ...s, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  }, []);

  const save = useCallback(() => {
    if (!fields || busy) return;
    const res = buildManualPayload(docType, fields, inputs);
    if ('errors' in res) return setErrors(res.errors);
    setErrors({});
    setBusy(true);
    setServerError(undefined);
    api
      .submitManual(caseId, documentId, res.ok)
      .then(() => onSaved(docType))
      .catch((e: unknown) => setServerError(e instanceof ApiError ? e.code : 'generic'))
      .finally(() => setBusy(false));
  }, [api, busy, caseId, docType, documentId, fields, inputs, onSaved]);

  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {editing ? t('manual.editTitle') : t('manual.title')}
      </Text>
      <Text color={colors.textSecondary}>
        {docTitle ? `${docTitle}. ` : ''}
        {t('manual.body')}
      </Text>
      {fields === null ? (
        <Text testID="manual-loading">{t('manual.loading')}</Text>
      ) : (
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.lg }}>
          {offerText ? (
            <TextToCopy
              caseId={caseId}
              documentId={documentId}
              fields={fields}
              inputs={inputs}
              focused={focused}
              onFill={change}
            />
          ) : null}
          {fields.map((f) => (
            <ManualField
              key={f.key}
              field={f}
              value={inputs[f.key] ?? ''}
              error={errors[f.key] || undefined}
              onChange={change}
              onFocus={setFocused}
            />
          ))}
        </ScrollView>
      )}
      {serverError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="manual-error">
          {errorText(serverError)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="manual-save"
        label={t('manual.save')}
        loading={busy}
        disabled={fields === null}
        onPress={save}
      />
      {props.onBack ? (
        <LinkButton label={t('common.back')} onPress={props.onBack} testID="manual-back" />
      ) : null}
    </>
  );
}
