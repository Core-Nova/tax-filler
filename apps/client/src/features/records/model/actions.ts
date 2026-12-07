import type { RecordAction } from '@taxfiller/api-types';

export interface ActionButton {
  key: string;
  kind: RecordAction['kind'];
  label: string | undefined;
  /** Copy key used when the server sent no label. */
  labelKey: string;
  input: string[];
  to: string | undefined;
}

const ORDER: Record<string, number> = { transition: 0, command: 1, delete: 2 };

/** Buttons to show: transitions, then commands, then delete; `edit` is the panel's own Edit button. */
export function actionButtons(actions: RecordAction[]): ActionButton[] {
  return actions
    .filter((a) => a.kind in ORDER)
    .map((a, index) => ({ a, index }))
    .sort((x, y) => (ORDER[x.a.kind] ?? 9) - (ORDER[y.a.kind] ?? 9) || x.index - y.index)
    .map(({ a }) => ({
      key: a.key,
      kind: a.kind,
      label: a.label,
      labelKey: `record.action.${a.key}`,
      input: a.input ?? [],
      to: a.to,
    }));
}

/** True when the record may be edited in place (the server offers an `edit` action). */
export const canEdit = (actions: RecordAction[]): boolean => actions.some((a) => a.kind === 'edit');
