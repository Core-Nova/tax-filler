import { useEffect, useRef } from 'react';
import { useLeaveGoneWorkspace } from '../../workspace';
import { useFirm } from './FirmProvider';
import { isRefusal } from './useFirmAccess';

/** At most one look a minute; a person who moves between screens learns soon that the workspace is gone. */
export const MEMBERSHIP_CHECK_MS = 60_000;

/**
 * A firm may be deleted, or a member removed, while the app is open (V48: identity ends the memberships when a deletion
 * starts). On moving to another screen the membership is asked again; a refusal takes the person to their own account.
 */
export function useMembershipWatch(pathname: string): void {
  const { api } = useFirm();
  const leave = useLeaveGoneWorkspace();
  const checked = useRef(Date.now());
  useEffect(() => {
    if (Date.now() - checked.current < MEMBERSHIP_CHECK_MS) return;
    checked.current = Date.now();
    api.me().catch((e: unknown) => {
      if (isRefusal(e)) void leave();
    });
  }, [api, leave, pathname]);
}
