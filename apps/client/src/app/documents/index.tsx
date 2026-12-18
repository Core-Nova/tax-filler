import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { chosenCase } from '../../features/questionnaire/model/stepMemory';
import { nextAfter } from '../../features/finish/api/loaders';
import { LinkButton, PrimaryButton, Screen, SecondaryButton, Text } from '../../components/ui';
import { CaptureSheet } from '../../documents/CaptureSheet';
import { HandoffPanel } from '../../documents/HandoffPanel';
import { handoffCodeFrom, redeemHandoffCase } from '../../documents/handoff';
import { useFlag } from '../../features/flags/useFlag';
import { usePlatform } from '../../platform';
import { type PickedFile, canPickFiles, sessionMemory } from '../../documents/io';
import {
  POLL_INTERVAL_MS,
  type Tile,
  addAnotherTypes,
  buildTiles,
  fill,
  shouldPoll,
  tileAction,
  trackFirstSeen,
} from '../../documents/logic';
import type { DocumentsResponse } from '../../documents/types';
import { useAuth, useColors, useI18n } from '../../providers';
import { DocumentDropZone } from '../../features/documents/components/DocumentDropZone';
import { DropResults } from '../../features/documents/components/DropResults';
import { useDropUpload } from '../../features/documents/hooks/useDropUpload';
import { DocumentGroups } from '../../features/documents/components/DocumentGroups';
import { DocumentRequestsSection } from '../../features/documentRequests/components/DocumentRequestsSection';
import {
  DocumentsLoadFailed,
  DocumentsLoading,
} from '../../features/documents/components/DocumentsStates';
import { useScrollToFocus } from '../../features/documents/hooks/useScrollToFocus';
import { tileGroups } from '../../features/documents/model/groups';
import { uploadingTiles } from '../../features/documents/model/dropQueue';
import { codeOf } from '../../features/documents/model/uploadErrors';
import { breakpoints, space } from '../../theme/tokens';

type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

interface Target {
  docType: string | undefined;
  title: string;
  /** A document that could not be read; replaced once the new file is uploaded. */
  failedId?: string | undefined;
  /** A document typed by hand that is being edited (its id is in `failedId`). */
  edit?: boolean;
}

export default function DocumentsScreen() {
  const { api, state } = useAuth();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const { t, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { focus, handoff } = useLocalSearchParams<{ focus?: string; handoff?: string }>();
  const handoffOn = useFlag('documents.qr_handoff');
  const scanOn = useFlag('documents.camera_scanner') && usePlatform().scanner.available;
  const { width } = useWindowDimensions();
  const desktop = width >= breakpoints.desktop;
  // the drop area is for a computer: web, from the tablet width
  const wide = width >= breakpoints.tablet;
  const [phonePanel, setPhonePanel] = useState(false);
  // the code of a QR hand-off is traded once; a second render or focus never presents it again
  const handoffUsed = useRef(false);
  const [handedOff, setHandedOff] = useState(false);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [banner, setBanner] = useState<string | undefined>(undefined);
  // what was done to a repeatable document ("Removed ..."), read out politely
  const [status, setStatus] = useState<string | undefined>(undefined);
  // bumps when the user comes back from another screen, so the tiles show what happened there
  const [, setTick] = useState(0);
  // bumps on every fresh list, so the document requests (N12) show what was received
  const [revision, setRevision] = useState(0);
  const caseId = useRef<string | undefined>(undefined);
  const getCaseId = useCallback(() => caseId.current, []);
  const refresh = useCallback(
    async (silent = false) => {
      try {
        if (!caseId.current) caseId.current = chosenCase(userId) ?? (await api.createCase()).id;
        const fresh = await api.documents(caseId.current);
        trackFirstSeen(sessionMemory.firstSeen, fresh.documents, Date.now());
        setData(fresh);
        setRevision((n) => n + 1);
        setLoad({ status: 'ready' });
      } catch (e) {
        // a failed background refresh keeps what is on screen
        if (!silent) setLoad({ status: 'error', code: codeOf(e) });
      }
    },
    [api, userId],
  );

  // files given to a tile travel through the app's upload queue: the row keeps the file, its progress, Cancel and Try again
  const tileUploads = useDropUpload({
    api,
    caseId: getCaseId,
    onUploaded: () => void refresh(true),
    scope: 'tile',
  });

  useEffect(() => {
    if (state.status === 'signedOut') {
      router.replace('/');
      return;
    }
    if (state.status !== 'signedIn') return;
    const code = handoffOn && !handoffUsed.current ? handoffCodeFrom(handoff) : undefined;
    if (!code) {
      void refresh();
      return;
    }
    handoffUsed.current = true;
    // continue the upload of the case the desktop named, then show its documents
    void redeemHandoffCase(api, code).then((result) => {
      if (result.ok) {
        caseId.current = result.caseId;
        setHandedOff(true);
      } else {
        setBanner(result.code);
      }
      void refresh();
    });
  }, [state.status, refresh, router, api, handoff, handoffOn]);

  useFocusEffect(
    useCallback(() => {
      setTick((n) => n + 1);
      if (caseId.current) void refresh(true);
    }, [refresh]),
  );

  // While the server is still reading something, look again every two seconds; then stop.
  const polling = shouldPoll(data?.documents ?? []);
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => void refresh(true), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [polling, refresh]);

  const { scrollRef, spots } = useScrollToFocus(focus, load.status === 'ready');

  async function onFile(file: PickedFile, docType: string | undefined) {
    const replaceId = target?.failedId;
    if (!caseId.current) return;
    setTarget(null);
    setBanner(undefined);
    await tileUploads.add([file], {
      slot: docType ?? 'other',
      ...(replaceId ? { replaceId } : {}),
    });
  }

  function onTyped() {
    // the server now knows the document is typed by hand: the next list shows it
    setTarget(null);
    setStatus(undefined);
    void refresh(true);
  }

  // Removes one document of a repeatable type; the tile shows the error when it fails.
  const removeDocument = useCallback(
    async (documentId: string, title: string) => {
      await api.deleteDocument(caseId.current ?? '', documentId);
      setStatus(title);
      await refresh(true);
    },
    [api, refresh],
  );

  async function retry(documentId: string) {
    const id = caseId.current;
    if (!id) return;
    setBanner(undefined);
    try {
      await api.completeDocument(id, documentId);
      sessionMemory.retriedAt[documentId] = Date.now();
      await refresh(true);
    } catch (e) {
      setBanner(codeOf(e));
    }
  }

  function press(tile: Tile, title: string) {
    const action = tileAction(tile.state);
    if (action === 'retry' && tile.doc) {
      void retry(tile.doc.documentId);
    } else if (action === 'capture') {
      setTarget({
        docType: tile.docType === 'other' && !tile.title ? undefined : tile.docType,
        title: tile.title ? title : '',
        failedId: tile.state === 'failed' ? tile.doc?.documentId : undefined,
      });
    } else if (action === 'check' && tile.doc) {
      router.push(`/documents/${tile.doc.documentId}/check` as Href);
    }
  }

  if (load.status === 'loading') return <DocumentsLoading />;
  if (load.status === 'error' || !data) {
    return (
      <DocumentsLoadFailed
        code={load.status === 'error' ? load.code : 'generic'}
        onRetry={() => void refresh()}
      />
    );
  }

  const tiles = buildTiles(data.required, data.documents, {
    uploading: uploadingTiles(tileUploads.items),
    now: Date.now(),
    firstSeen: sessionMemory.firstSeen,
    retriedAt: sessionMemory.retriedAt,
  });
  const addMore = addAnotherTypes(data.required, tiles);
  const groups = tileGroups(tiles);

  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="documents-continue"
            label={t('common.continue')}
            onPress={() =>
              void nextAfter(api, caseId.current ?? '').then((to) => router.push(to as Href))
            }
          />
          <LinkButton
            testID="home"
            label={t('interview.home')}
            onPress={() => router.replace('/')}
          />
        </>
      }
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}
      >
        <Text variant="question" accessibilityRole="header" testID="documents-title">
          {t('documents.title')}
        </Text>
        <Text color={colors.textSecondary}>{t('documents.intro')}</Text>
        {data.partial ? (
          <Text color={colors.warning} accessibilityRole="alert" testID="documents-partial">
            {`⚠ ${t('documents.partial')}`}
          </Text>
        ) : null}
        {handoffOn && desktop && caseId.current ? (
          phonePanel ? (
            <HandoffPanel
              api={api}
              caseId={caseId.current}
              onUploaded={() => void refresh(true)}
              onClose={() => setPhonePanel(false)}
            />
          ) : (
            <SecondaryButton
              testID="handoff-open"
              label={t('handoff.open')}
              onPress={() => setPhonePanel(true)}
            />
          )
        ) : null}
        {canPickFiles && wide ? (
          <DocumentDropZone api={api} caseId={() => caseId.current} onUploaded={() => undefined} />
        ) : null}
        <DropResults
          items={tileUploads.items}
          overall={tileUploads.overall}
          onClear={tileUploads.clear}
          onRetry={tileUploads.retry}
          onCancel={tileUploads.cancel}
        />
        {handedOff ? (
          <Text aria-live="polite" color={colors.textSecondary} testID="documents-handoff">
            {t('documents.handoff.done')}
          </Text>
        ) : null}
        {banner ? (
          <Text color={colors.error} accessibilityRole="alert" testID="documents-error">
            {errorText(banner)}
          </Text>
        ) : null}
        {status ? (
          <Text aria-live="polite" color={colors.textSecondary} testID="documents-status">
            {fill(t('documents.removed'), { title: status })}
          </Text>
        ) : null}
        <DocumentRequestsSection
          api={api}
          caseId={caseId.current}
          required={data.required}
          revision={revision}
          onUpload={(docType, title) => setTarget({ docType, title })}
        />
        <DocumentGroups
          groups={groups}
          addMore={addMore}
          focus={focus}
          spots={spots}
          onPress={press}
          onEdit={(tile, title) =>
            setTarget({ docType: tile.docType, title, failedId: tile.doc?.documentId, edit: true })
          }
          onRemove={removeDocument}
          onAddAnother={(docType, title) => setTarget({ docType, title })}
        />
        <SecondaryButton
          testID="add-something-else"
          label={t('documents.addElse')}
          onPress={() => setTarget({ docType: undefined, title: '' })}
        />
      </ScrollView>
      <CaptureSheet
        visible={target !== null}
        caseId={caseId.current ?? ''}
        docType={target?.docType}
        docTitle={target?.title ?? ''}
        existingDocumentId={target?.failedId}
        editing={target?.edit === true}
        onClose={() => setTarget(null)}
        onFile={(file, type) => void onFile(file, type)}
        onTyped={onTyped}
        onScan={
          scanOn
            ? () => {
                setTarget(null);
                router.push(
                  `/documents/camera?caseId=${encodeURIComponent(caseId.current ?? '')}` as Href,
                );
              }
            : undefined
        }
      />
    </Screen>
  );
}
