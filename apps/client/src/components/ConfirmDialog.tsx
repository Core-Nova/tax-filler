import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useColors, useI18n } from '../providers';
import { radius, space } from '../theme/tokens';
import { Area, DangerButton } from './buttons';
import { Field, LinkButton, Text } from './ui';

/**
 * The confirm step of a destructive action (AF48): a short question and the red confirm button next to a plain
 * Cancel; with `reasonRequired` a reason field must be filled first (a write-off). It is shown in place, not modal, so
 * the list behind stays readable. It holds no primary button: the confirm is a `DangerButton`.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
  reasonRequired,
  reasonLabel,
  disabled,
  testID = 'confirm-dialog',
  confirmTestID,
  cancelTestID,
  children,
}: {
  title?: string;
  message?: string;
  confirmLabel: string;
  /** Gets the trimmed reason (empty when none was asked for). */
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  busy?: boolean;
  /** Asks for a reason and keeps the confirm button off until one is written. */
  reasonRequired?: boolean;
  reasonLabel?: string;
  /** Other conditions that keep the confirm button off (a missing choice). */
  disabled?: boolean;
  testID?: string;
  /** Test ids of the two buttons when a screen keeps its own (`<testID>-yes` and `<testID>-no` otherwise). */
  confirmTestID?: string;
  cancelTestID?: string;
  /** More fields of the step (for example whom to hand work over to). */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const [reason, setReason] = useState('');
  const [shown, setShown] = useState(false);
  const missing = Boolean(reasonRequired) && reason.trim() === '';
  return (
    <Area name={testID}>
      <View
        testID={testID}
        role="alertdialog"
        aria-label={title ?? t('confirm.title')}
        style={{
          gap: space.sm,
          padding: space.md,
          borderRadius: radius.input,
          borderWidth: 1.5,
          borderColor: colors.error,
          backgroundColor: colors.surface,
        }}
      >
        <Text variant="label" accessibilityRole="header" aria-level={3} color={colors.error}>
          {title ?? t('confirm.title')}
        </Text>
        <Text>{message ?? t('confirm.body')}</Text>
        {children}
        {reasonRequired ? (
          <Field
            testID={`${testID}-reason`}
            label={reasonLabel ?? t('confirm.reason')}
            value={reason}
            onChangeText={setReason}
            {...(shown && missing ? { error: t('confirm.reasonMissing') } : {})}
          />
        ) : null}
        <DangerButton
          testID={confirmTestID ?? `${testID}-yes`}
          label={confirmLabel}
          loading={Boolean(busy)}
          disabled={Boolean(disabled)}
          onPress={() => {
            setShown(true);
            if (!missing) onConfirm(reason.trim().slice(0, 500));
          }}
        />
        <LinkButton
          testID={cancelTestID ?? `${testID}-no`}
          label={t('confirm.cancel')}
          onPress={onCancel}
        />
      </View>
    </Area>
  );
}

/**
 * A destructive action as one control: the red button, and on press the `ConfirmDialog` in its place. The action
 * runs only from the confirm, so no destructive button can act on its own.
 */
export function DangerAction({
  label,
  confirmLabel,
  testID,
  confirmTestID,
  accessibilityLabel,
  title,
  message,
  compact,
  disabled,
  busy,
  reasonRequired,
  reasonLabel,
  onConfirm,
  children,
}: {
  label: string;
  /** The label of the confirm button; the action's own label when none. */
  confirmLabel?: string;
  testID: string;
  /** Test id of the confirm button when a screen keeps its own. */
  confirmTestID?: string;
  accessibilityLabel?: string;
  title?: string;
  message?: string;
  compact?: boolean;
  disabled?: boolean;
  busy?: boolean;
  reasonRequired?: boolean;
  reasonLabel?: string;
  onConfirm: (reason: string) => void;
  children?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <DangerButton
        testID={testID}
        label={label}
        compact={Boolean(compact)}
        disabled={Boolean(disabled)}
        {...(accessibilityLabel ? { accessibilityLabel } : {})}
        onPress={() => setAsking(true)}
      />
    );
  }
  return (
    <ConfirmDialog
      testID={`confirm-${testID}`}
      confirmLabel={confirmLabel ?? label}
      {...(confirmTestID ? { confirmTestID } : {})}
      busy={busy}
      {...(title ? { title } : {})}
      {...(message ? { message } : {})}
      {...(reasonRequired ? { reasonRequired } : {})}
      {...(reasonLabel ? { reasonLabel } : {})}
      onCancel={() => setAsking(false)}
      onConfirm={(reason) => {
        setAsking(false);
        onConfirm(reason);
      }}
    >
      {children}
    </ConfirmDialog>
  );
}
