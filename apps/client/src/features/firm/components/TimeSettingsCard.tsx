import { useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useTimeSettings } from '../hooks/useTimeSettings';
import type { MemberName } from '../model/jobReview';
import { parseRate, ROUNDING_MODES, ROUNDING_STEPS, type TimeSettings } from '../model/timer';
import { ChipButton } from './FirmParts';

type Change = ReturnType<typeof useTimeSettings>;

function RateField({
  testID,
  label,
  value,
  invalid,
  onChange,
}: {
  testID: string;
  label: string;
  value: string;
  invalid: boolean;
  onChange: (text: string) => void;
}) {
  const copyOf = useCopy();
  return (
    <Field
      testID={testID}
      label={label}
      value={value}
      keyboardType="decimal-pad"
      onChangeText={onChange}
      {...(invalid ? { error: copyOf('firm.rates.invalid') } : {})}
    />
  );
}

/** One member's billable rate and internal cost rate (the card is only shown to a member who manages the firm). */
function MemberRatesRow({
  person,
  settings,
  onSave,
}: {
  person: MemberName;
  settings: TimeSettings;
  onSave: Change['setMember'];
}) {
  const copyOf = useCopy();
  const own = settings.members.find((m) => m.memberId === person.id);
  const [billable, setBillable] = useState(own?.billableRate ?? '');
  const [cost, setCost] = useState(own?.costRate ?? '');
  const [shown, setShown] = useState(false);
  const rate = parseRate(billable);
  const costRate = parseRate(cost);
  return (
    <View style={{ gap: space.sm }} testID={`rates-member-${person.id}`}>
      <Text variant="answer">{person.name}</Text>
      <RateField
        testID={`rates-member-${person.id}-billable`}
        label={copyOf('firm.rates.billable')}
        value={billable}
        invalid={shown && rate === 'invalid'}
        onChange={setBillable}
      />
      <RateField
        testID={`rates-member-${person.id}-cost`}
        label={copyOf('firm.rates.cost')}
        value={cost}
        invalid={shown && costRate === 'invalid'}
        onChange={setCost}
      />
      <ChipButton
        testID={`rates-member-${person.id}-save`}
        label={copyOf('firm.rates.save')}
        onPress={() => {
          setShown(true);
          if (rate === 'invalid' || costRate === 'invalid') return;
          onSave({ memberId: person.id, billableRate: rate, costRate });
        }}
      />
    </View>
  );
}

/** One service: its billable rate and whether its time is billable unless an entry says otherwise. */
function ServiceRatesRow({
  serviceKey,
  settings,
  onSave,
}: {
  serviceKey: string;
  settings: TimeSettings;
  onSave: Change['setService'];
}) {
  const copyOf = useCopy();
  const own = settings.services.find((s) => s.serviceKey === serviceKey);
  const [rate, setRate] = useState(own?.billableRate ?? '');
  const [billable, setBillable] = useState<boolean | null>(own?.billable ?? null);
  const [shown, setShown] = useState(false);
  const parsed = parseRate(rate);
  return (
    <View style={{ gap: space.sm }} testID={`rates-service-${serviceKey}`}>
      <Text variant="answer">{serviceKey}</Text>
      <RateField
        testID={`rates-service-${serviceKey}-billable`}
        label={copyOf('firm.rates.billable')}
        value={rate}
        invalid={shown && parsed === 'invalid'}
        onChange={setRate}
      />
      <ChipButton
        testID={`rates-service-${serviceKey}-default`}
        label={copyOf(billable === false ? 'firm.rates.defaultNo' : 'firm.rates.defaultYes')}
        selected={billable === false}
        onPress={() => setBillable(billable === false ? null : false)}
      />
      <ChipButton
        testID={`rates-service-${serviceKey}-save`}
        label={copyOf('firm.rates.save')}
        onPress={() => {
          setShown(true);
          if (parsed === 'invalid') return;
          onSave({ serviceKey, billableRate: parsed, billable });
        }}
      />
    </View>
  );
}

function AddService({
  settings,
  onSave,
}: {
  settings: TimeSettings;
  onSave: Change['setService'];
}) {
  const copyOf = useCopy();
  const [key, setKey] = useState('');
  const known = settings.services.some((s) => s.serviceKey === key);
  const valid = /^[a-z][a-z0-9_-]{0,39}$/.test(key);
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID="rates-service-new"
        label={copyOf('firm.rates.newService')}
        hint={copyOf('firm.rates.newServiceHint')}
        value={key}
        autoCapitalize="none"
        onChangeText={setKey}
      />
      <PrimaryButton
        testID="rates-service-add"
        label={copyOf('firm.rates.addService')}
        disabled={!valid || known}
        onPress={() => {
          onSave({ serviceKey: key, billableRate: 0, billable: null });
          setKey('');
        }}
      />
    </View>
  );
}

/**
 * Rounding and rates (AF24), for a member who manages the firm: the step and direction a timer's time is rounded to,
 * the billable rate and the internal cost rate of each member (the cost rate is never sent to anyone else) and the
 * billable rate of each service. Rates are in the currency of the rule pack for the year. A rate set now does not
 * reprice time already logged.
 */
export function TimeSettingsView({
  settings,
  people,
  saving,
  problem,
  actions,
}: {
  settings: TimeSettings;
  people: MemberName[];
  saving: boolean;
  problem: string | null;
  actions: Pick<Change, 'setRounding' | 'setMember' | 'setService'>;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.md }} testID="time-settings">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.rates.title')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.rates.note', { currency: settings.currency ?? '' })}
        </Text>
        <Text nativeID="rounding-label">{copyOf('firm.rates.rounding')}</Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          accessibilityRole="radiogroup"
          aria-labelledby="rounding-label"
        >
          {ROUNDING_STEPS.map((minutes) => (
            <ChipButton
              key={minutes}
              testID={`rounding-${minutes}`}
              label={copyOf('firm.rates.minutes', { minutes: String(minutes) })}
              selected={settings.roundingMinutes === minutes}
              disabled={saving}
              onPress={() =>
                actions.setRounding({ minutes, mode: settings.roundingMode as 'up' | 'nearest' })
              }
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {ROUNDING_MODES.map((mode) => (
            <ChipButton
              key={mode}
              testID={`rounding-mode-${mode}`}
              label={copyOf(`firm.rates.mode.${mode}`)}
              selected={settings.roundingMode === mode}
              disabled={saving}
              onPress={() => actions.setRounding({ minutes: settings.roundingMinutes, mode })}
            />
          ))}
        </View>
        <Text variant="answer" accessibilityRole="header" aria-level={3}>
          {copyOf('firm.rates.members')}
        </Text>
        {people.map((person) => (
          <MemberRatesRow
            key={`${person.id}-${JSON.stringify(settings.members.find((m) => m.memberId === person.id) ?? null)}`}
            person={person}
            settings={settings}
            onSave={actions.setMember}
          />
        ))}
        <Text variant="answer" accessibilityRole="header" aria-level={3}>
          {copyOf('firm.rates.services')}
        </Text>
        {settings.services.map((s) => (
          <ServiceRatesRow
            key={`${s.serviceKey}-${JSON.stringify(s)}`}
            serviceKey={s.serviceKey}
            settings={settings}
            onSave={actions.setService}
          />
        ))}
        <AddService settings={settings} onSave={actions.setService} />
        {problem ? (
          <Text color={colors.error} accessibilityRole="alert" testID="rates-problem">
            {copyOf(`firm.timer.error.${problem}`)}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/** The rates card of the Reports screen: hidden while time tracking is off for the firm, and for anyone who may not manage it. */
export function TimeSettingsCard({ people }: { people: MemberName[] }) {
  const state = useTimeSettings();
  if (!state.settings?.canManage) return null;
  return (
    <TimeSettingsView
      settings={state.settings}
      people={people}
      saving={state.saving}
      problem={state.problem}
      actions={state}
    />
  );
}
