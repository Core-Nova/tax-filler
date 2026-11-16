import type { Api } from '../../../api/client';
import { setRemoteFlags } from '../model/flagStore';

/**
 * Asks the BFF for the flag values of the current caller. Any failure keeps what the app has (the
 * static defaults or the last answer): a flag service that is down never breaks a screen.
 */
export async function loadFlags(api: Api): Promise<boolean> {
  try {
    const response = await api.flags();
    setRemoteFlags(response.flags);
    return true;
  } catch {
    return false;
  }
}
