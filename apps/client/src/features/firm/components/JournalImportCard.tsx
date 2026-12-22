import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../api/query/useLoad';
import { PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { type JournalNotice, fire, useJournalCalls } from '../hooks/useJournalCalls';
import {
  type DraftRow,
  type JournalImport,
  draftOf,
  draftProblem,
  isDirty,
  journalFileProblem,
  rowsOf,
  withUnmapped,
} from '../model/journal';
import { Section } from './FileParts';
import { JournalLines, JournalList } from './JournalImports';
import { JournalMapping } from './JournalMapping';
import { JournalPreview } from './JournalPreview';

interface Scope {
  clientId: string;
  entityId: string | undefined;
}

type Calls = ReturnType<typeof useJournalCalls>;

/** A refused call as a sentence, with the issues the service listed for a refused file (row, column, code; no cell text). */
function NoticeLine({ notice }: Readonly<{ notice: JournalNotice | null }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  const issues = notice.problem.issues;
  return (
    <View style={{ gap: space.xs }} accessibilityRole="alert" testID="journal-notice">
      <Text color={colors.error}>{copyOf(notice.key, notice.values)}</Text>
      {issues.length > 0 ? <Text>{copyOf('firm.journal.issues')}</Text> : null}
      {issues.map((i, n) => (
        <Text
          key={`${String(i.row)}:${i.column}:${i.code}`}
          variant="caption"
          testID={`journal-issue-${String(n)}`}
        >
          {i.row === 0
            ? copyOf('firm.journal.issue.file', { code: i.code })
            : copyOf('firm.journal.issue', { row: String(i.row), column: i.column, code: i.code })}
        </Text>
      ))}
    </View>
  );
}

/** The mapping of the entity: read, edited as a table, saved with the version read; a conflict reads it again. */
function useMapping({ clientId, entityId }: Scope, calls: Calls) {
  const { api } = useFirm();
  const load = useLoad(
    () => api.accountMapping(clientId, entityId),
    `${clientId}:${entityId ?? ''}`,
  );
  const { reload } = load;
  const mapping = load.state.status === 'ready' ? load.state.data : null;
  const [draft, setDraft] = useState<DraftRow[]>([]);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (mapping) setDraft(draftOf(mapping));
  }, [mapping]);
  const save = useCallback(async () => {
    if (!mapping) return;
    const result = await calls.run(() =>
      api.saveAccountMapping(clientId, entityId, rowsOf(draft), mapping.version),
    );
    if (!result) return;
    setSaved(result.ok);
    if (result.ok || result.problem.code === 'record_changed') reload();
  }, [api, calls, clientId, entityId, draft, reload, mapping]);
  return { mapping, draft, setDraft, save, saved, setSaved };
}

function UploadButton({
  scope,
  calls,
  onPreview,
}: Readonly<{ scope: Scope; calls: Calls; onPreview: (item: JournalImport) => void }>) {
  const copyOf = useCopy();
  const platform = usePlatform();
  const { api } = useFirm();
  const pick = useCallback(async () => {
    const file = await platform.files.pickFile({
      accept: ['text/csv', 'application/vnd.ms-excel', 'text/plain'],
    });
    if (!file) return;
    const refused = journalFileProblem(file);
    if (refused) {
      calls.say(`firm.journal.refused.${refused}`);
      return;
    }
    const result = await calls.run(() =>
      api.previewJournalImport(scope.clientId, scope.entityId, file.blob),
    );
    if (result?.ok) onPreview(result.value);
  }, [platform, calls, api, scope, onPreview]);
  return (
    <PrimaryButton
      testID="journal-pick"
      label={copyOf(calls.busy ? 'firm.journal.working' : 'firm.journal.pick')}
      disabled={calls.busy}
      onPress={() => {
        fire(pick());
      }}
    />
  );
}

interface ActionsProps {
  calls: Calls;
  current: JournalImport | null;
  added: boolean;
  onCurrent: (item: JournalImport | null) => void;
  onChanged: () => void;
  onAddUnmapped: () => void;
}

/** Confirm and Discard of the import that is open (each asks first; neither can be repeated while one runs). */
function Actions({
  calls,
  current,
  added,
  onCurrent,
  onChanged,
  onAddUnmapped,
}: Readonly<ActionsProps>) {
  const { api } = useFirm();
  const confirm = useCallback(async () => {
    if (!current) return;
    const result = await calls.run(() => api.confirmJournalImport(current.id));
    if (!result?.ok) return;
    onCurrent(result.value);
    onChanged();
  }, [api, calls, current, onCurrent, onChanged]);
  const discard = useCallback(async () => {
    if (!current) return;
    const result = await calls.run(() => api.discardJournalImport(current.id));
    if (!result?.ok) return;
    onCurrent(null);
    onChanged();
  }, [api, calls, current, onCurrent, onChanged]);
  if (!current) return null;
  return (
    <JournalPreview
      item={current}
      busy={calls.busy}
      added={added}
      onAddUnmapped={onAddUnmapped}
      onConfirm={() => {
        fire(confirm());
      }}
      onDiscard={() => {
        fire(discard());
      }}
      onClose={() => {
        onCurrent(null);
      }}
    />
  );
}

function JournalBody(scope: Readonly<Scope>) {
  const copyOf = useCopy();
  const calls = useJournalCalls();
  const map = useMapping(scope, calls);
  const { setSaved, setDraft, draft } = map;
  const [current, setCurrent] = useState<JournalImport | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [added, setAdded] = useState(false);
  const refresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);
  const preview = useCallback(
    (item: JournalImport) => {
      setSaved(false);
      setAdded(false);
      setCurrent(item);
      refresh();
    },
    [refresh, setSaved],
  );
  const addUnmapped = useCallback(() => {
    setDraft(withUnmapped(draft, current?.unmappedAccounts ?? []));
    setAdded(true);
  }, [current, draft, setDraft]);
  const problem = draftProblem(draft);
  return (
    <View style={{ gap: space.md }}>
      {map.mapping ? (
        <JournalMapping
          draft={draft}
          version={map.mapping.version}
          problem={problem}
          busy={calls.busy}
          dirty={isDirty(draft, map.mapping) && problem === null}
          onChange={setDraft}
          onSave={() => {
            fire(map.save());
          }}
        />
      ) : null}
      {map.saved ? (
        <View accessibilityLiveRegion="polite">
          <Text testID="journal-map-saved">{copyOf('firm.journal.map.saved')}</Text>
        </View>
      ) : null}
      <UploadButton scope={scope} calls={calls} onPreview={preview} />
      <NoticeLine notice={calls.notice} />
      <Actions
        calls={calls}
        current={current}
        added={added}
        onCurrent={setCurrent}
        onChanged={refresh}
        onAddUnmapped={addUnmapped}
      />
      {current ? <JournalLines importId={current.id} /> : null}
      <JournalList {...scope} refreshKey={refreshKey} onOpen={setCurrent} />
    </View>
  );
}

/**
 * The journal import of a client file (AF41, flag `firm.journal_import`; absent while it is off, and document-service
 * answers 404 for a firm it is off for): the account mapping, a CSV upload that makes a preview, Confirm and Discard,
 * and the earlier imports with their lines. Nothing is booked before a person confirms.
 */
export function JournalImportCard(scope: Readonly<Scope>) {
  const copyOf = useCopy();
  const on = useFlag('firm.journal_import');
  if (!on) return null;
  return (
    <Section
      id="client-journal"
      title={copyOf('firm.journal.card')}
      note={copyOf('firm.journal.help')}
    >
      <JournalBody key={`${scope.clientId}:${scope.entityId ?? ''}`} {...scope} />
    </Section>
  );
}
