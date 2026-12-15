import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useAuth, useI18n } from '../../../providers';
import { usePlatform } from '../../../platform';
import { runApprove } from '../../finish/api/prepare';
import { fetchReview } from '../../finish/api/loaders';
import { ErrorView, LoadingView } from '../../finish/components/LoadStates';
import { useCaseData } from '../../finish/hooks/useCaseData';
import type { Review } from '../../finish/model/types';
import { SignedInGate } from '../../delegation/components/SignedInGate';
import { confirmInPerson, runSendBack } from '../api/decide';
import { approvalMode, noteProblem, preparedOn } from '../model/approval';
import { ApprovalView, type ApprovalDone } from './ApprovalView';

function Loaded({ review, reload }: { review: Review; reload: () => Promise<void> }) {
  const { api, state } = useAuth();
  const { t, errorText, lang } = useI18n();
  const { biometrics } = usePlatform();
  const router = useRouter();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [done, setDone] = useState<ApprovalDone | null>(null);
  const acting = state.status === 'signedIn' && Boolean(state.me.acting);

  const approve = useCallback(async () => {
    setError(undefined);
    setBusy(true);
    if (!(await confirmInPerson(biometrics, t('approval.biometricReason')))) {
      setBusy(false);
      return setError(t('approval.biometricFailed'));
    }
    const outcome = await runApprove(api, review);
    setBusy(false);
    if (outcome.ok) return setDone('approved');
    setError(errorText(outcome.code));
    // somebody changed the return meanwhile: show the latest, which needs a new look
    if (outcome.code === 'case_changed' || outcome.code === 'illegal_transition') void reload();
  }, [api, biometrics, errorText, reload, review, t]);

  const sendBack = useCallback(async () => {
    const problem = noteProblem(note);
    if (problem) return setError(t(problem));
    setError(undefined);
    setBusy(true);
    const outcome = await runSendBack(api, review, note);
    setBusy(false);
    if (outcome.ok) return setDone('sentBack');
    setError(errorText(outcome.code));
    if (outcome.code === 'case_changed' || outcome.code === 'illegal_transition') void reload();
  }, [api, errorText, note, reload, review, t]);

  return (
    <ApprovalView
      review={review}
      mode={approvalMode(review, acting)}
      preparedOn={preparedOn(review, state.status === 'signedIn' ? state.me.id : undefined, lang)}
      done={done}
      note={note}
      error={error}
      busy={busy}
      onNote={setNote}
      onApprove={() => void approve()}
      onSendBack={() => void sendBack()}
      onDetails={() => router.push('/review' as Href)}
      onHome={() => router.replace('/' as Href)}
    />
  );
}

function SignedInApproval() {
  const router = useRouter();
  const { load, reload } = useCaseData(fetchReview, true);
  const home = useCallback(() => router.replace('/' as Href), [router]);
  const again = useCallback(() => reload(), [reload]);
  if (load.status === 'loading') return <LoadingView />;
  if (load.status === 'error')
    return <ErrorView code={load.code} onRetry={() => void again()} onHome={home} />;
  return <Loaded review={load.data} reload={() => reload(true)} />;
}

/** The client approval screen (N13) at `/approval`. */
export function ApprovalScreen() {
  return (
    <SignedInGate>
      <SignedInApproval />
    </SignedInGate>
  );
}
