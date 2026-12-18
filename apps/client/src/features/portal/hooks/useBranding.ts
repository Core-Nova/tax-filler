import { useEffect, useState } from 'react';
import type { PortalBranding } from '../model/types';

/**
 * AF27: the firm's branding for the portal header. Null until it arrives, and for good when the firm set none (404,
 * `firm.portal_branding` off) or the read failed: the portal then looks as it always did.
 */
export function useBranding(read: (() => Promise<PortalBranding>) | null): PortalBranding | null {
  const [branding, setBranding] = useState<PortalBranding | null>(null);
  useEffect(() => {
    if (!read) return undefined;
    let alive = true;
    read()
      .then((value) => alive && setBranding(value))
      .catch(() => alive && setBranding(null));
    return () => {
      alive = false;
    };
  }, [read]);
  return branding;
}
