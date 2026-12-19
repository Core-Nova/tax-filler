import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { usePlatform } from '../../../platform';
import { useFlag } from '../../flags/useFlag';
import { shouldBlockCapture } from '../model/sensitiveScreens';

const CAPTURE_KEY = 'sensitive-screen';

/**
 * Blocks screenshots and screen recordings (and the recent-apps picture on Android) while a screen with tax data,
 * documents or client files is open (MB11). Renders nothing; the web has no such control and does nothing.
 */
export function ScreenCaptureGuard() {
  const { screenPrivacy } = usePlatform();
  const enabled = useFlag('security.screen_privacy');
  const block = shouldBlockCapture(enabled, screenPrivacy.available, usePathname());
  useEffect(() => {
    if (!block) return undefined;
    void screenPrivacy.preventCapture(CAPTURE_KEY);
    return () => {
      void screenPrivacy.allowCapture(CAPTURE_KEY);
    };
  }, [block, screenPrivacy]);
  return null;
}
