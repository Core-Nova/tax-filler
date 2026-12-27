import { useState } from 'react';
import { DangerButton } from '../../../../components/buttons';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { Field } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { parseDay } from '../../accounting/model/days';

/**
 * A step back that needs a reason and a day. The confirm button stays off while the day is not one: a mistyped day is never
 * taken for "no day". With `optional` an empty day is allowed and comes back as null.
 */
export function DatedAction({
  id,
  text,
  start = '',
  optional = false,
  busy,
  onConfirm,
}: Readonly<{
  id: string;
  /** The copy key of the button; `.what`, `.day` and `.day.hint` follow it. */
  text: string;
  start?: string;
  optional?: boolean;
  busy: boolean;
  onConfirm: (reason: string, day: string | null) => void;
}>) {
  const copyOf = useCopy();
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState(start);
  const parsed = parseDay(day);
  const wrong = !parsed && !(optional && day.trim() === '');
  if (!asking) {
    return (
      <DangerButton
        compact
        testID={id}
        label={copyOf(text)}
        disabled={busy}
        onPress={() => {
          setAsking(true);
        }}
      />
    );
  }
  return (
    <ConfirmDialog
      testID={`confirm-${id}`}
      message={copyOf(`${text}.what`)}
      confirmLabel={copyOf(text)}
      reasonRequired
      busy={busy}
      disabled={wrong}
      onCancel={() => {
        setAsking(false);
      }}
      onConfirm={(reason) => {
        setAsking(false);
        onConfirm(reason, parsed);
      }}
    >
      <Field
        testID={`${id}-day`}
        label={copyOf(`${text}.day`)}
        hint={copyOf(`${text}.day.hint`)}
        value={day}
        onChangeText={setDay}
        {...(wrong ? { error: copyOf('firm.books.wrong.date') } : {})}
      />
    </ConfirmDialog>
  );
}
