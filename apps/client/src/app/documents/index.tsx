import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import { ApiError, TAX_YEAR } from '../../api/client';
import { nextAfter } from '../../features/finish/api/loaders';
import { RepeaterTile } from '../../components/RepeaterTile';
import { LinkButton, PrimaryButton, Screen, SecondaryButton, Text } from '../../components/ui';
import { CaptureSheet } from '../../documents/CaptureSheet';
import { HandoffPanel } from '../../documents/HandoffPanel';
import { handoffCodeFrom, redeemHandoffCase } from '../../documents/handoff';
import { useFlag } from '../../features/flags/useFlag';
import { type PickedFile, sessionMemory, uploadDocument } from '../../documents/io';
import {
  POLL_INTERVAL_MS,
  type Tile,
  addAnotherTypes,
  buildTiles,
  fill,
  shouldPoll,
  stateWords,
  tileAction,
  tileDisplayTitle,
  tileTitle,
  trackFirstSeen,
} from '../../documents/logic';
import type { DocumentsResponse } from '../../documents/types';
import type { MessageKey } from '../../i18n/messages';
import { useAuth, useColors, useI18n } from '../../providers';
import { localText } from '../../interview/logic';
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

function codeOf(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  if (e instanceof Error && e.message === 'upload_failed') return 'upload_failed';
  return 'generic';
}

export default function DocumentsScreen() {
  const { api, state } = useAuth();
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { focus, handoff } = useLocalSearchParams<{ focus?: string; handoff?: string }>();
  const handoffOn = useFlag('documents.qr_handoff');
  const desktop = useWindowDimensions().width >= breakpoints.desktop;
  const [phonePanel, setPhonePanel] = useState(false);
  // the code of a QR hand-off is traded once; a second render or focus never presents it again
  const handoffUsed = useRef(false);
  const [handedOff, setHandedOff] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // where the tile named by `?focus=` sits, so the page can scroll to it once
  const spots = useRef({ group: {} as Record<string, number>, tile: 0, groupKey: '', done: false });

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const [target, setTarget] = useState<Target | null>(null);
  const [banner, setBanner] = useState<string | undefined>(undefined);
  // what was done to a repeatable document ("Removed ..."), read out politely
  const [status, setStatus] = useState<string | undefined>(undefined);
  // bumps when the user comes back from another screen, so the tiles show what happened there
  const [, setTick] = useState(0);
  const caseId = useRef<string | undefined>(undefined);

  const refresh = useCallback(
    async (silent = false) => {
      try {
        if (!caseId.current) caseId.current = (await api.createCase(TAX_YEAR)).id;
        const fresh = await api.documents(caseId.current);
        trackFirstSeen(sessionMemory.firstSeen, fresh.documents, Date.now());
        setData(fresh);
        setLoad({ status: 'ready' });
      } catch (e) {
        // a failed background refresh keeps what is on screen
        if (!silent) setLoad({ status: 'error', code: codeOf(e) });
      }
    },
    [api],
  );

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

  useEffect(() => {
    if (!focus || load.status !== 'ready' || spots.current.done) return;
    const timer = setTimeout(() => {
      const { group, tile, groupKey } = spots.current;
      if (!groupKey) return;
      spots.current.done = true;
      scrollRef.current?.scrollTo({
        y: Math.max(0, (group[groupKey] ?? 0) + tile - space.lg),
        animated: false,
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [focus, load.status]);

  async function onFile(file: PickedFile, docType: string | undefined) {
    const id = caseId.current;
    const replace = target?.failedId;
    if (!id) return;
    const key = docType ?? 'other';
    setTarget(null);
    setBanner(undefined);
    setUploads((u) => ({ ...u, [key]: 0 }));
    try {
      await uploadDocument(api, id, file, docType, (pct) =>
        setUploads((u) => ({ ...u, [key]: pct })),
      );
      if (replace) await api.deleteDocument(id, replace).catch(() => undefined);
      await refresh(true);
    } catch (e) {
      setBanner(codeOf(e));
    } finally {
      setUploads((u) => Object.fromEntries(Object.entries(u).filter(([k]) => k !== key)));
    }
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

  if (load.status === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }

  if (load.status === 'error' || !data) {
    const code = load.status === 'error' ? load.code : 'generic';
    return (
      <Screen
        footer={
          <>
            <PrimaryButton
              testID="retry"
              label={t('common.tryAgain')}
              onPress={() => void refresh()}
            />
            <LinkButton label={t('interview.home')} onPress={() => router.replace('/')} />
          </>
        }
      >
        <Text variant="title" accessibilityRole="header" testID="load-error">
          {errorText(code)}
        </Text>
      </Screen>
    );
  }

  const tiles = buildTiles(data.required, data.documents, {
    uploading: uploads,
    now: Date.now(),
    firstSeen: sessionMemory.firstSeen,
    retriedAt: sessionMemory.retriedAt,
  });
  const addMore = addAnotherTypes(data.required, tiles);
  const groups: { key: string; title: MessageKey; tiles: Tile[] }[] = [
    {
      key: 'required',
      title: 'documents.sectionRequired',
      tiles: tiles.filter((x) => x.section === 'required'),
    },
    {
      key: 'optional',
      title: 'documents.sectionOptional',
      tiles: tiles.filter((x) => x.section === 'optional'),
    },
    {
      key: 'extra',
      title: 'documents.sectionOther',
      tiles: tiles.filter((x) => x.section === 'extra'),
    },
  ];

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
        {groups
          .filter((g) => g.tiles.length > 0)
          .map((g) => (
            <View
              key={g.key}
              style={{ gap: space.md }}
              testID={`group-${g.key}`}
              onLayout={(e) => {
                spots.current.group[g.key] = e.nativeEvent.layout.y;
              }}
            >
              <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
                {t(g.title)}
              </Text>
              {g.tiles.map((tile) => {
                const base = tileTitle(tile, lang, t('documents.other'));
                const title = tileDisplayTitle(base, tile);
                const stateWord = stateWords(tile, t(`tile.${tile.state}` as MessageKey));
                // a slow tile is also the "Try again" button
                const words =
                  tile.state === 'slow' ? `${stateWord}. ${t('common.tryAgain')}` : stateWord;
                const hit = focus !== undefined && (tile.docType === focus || tile.key === focus);
                return (
                  <View
                    key={tile.key}
                    onLayout={
                      hit
                        ? (e) => {
                            spots.current.tile = e.nativeEvent.layout.y;
                            spots.current.groupKey = g.key;
                          }
                        : undefined
                    }
                  >
                    <RepeaterTile
                      tile={tile}
                      title={title}
                      stateLabel={words}
                      actionable={tileAction(tile.state) !== 'none'}
                      highlighted={hit}
                      onPress={() => press(tile, base)}
                      onEdit={() =>
                        setTarget({
                          docType: tile.docType,
                          title: base,
                          failedId: tile.doc?.documentId,
                          edit: true,
                        })
                      }
                      onRemove={() => removeDocument(tile.doc?.documentId ?? '', title)}
                    />
                  </View>
                );
              })}
              {addMore
                .filter((r) => (r.required ? 'required' : 'optional') === g.key)
                .map((r) => (
                  <SecondaryButton
                    key={r.docType}
                    testID={`add-another-${r.docType}`}
                    label={fill(t('documents.addAnother'), { title: localText(r.title, lang) })}
                    onPress={() =>
                      setTarget({ docType: r.docType, title: localText(r.title, lang) })
                    }
                  />
                ))}
            </View>
          ))}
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
      />
    </Screen>
  );
}
