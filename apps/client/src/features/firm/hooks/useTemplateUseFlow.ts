import type { FirmTemplate } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { contextOf, errorKeyOf } from '../model/templateLibrary';
import { useFirm } from './FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useTemplateList, useTemplateUse, useTemplateUses } from './useTemplateLibrary';

/** The name of a client group from its record, for `{client.name}`; empty until it is read or when it cannot be. */
function useClientName(clientId: string | undefined): string {
  const { api } = useFirm();
  const [name, setName] = useState('');
  useEffect(() => {
    if (!clientId) return;
    let live = true;
    api
      .get('clients', clientId)
      .then((record) => live && setName(String(record.data.name ?? '')))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, clientId]);
  return name;
}

/**
 * Using a template on a job (AF38): the active templates, the one picked and its preview for the job, and the three
 * things to do with it: use it (tasks, checklist steps, a request), or make a draft e-mail of a message. [line] is the
 * last outcome as text; [hidden] is true when the library is off (the service answers 404).
 */
export function useTemplateUseFlow(jobId: string, clientId: string | undefined) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [shown, setShown] = useState(false);
  const [picked, setPicked] = useState<FirmTemplate | null>(null);
  const [to, setTo] = useState('');
  const [line, setLine] = useState<string | null>(null);
  const list = useTemplateList('', 'active', shown);
  const uses = useTemplateUses(jobId);
  const use = useTemplateUse(jobId);
  const clientName = useClientName(shown ? clientId : undefined);
  const context = contextOf({ clientName, senderName: me.displayName, firmName: me.firm?.name });
  const pick = useCallback(
    (template: FirmTemplate) => {
      setPicked(template);
      setLine(null);
      use.render.mutate(
        { templateId: template.id, body: { context } },
        { onError: (e) => setLine(copyOf(errorKeyOf(errorCodeOf(e)))) },
      );
    },
    [use.render, context, copyOf],
  );
  const apply = useCallback(
    () =>
      picked &&
      use.apply.mutate(
        { templateId: picked.id, body: { context } },
        {
          onSuccess: (done) =>
            setLine(
              copyOf(`firm.tplib.applied.${done.kind}`, {
                count: String(done.kind === 'checklist' ? done.stepsAdded : done.taskIds.length),
              }),
            ),
          onError: (e) => setLine(copyOf(errorKeyOf(errorCodeOf(e)))),
        },
      ),
    [picked, use.apply, context, copyOf],
  );
  const draft = useCallback(
    () =>
      picked &&
      use.draftMail.mutate(
        { templateId: picked.id, body: { context, to: [to.trim()] } },
        {
          onSuccess: () => setLine(copyOf('firm.tplib.use.drafted')),
          onError: (e) => setLine(copyOf(errorKeyOf(errorCodeOf(e)))),
        },
      ),
    [picked, use.draftMail, context, to, copyOf],
  );

  return {
    shown,
    open: useCallback(() => setShown(true), []),
    picked,
    to,
    setTo,
    line,
    templates: list.data?.items,
    uses: uses.data?.items ?? [],
    rendered: use.render.data,
    applying: use.apply.isPending,
    drafting: use.draftMail.isPending,
    hidden: hasStatus(uses.error, 404),
    pick,
    apply,
    draft,
  };
}
