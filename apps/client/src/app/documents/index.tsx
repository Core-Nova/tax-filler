import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { toHref } from '../../platform';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useContentWidth } from '../../components/contentWidth';
import { chosenCase } from '../../features/questionnaire/model/stepMemory';
import { nextAfter } from '../../features/finish/api/loaders';
import { LinkButton, PrimaryButton, Screen, SecondaryButton, Text } from '../../components/ui';
import { HandoffPanel } from '../../documents/HandoffPanel';
import { handoffCodeFrom, redeemHandoffCase } from '../../documents/handoff';
import { useFlag } from '../../features/flags/useFlag';
import { type Camera, usePlatform } from '../../platform';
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
import { moveTarget } from '../../documents/placement';
import type { DocumentsResponse } from '../../documents/types';
import { useAuth, useColors, useI18n } from '../../providers';
import { DocumentDropZone } from '../../features/documents/components/DocumentDropZone';
import { DropResults } from '../../features/documents/components/DropResults';
import { useDropUpload } from '../../features/documents/hooks/useDropUpload';
import { DocumentGroups } from '../../features/documents/components/DocumentGroups';
import { BrokerCsvCard } from '../../features/documents/components/BrokerCsvCard';
import { AddSheet } from '../../features/documents/components/AddSheet';
import { OtherDocuments } from '../../features/documents/components/OtherDocuments';
import { TypeFlow } from '../../features/documents/components/TypeFlow';
import type { TypeNames } from '../../features/documents/hooks/useTypeNames';
import { type TypeTools, useTypeTools } from '../../features/documents/hooks/useTypeTools';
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
  /** The scan read its text but did not know its kind. */
  unknownKind?: boolean;
  /** Chosen in the picker of types (TX21): the sheet says what the app does with it. */
  type?: DocumentTypeInfo;
}

type Api = ReturnType<typeof useAuth>['api'];
type Router = ReturnType<typeof useRouter>;
type Refresh = (silent?: boolean) => Promise<void>;

interface DataArgs {
  api: Api;
  router: Router;
  userId: string | undefined;
  signIn: 'signedIn' | 'signedOut' | string;
  handoff: string | undefined;
  handoffOn: boolean;
}

/** The case, its documents, the hand-off from a phone, the polling and the tile uploads. */
function useDocumentsData({ api, router, userId, signIn, handoff, handoffOn }: DataArgs) {
  // the code of a QR hand-off is traded once; a second render or focus never presents it again
  const handoffUsed = useRef(false);
  const [handedOff, setHandedOff] = useState(false);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [banner, setBanner] = useState<string | undefined>(undefined);
  // bumps when the user comes back from another screen, so the tiles show what happened there
  const [, setTick] = useState(0);
  // bumps on every fresh list, so the document requests (N12) show what was received
  const [revision, setRevision] = useState(0);
  const caseId = useRef<string | undefined>(undefined);
  const getCaseId = useCallback(() => caseId.current, []);
  const refresh: Refresh = useCallback(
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
    if (signIn === 'signedOut') {
      router.replace('/');
      return;
    }
    if (signIn !== 'signedIn') return;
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
  }, [signIn, refresh, router, api, handoff, handoffOn]);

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

  return { load, data, banner, setBanner, handedOff, revision, caseId, refresh, tileUploads };
}

/** What the tile actions need; they are plain functions so the screen stays short. */
interface TileContext {
  api: Api;
  router: Router;
  caseId: { current: string | undefined };
  target: Target | null;
  refresh: Refresh;
  tileUploads: ReturnType<typeof useDropUpload>;
  setTarget: (target: Target | null) => void;
  setBanner: (banner: string | undefined) => void;
  setStatus: (status: string | undefined) => void;
}

async function uploadToTile(ctx: TileContext, file: PickedFile, docType: string | undefined) {
  const replaceId = ctx.target?.failedId;
  if (!ctx.caseId.current) return;
  ctx.setTarget(null);
  ctx.setBanner(undefined);
  await ctx.tileUploads.add([file], {
    slot: docType ?? 'other',
    ...(replaceId ? { replaceId } : {}),
  });
}

function openCamera(ctx: TileContext) {
  const { docType, failedId } = ctx.target ?? {};
  ctx.setTarget(null);
  const params = new URLSearchParams({ caseId: ctx.caseId.current ?? '' });
  if (docType) params.set('docType', docType);
  if (docType && failedId) params.set('replaceId', failedId);
  ctx.router.push(toHref(`/documents/camera?${params.toString()}`));
}

function finishTyped(ctx: TileContext) {
  // the server now knows the document is typed by hand: the next list shows it
  ctx.setTarget(null);
  ctx.setStatus(undefined);
  void ctx.refresh(true);
}

async function retryDocument(ctx: TileContext, documentId: string) {
  const id = ctx.caseId.current;
  if (!id) return;
  ctx.setBanner(undefined);
  try {
    await ctx.api.completeDocument(id, documentId);
    sessionMemory.retriedAt[documentId] = Date.now();
    await ctx.refresh(true);
  } catch (e) {
    ctx.setBanner(codeOf(e));
  }
}

function pressTile(ctx: TileContext, tile: Tile, title: string) {
  const action = tileAction(tile.state);
  if (action === 'retry' && tile.doc) {
    void retryDocument(ctx, tile.doc.documentId);
  } else if (action === 'capture') {
    ctx.setTarget({
      docType: tile.docType === 'other' && !tile.title ? undefined : tile.docType,
      title: tile.title ? title : '',
      failedId: tile.state === 'failed' ? tile.doc?.documentId : undefined,
      unknownKind: tile.doc?.status === 'unknown',
    });
  } else if (action === 'type') {
    // kept here though read as another type: its values are typed, the scan's belong to another document
    ctx.setTarget({ docType: tile.docType, title, failedId: tile.doc?.documentId, edit: true });
  } else if (action === 'check' && tile.doc) {
    ctx.router.push(toHref(`/documents/${tile.doc.documentId}/check`));
  }
}

function screenTiles(
  data: DocumentsResponse,
  uploads: ReturnType<typeof useDropUpload>['items'],
  known: { onlyKept: ReadonlySet<string>; names: TypeNames; typed: boolean },
) {
  const tiles = buildTiles(data.required, data.documents, {
    uploading: uploadingTiles(uploads),
    now: Date.now(),
    firstSeen: sessionMemory.firstSeen,
    retriedAt: sessionMemory.retriedAt,
    onlyKept: known.onlyKept,
    titleOf: known.names,
  });
  return {
    addMore: addAnotherTypes(data.required, tiles),
    groups: tileGroups(tiles, known.typed),
  };
}

/** The title, the intro, the partial-list warning and the phone hand-off (desktop). */
function DocumentsHeader({
  partial,
  api,
  handoffCaseId,
  onUploaded,
}: {
  partial: boolean | undefined;
  api: Api;
  /** Set only where the phone hand-off is offered (flag on, desktop, case known). */
  handoffCaseId: string | undefined;
  onUploaded: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const [phonePanel, setPhonePanel] = useState(false);
  return (
    <>
      <Text variant="question" accessibilityRole="header" testID="documents-title">
        {t('documents.title')}
      </Text>
      <Text color={colors.textSecondary}>{t('documents.intro')}</Text>
      {partial ? (
        <Text color={colors.warning} accessibilityRole="alert" testID="documents-partial">
          {`⚠ ${t('documents.partial')}`}
        </Text>
      ) : null}
      {handoffCaseId ? (
        phonePanel ? (
          <HandoffPanel
            api={api}
            caseId={handoffCaseId}
            onUploaded={onUploaded}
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
    </>
  );
}

/** What happened last: a phone hand-off, an error, a removed or moved document. */
function StatusLines({
  handedOff,
  banner,
  status,
}: {
  handedOff: boolean;
  banner: string | undefined;
  status: string | undefined;
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <>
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
          {status}
        </Text>
      ) : null}
    </>
  );
}

/** The other ways to add something: the broker CSV import (K19, behind its flag) and "Add something else". */
function MoreWays(
  props: Readonly<{
    api: Api;
    caseId: { current: string | undefined };
    refresh: Refresh;
    setTarget: (target: Target) => void;
    /** Opens the picker of types; left out while the registry is off. */
    onChooseType: (() => void) | undefined;
    /** "Other documents" has its heading already, above the documents in it. */
    headed: boolean;
  }>,
) {
  const { t } = useI18n();
  if (props.onChooseType) {
    return (
      <>
        <OtherDocuments headed={props.headed} onAdd={props.onChooseType} />
        <BrokerCsvCard api={props.api} caseId={props.caseId} refresh={props.refresh} />
      </>
    );
  }
  return (
    <>
      <BrokerCsvCard api={props.api} caseId={props.caseId} refresh={props.refresh} />
      <SecondaryButton
        testID="add-something-else"
        label={t('documents.addElse')}
        onPress={() => props.setTarget({ docType: undefined, title: '' })}
      />
    </>
  );
}

function ContinueFooter({ api, caseId }: { api: Api; caseId: { current: string | undefined } }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <>
      <PrimaryButton
        testID="documents-continue"
        label={t('common.continue')}
        onPress={() =>
          void nextAfter(api, caseId.current ?? '').then((to) => router.push(toHref(to)))
        }
      />
      <LinkButton testID="home" label={t('interview.home')} onPress={() => router.replace('/')} />
    </>
  );
}

/** Removes one document and says so; the tile shows the error when it fails. */
function useRemoval({
  api,
  caseId,
  refresh,
  say,
}: {
  api: Api;
  caseId: { current: string | undefined };
  refresh: Refresh;
  say: (message: string) => void;
}) {
  const { t } = useI18n();
  return useCallback(
    async (documentId: string, title: string) => {
      await api.deleteDocument(caseId.current ?? '', documentId);
      say(fill(t('documents.removed'), { title }));
      await refresh(true);
    },
    [api, refresh, caseId, say, t],
  );
}

/** The picker of types and the "add a document" sheet; one follows the other. */
function Sheets({
  ctx,
  tools,
  data,
  camera,
  scanOn,
}: Readonly<{
  ctx: TileContext;
  tools: TypeTools;
  data: DocumentsResponse;
  camera: Camera;
  scanOn: boolean;
}>) {
  const { target, setTarget } = ctx;
  const caseId = ctx.caseId.current ?? '';
  return (
    <>
      <TypeFlow
        request={tools.request}
        types={tools.types}
        caseId={caseId}
        place={tools.place}
        onAdd={(chosen) => {
          tools.setRequest(null);
          setTarget(chosen);
        }}
        onClose={() => {
          tools.setRequest(null);
        }}
      />
      <AddSheet
        type={target?.type}
        visible={target !== null}
        caseId={caseId}
        docType={target?.docType}
        docTitle={target?.title ?? ''}
        existingDocumentId={target?.failedId}
        editing={target?.edit === true}
        {...(target?.unknownKind
          ? { textTypes: data.required.filter((r) => r.docType !== 'other') }
          : {})}
        onClose={() => {
          setTarget(null);
        }}
        onFile={(file, type) => void uploadToTile(ctx, file, type)}
        onTyped={() => {
          finishTyped(ctx);
        }}
        onScan={
          scanOn
            ? () => {
                openCamera(ctx);
              }
            : undefined
        }
        camera={camera}
      />
    </>
  );
}

export default function DocumentsScreen() {
  const { api, state } = useAuth();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const router = useRouter();
  const { focus, handoff } = useLocalSearchParams<{ focus?: string; handoff?: string }>();
  const handoffOn = useFlag('documents.qr_handoff');
  const { scanner, camera } = usePlatform();
  const scannerAvailable = scanner.available;
  const scanFlag = useFlag('documents.camera_scanner');
  const scanOn = scanFlag && scannerAvailable;
  const width = useContentWidth();
  const desktop = width >= breakpoints.desktop;
  // the drop area is for a computer: web, from the tablet width
  const wide = width >= breakpoints.tablet;
  const [target, setTarget] = useState<Target | null>(null);
  // what was done to a repeatable document ("Removed ..."), read out politely
  const [status, setStatus] = useState<string | undefined>(undefined);
  const d = useDocumentsData({ api, router, userId, signIn: state.status, handoff, handoffOn });
  const { load, data, caseId, refresh, tileUploads, setBanner } = d;

  const { scrollRef, spots } = useScrollToFocus(focus, load.status === 'ready');

  const removeDocument = useRemoval({ api, caseId, refresh, say: setStatus });
  const tools = useTypeTools({ data, caseId, refresh, say: setStatus });

  const ctx = {
    api,
    router,
    caseId,
    target,
    refresh,
    tileUploads,
    setTarget,
    setBanner,
    setStatus,
  };

  if (load.status === 'loading') return <DocumentsLoading />;
  if (load.status === 'error' || !data) {
    return (
      <DocumentsLoadFailed
        code={load.status === 'error' ? load.code : 'generic'}
        onRetry={() => void refresh()}
      />
    );
  }

  const { addMore, groups } = screenTiles(data, tileUploads.items, tools);

  return (
    <Screen footer={<ContinueFooter api={api} caseId={caseId} />}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}
      >
        <DocumentsHeader
          partial={data.partial}
          api={api}
          handoffCaseId={handoffOn && desktop ? caseId.current : undefined}
          onUploaded={() => void refresh(true)}
        />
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
        <StatusLines handedOff={d.handedOff} banner={d.banner} status={status} />
        <DocumentRequestsSection
          api={api}
          caseId={caseId.current}
          required={data.required}
          revision={d.revision}
          onUpload={(docType, title) => setTarget({ docType, title })}
        />
        <DocumentGroups
          groups={groups}
          addMore={addMore}
          focus={focus}
          spots={spots}
          onPress={(tile, title) => pressTile(ctx, tile, title)}
          onEdit={(tile, title) =>
            setTarget({ docType: tile.docType, title, failedId: tile.doc?.documentId, edit: true })
          }
          onRemove={removeDocument}
          onAddAnother={(docType, title) => setTarget({ docType, title })}
          names={tools.names}
          moveTo={(docType) => moveTarget(data.required, docType)}
          onPlace={tools.place}
          {...(tools.typed
            ? {
                onChangeType: (tile: Tile) => {
                  tools.setRequest({ mode: 'change', tile });
                },
              }
            : {})}
        />
        <MoreWays
          api={api}
          caseId={caseId}
          refresh={refresh}
          setTarget={setTarget}
          onChooseType={
            tools.typed
              ? () => {
                  tools.setRequest({ mode: 'add' });
                }
              : undefined
          }
          headed={groups.some((g) => g.key === 'extra')}
        />
      </ScrollView>
      <Sheets ctx={ctx} tools={tools} data={data} camera={camera} scanOn={scanOn} />
    </Screen>
  );
}
