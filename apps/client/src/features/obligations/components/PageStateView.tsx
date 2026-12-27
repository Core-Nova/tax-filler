import type { ReadFailure } from '../../../api/query/readFailure';
import { PageState } from '../../../components/PageState';
import { useCopy } from '../../../i18n/useCopy';

/** The states of this page before there is something to show, in its own words. */
export function PageStateView({
  status,
  onRetry,
}: Readonly<{ status: 'loading' | ReadFailure; onRetry: () => void }>) {
  const copyOf = useCopy();
  const texts = {
    unavailable: copyOf('obligations.unavailable'),
    offline: copyOf('obligations.offline'),
    failed: copyOf('obligations.loadFailed'),
  };
  return <PageState name="obligations" status={status} texts={texts} onRetry={onRetry} />;
}
