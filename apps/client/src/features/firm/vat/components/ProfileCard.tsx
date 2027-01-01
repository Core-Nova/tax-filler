import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { type Load, useLoad } from '../../../../api/query/useLoad';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { formatDate, sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Caption, ChoiceRow, MultiChoiceRow, Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { toggledId } from '../../model/clientFile';
import { can } from '../../model/more';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { plainAmount } from '../../accounting/model/amounts';
import {
  type ProfileDraft,
  type ProfileProblem,
  SCHEMES,
  profileBody,
  profileDraft,
  profileProblem,
} from '../model/profileDraft';
import { latest } from '../../accounting/model/periods';
import type { AccountingProfile, VatLayout } from '../model/types';
import { Fact } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

/** The name of a registration ground from the rule pack; without the pack, that it is not known. */
function useGroundName(layout: VatLayout | null): (code: string) => string {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return useCallback(
    (code: string) =>
      layout?.registrationKinds.find((k) => k.code === code)?.name[lang] ??
      copyOf('firm.vat.profile.groundUnknown'),
    [layout, lang, copyOf],
  );
}

/** What is known of the company for VAT, to read; earlier registrations stay listed. */
function ProfileFacts({
  profile,
  layout,
  year,
}: Readonly<{ profile: AccountingProfile; layout: VatLayout | null; year: string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const groundName = useGroundName(layout);
  const { data } = profile;
  const settings = latest(data.vatSettings);
  const person = latest(data.representatives);
  const coefficient = data.creditCoefficients.find((c) => String(c.year) === year);
  const schemes = SCHEMES.filter((name) => settings?.[name]);
  return (
    <View style={{ gap: space.xs }} testID="vat-profile-facts">
      {data.vatRegistrations.length === 0 ? (
        <Text testID="vat-profile-unregistered">{copyOf('firm.vat.profile.notRegistered')}</Text>
      ) : null}
      {data.vatRegistrations.map((r) => (
        <Fact
          key={`${r.vatNumber}-${r.from}`}
          label={copyOf('firm.vat.profile.vatNumber')}
          value={[
            r.vatNumber,
            groundName(r.ground),
            copyOf(r.to ? 'firm.vat.profile.between' : 'firm.vat.profile.since', {
              from: formatDate(r.from, lang),
              to: r.to ? formatDate(r.to, lang) : '',
            }),
          ].join(' · ')}
        />
      ))}
      {settings ? (
        <Fact
          label={copyOf('firm.vat.profile.periodKind')}
          value={copyOf(`firm.vat.profile.${settings.periodKind}`)}
        />
      ) : null}
      {schemes.length > 0 ? (
        <Fact
          label={copyOf('firm.vat.profile.schemes')}
          value={schemes.map((name) => copyOf(`firm.vat.profile.${name}`)).join(', ')}
        />
      ) : null}
      <Fact
        label={copyOf('firm.vat.profile.coefficient', { year })}
        value={
          coefficient ? plainAmount(coefficient.value, lang) : copyOf('firm.vat.profile.notSet')
        }
      />
      <Fact
        label={copyOf('firm.vat.profile.representative')}
        value={person?.name ?? copyOf('firm.vat.profile.notSet')}
      />
    </View>
  );
}

type FieldsProps = Readonly<{
  draft: ProfileDraft;
  set: (patch: Partial<ProfileDraft>) => void;
  problem: ProfileProblem | null;
  layout: VatLayout | null;
}>;

function RegistrationFields({ draft, set, problem, layout }: FieldsProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Field
        testID="vat-profile-vatNumber"
        label={copyOf('firm.vat.profile.vatNumber')}
        value={draft.vatNumber}
        autoCapitalize="characters"
        maxLength={15}
        onChangeText={(vatNumber) => {
          set({ vatNumber });
        }}
        {...(problem === 'vatNumber' ? { error: copyOf('firm.vat.profile.wrong.vatNumber') } : {})}
      />
      <Caption text={copyOf('firm.vat.profile.ground')} />
      {layout ? (
        <ChoiceRow
          id="vat-profile-ground"
          choices={layout.registrationKinds.map((k) => ({ value: k.code, label: k.name[lang] }))}
          value={draft.ground}
          onChange={(ground) => {
            set({ ground });
          }}
        />
      ) : (
        <Text variant="caption">{copyOf('firm.vat.profile.noGrounds')}</Text>
      )}
      {problem === 'ground' ? (
        <Text accessibilityRole="alert">{copyOf('firm.vat.profile.wrong.ground')}</Text>
      ) : null}
      {(['from', 'to'] as const).map((name) => (
        <Field
          key={name}
          testID={`vat-profile-${name}`}
          label={copyOf(`firm.vat.profile.${name}`)}
          hint={copyOf('firm.vat.day.hint')}
          value={draft[name]}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
          {...(problem === name ? { error: copyOf('firm.vat.wrong.date') } : {})}
        />
      ))}
    </>
  );
}

function SettingsFields({ draft, set, problem }: FieldsProps) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.vat.profile.periodKind')} />
      <ChoiceRow
        id="vat-profile-periodKind"
        choices={(['monthly', 'quarterly'] as const).map((k) => ({
          value: k,
          label: copyOf(`firm.vat.profile.${k}`),
        }))}
        value={draft.periodKind}
        onChange={(kind) => {
          set({ periodKind: kind === 'quarterly' ? 'quarterly' : 'monthly' });
        }}
      />
      <Caption text={copyOf('firm.vat.profile.schemes')} />
      <MultiChoiceRow
        id="vat-profile-scheme"
        choices={SCHEMES.map((s) => ({ value: s, label: copyOf(`firm.vat.profile.${s}`) }))}
        values={draft.schemes}
        onToggle={(name) => {
          set({ schemes: toggledId(draft.schemes, name) });
        }}
      />
      <Field
        testID="vat-profile-coefficient"
        label={copyOf('firm.vat.profile.coefficient', { year: draft.coefficientYear })}
        hint={copyOf('firm.vat.profile.coefficient.hint')}
        value={draft.coefficient}
        onChangeText={(coefficient) => {
          set({ coefficient });
        }}
        {...(problem === 'coefficient'
          ? { error: copyOf('firm.vat.profile.wrong.coefficient') }
          : {})}
      />
      <Field
        testID="vat-profile-representative"
        label={copyOf('firm.vat.profile.representative')}
        hint={copyOf('firm.vat.profile.representative.hint')}
        value={draft.representative}
        maxLength={200}
        onChangeText={(representative) => {
          set({ representative });
        }}
      />
      <ChoiceRow
        id="vat-profile-capacity"
        choices={(['authorised', 'representative'] as const).map((c) => ({
          value: c,
          label: copyOf(`firm.vat.profile.capacity.${c}`),
        }))}
        value={draft.capacity}
        onChange={(c) => {
          set({ capacity: c === 'representative' ? 'representative' : 'authorised' });
        }}
      />
    </>
  );
}

interface FormProps {
  entityId: string;
  profile: AccountingProfile | null;
  layout: VatLayout | null;
  year: string;
  onSaved: () => void;
  onCancel: () => void;
}

function ProfileForm({ entityId, profile, layout, year, onSaved, onCancel }: Readonly<FormProps>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = useVatCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => profileDraft(profile, year));
  const [problem, setProblem] = useState<ProfileProblem | null>(null);
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<ProfileDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const found = profileProblem(draft);
    setProblem(found);
    if (found) return;
    const body = profileBody(draft, profile);
    const done = await run(() =>
      profile
        ? api.editProfile(profile.id, body, profile.version)
        : api.createProfile({ entityId, ...body }, key.current),
    );
    if (done) onSaved();
  }, [draft, profile, entityId, run, api, onSaved]);
  const fields = { draft, set, problem, layout };
  return (
    <View style={{ gap: space.md }} testID="vat-profile-form">
      <RegistrationFields {...fields} />
      <SettingsFields {...fields} />
      <VatNoticeLine notice={calls.notice} onReload={onSaved} testID="vat-profile-notice" />
      <PrimaryButton
        testID="vat-profile-save"
        label={copyOf('firm.vat.profile.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <LinkButton
        testID="vat-profile-cancel"
        label={copyOf('firm.vat.cancel')}
        onPress={onCancel}
      />
    </View>
  );
}

type ProfileLoad = Load<AccountingProfile | null>;

/** The accounting profile of a company: VAT registration, how it reports, the coefficient and who files. */
export function ProfileCard({
  entityId,
  load,
  onReload,
}: Readonly<{ entityId: string; load: ProfileLoad; onReload: () => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const { lang } = useI18n();
  const [editing, setEditing] = useState(false);
  const year = sofiaDay(new Date()).slice(0, 4);
  // the grounds of a registration are the rule pack's; a year without VAT rules leaves them out
  const rules = useLoad(() => api.layout(year).catch(() => null), `${lang}:${year}`);
  const layout = rules.state.status === 'ready' ? rules.state.data : null;
  const mayWrite = can(me, 'accounting.write');
  const saved = useCallback(() => {
    setEditing(false);
    onReload();
  }, [onReload]);
  return (
    <Section
      id="vat-profile"
      title={copyOf('firm.vat.profile.title')}
      note={copyOf('firm.vat.profile.note')}
    >
      <LoadGate load={load} onRetry={onReload}>
        {(profile) =>
          editing ? (
            <ProfileForm
              entityId={entityId}
              profile={profile}
              layout={layout}
              year={year}
              onSaved={saved}
              onCancel={() => {
                setEditing(false);
              }}
            />
          ) : (
            <View style={{ gap: space.md }}>
              {profile ? (
                <ProfileFacts profile={profile} layout={layout} year={year} />
              ) : (
                <Text testID="vat-profile-none">{copyOf('firm.vat.profile.none')}</Text>
              )}
              {mayWrite ? (
                <SecondaryButton
                  testID="vat-profile-edit"
                  label={copyOf(profile ? 'firm.vat.profile.edit' : 'firm.vat.profile.create')}
                  onPress={() => {
                    setEditing(true);
                  }}
                />
              ) : (
                <Text variant="caption" color={colors.textSecondary}>
                  {copyOf('firm.vat.move.blocked.write')}
                </Text>
              )}
            </View>
          )
        }
      </LoadGate>
    </Section>
  );
}
