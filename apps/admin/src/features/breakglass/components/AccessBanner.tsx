import { useMe } from '../../session/hooks/useSession';
import { useNow } from '../hooks/useBreakGlass';
import { type BreakGlassOpen, reasonLabel, timeLeft } from '../model/breakGlass';

/**
 * Stays at the top of the read-only view while the emergency access is open: who is reading whose data, why, how long
 * is left, and the button that ends it now.
 */
export function AccessBanner(props: { access: BreakGlassOpen; onEnd: () => void; busy: boolean }) {
  const me = useMe();
  const now = useNow();
  const { access } = props;
  return (
    <div className="banner warn" role="region" aria-label="Emergency access">
      <div>
        <strong>Emergency access open · read only · {timeLeft(access.expiresAt, now)}</strong>
        <div>
          You ({me.user.id}) are reading the data of account {access.userId} for ticket{' '}
          {access.ticket}: {reasonLabel(access.reason)}. Every read is recorded and the user is
          told.
        </div>
      </div>
      <button type="button" className="btn danger" onClick={props.onEnd} disabled={props.busy}>
        End access
      </button>
    </div>
  );
}
