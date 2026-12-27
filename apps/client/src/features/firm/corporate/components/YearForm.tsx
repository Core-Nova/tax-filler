import { useCallback, useMemo } from 'react';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { useFirm } from '../../hooks/FirmProvider';
import { fire } from '../../accounting/hooks/useCalls';
import { isEditable } from '../model/access';
import { useCorporateApi, useCorporateCalls } from '../hooks/useCorporateApi';
import type { YearData } from '../hooks/useYear';
import type { Values } from '../model/drafts';
import { FORMS, type StoredForm, draftsOf, patchOf } from '../model/forms';
import type { CorporateLayout } from '../model/types';
import type { CorporateSection } from '../model/year';
import { DraftForm, type DraftMemory, type FormWords } from './DraftForm';

/** What every section of the workspace works with. */
export interface YearWork extends YearData {
  layout: CorporateLayout;
  reload: () => void;
  /** Goes up with every read, so the parts that load on their own follow. */
  stamp: number;
  onGo: (section: CorporateSection) => void;
  memory: DraftMemory;
}

/** A form on the stored year: saving sends its parts as one merge patch on the version that was read. */
export function YearForm({
  work,
  form,
  words,
}: Readonly<{ work: YearWork; form: StoredForm; words?: FormWords }>) {
  const api = useCorporateApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const { lang } = useI18n();
  const calls = useCorporateCalls();
  const { run } = calls;
  const { reload } = work;
  const { id, version, data } = work.view.year;
  const initial = useMemo(() => draftsOf(form, data, lang), [form, data, lang]);
  const save = useCallback(
    async (values: Values) => {
      const done = await run(() => api.edit(id, patchOf(form, values), version));
      if (done) reload();
    },
    [run, api, id, form, version, reload],
  );
  return (
    <DraftForm
      key={version}
      id={`corp-${form}`}
      parts={FORMS[form]}
      initial={initial}
      submitLabel={copyOf('firm.corp.save')}
      editable={isEditable(work.view.year, me)}
      busy={calls.busy}
      notice={calls.notice}
      onReload={reload}
      memory={work.memory}
      {...(words ? { words } : {})}
      onSubmit={(values) => {
        fire(save(values));
      }}
    />
  );
}
