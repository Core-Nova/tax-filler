import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '../../../api/client';
import { chosenCase } from '../../../features/questionnaire/model/stepMemory';
import { ValueRow } from '../../../components/ValueRow';
import { AnswerTile } from '../../../components/AnswerTile';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { FoundText } from '../../../documents/FoundText';
import { useDocumentText } from '../../../documents/useDocumentText';
import {
  bboxToPixels,
  buildConfirmPayload,
  canConfirm,
  fieldsToConfirm,
  fill,
  initialInputs,
  isCheckbox,
  isUncertain,
  pageAlt,
  pageOf,
  yearMismatch,
} from '../../../documents/logic';
import type { Proposal, ProposalField } from '../../../documents/types';
import { currencyLabel, localText } from '../../../interview/logic';
import type { LocalText } from '../../../interview/types';
import { useAuth, useColors, useI18n } from '../../../providers';
import { breakpoints, fixed, radius, size, space, stroke } from '../../../theme/tokens';

type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

function codeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

interface ConfirmArgs {
  api: ReturnType<typeof useAuth>['api'];
  router: ReturnType<typeof useRouter>;
  id: string | undefined;
  proposal: Proposal | null;
  inputs: Record<string, string>;
  busy: boolean;
  caseRef: { current: { id: string; version: number } | undefined };
  reopen: () => Promise<void>;
  setErrors: (errors: Record<string, string>) => void;
  setBusy: (busy: boolean) => void;
  setBanner: (banner: string | undefined) => void;
}

async function confirmValues(args: ConfirmArgs) {
  const { api, router, id, proposal, inputs, busy, caseRef, reopen } = args;
  const { setErrors, setBusy, setBanner } = args;
  const c = caseRef.current;
  if (!proposal || !c || !id || busy) return;
  const res = buildConfirmPayload(fieldsToConfirm(proposal.fields, inputs), inputs);
  if ('errors' in res) {
    setErrors(res.errors);
    return;
  }
  setErrors({});
  setBusy(true);
  setBanner(undefined);
  try {
    await api.confirmProposal(c.id, id, res.ok.fields, c.version);
    router.replace('/documents');
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      // someone changed the return: take the latest version (and keep the typed values)
      setBanner('case_changed');
      await reopen();
    } else {
      setBanner(codeOf(e));
    }
  } finally {
    setBusy(false);
  }
}

/** M11: the page on top (left on wide screens), the values below (right). */
export default function CheckValuesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, state } = useAuth();
  const userId = state.status === 'signedIn' ? state.me.id : undefined;
  const { t, lang } = useI18n();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.desktop;

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | undefined>(undefined);
  const [currency, setCurrency] = useState('EUR');
  const [overridden, setOverridden] = useState(false);
  const [docTitle, setDocTitle] = useState<LocalText | null>(null);
  const caseRef = useRef<{ id: string; version: number } | undefined>(undefined);

  const open = useCallback(async () => {
    if (!id) return;
    try {
      const known = chosenCase(userId);
      const c = known ? await api.getCase(known) : await api.createCase();
      caseRef.current = { id: c.id, version: c.version };
      setCurrency(c.currency);
      const p = await api.proposal(c.id, id);
      setProposal(p);
      // the document's title is only for the page image's alt text: best effort
      api
        .documents(c.id)
        .then((d) => setDocTitle(d.required.find((r) => r.docType === p.docType)?.title ?? null))
        .catch(() => undefined);
      // keep what the user already typed when this runs again after a conflict
      setInputs((old) => ({ ...initialInputs(p.fields, lang), ...old }));
      setSelected((s) => s ?? p.fields.find((f) => f.bbox)?.key);
      setLoad({ status: 'ready' });
    } catch (e) {
      setLoad({ status: 'error', code: codeOf(e) });
    }
    // the language only decides how amounts are written at the start
  }, [api, id, userId]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  if (load.status === 'loading') return <LoadingScreen />;

  if (load.status === 'error' || !proposal || !id) {
    const code = load.status === 'error' ? load.code : 'generic';
    return <LoadErrorScreen code={code} onRetry={() => void open()} />;
  }

  const fields = proposal.fields;
  const current = fields.find((f) => f.key === selected);
  const page = pageOf(current ?? fields.find((f) => f.bbox));
  const warning = yearMismatch(proposal);
  const ready = canConfirm(proposal, inputs, overridden);
  const imageTitle = (docTitle ? localText(docTitle, lang) : '') || t('documents.other');

  const image = (
    <PageImage
      uri={api.pageImageUrl(caseRef.current?.id ?? '', id, page)}
      alt={pageAlt(t('check.pageAlt'), imageTitle, page)}
      box={current?.bbox}
    />
  );

  const rows = (
    <CheckRows
      caseId={caseRef.current?.id}
      documentId={id}
      fields={fields}
      inputs={inputs}
      errors={errors}
      selected={selected}
      banner={banner}
      warning={warning}
      overridden={overridden}
      currency={currency}
      setInputs={setInputs}
      setSelected={setSelected}
      setOverridden={setOverridden}
    />
  );

  const footer = (
    <PrimaryButton
      testID="confirm"
      label={t('check.confirm')}
      disabled={!ready}
      loading={busy}
      onPress={() =>
        void confirmValues({
          api,
          router,
          id,
          proposal,
          inputs,
          busy,
          caseRef,
          reopen: open,
          setErrors,
          setBusy,
          setBanner,
        })
      }
    />
  );

  const Layout = wide ? WideLayout : NarrowLayout;
  return <Layout image={image} rows={rows} footer={footer} />;
}

function LoadingScreen() {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      </View>
    </Screen>
  );
}

function LoadErrorScreen({ code, onRetry }: { code: string; onRetry: () => void }) {
  const { t, errorText } = useI18n();
  const router = useRouter();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="retry" label={t('common.tryAgain')} onPress={onRetry} />
          <LinkButton label={t('check.back')} onPress={() => router.replace('/documents')} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" testID="load-error">
        {code === 'not_found' || code === 'document_not_found'
          ? t('check.notReady')
          : errorText(code)}
      </Text>
    </Screen>
  );
}

interface ValueRowsProps {
  fields: ProposalField[];
  inputs: Record<string, string>;
  errors: Record<string, string>;
  selected: string | undefined;
  banner: string | undefined;
  warning: ReturnType<typeof yearMismatch>;
  overridden: boolean;
  currency: string;
  setInputs: (update: (s: Record<string, string>) => Record<string, string>) => void;
  setSelected: (key: string) => void;
  setOverridden: (overridden: boolean) => void;
}

/** The proposed values, and below them the rest of what the scan read (K27), to correct a value or fill a gap. */
function CheckRows(
  props: Readonly<ValueRowsProps & { caseId: string | undefined; documentId: string }>,
) {
  const { caseId, documentId, ...rows } = props;
  const { api } = useAuth();
  const text = useDocumentText(api, caseId, documentId);
  // the input the person was last in; `selected` also starts on the first value, without them
  const [focused, setFocused] = useState<string | undefined>(undefined);
  return (
    <View style={{ gap: space.lg }}>
      <ValueRows
        {...rows}
        setSelected={(key) => {
          rows.setSelected(key);
          setFocused(key);
        }}
      />
      <FoundText
        text={text}
        fields={rows.fields}
        inputs={rows.inputs}
        focused={focused}
        onFill={(key, value) => {
          rows.setInputs((s) => ({ ...s, [key]: value }));
          rows.setSelected(key);
        }}
      />
    </View>
  );
}

/** The banner, the year warning and one row per proposed value. */
function ValueRows(props: ValueRowsProps) {
  const { fields, inputs, errors, selected, banner, warning, overridden, currency } = props;
  const { setInputs, setSelected, setOverridden } = props;
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.lg }}>
      {banner ? (
        <Text color={colors.warning} accessibilityRole="alert" testID="check-banner">
          {errorText(banner)}
        </Text>
      ) : null}
      {warning ? (
        <View
          testID="year-warning"
          accessibilityRole="alert"
          style={{
            gap: space.md,
            padding: space.lg,
            borderRadius: radius.card,
            borderWidth: stroke.regular,
            borderColor: colors.warning,
            backgroundColor: colors.surface,
          }}
        >
          <Text color={colors.warning}>
            {`⚠ ${fill(t('check.yearMismatch'), { documentYear: warning.documentYear, caseYear: warning.caseYear })}`}
          </Text>
          <AnswerTile
            testID="use-anyway"
            label={t('check.useAnyway')}
            selected={overridden}
            onPress={() => setOverridden(true)}
          />
        </View>
      ) : null}
      {fields.map((f) => (
        <FieldRow
          key={f.key}
          field={f}
          value={inputs[f.key] ?? ''}
          selected={selected === f.key}
          error={errors[f.key] ? errorText(errors[f.key]) : undefined}
          currency={currency}
          lang={lang}
          onChange={(v) => setInputs((s) => ({ ...s, [f.key]: v }))}
          onFocus={() => setSelected(f.key)}
        />
      ))}
    </View>
  );
}

function WideLayout({
  image,
  rows,
  footer,
}: {
  image: ReactNode;
  rows: ReactNode;
  footer: ReactNode;
}) {
  const colors = useColors();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1, flexDirection: 'row', gap: space.xxl, padding: space.xl }}>
        {/* tabIndex: the page image has nothing to focus, so the arrow keys could not scroll it (WCAG 2.1.1) */}
        <ScrollView tabIndex={0} style={{ flex: 1 }} contentContainerStyle={{ gap: space.lg }}>
          {image}
        </ScrollView>
        <View style={{ flex: 1, maxWidth: size.contentWidth, gap: space.lg }}>
          <Header onBack={() => router.replace('/documents')} />
          <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>{rows}</ScrollView>
          {footer}
        </View>
      </View>
    </SafeAreaView>
  );
}

function NarrowLayout({
  image,
  rows,
  footer,
}: {
  image: ReactNode;
  rows: ReactNode;
  footer: ReactNode;
}) {
  const router = useRouter();
  return (
    <Screen footer={footer}>
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Header onBack={() => router.replace('/documents')} />
        {image}
        {rows}
      </ScrollView>
    </Screen>
  );
}

function Header({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <LinkButton testID="back-to-documents" label={t('check.back')} onPress={onBack} />
      <Text variant="question" accessibilityRole="header" testID="check-title">
        {t('check.title')}
      </Text>
      <Text color={colors.textSecondary}>{t('check.body')}</Text>
    </View>
  );
}

function FieldRow({
  field,
  value,
  selected,
  error,
  currency,
  lang,
  onChange,
  onFocus,
}: {
  field: ProposalField;
  value: string;
  selected: boolean;
  error: string | undefined;
  currency: string;
  lang: 'bg' | 'en';
  onChange: (v: string) => void;
  onFocus: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const type = (field.type ?? '').toLowerCase();
  if (isCheckbox(field)) {
    const label = localText(field.label, lang) || field.key;
    return (
      <View style={{ gap: space.sm }} testID={`value-${field.key}`}>
        <Text variant="label" color={colors.textSecondary}>
          {label}
        </Text>
        {(
          [
            ['true', 'check.yes'],
            ['false', 'check.no'],
          ] as const
        ).map(([v, key]) => (
          <AnswerTile
            key={v}
            testID={`value-${field.key}-${v}`}
            label={t(key)}
            accessibilityLabel={`${label}: ${t(key)}`}
            selected={value === v}
            onPress={() => {
              onFocus();
              onChange(v);
            }}
          />
        ))}
        {error ? (
          <Text color={colors.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </View>
    );
  }
  const money = type === 'money' || type === 'amount' || type === 'currency';
  return (
    <ValueRow
      testID={`value-${field.key}`}
      label={localText(field.label, lang) || field.key}
      value={value}
      onChange={onChange}
      onFocus={onFocus}
      selected={selected}
      needsInput={isUncertain(field)}
      error={error}
      suffix={money ? currencyLabel(currency) : type === 'percent' ? '%' : undefined}
      keyboardType={
        money || type === 'percent' ? 'decimal-pad' : type === 'number' ? 'number-pad' : 'default'
      }
    />
  );
}

/** The page image with the chosen value's box outlined on it. */
function PageImage({
  uri,
  alt,
  box,
}: {
  uri: string;
  alt: string;
  box: number[] | null | undefined;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const [boxWidth, setBoxWidth] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    setNatural(null);
  }, [uri]);

  const height = natural && boxWidth ? (boxWidth * natural.h) / natural.w : boxWidth * 1.414;
  const outline = bboxToPixels(box, boxWidth, height);

  return (
    <View
      onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
      style={{
        width: '100%',
        borderRadius: radius.input,
        overflow: 'hidden',
        borderWidth: stroke.regular,
        borderColor: colors.border,
        // the page is shown as it is, in the same colours in light and dark themes
        backgroundColor: fixed.scanPage,
      }}
    >
      {failed ? (
        <View style={{ padding: space.xl }}>
          <Text color={fixed.scanPageInk} testID="page-failed">
            {t('check.imageFailed')}
          </Text>
        </View>
      ) : (
        <View style={{ width: boxWidth, height }}>
          <Image
            testID="page-image"
            source={{ uri }}
            alt={alt}
            // react-native-web puts this on the <img> as alt; its own alt prop is dropped
            accessibilityLabel={alt}
            accessibilityRole="image"
            resizeMode="contain"
            style={{ width: boxWidth, height }}
            onLoad={(e) => {
              const s = e.nativeEvent.source;
              if (s?.width && s?.height) setNatural({ w: s.width, h: s.height });
            }}
            onError={() => setFailed(true)}
          />
          {outline ? (
            <View
              testID="bbox"
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: outline.left,
                top: outline.top,
                width: outline.width,
                height: outline.height,
                borderWidth: stroke.frame,
                borderColor: colors.brand,
                borderRadius: radius.xs,
                backgroundColor: fixed.scanHighlight,
              }}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}
