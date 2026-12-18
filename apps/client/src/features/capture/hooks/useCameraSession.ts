import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { usePlatform } from '../../../platform';
import type { ScannerController } from '../../../platform';
import { analyseJpeg } from '../model/analyse';
import { bytesFromBase64 } from '../model/imaging';
import {
  type SessionAction,
  type SessionState,
  EMPTY_SESSION,
  sessionReducer,
} from '../model/session';
import { type CaptureHint, StabilityTracker } from '../model/stability';
import { FULL_FRAME, type Quad } from '../model/types';
import { DetectionLoop } from './detectionLoop';

/** Time between preview frames; a phone that is slower just checks less often (to be tuned on a device). */
const FRAME_INTERVAL_MS = 350;
const PREVIEW_QUALITY = 0.2;
const PICTURE_QUALITY = 0.9;
const IMPORT_EDGE = 2000;

export interface CameraSession {
  state: SessionState;
  ready: boolean;
  failed: boolean;
  busy: boolean;
  /** Error code of the last shot or import that failed (shown with `errorText`); cleared by the next try. */
  error: string | undefined;
  hint: CaptureHint | 'manual';
  outline: Quad | null;
  auto: boolean;
  setAuto(on: boolean): void;
  onReady(controller: ScannerController): void;
  onError(): void;
  shoot(): void;
  /** Opens the system scanner and adds its (already cropped) pages. */
  importSystem(): Promise<void>;
  dispatch: React.Dispatch<SessionAction>;
}

/**
 * The camera screen's logic: the controller from the live preview, the pages, a manual shutter and,
 * when `edgeDetection` is on, the detection loop that outlines the page and takes the picture by
 * itself when it has been steady and sharp.
 */
export function useCameraSession(edgeDetection: boolean): CameraSession {
  const { scanner, haptics } = usePlatform();
  const [state, dispatch] = useReducer(sessionReducer, EMPTY_SESSION);
  const [controller, setController] = useState<ScannerController | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const [hint, setHint] = useState<CaptureHint | 'manual'>('manual');
  const [outline, setOutline] = useState<Quad | null>(null);
  const lastQuad = useRef<Quad | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const busyRef = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const take = useCallback(
    async (quad: Quad | null) => {
      if (!controller || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(undefined);
      try {
        const picture = await controller.takePicture({ quality: PICTURE_QUALITY });
        if (picture && alive.current) {
          void haptics.impact('light');
          const shot = { uri: picture.uri, width: picture.width, height: picture.height };
          dispatch({ type: 'shot', shot: { ...shot, quad: quad ?? FULL_FRAME } });
        }
      } catch {
        if (alive.current) setError('scan_failed');
      } finally {
        lastQuad.current = null;
        busyRef.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [controller, haptics],
  );

  const looping = edgeDetection && auto && controller !== null && !busy;
  useEffect(() => {
    if (!looping || !controller) return;
    const tracker = new StabilityTracker();
    const loop = new DetectionLoop({
      intervalMs: FRAME_INTERVAL_MS,
      tracker,
      grab: async () => {
        const preview = await controller.takePicture({ quality: PREVIEW_QUALITY, base64: true });
        return preview?.base64 ? bytesFromBase64(preview.base64) : null;
      },
      analyse: analyseJpeg,
      onFrame: (verdict, next) => {
        lastQuad.current = verdict.quad;
        setOutline(verdict.quad);
        setHint(next.hint);
      },
      onReady: (quad) => void take(quad),
    });
    loop.start();
    return () => loop.stop();
  }, [looping, controller, take]);

  useEffect(() => {
    if (!looping) setHint('manual');
  }, [looping]);

  const importSystem = useCallback(async () => {
    setError(undefined);
    try {
      const scan = await scanner.scanWithSystem();
      if (!scan) return;
      const shots = await Promise.all(
        scan.pages.map(async (uri) => {
          const copy = await scanner.resize(uri, IMPORT_EDGE, 0.95);
          return { uri: copy.uri, width: copy.width, height: copy.height, quad: FULL_FRAME };
        }),
      );
      if (alive.current) dispatch({ type: 'import', shots });
    } catch {
      if (alive.current) setError('scan_failed');
    }
  }, [scanner]);

  return {
    state,
    importSystem,
    ready: controller !== null,
    failed,
    busy,
    error,
    hint,
    outline,
    auto,
    setAuto,
    onReady: setController,
    onError: useCallback(() => setFailed(true), []),
    shoot: () => void take(edgeDetection ? lastQuad.current : null),
    dispatch,
  };
}
