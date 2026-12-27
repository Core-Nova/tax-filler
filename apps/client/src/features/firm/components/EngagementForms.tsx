import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import {
  type EngagementForm,
  type ProposalForm,
  RECURRENCES,
  type ServiceForm,
  currencyOf,
  engagementBody,
  engagementProblem,
  formTotal,
  moneyLine,
  proposalBody,
  proposalProblem,
  serviceBody,
  serviceProblem,
} from '../model/engagements';
import { Caption, type Choice, ChoiceRow } from './FileParts';

type Submit = (body: Record<string, unknown>) => Promise<boolean>;

const SERVICE_START: ServiceForm = {
  key: '',
  name: '',
  recurrence: 'yearly',
  amount: '',
  currency: 'EUR',
};

/** A new catalogue entry: key, name, recurrence and an optional default fee (firm.manage). */
export function ServiceFormView({ busy, onSubmit }: { busy: boolean; onSubmit: Submit }) {
  const copyOf = useCopy();
  const [form, setForm] = useState<ServiceForm>(SERVICE_START);
  const [shown, setShown] = useState(false);
  const problem = shown ? serviceProblem(form) : null;
  const set = useCallback(
    (patch: Partial<ServiceForm>) => setForm((f) => ({ ...f, ...patch })),
    [],
  );
  return (
    <View style={{ gap: space.sm }} testID="service-form">
      <Field
        testID="service-key"
        label={copyOf('firm.eng.service.key')}
        value={form.key}
        onChangeText={(key) => set({ key })}
        autoCapitalize="none"
        {...(problem === 'key' ? { error: copyOf('firm.eng.service.keyInvalid') } : {})}
      />
      <Field
        testID="service-name"
        label={copyOf('firm.eng.service.name')}
        value={form.name}
        onChangeText={(name) => set({ name })}
        {...(problem === 'name' ? { error: copyOf('firm.eng.service.nameMissing') } : {})}
      />
      <ChoiceRow
        id="service-recurrence"
        choices={RECURRENCES.map((r) => ({ value: r, label: copyOf(`firm.eng.recurrence.${r}`) }))}
        value={form.recurrence}
        onChange={(recurrence) => set({ recurrence })}
      />
      <Field
        testID="service-amount"
        label={copyOf('firm.eng.service.fee')}
        hint={copyOf('firm.eng.currencyHint')}
        value={form.amount}
        onChangeText={(amount) => set({ amount })}
        keyboardType="decimal-pad"
        {...(problem === 'amount' ? { error: copyOf('firm.eng.amountInvalid') } : {})}
      />
      <ChoiceRow
        id="service-currency"
        choices={[
          { value: 'EUR', label: 'EUR' },
          { value: 'BGN', label: 'BGN' },
        ]}
        value={form.currency}
        onChange={(currency) => set({ currency: currency as ServiceForm['currency'] })}
      />
      <PrimaryButton
        testID="service-save"
        label={copyOf('firm.eng.service.add')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (serviceProblem(form)) return;
          void onSubmit(serviceBody(form)).then((ok) => {
            if (!ok) return;
            setForm({ ...form, key: '', name: '', amount: '' });
            setShown(false);
          });
        }}
      />
    </View>
  );
}

const ENGAGEMENT_START: EngagementForm = {
  entityId: '',
  serviceKey: '',
  from: '',
  to: '',
  amount: '',
  feeUnit: 'per_period',
};

/** A new engagement: company x service x period x fee; the fee currency follows the year of the start. */
export function EngagementFormView({
  busy,
  entities,
  services,
  onSubmit,
}: {
  busy: boolean;
  entities: Choice[];
  services: Choice[];
  onSubmit: Submit;
}) {
  const copyOf = useCopy();
  const [form, setForm] = useState<EngagementForm>(ENGAGEMENT_START);
  const [shown, setShown] = useState(false);
  const problem = shown ? engagementProblem(form) : null;
  const set = useCallback(
    (patch: Partial<EngagementForm>) => setForm((f) => ({ ...f, ...patch })),
    [],
  );
  const currency = currencyOf(form.from);
  const units = ['per_period', 'one_off', 'per_hour'];
  return (
    <View style={{ gap: space.sm }} testID="engagement-form">
      <Caption text={copyOf('firm.eng.entity')} />
      <ChoiceRow
        id="eng-entity"
        choices={entities}
        value={form.entityId}
        onChange={(entityId) => set({ entityId })}
      />
      <Caption text={copyOf('firm.eng.service')} />
      <ChoiceRow
        id="eng-service"
        choices={services}
        value={form.serviceKey}
        onChange={(serviceKey) => set({ serviceKey })}
      />
      <Field
        testID="eng-from"
        label={copyOf('firm.eng.from')}
        value={form.from}
        onChangeText={(from) => set({ from })}
        autoCapitalize="none"
        {...(problem === 'from' ? { error: copyOf('firm.eng.dateInvalid') } : {})}
      />
      <Field
        testID="eng-to"
        label={copyOf('firm.eng.to')}
        value={form.to}
        onChangeText={(to) => set({ to })}
        autoCapitalize="none"
        {...(problem === 'to' ? { error: copyOf('firm.eng.dateInvalid') } : {})}
      />
      <Field
        testID="eng-amount"
        label={currency ? copyOf('firm.eng.feeIn', { currency }) : copyOf('firm.eng.fee')}
        value={form.amount}
        onChangeText={(amount) => set({ amount })}
        keyboardType="decimal-pad"
        {...(problem === 'amount' ? { error: copyOf('firm.eng.amountInvalid') } : {})}
      />
      <ChoiceRow
        id="eng-unit"
        choices={units.map((u) => ({ value: u, label: copyOf(`firm.eng.unit.${u}`) }))}
        value={form.feeUnit}
        onChange={(feeUnit) => set({ feeUnit })}
      />
      {problem === 'entity' || problem === 'service' ? (
        <Text testID="eng-error" accessibilityRole="alert">
          {copyOf(`firm.eng.${problem}Missing`)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="eng-save"
        label={copyOf('firm.eng.add')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (engagementProblem(form)) return;
          void onSubmit(engagementBody(form)).then((ok) => {
            if (!ok) return;
            setForm({ ...form, amount: '', to: '' });
            setShown(false);
          });
        }}
      />
    </View>
  );
}

const EMPTY_LINE = { serviceKey: '', entityId: '', from: '', amount: '' };
const PROPOSAL_START: ProposalForm = { title: '', validUntil: '', lines: [{ ...EMPTY_LINE }] };

function LineFields({
  index,
  line,
  services,
  onChange,
}: {
  index: number;
  line: ProposalForm['lines'][number];
  services: Choice[];
  onChange: (patch: Partial<ProposalForm['lines'][number]>) => void;
}) {
  const copyOf = useCopy();
  const currency = currencyOf(line.from);
  return (
    <View style={{ gap: space.sm }} testID={`prop-line-${index}`}>
      <Caption text={copyOf('firm.eng.lineN', { n: String(index + 1) })} />
      <ChoiceRow
        id={`prop-line-${index}-service`}
        choices={services}
        value={line.serviceKey}
        onChange={(serviceKey) => onChange({ serviceKey })}
      />
      <Field
        testID={`prop-line-${index}-from`}
        label={copyOf('firm.eng.from')}
        value={line.from}
        onChangeText={(from) => onChange({ from })}
        autoCapitalize="none"
      />
      <Field
        testID={`prop-line-${index}-amount`}
        label={currency ? copyOf('firm.eng.feeIn', { currency }) : copyOf('firm.eng.fee')}
        value={line.amount}
        onChangeText={(amount) => onChange({ amount })}
        keyboardType="decimal-pad"
      />
    </View>
  );
}

/** A new proposal: client, title and lines; the total is the sum of the lines when they share a currency. */
export function ProposalFormView({
  busy,
  clients,
  services,
  onSubmit,
  initialClient = '',
  initialService = '',
}: {
  busy: boolean;
  clients: Choice[];
  services: Choice[];
  onSubmit: (clientId: string, body: Record<string, unknown>) => Promise<boolean>;
  /** The client group already chosen (the onboarding board drafts for one). */
  initialClient?: string;
  /** The service of the first line (a client's suggestion, TX16). */
  initialService?: string;
}) {
  const copyOf = useCopy();
  const [clientId, setClientId] = useState(initialClient);
  const [form, setForm] = useState<ProposalForm>(() => ({
    ...PROPOSAL_START,
    lines: PROPOSAL_START.lines.map((l) => ({ ...l, serviceKey: initialService || l.serviceKey })),
  }));
  const [shown, setShown] = useState(false);
  const problem = shown ? proposalProblem(form) : null;
  const total = formTotal(form);
  const lines = form.lines.map((line, i) => (
    <LineFields
      key={i}
      index={i}
      line={line}
      services={services}
      onChange={(patch) =>
        setForm({ ...form, lines: form.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
      }
    />
  ));
  return (
    <View style={{ gap: space.sm }} testID="proposal-form">
      <Caption text={copyOf('firm.eng.client')} />
      <ChoiceRow id="prop-client" choices={clients} value={clientId} onChange={setClientId} />
      <Field
        testID="prop-title"
        label={copyOf('firm.eng.proposalTitle')}
        value={form.title}
        onChangeText={(title) => setForm({ ...form, title })}
        {...(problem === 'title' ? { error: copyOf('firm.eng.titleMissing') } : {})}
      />
      <Field
        testID="prop-valid"
        label={copyOf('firm.eng.validUntil')}
        value={form.validUntil}
        onChangeText={(validUntil) => setForm({ ...form, validUntil })}
        autoCapitalize="none"
        {...(problem === 'valid' ? { error: copyOf('firm.eng.dateInvalid') } : {})}
      />
      <Field
        testID="prop-letter"
        label={copyOf('firm.eng.letter')}
        value={form.letter ?? ''}
        multiline
        maxLength={8000}
        onChangeText={(letter) => setForm({ ...form, letter })}
      />
      {lines}
      <SecondaryButton
        testID="prop-add-line"
        label={copyOf('firm.eng.addLine')}
        onPress={() => setForm({ ...form, lines: [...form.lines, { ...EMPTY_LINE }] })}
      />
      {total ? (
        <Text testID="prop-total">{copyOf('firm.eng.total', { total: moneyLine(total) })}</Text>
      ) : null}
      {problem === 'lines' || problem === 'line' ? (
        <Text testID="prop-error" accessibilityRole="alert">
          {copyOf(`firm.eng.${problem}Invalid`)}
        </Text>
      ) : null}
      {clientId === '' && shown ? (
        <Text testID="prop-client-error" accessibilityRole="alert">
          {copyOf('firm.eng.clientMissing')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="prop-save"
        label={copyOf('firm.eng.proposalAdd')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (clientId === '' || proposalProblem(form)) return;
          void onSubmit(clientId, proposalBody(clientId, form)).then((ok) => {
            if (!ok) return;
            setForm(PROPOSAL_START);
            setShown(false);
          });
        }}
      />
    </View>
  );
}
