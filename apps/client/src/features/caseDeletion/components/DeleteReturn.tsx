import { type ComponentRef, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { DangerButton } from '../../../components/buttons';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { LinkButton, Text, type TapRef } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DeletionTarget } from '../api/deletion';
import { downloadPreparedCopy } from '../api/preparedCopy';
import { useDeleteReturn } from '../hooks/useDeleteReturn';
import { hasOwnText } from '../model/caseDeletion';

interface DeleteReturnProps {
  caseId: string;
  taxYear: number;
  /** The button's words; "Delete this return" when none. */
  label?: string;
  testID?: string;
  onDeleted: () => void;
}

function ErrorLine({ code }: Readonly<{ code: string | undefined }>) {
  const colors = useColors();
  const { t, errorText } = useI18n();
  if (!code) return null;
  return (
    <Text color={colors.error} accessibilityRole="alert" testID="delete-return-error">
      {hasOwnText(code) ? t(`caseDeletion.error.${code}` as MessageKey) : errorText(code)}
    </Text>
  );
}

/** What the person should know before confirming: a filed return, and the prepared copy when there is one. */
function Notes({ caseId, target }: Readonly<{ caseId: string; target: DeletionTarget }>) {
  const { api } = useAuth();
  const { t } = useI18n();
  const { preparationId } = target;
  const download = downloadPreparedCopy;
  return (
    <>
      <Text testID="delete-return-filed">{t('caseDeletion.filed')}</Text>
      {preparationId && download ? (
        <LinkButton
          testID="delete-return-download"
          align="flex-start"
          label={t('caseDeletion.download')}
          onPress={() => {
            download(api.preparedPdfUrl(caseId, preparationId, false));
          }}
        />
      ) : null}
      {preparationId && !download ? (
        <Text testID="delete-return-download-web">{t('caseDeletion.downloadOnWeb')}</Text>
      ) : null}
    </>
  );
}

/**
 * The confirm step. Focus lands on the step as a whole, never on the destructive button, so no key press can delete
 * by accident; the screen reader reads the warning from its start.
 */
function ConfirmStep({
  caseId,
  taxYear,
  target,
  busy,
  errorCode,
  onConfirm,
  onCancel,
}: Readonly<{
  caseId: string;
  taxYear: number;
  target: DeletionTarget;
  busy: boolean;
  errorCode: string | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  const { t } = useI18n();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    (ref.current as unknown as { focus?: () => void } | null)?.focus?.();
  }, []);
  return (
    <View ref={ref} tabIndex={-1} testID="delete-return-step">
      <ConfirmDialog
        testID="delete-return-confirm"
        title={fill(t('caseDeletion.title'), { year: String(taxYear) })}
        message={t('caseDeletion.body')}
        confirmLabel={t('caseDeletion.confirm')}
        busy={busy}
        onConfirm={onConfirm}
        onCancel={busy ? () => undefined : onCancel}
      >
        <Notes caseId={caseId} target={target} />
        <ErrorLine code={errorCode} />
      </ConfirmDialog>
    </View>
  );
}

/** "Delete this return" (V49): the button, and in its place the confirmation as a deliberate second step. */
export function DeleteReturn(props: Readonly<DeleteReturnProps>) {
  const { caseId, taxYear, label, testID, onDeleted } = props;
  const { t } = useI18n();
  const { state, open, confirm, cancel } = useDeleteReturn(caseId, onDeleted);
  const trigger = useRef<TapRef>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    // back from a cancelled confirmation: focus returns to the button that opened it
    if (wasOpen.current && state.step === 'closed') trigger.current?.focus();
    wasOpen.current = state.step === 'asking';
  }, [state.step]);
  if (state.step === 'asking') {
    return (
      <ConfirmStep
        caseId={caseId}
        taxYear={taxYear}
        target={state.target}
        busy={state.busy}
        errorCode={state.errorCode}
        onConfirm={() => void confirm()}
        onCancel={cancel}
      />
    );
  }
  return (
    <View style={{ gap: space.xs }}>
      <DangerButton
        compact
        buttonRef={trigger}
        testID={testID ?? 'delete-return'}
        label={label ?? t('caseDeletion.button')}
        loading={state.step === 'loading'}
        onPress={() => void open()}
      />
      <ErrorLine code={state.step === 'closed' ? state.errorCode : undefined} />
    </View>
  );
}
