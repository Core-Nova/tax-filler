import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text as RNText, View } from 'react-native';
import type { Api } from '../api/client';
import { LinkButton, SecondaryButton, Text } from '../components/ui';
import { useColors, useI18n } from '../providers';
import { fixed, radius, size, space, stroke, type } from '../theme/tokens';
import { clock, createPanel } from './handoffPanelModel';
import { type Qr, encodeQr } from './qr';
import { fill } from './logic';

/** Modules of white around the code, as the QR standard asks. */
const QUIET = 4;
const CELL = 6;

/** The code drawn as views: dark runs on a white page, the same in both themes so every phone reads it. */
export function QrView({ qr, label }: { qr: Qr; label: string }) {
  const side = (qr.size + QUIET * 2) * CELL;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID="handoff-qr"
      style={{
        width: side,
        // a11y-ok: a QR code drawn from views, no text inside
        height: side,
        padding: QUIET * CELL,
        backgroundColor: fixed.scanPage,
        borderRadius: radius.input,
      }}
    >
      {qr.rows.map((row, y) => (
        // a11y-ok: one row of the QR code, no text
        <View key={y} style={{ height: CELL, width: qr.size * CELL }}>
          {row.runs.map(([x, n]) => (
            <View
              key={x}
              style={{
                position: 'absolute',
                left: x * CELL,
                width: n * CELL,
                height: CELL,
                backgroundColor: fixed.scanPageInk,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export function HandoffPanel({
  api,
  caseId,
  onUploaded,
  onClose,
}: {
  api: Pick<Api, 'createHandoff' | 'documents'>;
  caseId: string;
  /** The phone uploaded: the screen reloads its document list. */
  onUploaded: () => void;
  onClose: () => void;
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const uploaded = useRef(onUploaded);
  uploaded.current = onUploaded;
  const panel = useMemo(
    () =>
      createPanel({
        createHandoff: () => api.createHandoff(caseId),
        documentIds: async () => (await api.documents(caseId)).documents.map((d) => d.documentId),
        onUploaded: () => uploaded.current(),
      }),
    [api, caseId],
  );
  const [state, setState] = useState(panel.getState());
  useEffect(() => {
    const off = panel.subscribe(() => setState(panel.getState()));
    void panel.start();
    return () => {
      off();
      panel.close();
    };
  }, [panel]);

  const qr = useMemo(() => (state.link ? encodeQr(state.link) : undefined), [state.link]);
  const steps = ['handoff.step1', 'handoff.step2', 'handoff.step3'] as const;

  return (
    <View
      testID="handoff-panel"
      style={{
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card,
        borderWidth: stroke.hairline,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        maxWidth: size.contentWidth,
      }}
    >
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {t('handoff.title')}
      </Text>
      {steps.map((k) => (
        <Text key={k} color={colors.textSecondary}>
          {t(k)}
        </Text>
      ))}
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('handoff.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <Text color={colors.error} accessibilityRole="alert" testID="handoff-error">
          {errorText(state.errorCode ?? 'generic')}
        </Text>
      ) : null}
      {qr && (state.status === 'active' || state.status === 'expired') ? (
        <View
          style={{
            alignItems: 'flex-start',
            gap: space.sm,
            opacity: state.status === 'expired' ? 0.3 : 1,
          }}
        >
          <QrView qr={qr} label={t('handoff.qrLabel')} />
        </View>
      ) : null}
      {state.status === 'active' ? (
        <>
          <Text color={colors.textSecondary} testID="handoff-countdown">
            {fill(t('handoff.expires'), { time: clock(state.secondsLeft) })}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {t('handoff.linkLabel')}
          </Text>
          <RNText
            selectable
            testID="handoff-link"
            style={{
              color: colors.text,
              fontFamily: type.caption.fontFamily,
              fontSize: type.caption.fontSize,
              lineHeight: type.caption.lineHeight,
            }}
          >
            {state.link}
          </RNText>
        </>
      ) : null}
      {state.status === 'expired' ? (
        <Text aria-live="polite" color={colors.warning} testID="handoff-expired">
          {t('handoff.expired')}
        </Text>
      ) : null}
      {state.status === 'uploaded' ? (
        <Text aria-live="polite" color={colors.success} testID="handoff-uploaded">
          {t('handoff.uploaded')}
        </Text>
      ) : null}
      <SecondaryButton
        testID="handoff-new"
        label={t('handoff.newCode')}
        onPress={() => void panel.start()}
      />
      <LinkButton testID="handoff-close" label={t('handoff.close')} onPress={onClose} />
    </View>
  );
}
