import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { ApiError } from '../api/client';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../components/ui';
import { localText } from '../interview/logic';
import { useAuth, useColors, useI18n } from '../providers';
import { radius, space } from '../theme/tokens';
import { NOTE_FIELD, buildManualPayload, fileProblem, newDocumentId } from './logic';
import { type PickedFile, canPickFiles, isMobileWeb, pickFile } from './io';
import type { ProposalField } from './types';

type Step = 'choose' | 'manual';

/**
 * The "add a document" bottom sheet: choose a file, take a photo (phone browsers), or say
 * "I don't have it" and type the values. The camera with edge detection is a later item.
 */
export function CaptureSheet({
  visible,
  caseId,
  docType,
  docTitle,
  existingDocumentId,
  onClose,
  onFile,
  onTyped,
}: {
  visible: boolean;
  caseId: string;
  /** The type being added; undefined for "Add something else". */
  docType: string | undefined;
  docTitle: string;
  /** A document that could not be read: its id, so its field labels can be asked for. */
  existingDocumentId?: string | undefined;
  onClose: () => void;
  onFile: (file: PickedFile, docType: string | undefined) => void;
  onTyped: (docType: string) => void;
}) {
  const { api } = useAuth();
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const [step, setStep] = useState<Step>('choose');
  const [problem, setProblem] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (visible) {
      setStep('choose');
      setProblem(undefined);
    }
  }, [visible]);

  async function choose(capture: boolean) {
    setProblem(undefined);
    const file = await pickFile({ capture });
    if (!file) return;
    const bad = fileProblem(file);
    if (bad) {
      setProblem(bad);
      return;
    }
    onFile(file, docType);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('capture.close')}
          onPress={onClose}
          style={{ flex: 1 }}
        />
        <View
          testID="capture-sheet"
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.card,
            borderTopRightRadius: radius.card,
            padding: space.xl,
            gap: space.lg,
            maxHeight: '90%',
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
          }}
        >
          {step === 'choose' ? (
            <>
              <Text variant="title" accessibilityRole="header">
                {docTitle || t('capture.title')}
              </Text>
              <Text color={colors.textSecondary}>{t('capture.formats')}</Text>
              {canPickFiles ? (
                <>
                  <PrimaryButton
                    testID="capture-choose"
                    label={t('capture.choose')}
                    onPress={() => void choose(false)}
                  />
                  {isMobileWeb() ? (
                    <SecondaryButton
                      testID="capture-photo"
                      label={t('capture.photo')}
                      onPress={() => void choose(true)}
                    />
                  ) : null}
                </>
              ) : (
                <Text testID="capture-native-note">{t('capture.nativeNote')}</Text>
              )}
              {problem ? (
                <Text color={colors.error} accessibilityRole="alert" testID="capture-error">
                  {errorText(problem)}
                </Text>
              ) : null}
              <SecondaryButton
                testID="capture-none"
                label={t('capture.none')}
                onPress={() => setStep('manual')}
              />
              <LinkButton label={t('capture.close')} onPress={onClose} testID="capture-close" />
            </>
          ) : (
            <ManualForm
              caseId={caseId}
              docType={docType ?? 'other'}
              docTitle={docTitle}
              existingDocumentId={existingDocumentId}
              onBack={() => setStep('choose')}
              onSaved={(type) => {
                onTyped(type);
              }}
              api={api}
              lang={lang}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function ManualForm({
  caseId,
  docType,
  docTitle,
  existingDocumentId,
  onBack,
  onSaved,
  api,
  lang,
}: {
  caseId: string;
  docType: string;
  docTitle: string;
  existingDocumentId: string | undefined;
  onBack: () => void;
  onSaved: (docType: string) => void;
  api: ReturnType<typeof useAuth>['api'];
  lang: 'bg' | 'en';
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const [documentId] = useState(() => existingDocumentId ?? newDocumentId());
  const [fields, setFields] = useState<ProposalField[] | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  // Labels come from the proposal of the document; without any, one free-text note is shown.
  useEffect(() => {
    let live = true;
    api
      .proposal(caseId, documentId)
      .then((p) => live && setFields(p.fields.length > 0 ? p.fields : [NOTE_FIELD]))
      .catch(() => live && setFields([NOTE_FIELD]));
    return () => {
      live = false;
    };
  }, [api, caseId, documentId]);

  async function save() {
    if (!fields || busy) return;
    const res = buildManualPayload(docType, fields, inputs);
    if ('errors' in res) {
      setErrors(res.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setServerError(undefined);
    try {
      await api.submitManual(caseId, documentId, res.ok);
      onSaved(docType);
    } catch (e) {
      setServerError(e instanceof ApiError ? e.code : 'generic');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {t('manual.title')}
      </Text>
      <Text color={colors.textSecondary}>
        {docTitle ? `${docTitle}. ` : ''}
        {t('manual.body')}
      </Text>
      {fields === null ? (
        <Text testID="manual-loading">{t('manual.loading')}</Text>
      ) : (
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.lg }}>
          {fields.map((f) => (
            <Field
              key={f.key}
              testID={`manual-${f.key}`}
              label={
                f.key === NOTE_FIELD.key && !f.label
                  ? t('manual.note')
                  : localText(f.label, lang) || f.key
              }
              value={inputs[f.key] ?? ''}
              onChangeText={(v) => setInputs((s) => ({ ...s, [f.key]: v }))}
              multiline={f.key === NOTE_FIELD.key}
              {...(errors[f.key] ? { error: errorText(errors[f.key]) } : {})}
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
        onPress={() => void save()}
      />
      <LinkButton label={t('common.back')} onPress={onBack} testID="manual-back" />
    </>
  );
}
