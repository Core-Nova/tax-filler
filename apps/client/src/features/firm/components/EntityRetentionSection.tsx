import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '../../../api/client';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import type { useCopy } from '../../../i18n/useCopy';
import {
  type ClientRetention,
  type EntityErasure,
  type EntityErasurePlan,
  type RetentionEntity,
  bodyOf,
  formOf,
  mayErase,
  retentionProblem,
  settingLine,
  sizeOf,
} from '../model/entityRetention';
import { Section } from './FileParts';

type Copy = ReturnType<typeof useCopy>;
type State =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'failed' }
  | { status: 'ready'; view: ClientRetention };

/** Reads the entities and their settings; off (404) or not a partner (403) hides the section. */
function useRetention(clientId: string) {
  const { api } = useFirm();
  const [state, setState] = useState<State>({ status: 'loading' });
  const generation = useRef(0);
  const reload = useCallback(() => {
    const mine = ++generation.current;
    Promise.resolve()
      .then(() => api.clientRetention(clientId))
      .then((view) => mine === generation.current && setState({ status: 'ready', view }))
      .catch((e: unknown) => {
        if (mine !== generation.current) return;
        const hidden = e instanceof ApiError && (e.status === 404 || e.status === 403);
        setState({ status: hidden ? 'hidden' : 'failed' });
      });
  }, [api, clientId]);
  useEffect(() => {
    reload();
    return () => {
      generation.current += 1;
    };
  }, [reload]);
  return { state, reload };
}

/** The entity's period and legal hold, edited in place. */
function SettingForm({
  clientId,
  entity,
  onSaved,
  copyOf,
}: {
  clientId: string;
  entity: RetentionEntity;
  onSaved: () => void;
  copyOf: Copy;
}) {
  const { api } = useFirm();
  const colors = useColors();
  const [form, setForm] = useState(() => formOf(entity.setting));
  const [problem, setProblem] = useState<string | null>(null);
  const id = entity.entityId;
  const save = useCallback(async () => {
    const parsed = bodyOf(form);
    if ('error' in parsed) return setProblem(parsed.error);
    setProblem(null);
    try {
      await api.setEntityRetention(clientId, id, parsed.body, entity.setting?.version);
      onSaved();
    } catch (e) {
      setProblem(retentionProblem(e));
    }
  }, [api, clientId, id, form, entity.setting?.version, onSaved]);
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID={`ret-closed-${id}`}
        label={copyOf('firm.ret.closedOn')}
        hint={copyOf('firm.ret.closedOnHint')}
        value={form.closedOn}
        onChangeText={(closedOn) => setForm((f) => ({ ...f, closedOn }))}
      />
      <Field
        testID={`ret-years-${id}`}
        label={copyOf('firm.ret.keepYears')}
        hint={copyOf('firm.ret.keepYearsHint')}
        keyboardType="number-pad"
        value={form.keepYears}
        onChangeText={(keepYears) => setForm((f) => ({ ...f, keepYears }))}
      />
      <LinkButton
        testID={`ret-hold-${id}`}
        align="flex-start"
        label={copyOf(form.legalHold ? 'firm.ret.holdOn' : 'firm.ret.holdOff')}
        onPress={() => setForm((f) => ({ ...f, legalHold: !f.legalHold }))}
      />
      <SecondaryButton
        testID={`ret-save-${id}`}
        label={copyOf('firm.ret.save')}
        onPress={() => void save()}
      />
      {problem ? (
        <Text testID={`ret-problem-${id}`} color={colors.error} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
    </View>
  );
}

/** What stays: up to when, and how many have no end date yet (V43; never why). */
function KeptLines({ kept, copyOf }: Readonly<{ kept: EntityErasurePlan['kept']; copyOf: Copy }>) {
  const colors = useColors();
  const values = { n: String(kept.files), date: kept.until ?? '' };
  return (
    <>
      <Text color={colors.textSecondary}>
        {copyOf(kept.until ? 'firm.ret.kept' : 'firm.ret.keptNoDate', values)}
      </Text>
      {kept.held ? (
        <Text color={colors.textSecondary} testID="ret-kept-held">
          {copyOf('firm.ret.keptHeld', { n: String(kept.held) })}
        </Text>
      ) : null}
    </>
  );
}

function PlanView({ plan, copyOf }: { plan: EntityErasurePlan; copyOf: Copy }) {
  const colors = useColors();
  const id = plan.entityId;
  return (
    <View style={{ gap: space.xs }} testID={`ret-plan-${id}`}>
      <Text testID={`ret-due-${id}`}>
        {copyOf('firm.ret.due', { n: String(plan.due.files), size: sizeOf(plan.due.bytes) })}
      </Text>
      {plan.kept.files > 0 ? <KeptLines kept={plan.kept} copyOf={copyOf} /> : null}
      {plan.items.map((item) => (
        <Text key={item.id} variant="caption" color={colors.textSecondary}>
          {`${item.name} · ${item.year}${item.kind ? ` · ${item.kind}` : ''}`}
        </Text>
      ))}
      {[...plan.blockers, ...plan.partial.map(() => 'work_unavailable')].map((code) => (
        <Text key={code} testID={`ret-blocker-${code}`} color={colors.warning}>
          {copyOf(`firm.ret.blocker.${code}`)}
        </Text>
      ))}
    </View>
  );
}

/** The dry run, then the deletion after a second press. */
function ErasurePanel({
  clientId,
  entityId,
  copyOf,
}: {
  clientId: string;
  entityId: string;
  copyOf: Copy;
}) {
  const { api } = useFirm();
  const colors = useColors();
  const [plan, setPlan] = useState<EntityErasurePlan | null>(null);
  const [done, setDone] = useState<EntityErasure | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const call = useCallback(
    async (erase: boolean) => {
      setBusy(true);
      setProblem(null);
      try {
        if (erase) setDone(await api.eraseEntity(clientId, entityId));
        setPlan(await api.entityErasurePlan(clientId, entityId));
      } catch (e) {
        setProblem(retentionProblem(e));
      } finally {
        setBusy(false);
        setConfirm(false);
      }
    },
    [api, clientId, entityId],
  );
  return (
    <View style={{ gap: space.sm }}>
      <SecondaryButton
        testID={`ret-dry-${entityId}`}
        label={copyOf('firm.ret.dryRun')}
        onPress={() => busy || void call(false)}
      />
      {busy ? <ActivityIndicator color={colors.brand} /> : null}
      {plan ? <PlanView plan={plan} copyOf={copyOf} /> : null}
      {plan && mayErase(plan) ? (
        <PrimaryButton
          testID={`ret-erase-${entityId}`}
          label={copyOf(confirm ? 'firm.ret.confirm' : 'firm.ret.erase', {
            n: String(plan.due.files),
          })}
          disabled={busy}
          onPress={() => (confirm ? void call(true) : setConfirm(true))}
        />
      ) : null}
      {done ? (
        <>
          <Text testID={`ret-done-${entityId}`} color={colors.success}>
            {copyOf('firm.ret.done', { n: String(done.files), date: done.at.slice(0, 10) })}
          </Text>
          <Announcement
            message={copyOf('firm.ret.done', { n: String(done.files), date: done.at.slice(0, 10) })}
          />
        </>
      ) : null}
      {problem ? (
        <Text testID={`ret-run-problem-${entityId}`} color={colors.error} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
    </View>
  );
}

function EntityCard({
  clientId,
  entity,
  onSaved,
  copyOf,
}: {
  clientId: string;
  entity: RetentionEntity;
  onSaved: () => void;
  copyOf: Copy;
}) {
  const colors = useColors();
  const [editing, setEditing] = useState(false);
  const line = settingLine(entity.setting);
  const id = entity.entityId;
  const saved = useCallback(() => {
    setEditing(false);
    onSaved();
  }, [onSaved]);
  return (
    <View
      style={{ gap: space.sm, paddingVertical: space.sm }}
      accessibilityRole="listitem"
      testID={`ret-entity-${id}`}
    >
      <Text variant="answer">
        {`${entity.name ?? id.slice(0, 8)}${entity.status ? ` · ${copyOf(`firm.ret.status.${entity.status}`)}` : ''}`}
      </Text>
      <Text testID={`ret-line-${id}`} color={colors.textSecondary}>
        {copyOf(line.key, line.values)}
        {entity.setting?.legalHold ? ` · ${copyOf('firm.ret.held')}` : ''}
      </Text>
      {editing ? (
        <SettingForm clientId={clientId} entity={entity} onSaved={saved} copyOf={copyOf} />
      ) : (
        <LinkButton
          testID={`ret-edit-${id}`}
          align="flex-start"
          label={copyOf('firm.ret.edit')}
          onPress={() => setEditing(true)}
        />
      )}
      <ErasurePanel clientId={clientId} entityId={id} copyOf={copyOf} />
    </View>
  );
}

/**
 * Retention and deletion per entity (AF28, partners, flag `firm.data_protection`): each entity's own period after its
 * closure and its legal hold, and the deletion of its files once retention has ended (a dry run first). Hidden while
 * the flag is off or for a member who is not a partner.
 */
export function EntityRetentionSection({ clientId, copyOf }: { clientId: string; copyOf: Copy }) {
  const colors = useColors();
  const { state, reload } = useRetention(clientId);
  if (state.status === 'hidden' || state.status === 'loading') return null;
  return (
    <Section
      id="off-retention"
      title={copyOf('firm.ret.title')}
      note={copyOf('firm.ret.note')}
      failed={state.status === 'failed'}
      onRetry={reload}
    >
      {state.status === 'ready' && state.view.entities.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.ret.none')}</Text>
      ) : null}
      {state.status === 'ready' && state.view.partial.length > 0 ? (
        <Text color={colors.warning}>
          {copyOf('firm.off.partial', { services: state.view.partial.join(', ') })}
        </Text>
      ) : null}
      <View accessibilityRole="list">
        {state.status === 'ready'
          ? state.view.entities.map((entity) => (
              <EntityCard
                key={entity.entityId}
                clientId={clientId}
                entity={entity}
                onSaved={reload}
                copyOf={copyOf}
              />
            ))
          : null}
      </View>
    </Section>
  );
}
