import { useLocalSearchParams } from 'expo-router';
import { PublicPageScreen } from '../../../features/publicPage';

/** A firm's public page; no sign-in needed (AF56). */
export default function FirmPublicPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <PublicPageScreen slug={slug} />;
}
