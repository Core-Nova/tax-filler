import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { LegalReadLinks } from '../../legal/components/LegalReadLinks';
import type { PublicPageApi } from '../api/publicPageApi';
import { useFirmSignUp, type Shown } from '../hooks/useFirmSignUp';
import { useHttpPublicPageApi } from '../hooks/usePublicPageApi';
import { EMPTY_FORM, pagePath, type PublicFirmPage, type SignUpForm } from '../model/publicPage';
import { PlatformLine, PrivacyBlock, TraderBlock } from './FirmIdentity';
import { PageGate } from './PageGate';
import '../../../i18n/publicPageCatalog';

type Change = <K extends keyof SignUpForm>(key: K, value: SignUpForm[K]) => void;

function useShownText() {
  const copyOf = useCopy();
  return (shown: Shown | undefined, field: Shown['field']) =>
    shown?.field === field ? copyOf(shown.key, shown.values) : undefined;
}

function Fields({
  form,
  shown,
  onChange,
  onSubmit,
}: Readonly<{
  form: SignUpForm;
  shown: Shown | undefined;
  onChange: Change;
  onSubmit: () => void;
}>) {
  const copyOf = useCopy();
  const errorOf = useShownText();
  const nameError = errorOf(shown, 'name');
  const emailError = errorOf(shown, 'email');
  const passwordError = errorOf(shown, 'password');
  return (
    <>
      <Field
        testID="pub-name-field"
        label={copyOf('pub.field.name')}
        hint={copyOf('pub.field.nameHint')}
        {...(nameError ? { error: nameError } : {})}
        value={form.name}
        onChangeText={(v) => {
          onChange('name', v);
        }}
        autoComplete="name"
      />
      <Field
        testID="pub-email"
        label={copyOf('signUp.email')}
        {...(emailError ? { error: emailError } : {})}
        value={form.email}
        onChangeText={(v) => {
          onChange('email', v);
        }}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field
        testID="pub-password"
        label={copyOf('signUp.password')}
        hint={copyOf('signUp.passwordHint')}
        {...(passwordError ? { error: passwordError } : {})}
        value={form.password}
        onChangeText={(v) => {
          onChange('password', v);
        }}
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={onSubmit}
      />
    </>
  );
}

function Boxes({
  form,
  shown,
  onChange,
}: Readonly<{ form: SignUpForm; shown: Shown | undefined; onChange: Change }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const errorOf = useShownText();
  const consentError = errorOf(shown, 'terms') ?? errorOf(shown, 'privacy');
  return (
    <View style={{ gap: space.xs }}>
      <LegalReadLinks />
      <AckCheckbox
        testID="pub-terms"
        label={copyOf('pub.terms')}
        checked={form.terms}
        onToggle={() => {
          onChange('terms', !form.terms);
        }}
      />
      <AckCheckbox
        testID="pub-privacy"
        label={copyOf('pub.privacy')}
        checked={form.privacy}
        onToggle={() => {
          onChange('privacy', !form.privacy);
        }}
      />
      <AckCheckbox
        testID="pub-news"
        label={copyOf('pub.news')}
        checked={form.news}
        onToggle={() => {
          onChange('news', !form.news);
        }}
      />
      {consentError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="pub-consent-error">
          {consentError}
        </Text>
      ) : null}
    </View>
  );
}

function Sent() {
  const copyOf = useCopy();
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header" aria-level={1} testID="pub-sent-title">
        {copyOf('signUp.sentTitle')}
      </Text>
      <Text testID="pub-sent">{copyOf('pub.sent')}</Text>
    </Screen>
  );
}

function Form({
  api,
  page,
  slug,
}: Readonly<{ api: PublicPageApi; page: PublicFirmPage; slug: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const errorOf = useShownText();
  const [form, setForm] = useState<SignUpForm>(EMPTY_FORM);
  const flow = useFirmSignUp(api, slug);
  const { clear, submit } = flow;
  const onChange = useCallback<Change>(
    (key, value) => {
      setForm((prev) => ({ ...prev, [key]: value }));
      clear();
    },
    [clear],
  );
  if (flow.sent) return <Sent />;
  const name = page.name ?? copyOf('pub.firmFallback');
  const formError = errorOf(flow.shown, 'form');
  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="pub-submit"
            label={copyOf('pub.submit')}
            loading={flow.busy}
            onPress={() => {
              void submit(form);
            }}
          />
          <LinkButton
            testID="pub-back"
            label={copyOf('pub.backToPage')}
            onPress={() => {
              router.replace(toHref(pagePath(slug)));
            }}
          />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" aria-level={1}>
        {copyOf('pub.signUp.title', { name })}
      </Text>
      <Text color={colors.textSecondary}>{copyOf('pub.signUp.share', { name })}</Text>
      <Fields
        form={form}
        shown={flow.shown}
        onChange={onChange}
        onSubmit={() => {
          void submit(form);
        }}
      />
      <Boxes form={form} shown={flow.shown} onChange={onChange} />
      <PrivacyBlock page={page} />
      <TraderBlock page={page} />
      <PlatformLine page={page} />
      {formError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="pub-form-error">
          {formError}
        </Text>
      ) : null}
    </Screen>
  );
}

function SignUpView({ slug, api }: Readonly<{ slug: string; api: PublicPageApi }>) {
  const copyOf = useCopy();
  return (
    <PageGate api={api} slug={slug}>
      {(page) =>
        page.signUpOpen ? (
          <Form api={api} page={page} slug={slug} />
        ) : (
          <Screen>
            <Text variant="title" accessibilityRole="header" aria-level={1}>
              {copyOf('pub.missing.title')}
            </Text>
            <Text testID="pub-closed">{copyOf('pub.closed')}</Text>
          </Screen>
        )
      }
    </PageGate>
  );
}

function WithHttpApi({ slug }: Readonly<{ slug: string }>) {
  return <SignUpView slug={slug} api={useHttpPublicPageApi()} />;
}

/** The sign-up from a firm's page (AF56): name, e-mail, password, unticked terms and privacy boxes, optional news. */
export function SignUpScreen({ slug, api }: Readonly<{ slug: string; api?: PublicPageApi }>) {
  return api ? <SignUpView slug={slug} api={api} /> : <WithHttpApi slug={slug} />;
}
