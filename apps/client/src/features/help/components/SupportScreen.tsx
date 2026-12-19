import { type Href, useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { Card, Field, LinkButton, PrimaryButton, Screen, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatWhen } from '../../account/model/format';
import { useSupportRequests } from '../hooks/useHelp';
import {
  MAX_MESSAGE,
  SUPPORT_CATEGORIES,
  type SupportCategory,
  type SupportRequest,
  categoryKey,
  paragraphs,
  statusKey,
} from '../model/help';
import { HelpGate } from './HelpGate';

function CategoryChoice(props: {
  value: SupportCategory | undefined;
  onChange: (c: SupportCategory) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('help.support.category')}
      style={{ gap: space.sm }}
    >
      <Text variant="label" color={colors.textSecondary}>
        {t('help.support.category')}
      </Text>
      {SUPPORT_CATEGORIES.map((category) => {
        const checked = props.value === category;
        return (
          <Tap
            key={category}
            testID={`support-category-${category}`}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={t(categoryKey(category))}
            onPress={() => props.onChange(category)}
            style={{
              padding: space.md,
              borderRadius: radius.input,
              borderWidth: 1.5,
              borderColor: checked ? colors.brand : colors.outline,
              backgroundColor: checked ? colors.brandTint : colors.surface,
            }}
          >
            <Text>{t(categoryKey(category))}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

function RequestCard({ request }: { request: SupportRequest }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <Card>
      <View testID={`support-request-${request.id}`} style={{ gap: space.xs }}>
        <Text variant="answer">{t(categoryKey(request.category))}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${formatWhen(request.createdAt, lang)} · ${t(statusKey(request.status))}`}
        </Text>
        {paragraphs(request.message).map((part, i) => (
          <Text key={`m${i}`}>{part}</Text>
        ))}
        {request.replies.map((reply) => (
          <View
            key={reply.id}
            testID={`support-reply-${reply.id}`}
            style={{ gap: space.xs, paddingTop: space.sm }}
          >
            <Text variant="label" color={colors.brand}>
              {`${t('help.support.answer')} · ${formatWhen(reply.createdAt, lang)}`}
            </Text>
            {paragraphs(reply.message).map((part, i) => (
              <Text key={`r${i}`}>{part}</Text>
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

function MyRequests({ support }: { support: ReturnType<typeof useSupportRequests> }) {
  const { t } = useI18n();
  const colors = useColors();
  const { state } = support;
  return (
    <View style={{ gap: space.md }}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('help.support.mine')}
      </Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' || state.status === 'missing' ? (
        <>
          <Text color={colors.error} accessibilityRole="alert" testID="support-load-error">
            {t('help.support.loadFailed')}
          </Text>
          <LinkButton label={t('common.tryAgain')} onPress={support.reload} />
        </>
      ) : null}
      {state.status === 'ready' && state.data.length === 0 ? (
        <Text color={colors.textSecondary} testID="support-none">
          {t('help.support.none')}
        </Text>
      ) : null}
      {state.status === 'ready'
        ? state.data.map((r) => <RequestCard key={r.id} request={r} />)
        : null}
    </View>
  );
}

/** Contact support (OP08): pick a subject, write a message, send; below, the person's requests and the answers. */
function SupportView() {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const support = useSupportRequests();
  return (
    <Screen
      scroll
      footer={
        <LinkButton
          testID="support-back"
          label={t('help.back')}
          onPress={() => router.replace('/help' as Href)}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="support-title">
        {t('help.support.title')}
      </Text>
      <Text>{t('help.support.intro')}</Text>
      <CategoryChoice value={support.category} onChange={support.setCategory} />
      <Field
        label={t('help.support.message')}
        value={support.message}
        onChangeText={support.setMessage}
        multiline
        numberOfLines={6}
        maxLength={MAX_MESSAGE}
        testID="support-message"
        {...(support.problem ? { error: t(support.problem) } : {})}
      />
      {support.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="support-error">
          {errorText(support.error)}
        </Text>
      ) : null}
      {support.sent ? (
        <Text accessibilityRole="alert" testID="support-sent">
          {t('help.support.sent')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="support-send"
        label={t('help.support.send')}
        loading={support.sending}
        onPress={() => void support.send()}
      />
      <MyRequests support={support} />
    </Screen>
  );
}

export function SupportScreen() {
  return (
    <HelpGate>
      <SupportView />
    </HelpGate>
  );
}
