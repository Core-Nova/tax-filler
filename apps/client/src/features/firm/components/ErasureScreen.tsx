import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { useLoad } from '../../../api/query/useLoad';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ReauthPrompt } from '../../account/components/ReauthPrompt';
import { useLeaveGoneWorkspace } from '../../workspace';
import { useDirectory } from '../hooks/useDirectory';
import { type ErasureMoves, useErasureMoves, useErasures } from '../hooks/useErasures';
import { useFirm } from '../hooks/FirmProvider';
import { mayAsk, shownErasure } from '../model/erasure';
import { titleOf } from '../model/rows';
import { ErasureAsk } from './ErasureAsk';
import { ErasureState } from './ErasureState';
import { FirmFrame } from './FirmParts';

/** The name that has to be typed: the firm's, or the client group's as practice-service holds it. */
function useTargetName(clientId: string | null): string | undefined {
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const { state } = useLoad(
    async () => (clientId ? titleOf(await api.get('clients', clientId)) : me.firm?.name),
    `${lang}:${clientId ?? ''}`,
  );
  return state.status === 'ready' ? (state.data ?? undefined) : undefined;
}

/** What a move answered: a refusal, a new sign-in to make, or one that is made and waits for the button again. */
function MoveAnswer({ moves }: Readonly<{ moves: ErasureMoves }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { reauth } = moves;
  return (
    <>
      {moves.problem ? (
        <Text testID="erasure-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(moves.problem)}
        </Text>
      ) : null}
      <ReauthPrompt
        state={reauth.state}
        onPassword={reauth.setPassword}
        onConfirm={() => void reauth.confirm()}
        onCancel={reauth.cancel}
      />
      {moves.signedInAgain ? (
        <Text testID="erasure-signed-in" accessibilityRole="alert">
          {copyOf('firm.erasure.signedInAgain')}
        </Text>
      ) : null}
    </>
  );
}

function Body({ clientId }: Readonly<{ clientId: string | null }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { memberName, people } = useDirectory();
  const { me } = useFirm();
  const erasures = useErasures();
  const moves = useErasureMoves();
  const name = useTargetName(clientId);
  const leave = useLeaveGoneWorkspace();
  const { api } = useFirm();
  useEffect(() => {
    // the whole firm was about to go and the list is refused now: ask whether the workspace is still there
    if (erasures.lost) api.me().catch(() => void leave());
  }, [api, erasures.lost, leave]);
  if (erasures.state === 'loading') return <ActivityIndicator color={colors.brand} />;
  if (erasures.state === 'hidden') {
    return <Text testID="erasure-unavailable">{copyOf('firm.erasure.unavailable')}</Text>;
  }
  if (erasures.state === 'failed') {
    return (
      <>
        <Text testID="erasure-failed" accessibilityRole="alert">
          {copyOf('firm.erasure.loadFailed')}
        </Text>
        <SecondaryButton
          testID="erasure-retry"
          label={copyOf('firm.partialRetry')}
          onPress={erasures.reload}
        />
      </>
    );
  }
  const shown = shownErasure(erasures.items ?? [], clientId);
  let askedBy = copyOf('firm.erasure.anotherPartner');
  if (shown?.requestedBy === me.memberId) askedBy = copyOf('firm.erasure.you');
  else if (shown && people.some((p) => p.id === shown.requestedBy)) {
    askedBy = memberName(shown.requestedBy);
  }
  return (
    <>
      <MoveAnswer moves={moves} />
      {shown ? (
        <ErasureState key={shown.id} erasure={shown} name={name} askedBy={askedBy} moves={moves} />
      ) : null}
      {mayAsk(shown, clientId) ? (
        <ErasureAsk
          clientId={clientId}
          name={name}
          busy={moves.busy}
          onAsk={(body) => {
            moves.run({ kind: 'ask', body });
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Deleting the firm's data, or one client group's (V48, partners, flag `firm.data_erasure`): what goes and stays, the
 * request with the export statement and the typed name, the second confirmation, the waiting time, "Cancel" and where
 * every service stands. identity-service decides each step.
 */
export function ErasureScreen({ clientId }: Readonly<{ clientId: string | null }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const directory = useDirectory();
  return (
    <FirmFrame
      title={copyOf(clientId ? 'firm.erasure.title.client' : 'firm.erasure.title.firm')}
      header={
        <>
          <LinkButton
            testID="erasure-back"
            align="flex-start"
            label={copyOf('firm.back')}
            onPress={() => {
              router.back();
            }}
          />
          {clientId ? <Text variant="answer">{directory.clientName(clientId)}</Text> : null}
        </>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Body key={clientId ?? 'firm'} clientId={clientId} />
      </ScrollView>
    </FirmFrame>
  );
}
