import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import {
  type TemplateForm,
  contentOf,
  errorKeyOf,
  formProblem,
  inputOf,
} from '../model/templateLibrary';
import { useTemplateChanges } from './useTemplateLibrary';

export interface SaveNotice {
  key: string;
  values?: Record<string, string>;
}

/**
 * Saving one template from the editor: a new template is created (and the editor closes), a saved one gets the next
 * version with `If-Match` on the version read; archiving and restoring close the editor. [shown] turns on the form's
 * problems once a save was tried; the refusal of the service is a [notice] with the text key.
 */
export function useTemplateSave(
  id: string | null,
  version: number | undefined,
  onDone: () => void,
) {
  const changes = useTemplateChanges();
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [shown, setShown] = useState(false);
  const { create, edit, archive, restore } = changes;

  const save = useCallback(
    (form: TemplateForm, unknown: string[]) => {
      setShown(true);
      setNotice(null);
      if (formProblem(form) || unknown.length > 0) return;
      if (id && version !== undefined) {
        const body = { name: form.name.trim(), content: contentOf(form) };
        edit.mutate(
          { id, version, body },
          {
            onSuccess: (t) =>
              setNotice({ key: 'firm.tplib.saved', values: { version: String(t.version) } }),
            onError: (e) => setNotice({ key: errorKeyOf(errorCodeOf(e)) }),
          },
        );
      } else {
        create.mutate(inputOf(form), {
          onSuccess: onDone,
          onError: (e) => setNotice({ key: errorKeyOf(errorCodeOf(e)) }),
        });
      }
    },
    [id, version, edit, create, onDone],
  );

  const change = useCallback(
    (archived: boolean) => {
      if (!id) return;
      (archived ? restore : archive).mutate(id, {
        onSuccess: onDone,
        onError: (e) => setNotice({ key: errorKeyOf(errorCodeOf(e)) }),
      });
    },
    [id, archive, restore, onDone],
  );

  return { save, change, notice, shown, busy: create.isPending || edit.isPending };
}
