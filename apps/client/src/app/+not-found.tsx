import { Redirect, useGlobalSearchParams, usePathname } from 'expo-router';
import { toHref } from '../platform';
import { resolveLink } from '../features/links/model/deepLink';

/**
 * On the web a link such as `/firm/jobs/{id}` (the form notifications carry) has no file of its own:
 * it lands here and is sent to the matching route. Anything else goes home.
 */
export default function NotFound() {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? `?code=${encodeURIComponent(params.code)}` : '';
  return <Redirect href={toHref(resolveLink(`${pathname}${code}`) ?? '/')} />;
}
