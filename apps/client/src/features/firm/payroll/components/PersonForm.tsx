import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { fire } from '../../accounting/hooks/useCalls';
import { Caption, ChoiceRow, MultiChoiceRow } from '../../components/FileParts';
import { toggledId } from '../../model/clientFile';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import {
  BIRTH_GROUPS,
  FACTS,
  IDENTIFIER_KINDS,
  type PersonDraft,
  type PersonProblem,
  personCreate,
  personDraft,
  personPatch,
  personProblem,
} from '../model/personDraft';
import type { Person } from '../model/types';
import { Hint, PayrollNoticeLine } from './PayrollParts';

type FieldsProps = Readonly<{
  draft: PersonDraft;
  set: (patch: Partial<PersonDraft>) => void;
  problem: PersonProblem | null;
}>;

function NameFields({ draft, set, problem }: FieldsProps) {
  const copyOf = useCopy();
  return (['firstName', 'middleName', 'lastName'] as const).map((name) => (
    <Field
      key={name}
      testID={`payroll-person-${name}`}
      label={copyOf(`firm.payroll.person.${name}`)}
      value={draft[name]}
      maxLength={100}
      autoComplete="off"
      onChangeText={(value) => {
        set({ [name]: value });
      }}
      {...(problem === name ? { error: copyOf('firm.payroll.wrong.required') } : {})}
    />
  ));
}

/** The number is typed once. It is never shown in full again, so a person who has one can only replace it. */
function NumberFields({ draft, set, problem, masked }: FieldsProps & { masked: string | null }) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.payroll.person.identifierKind')} />
      <ChoiceRow
        id="payroll-person-identifierKind"
        choices={IDENTIFIER_KINDS.map((k) => ({
          value: k,
          label: copyOf(`firm.payroll.person.kind.${k}`),
        }))}
        value={draft.identifierKind}
        onChange={(kind) => {
          set({
            identifierKind: IDENTIFIER_KINDS.find((k) => k === kind) ?? draft.identifierKind,
          });
        }}
      />
      <Field
        testID="payroll-person-identifier"
        label={copyOf('firm.payroll.person.identifier')}
        hint={
          masked
            ? copyOf('firm.payroll.person.identifier.keep', { masked })
            : copyOf('firm.payroll.person.identifier.hint')
        }
        value={draft.identifier}
        inputMode="numeric"
        maxLength={10}
        autoComplete="off"
        onChangeText={(identifier) => {
          set({ identifier });
        }}
        {...(problem === 'identifier'
          ? { error: copyOf('firm.payroll.person.identifier.wrong') }
          : {})}
      />
    </>
  );
}

function OtherFields({ draft, set, problem }: FieldsProps) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.payroll.person.birthGroup')} />
      <ChoiceRow
        id="payroll-person-birthGroup"
        choices={BIRTH_GROUPS.map((g) => ({
          value: g,
          label: copyOf(`firm.payroll.person.birthGroup.${g}`),
        }))}
        value={draft.birthGroup}
        onChange={(group) => {
          set({ birthGroup: BIRTH_GROUPS.find((g) => g === group) ?? '' });
        }}
      />
      {problem === 'birthGroup' ? (
        <Text accessibilityRole="alert">{copyOf('firm.payroll.wrong.required')}</Text>
      ) : null}
      <Caption text={copyOf('firm.payroll.person.facts')} />
      <MultiChoiceRow
        id="payroll-person-fact"
        choices={FACTS.map((f) => ({ value: f, label: copyOf(`firm.payroll.person.fact.${f}`) }))}
        values={draft.facts}
        onToggle={(name) => {
          const facts = toggledId(draft.facts, name);
          set({ facts: FACTS.filter((f) => facts.includes(f)) });
        }}
      />
      <Field
        testID="payroll-person-notes"
        label={copyOf('firm.payroll.person.notes')}
        hint={copyOf('firm.payroll.person.notes.hint')}
        value={draft.notes}
        maxLength={1000}
        multiline
        onChangeText={(notes) => {
          set({ notes });
        }}
      />
    </>
  );
}

/** A person of an employer: names, the number that is entered once, and what changes the pay. Never a diagnosis. */
export function PersonForm({
  entityId,
  person,
  onSaved,
  onCancel,
}: Readonly<{
  entityId: string;
  person: Person | null;
  onSaved: (person: Person) => void;
  onCancel: () => void;
}>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => personDraft(person));
  const [problem, setProblem] = useState<PersonProblem | null>(null);
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<PersonDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const found = personProblem(draft);
    setProblem(found);
    if (found) return;
    const done = await run(() =>
      person
        ? api.edit('people', person.id, personPatch(draft), person.version)
        : api.create('people', personCreate(draft, entityId), key.current),
    );
    if (done) onSaved(done.value);
  }, [draft, person, entityId, run, api, onSaved]);
  const fields = { draft, set, problem };
  return (
    <View style={{ gap: space.md }} testID="payroll-person-form">
      <NameFields {...fields} />
      <NumberFields {...fields} masked={person?.data.identifierMasked ?? null} />
      <OtherFields {...fields} />
      <Hint>{copyOf('firm.payroll.person.privacy')}</Hint>
      <PayrollNoticeLine notice={calls.notice} testID="payroll-person-notice" />
      <PrimaryButton
        testID="payroll-person-save"
        label={copyOf(person ? 'firm.payroll.save' : 'firm.payroll.person.next')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <LinkButton
        testID="payroll-person-cancel"
        label={copyOf('firm.payroll.cancel')}
        onPress={onCancel}
      />
    </View>
  );
}
