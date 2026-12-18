import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinkButton, PrimaryButton, SecondaryButton, Text, Tap } from '../components/ui';
import { useAuth, useColors, useI18n } from '../providers';
import { fixed, radius, size, space } from '../theme/tokens';
import { fileProblem } from './logic';
import { type PickedFile, canPickFiles, isMobileWeb, pickFile } from './io';
import { ManualForm } from './ManualForm';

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
  editing = false,
  onClose,
  onFile,
  onTyped,
  onScan,
}: {
  visible: boolean;
  caseId: string;
  /** The type being added; undefined for "Add something else". */
  docType: string | undefined;
  docTitle: string;
  /** A document that could not be read: its id, so its field labels can be asked for. */
  existingDocumentId?: string | undefined;
  /** Open the typing form on a document typed earlier, with its stored values (Edit on a tile). */
  editing?: boolean;
  onClose: () => void;
  onFile: (file: PickedFile, docType: string | undefined) => void;
  onTyped: (docType: string) => void;
  /** Opens the document camera; given only where it can run (phone, flag on). */
  onScan?: (() => void) | undefined;
}) {
  const { api } = useAuth();
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('choose');
  const [problem, setProblem] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (visible) {
      setStep(editing ? 'manual' : 'choose');
      setProblem(undefined);
    }
  }, [visible, editing]);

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
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: fixed.captureScrim }}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={t('capture.close')}
          onPress={onClose}
          style={{ flex: 1 }}
        />
        <View
          testID="capture-sheet"
          role="dialog"
          aria-label={docTitle || t('capture.title')}
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.card,
            borderTopRightRadius: radius.card,
            padding: space.xl,
            paddingBottom: space.xl + insets.bottom,
            gap: space.lg,
            maxHeight: '90%',
            width: '100%',
            maxWidth: size.phoneColumn,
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
              {onScan ? (
                <PrimaryButton testID="capture-scan" label={t('scan.entry')} onPress={onScan} />
              ) : null}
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
              editing={editing}
              onBack={editing ? onClose : () => setStep('choose')}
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
