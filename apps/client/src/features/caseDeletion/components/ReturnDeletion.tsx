import { View } from 'react-native';
import { focusMain } from '../../../components/SkipToMain';
import { fill } from '../../../documents/logic';
import type { CaseInfo } from '../../../interview/types';
import { useAuth, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { canDeleteReturn } from '../model/caseDeletion';
import { DeleteReturn } from './DeleteReturn';

/** Whether this person may delete a return with this status: the flag, in person, and the status. */
function useCanDelete(): (status: string) => boolean {
  const flagOn = useFlag('privacy.draft_delete');
  const { state } = useAuth();
  const acting = state.status !== 'signedIn' || Boolean(state.me.acting);
  return (status) => canDeleteReturn({ flagOn, acting, status });
}

/** On a return's own screen (review): after the deletion the screen has nothing to show, so [onDeleted] leaves it. */
export function ReviewDeletion({
  theCase,
  onDeleted,
}: Readonly<{
  theCase: CaseInfo;
  onDeleted: () => void;
}>) {
  const can = useCanDelete();
  if (!can(theCase.status)) return null;
  return <DeleteReturn caseId={theCase.id} taxYear={theCase.taxYear} onDeleted={onDeleted} />;
}

/**
 * On Home: one button per return that may be deleted, abandoned ones included (their review is not otherwise
 * reachable). Draws nothing while the flag is off. Afterwards focus goes to the page's main part.
 */
export function HomeDeletion({
  cases,
  focus,
}: Readonly<{ cases: CaseInfo[]; focus: CaseInfo | null }>) {
  const can = useCanDelete();
  const { t } = useI18n();
  const known = focus && !cases.some((c) => c.id === focus.id) ? [focus, ...cases] : cases;
  const deletable = known.filter((c) => can(c.status));
  if (deletable.length === 0) return null;
  return (
    <View testID="home-delete-returns" style={{ gap: space.sm }}>
      {deletable.map((c) => (
        <DeleteReturn
          key={c.id}
          caseId={c.id}
          taxYear={c.taxYear}
          testID={`delete-return-${String(c.taxYear)}`}
          label={fill(t('caseDeletion.buttonYear'), { year: String(c.taxYear) })}
          onDeleted={focusMain}
        />
      ))}
    </View>
  );
}
