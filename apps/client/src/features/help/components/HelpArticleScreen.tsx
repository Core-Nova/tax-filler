import { type Href, useRouter } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { useHelpArticle } from '../hooks/useHelp';
import { paragraphs } from '../model/help';
import { HelpGate } from './HelpGate';

/** One help article (OP08): its title and plain-text paragraphs, in the person's language. */
function ArticleView({ slug }: { slug: string }) {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { state, reload } = useHelpArticle(slug);
  return (
    <Screen
      scroll
      footer={
        <LinkButton
          testID="article-back"
          label={t('help.back')}
          onPress={() => router.replace('/help' as Href)}
        />
      }
    >
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'missing' ? (
        <Text accessibilityRole="alert" testID="article-missing">
          {t('help.notFound')}
        </Text>
      ) : null}
      {state.status === 'error' ? (
        <>
          <Text color={colors.error} accessibilityRole="alert" testID="article-error">
            {t('help.loadFailed')}
          </Text>
          <LinkButton label={t('common.tryAgain')} onPress={reload} />
        </>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <Text variant="question" accessibilityRole="header" testID="article-title">
            {state.data.title}
          </Text>
          {paragraphs(state.data.body).map((part, i) => (
            <Text key={i} testID="article-paragraph">
              {part}
            </Text>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

export function HelpArticleScreen({ slug }: { slug: string }) {
  return (
    <HelpGate>
      <ArticleView slug={slug} />
    </HelpGate>
  );
}
