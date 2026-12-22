import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { useLoad } from '../../../api/query/useLoad';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../../firm/hooks/FirmProvider';
import { referralOf } from '../../firm/model/crm';
import { can } from '../../firm/model/more';
import { Section } from '../../firm/components/FileParts';
import { type PublicPageSettingsApi, usePublicPageSettingsApi } from '../api/publicPageSettingsApi';

const KNOWN = new Set(['validation_failed', 'not_found', 'conflict', 'forbidden']);

function Body({ api, clientId }: Readonly<{ api: PublicPageSettingsApi; clientId: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const create = useCallback(async () => {
    const value = Number(year);
    if (!Number.isInteger(value) || value < 2000 || value > 2100) {
      setProblem('year');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const proposal = await api.individualProposal(clientId, value);
      router.push(toHref(`/firm/record/proposals/${proposal.id}`));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      setProblem(KNOWN.has(code) ? code : 'generic');
    } finally {
      setBusy(false);
    }
  }, [api, clientId, year, router]);
  return (
    <View style={{ gap: 8 }}>
      <Text color={colors.textSecondary}>{copyOf('firm.pp.proposal.note')}</Text>
      <Field
        testID="pp-proposal-year"
        label={copyOf('firm.pp.proposal.year')}
        value={year}
        keyboardType="number-pad"
        maxLength={4}
        onChangeText={setYear}
      />
      <PrimaryButton
        testID="pp-proposal-create"
        label={copyOf('firm.pp.proposal.create')}
        loading={busy}
        onPress={() => {
          void create();
        }}
      />
      {problem ? (
        <Text testID="pp-proposal-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(`firm.pp.proposal.problem.${problem}`)}
        </Text>
      ) : null}
    </View>
  );
}

function Gate({ api, clientId }: Readonly<{ api: PublicPageSettingsApi; clientId: string }>) {
  const copyOf = useCopy();
  const { api: firm, me } = useFirm();
  const { state } = useLoad(() => firm.get('clients', clientId), `ipc:${clientId}`);
  if (state.status !== 'ready' || !can(me, 'proposal.write')) return null;
  if (referralOf(state.data).source !== 'self_signup') return null;
  return (
    <Section id="client-individual-proposal" title={copyOf('firm.pp.proposal.title')}>
      <Body api={api} clientId={clientId} />
    </Section>
  );
}

function WithHttpApi({ clientId }: Readonly<{ clientId: string }>) {
  return <Gate api={usePublicPageSettingsApi()} clientId={clientId} />;
}

/**
 * "Individual proposal" on the client page of a person who signed up on the firm's public page (AF62, flag
 * `portal.public_page`): drafts the fee proposal from the page's services and opens it.
 */
export function IndividualProposalCard({
  clientId,
  api,
}: Readonly<{ clientId: string; api?: PublicPageSettingsApi }>) {
  const on = useFlag('portal.public_page');
  if (!on) return null;
  return api ? <Gate api={api} clientId={clientId} /> : <WithHttpApi clientId={clientId} />;
}
