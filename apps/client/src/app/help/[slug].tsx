import { type Href, Redirect, useLocalSearchParams } from 'expo-router';
import { HelpArticleScreen } from '../../features/help/components/HelpArticleScreen';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** `/help/<slug>`: one help article (OP08). An address that cannot be an article goes back to the list. */
export default function HelpArticleRoute() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  if (!slug || !SLUG.test(slug)) return <Redirect href={'/help' as Href} />;
  return <HelpArticleScreen slug={slug} />;
}
