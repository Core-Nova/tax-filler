import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, TAX_YEAR } from '../../../api/client';
import { ValueRow } from '../../../components/ValueRow';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { sessionMemory } from '../../../documents/io';
import {
  allFilled,
  bboxToPixels,
  buildConfirmPayload,
  initialInputs,
  isUncertain,
  pageOf,
} from '../../../documents/logic';
import type { Proposal, ProposalField } from '../../../documents/types';
import { currencyLabel, localText } from '../../../interview/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { breakpoints, radius, size, space } from '../../../theme/tokens';

type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

function codeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

/** M11: the page on top (left on wide screens), the values below (right). */
export default function CheckValuesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, state } = useAuth();
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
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
  const caseRef = useRef<{ id: string; version: number } | undefined>(undefined);

  const open = useCallback(async () => {
    if (!id) return;
    try {
      const c = await api.createCase(TAX_YEAR);
      caseRef.current = { id: c.id, version: c.version };
      setCurrency(c.currency);
      const p = await api.proposal(c.id, id);
      setProposal(p);
      // keep what the user already typed when this runs again after a conflict
      setInputs((old) => ({ ...initialInputs(p.fields, lang), ...old }));
      setSelected((s) => s ?? p.fields.find((f) => f.bbox)?.key);
      setLoad({ status: 'ready' });
    } catch (e) {
      setLoad({ status: 'error', code: codeOf(e) });
    }
    // the language only decides how amounts are written at the start
  }, [api, id]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  async function confirm() {
    const c = caseRef.current;
    if (!proposal || !c || !id || busy) return;
    const res = buildConfirmPayload(proposal.fields, inputs);
    if ('errors' in res) {
      setErrors(res.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setBanner(undefined);
    try {
      await api.confirmProposal(c.id, id, res.ok.fields, c.version);
      sessionMemory.confirmedIds.add(id);
      router.replace('/documents' as Href);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // someone changed the return: take the latest version (and keep the typed values)
        setBanner('case_changed');
        await open();
      } else {
        setBanner(codeOf(e));
      }
    } finally {
      setBusy(false);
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

  if (load.status === 'error' || !proposal || !id) {
    const code = load.status === 'error' ? load.code : 'generic';
    return (
      <Screen
        footer={
          <>
            <PrimaryButton
              testID="retry"
              label={t('common.tryAgain')}
              onPress={() => void open()}
            />
            <LinkButton
              label={t('check.back')}
              onPress={() => router.replace('/documents' as Href)}
            />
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

  const fields = proposal.fields;
  const current = fields.find((f) => f.key === selected);
  const page = pageOf(current ?? fields.find((f) => f.bbox));
  const ready = allFilled(fields, inputs);

  const image = (
    <PageImage
      uri={api.pageImageUrl(caseRef.current?.id ?? '', id, page)}
      page={page}
      box={current?.bbox}
    />
  );

  const rows = (
    <View style={{ gap: space.lg }}>
      {banner ? (
        <Text color={colors.warning} accessibilityRole="alert" testID="check-banner">
          {errorText(banner)}
        </Text>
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

  const footer = (
    <PrimaryButton
      testID="confirm"
      label={t('check.confirm')}
      disabled={!ready}
      loading={busy}
      onPress={() => void confirm()}
    />
  );

  if (wide) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: space.xxl, padding: space.xl }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.lg }}>
            {image}
          </ScrollView>
          <View style={{ flex: 1, maxWidth: size.contentWidth, gap: space.lg }}>
            <Header onBack={() => router.replace('/documents' as Href)} />
            <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>{rows}</ScrollView>
            {footer}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Screen footer={footer}>
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Header onBack={() => router.replace('/documents' as Href)} />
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
  const type = (field.type ?? '').toLowerCase();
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
  page,
  box,
}: {
  uri: string;
  page: number;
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
        borderWidth: 1.5,
        borderColor: colors.border,
        // the page is shown as it is, in the same colours in light and dark themes
        backgroundColor: '#FFFFFF',
      }}
    >
      {failed ? (
        <View style={{ padding: space.xl }}>
          <Text color="#14213D" testID="page-failed">
            {t('check.imageFailed')}
          </Text>
        </View>
      ) : (
        <View style={{ width: boxWidth, height }}>
          <Image
            testID="page-image"
            source={{ uri }}
            alt={`${t('check.page')} ${page + 1}`}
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
                borderWidth: 3,
                borderColor: colors.brand,
                borderRadius: 4,
                backgroundColor: 'rgba(15,118,110,0.12)',
              }}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}
