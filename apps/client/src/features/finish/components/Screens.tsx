import { useLocalSearchParams, useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { useAuth, useI18n } from '../../../providers';
import { ApprovalLinkPanel } from '../../approvalLink/components/ApprovalLinkPanel';
import { CorrectionSection } from '../../corrections/components/CorrectionSection';
import { fetchDetails, fetchMissing, fetchReview, nextAfter } from '../api/loaders';
import { runApprove, runPrepare } from '../api/prepare';
import { useCaseData } from '../hooks/useCaseData';
import { HealthConsentStep } from '../../account';
import { ReviewDeletion } from '../../caseDeletion';
import { focusMain } from '../../../components/SkipToMain';
import { useDetailsForm } from '../hooks/useDetailsForm';
import { fieldForKey } from '../model/details';
import { toggleTicked } from '../model/review';
import { hrefFor } from '../model/targets';
import type { DetailsResponse, EditTarget } from '../../../api/finishTypes';
import { DetailsView } from './DetailsView';
import { FinishView } from './FinishView';
import { ErrorView, LoadingView } from './LoadStates';
import { PreparedView } from './PreparedView';
import { ReviewView } from './ReviewView';

function useGo() {
  const router = useRouter();
  const home = useCallback(() => router.replace('/'), [router]);
  const open = useCallback((href: string) => router.push(toHref(href)), [router]);
  return { router, home, open };
}

function DetailsForm({
  resp,
  caseId,
  focus,
  notice,
  onConflict,
}: {
  resp: DetailsResponse;
  caseId: string;
  focus: string | undefined;
  notice: string | undefined;
  onConflict: () => void;
}) {
  const { api } = useAuth();
  const { router } = useGo();
  const onSaved = useCallback(async () => {
    router.replace(toHref(await nextAfter(api, caseId)));
  }, [api, caseId, router]);
  const form = useDetailsForm(resp, caseId, () => void onSaved(), onConflict);
  if (form.health.open) {
    return (
      <HealthConsentStep
        layout="screen"
        ownerOnly={form.health.ownerOnly}
        saving={form.health.saving}
        error={form.health.error}
        onAgree={form.health.agree}
        onDecline={form.health.decline}
      />
    );
  }
  return (
    <DetailsView
      form={form.form}
      errors={form.errors}
      prefilled={form.loaded.prefilled}
      reveal={form.reveal.state}
      saving={form.saving}
      banner={form.banner ?? notice}
      focus={fieldForKey(focus)}
      onChange={form.onChange}
      onToggleReveal={() => void form.reveal.toggle()}
      onSave={() => void form.onSave()}
      residence={form.residence}
      residenceError={form.residenceError}
      onResidence={form.onResidence}
      kids={form.kids}
      relief={form.relief}
    />
  );
}

/** "Your details": loads the stored and suggested values, then shows the form. */
export function DetailsScreen({ focus }: { focus?: string | undefined }) {
  const { t } = useI18n();
  const { home } = useGo();
  const { load, caseId, reload } = useCaseData(fetchDetails, false);
  const [conflicts, setConflicts] = useState(0);
  const onConflict = useCallback(() => {
    setConflicts((n) => n + 1);
    void reload(true);
  }, [reload]);
  if (load.status === 'error') {
    return <ErrorView code={load.code} onRetry={() => void reload()} onHome={home} />;
  }
  if (load.status === 'loading' || !caseId) return <LoadingView />;
  return (
    <DetailsForm
      // a new case version (after a conflict) starts the form again from what is stored
      key={`${load.data.case.version}:${conflicts}`}
      resp={load.data}
      caseId={caseId}
      focus={focus}
      notice={conflicts > 0 ? t('error.case_changed') : undefined}
      onConflict={onConflict}
    />
  );
}

/** "To finish": the missing things as cards; reloads when the person comes back from fixing one. */
export function FinishScreen() {
  const { home, open } = useGo();
  const { load, reload } = useCaseData(fetchMissing, true);
  const onOpen = useCallback((target: EditTarget) => open(hrefFor(target)), [open]);
  if (load.status === 'loading') return <LoadingView />;
  if (load.status === 'error') {
    return <ErrorView code={load.code} onRetry={() => void reload()} onHome={home} />;
  }
  return (
    <FinishView
      items={load.data.missing}
      onOpen={onOpen}
      onReview={() => open('/review')}
      onHome={home}
    />
  );
}

/** Review: reads the result and the cards, gates the prepare button on the ticks, goes on to prepared. */
export function ReviewScreen() {
  const { api } = useAuth();
  const { errorText } = useI18n();
  const { home, open } = useGo();
  // `case`: a given return instead of the year's current one (PV20, the filed return a correction links to)
  const params = useLocalSearchParams<{ case?: string }>();
  const { load, reload } = useCaseData(fetchReview, true, params.case);
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const onToggle = useCallback((code: string) => setTicked((t) => toggleTicked(t, code)), []);
  const onEdit = useCallback((target: EditTarget) => open(hrefFor(target)), [open]);

  const onPrepare = useCallback(async () => {
    if (load.status !== 'ready') return;
    setBusy(true);
    setError(undefined);
    const outcome = await runPrepare(api, load.data, ticked);
    setBusy(false);
    if (outcome.ok) {
      const { preparation, case: c } = outcome.result;
      return open(`/prepared?case=${c.id}&preparation=${preparation.id}`);
    }
    setError(errorText(outcome.code));
    // somebody changed the return meanwhile, or something is missing: show the latest
    if (outcome.code === 'case_changed' || outcome.code === 'case_not_complete') void reload(true);
  }, [api, errorText, load, open, reload, ticked]);

  const onApprove = useCallback(async () => {
    if (load.status !== 'ready') return;
    setBusy(true);
    setError(undefined);
    const outcome = await runApprove(api, load.data);
    setBusy(false);
    if (!outcome.ok) setError(errorText(outcome.code));
    void reload(true);
  }, [api, errorText, load, reload]);

  if (load.status === 'loading') return <LoadingView />;
  if (load.status === 'error') {
    return <ErrorView code={load.code} onRetry={() => void reload()} onHome={home} />;
  }
  const review = load.data;
  return (
    <ReviewView
      review={review}
      ticked={ticked}
      busy={busy}
      error={error}
      onToggle={onToggle}
      onEdit={onEdit}
      onPrepare={() => void onPrepare()}
      onApprove={() => void onApprove()}
      onFinish={() => open('/finish')}
      onHistory={() => open('/history')}
      correction={
        <CorrectionSection
          api={api}
          theCase={review.case}
          hasPreparation={Boolean(review.preparation)}
          onStarted={() => open('/interview')}
          onChanged={() => void reload(true)}
          onContinue={() => open('/interview')}
          onOpenOriginal={(id) => open(`/review?case=${id}`)}
        />
      }
      deletion={
        <ReviewDeletion
          theCase={review.case}
          onDeleted={() => {
            home();
            setTimeout(focusMain, 0);
          }}
        />
      }
      approvalLink={
        <ApprovalLinkPanel
          caseId={review.case.id}
          status={review.case.status}
          version={review.case.version}
        />
      }
      onOpenPrepared={() =>
        review.preparation &&
        open(`/prepared?case=${review.case.id}&preparation=${review.preparation.id}`)
      }
      onHome={home}
    />
  );
}

/** The prepared return. The PDF opens in the browser (web); a phone shows a note instead. */
export function PreparedScreen({
  caseId,
  preparationId,
}: {
  caseId: string | undefined;
  preparationId: string | undefined;
}) {
  const { api } = useAuth();
  const { home } = useGo();
  const canOpenPdf = Platform.OS === 'web' && Boolean(caseId && preparationId);
  const show = useCallback(
    (inline: boolean) => {
      if (!caseId || !preparationId) return;
      const url = api.preparedPdfUrl(caseId, preparationId, inline);
      // inline: a new tab with the viewer; attachment: the browser saves it without leaving the page
      if (inline) window.open(url, '_blank', 'noopener');
      else window.location.assign(url);
    },
    [api, caseId, preparationId],
  );
  // TODO(native): open the PDF with the system viewer once native sign-in sends tokens; the
  // session cookie that authorizes the address does not exist on a phone.
  return (
    <PreparedView
      canOpenPdf={canOpenPdf}
      onView={() => show(true)}
      onDownload={() => show(false)}
      onHome={home}
    />
  );
}
