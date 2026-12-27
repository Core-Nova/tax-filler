import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { HistoryLines } from '../../accounting/components/HistoryLines';
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import { canWritePayroll } from '../model/access';
import { fullName } from '../model/names';
import { FACTS } from '../model/personDraft';
import type { PayrollLayout, Person } from '../model/types';
import { ContractForm } from './ContractForm';
import { ContractView } from './ContractView';
import { CutNote, PayrollNoticeLine } from './PayrollParts';
import { PersonForm } from './PersonForm';

function PersonFacts({ person }: Readonly<{ person: Person }>) {
  const copyOf = useCopy();
  const { data } = person;
  const facts = FACTS.filter((name) => data[name]);
  return (
    <View style={{ gap: space.xs }} testID="payroll-person-facts">
      <Fact
        label={copyOf(
          data.identifierKind
            ? `firm.payroll.person.kind.${data.identifierKind}`
            : 'firm.payroll.person.identifier',
        )}
        value={data.identifierMasked ?? copyOf('firm.payroll.person.identifier.none')}
        testID="payroll-person-masked"
      />
      <Fact
        label={copyOf('firm.payroll.person.birthGroup')}
        value={copyOf(`firm.payroll.person.birthGroup.${data.birthGroup}`)}
      />
      {facts.length > 0 ? (
        <Fact
          label={copyOf('firm.payroll.person.facts')}
          value={facts.map((f) => copyOf(`firm.payroll.person.fact.${f}`)).join(', ')}
        />
      ) : null}
      {data.notes ? <Fact label={copyOf('firm.payroll.person.notes')} value={data.notes} /> : null}
    </View>
  );
}

/** Editing, the history and the archive of the person; a person with contracts in use is archived by the service or not at all. */
function PersonActions({
  person,
  onEdit,
  onChanged,
}: Readonly<{ person: Person; onEdit: () => void; onChanged: () => void }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const { memberName } = useDirectory();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [history, setHistory] = useState(false);
  const move = useCallback(
    async (to: string) => {
      const done = await run(() => api.movePerson(person.id, to, person.version));
      if (done) onChanged();
    },
    [run, api, person.id, person.version, onChanged],
  );
  const moves = person.actions.filter((a) => a.kind === 'transition');
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {canWritePayroll(me) ? (
          <>
            <ChipButton
              testID="payroll-person-edit"
              label={copyOf('firm.payroll.person.edit')}
              onPress={onEdit}
            />
            {moves.map((a) => (
              <ChipButton
                key={a.key}
                testID={`payroll-person-move-${a.key}`}
                label={a.label ?? copyOf('firm.payroll.person.move')}
                disabled={calls.busy}
                onPress={() => {
                  fire(move(a.to ?? a.key));
                }}
              />
            ))}
          </>
        ) : null}
        <ChipButton
          testID="payroll-person-history"
          label={copyOf('firm.payroll.section.history')}
          selected={history}
          onPress={() => {
            setHistory((now) => !now);
          }}
        />
      </View>
      <PayrollNoticeLine
        notice={calls.notice}
        onReload={onChanged}
        testID="payroll-person-move-notice"
      />
      {history ? (
        <HistoryLines
          scope="payroll"
          load={() => api.historyOf('people', person.id)}
          loadKey={`${person.id}:${String(person.version)}`}
          memberName={memberName}
        />
      ) : null}
    </View>
  );
}

function Contracts({
  personId,
  layout,
  startNew,
}: Readonly<{ personId: string; layout: PayrollLayout | null; startNew: boolean }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const { state, reload } = useLoad(() => api.contracts({ person: personId }), personId);
  const [adding, setAdding] = useState(startNew);
  const saved = useCallback(() => {
    setAdding(false);
    reload();
  }, [reload]);
  if (adding) {
    return (
      <ContractForm
        personId={personId}
        contract={null}
        layout={layout}
        onSaved={saved}
        onCancel={() => {
          setAdding(false);
        }}
      />
    );
  }
  return (
    <LoadGate load={state} onRetry={reload}>
      {({ items, truncated }) => (
        <View style={{ gap: space.md }}>
          {items.length === 0 ? (
            <Text testID="payroll-contracts-empty">{copyOf('firm.payroll.contracts.empty')}</Text>
          ) : null}
          {items.map((c) => (
            <ContractView
              key={`${c.id}:${String(c.version)}`}
              contract={c}
              layout={layout}
              onChanged={reload}
            />
          ))}
          <CutNote cut={truncated} />
          {canWritePayroll(me) ? (
            <SecondaryButton
              testID="payroll-contract-add"
              label={copyOf('firm.payroll.contract.add')}
              onPress={() => {
                setAdding(true);
              }}
            />
          ) : null}
        </View>
      )}
    </LoadGate>
  );
}

/** One person of the employer: the facts with the number masked, and the contracts. `startNew` goes on with the contract of a new person. */
export function PersonPanel({
  entityId,
  personId,
  layout,
  startNew,
  onBack,
  onChanged,
}: Readonly<{
  entityId: string;
  personId: string;
  layout: PayrollLayout | null;
  startNew: boolean;
  onBack: () => void;
  onChanged: () => void;
}>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.person(personId), personId);
  const [editing, setEditing] = useState(false);
  const changed = useCallback(() => {
    setEditing(false);
    reload();
    onChanged();
  }, [reload, onChanged]);
  return (
    <View style={{ gap: space.md }} testID="payroll-person">
      <LinkButton
        align="flex-start"
        testID="payroll-person-back"
        label={copyOf('firm.payroll.people.back')}
        onPress={onBack}
      />
      <LoadGate load={state} onRetry={reload}>
        {(person) =>
          editing ? (
            <PersonForm
              entityId={entityId}
              person={person}
              onSaved={changed}
              onCancel={() => {
                setEditing(false);
              }}
            />
          ) : (
            <View style={{ gap: space.md }}>
              <Text variant="answer" accessibilityRole="header" aria-level={3}>
                {fullName(person.data)}
              </Text>
              <PersonFacts person={person} />
              <PersonActions
                key={person.version}
                person={person}
                onEdit={() => {
                  setEditing(true);
                }}
                onChanged={changed}
              />
              <Contracts personId={personId} layout={layout} startNew={startNew} />
            </View>
          )
        }
      </LoadGate>
    </View>
  );
}
