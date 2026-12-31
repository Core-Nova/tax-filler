import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { useLoad } from '../../../api/query/useLoad';
import { Announcement } from '../../../components/announcer';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { can, titleOf, useDirectory, useFirm } from '../../firm/components/FirmAccess';
import { ChipButton } from '../../firm/components/FirmParts';
import { type PublicPageSettingsApi, usePublicPageSettingsApi } from '../api/publicPageSettingsApi';
import {
  type PublicPage,
  type PublicPageForm,
  formOf,
  localProblem,
  missingKeys,
  problemKey,
  updateOf,
} from '../model/publicPage';
import { PublicPageFields, type Choice } from './PublicPageFields';

function useServices(): Choice[] {
  const { api } = useFirm();
  const [items, setItems] = useState<Choice[]>([]);
  useEffect(() => {
    let alive = true;
    api
      .list('services', { limit: 100 })
      .then((page) => {
        if (alive) setItems(page.items.map((s) => ({ value: s.id, label: titleOf(s) })));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);
  return items;
}

/** Editing state of the page: the form, the save, and the problem or the "saved" line. */
function useEditor(
  api: PublicPageSettingsApi,
  page: PublicPage,
  onSaved: (page: PublicPage) => void,
) {
  const [form, setForm] = useState<PublicPageForm>(() => formOf(page));
  const [version, setVersion] = useState(page.version);
  const [stored, setStored] = useState(page);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const change = useCallback((patch: Partial<PublicPageForm>) => {
    setSaved(false);
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const local = localProblem(form);
    setProblem(local);
    if (local) return;
    setBusy(true);
    try {
      const next = await api.save(updateOf(form), version);
      setVersion(next.version);
      setStored(next);
      setForm(formOf(next));
      setSaved(true);
      onSaved(next);
    } catch (e) {
      setProblem(problemKey(e instanceof ApiError ? e.code : 'generic'));
    } finally {
      setBusy(false);
    }
  }, [api, form, version, onSaved]);
  return { form, stored, busy, problem, saved, change, save };
}

function Status({
  problem,
  saved,
  onReload,
}: Readonly<{ problem: string | null; saved: boolean; onReload: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (problem) {
    return (
      <View style={{ gap: space.sm }}>
        <Text testID="pp-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(`firm.pp.problem.${problem}`)}
        </Text>
        {problem === 'record_changed' ? (
          <ChipButton testID="pp-reload" label={copyOf('firm.pp.reload')} onPress={onReload} />
        ) : null}
      </View>
    );
  }
  if (!saved) return null;
  return (
    <>
      <Text testID="pp-saved" variant="caption">
        {copyOf('firm.pp.saved')}
      </Text>
      <Announcement message={copyOf('firm.pp.saved')} />
    </>
  );
}

/** An open page that the public cannot read says what is missing (V47). */
function NotServed({ page }: Readonly<{ page: PublicPage }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!page.enabled || page.served) return null;
  return (
    <View style={{ gap: space.xs }} testID="pp-not-served">
      <Text color={colors.warning}>{copyOf('firm.pp.notServed')}</Text>
      {missingKeys(page).map((key) => (
        <Text key={key}>{copyOf(key)}</Text>
      ))}
    </View>
  );
}

function PageEditor({
  api,
  page,
  onReload,
}: Readonly<{ api: PublicPageSettingsApi; page: PublicPage; onReload: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  const services = useServices();
  const mayEdit = can(me, 'firm.manage');
  const people = useMemo(
    () =>
      directory.people
        .filter((p) => !directory.inactive.has(p.id))
        .map((p) => ({ value: p.id, label: p.name })),
    [directory.people, directory.inactive],
  );
  const noop = useCallback(() => undefined, []);
  const editor = useEditor(api, page, noop);
  return (
    <View style={{ gap: space.sm }} testID="public-page-settings">
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.pp.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.pp.note')}
      </Text>
      <NotServed page={editor.stored} />
      <PublicPageFields
        form={editor.form}
        services={services}
        people={people}
        disabled={!mayEdit}
        onChange={editor.change}
      />
      {mayEdit ? (
        <PrimaryButton
          testID="pp-save"
          label={copyOf('firm.pp.save')}
          loading={editor.busy}
          onPress={() => {
            void editor.save();
          }}
        />
      ) : (
        <Text testID="pp-readonly" variant="caption" color={colors.textSecondary}>
          {copyOf('firm.pp.readonly')}
        </Text>
      )}
      <Status problem={editor.problem} saved={editor.saved} onReload={onReload} />
    </View>
  );
}

function CardBody({ api }: Readonly<{ api: PublicPageSettingsApi }>) {
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.read());
  // the page is read again after a conflict: a new key remounts the editor with the stored page
  const [round, setRound] = useState(0);
  const again = useCallback(() => {
    reload();
    setRound((n) => n + 1);
  }, [reload]);
  if (state.status === 'loading') return null;
  if (state.status === 'error') {
    return /not_found$/.test(state.code) ? null : (
      <Card>
        <Text testID="pp-load-failed" accessibilityRole="alert">
          {copyOf('firm.pp.loadFailed')}
        </Text>
      </Card>
    );
  }
  return (
    <Card>
      <PageEditor
        key={`${String(round)}:${String(state.data.version)}`}
        api={api}
        page={state.data}
        onReload={again}
      />
    </Card>
  );
}

function WithHttpApi() {
  return <CardBody api={usePublicPageSettingsApi()} />;
}

/** The firm's public page on the portal settings tab (AF56, flag `portal.public_page`; off: nothing is shown). */
export function PublicPageCard({ api }: Readonly<{ api?: PublicPageSettingsApi }>) {
  const on = useFlag('portal.public_page');
  if (!on) return null;
  return api ? <CardBody api={api} /> : <WithHttpApi />;
}
