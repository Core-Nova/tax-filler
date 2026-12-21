import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Card, Field, LinkButton, Screen, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useHelpArticles } from '../hooks/useHelp';
import { HelpGate } from './HelpGate';

function ArticleList({ q }: { q: string }) {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { state, reload } = useHelpArticles(q);
  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (state.status !== 'ready') {
    return (
      <>
        <Text color={colors.error} accessibilityRole="alert" testID="help-error">
          {t('help.loadFailed')}
        </Text>
        <LinkButton label={t('common.tryAgain')} onPress={reload} />
      </>
    );
  }
  if (state.data.length === 0) {
    return (
      <Text color={colors.textSecondary} testID="help-empty">
        {t('help.empty')}
      </Text>
    );
  }
  return (
    <>
      {state.data.map((article) => (
        <Tap
          key={article.id}
          testID={`help-article-${article.slug}`}
          accessibilityRole="link"
          accessibilityLabel={article.title}
          onPress={() => router.push(toHref(`/help/${article.slug}`))}
        >
          <Card>
            <Text variant="answer">{article.title}</Text>
          </Card>
        </Tap>
      ))}
    </>
  );
}

/** Help (OP08): the published articles in the person's language, a title search and the way to contact support. */
function HelpView() {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <Screen
      scroll
      footer={
        <LinkButton
          testID="help-back"
          label={t('help.back')}
          onPress={() => router.replace('/account')}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="help-title">
        {t('help.title')}
      </Text>
      <Field
        label={t('help.search')}
        hint={t('help.searchHint')}
        value={q}
        onChangeText={setQ}
        maxLength={100}
        testID="help-search"
      />
      <View style={{ gap: space.md }}>
        <ArticleList q={q} />
      </View>
      <LinkButton
        testID="help-contact"
        label={t('help.contact')}
        onPress={() => router.push('/support')}
      />
    </Screen>
  );
}

export function HelpScreen() {
  return (
    <HelpGate>
      <HelpView />
    </HelpGate>
  );
}
