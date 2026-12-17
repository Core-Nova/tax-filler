import { createElement, useRef } from 'react';
import type { Scanner, ScannerPermission, ScannerShot, ScannerViewProps } from '../types';
import { assetToFile } from './fileUtils';

interface PermissionAnswer {
  granted: boolean;
  canAskAgain?: boolean;
  status?: string;
}

interface CameraRef {
  takePictureAsync(options: {
    quality: number;
    base64?: boolean;
    skipProcessing?: boolean;
  }): Promise<{ uri: string; width: number; height: number; base64?: string }>;
}

interface CameraViewClass {
  isDocumentScannerAvailable?: boolean;
  scanDocumentAsync(options: {
    requestPdf: boolean;
    quality: number;
  }): Promise<{ pages: string[]; pdfUri?: string } | null>;
}

interface ExpoCameraModule {
  CameraView: CameraViewClass & React.ComponentType<Record<string, unknown>>;
  Camera: {
    getCameraPermissionsAsync(): Promise<PermissionAnswer>;
    requestCameraPermissionsAsync(): Promise<PermissionAnswer>;
  };
}

interface ManipulatorModule {
  manipulateAsync(
    uri: string,
    actions: { resize: { width?: number; height?: number } }[],
    options: { compress: number; format: string },
  ): Promise<{ uri: string; width: number; height: number }>;
  SaveFormat: { JPEG: string };
}

interface FileSystemModule {
  File: new (...parts: unknown[]) => {
    uri: string;
    create(options: { overwrite: boolean }): void;
    write(content: Uint8Array): Promise<void>;
    bytes(): Promise<Uint8Array>;
  };
  Paths: { cache: unknown };
}

/* The modules load on first use, so the web bundle and the tests never reach them. */
/* eslint-disable @typescript-eslint/no-require-imports */
const camera = (): ExpoCameraModule => require('expo-camera') as ExpoCameraModule;
const manipulator = (): ManipulatorModule => require('expo-image-manipulator') as ManipulatorModule;
const files = (): FileSystemModule => require('expo-file-system') as FileSystemModule;
/* eslint-enable @typescript-eslint/no-require-imports */

export function permissionOf(answer: PermissionAnswer): ScannerPermission {
  if (answer.granted) return 'granted';
  return answer.canAskAgain === false || answer.status === 'denied' ? 'denied' : 'undetermined';
}

/** The live preview: reports a controller once the camera is running. */
function NativeScannerView({ onReady, onError, testID, accessibilityLabel }: ScannerViewProps) {
  const ref = useRef<CameraRef | null>(null);
  return createElement(camera().CameraView, {
    ref,
    testID,
    accessibilityLabel,
    style: { flex: 1 },
    facing: 'back',
    animateShutter: false,
    onMountError: onError,
    onCameraReady: () =>
      onReady({
        takePicture: async (options): Promise<ScannerShot | null> => {
          try {
            const shot = await ref.current?.takePictureAsync(options);
            return shot ?? null;
          } catch {
            return null;
          }
        },
      }),
  });
}

/** The document camera on phones: expo-camera for the preview and the system scanner, image-manipulator and file-system for the rest. */
export function createNativeScanner(): Scanner {
  return {
    available: true,
    get systemScanAvailable() {
      return camera().CameraView.isDocumentScannerAvailable === true;
    },
    getPermission: async () => permissionOf(await camera().Camera.getCameraPermissionsAsync()),
    requestPermission: async () =>
      permissionOf(await camera().Camera.requestCameraPermissionsAsync()),
    View: NativeScannerView,
    scanWithSystem: () =>
      camera().CameraView.scanDocumentAsync({ requestPdf: false, quality: 0.9 }),
    resize: async (uri, maxEdge, quality) => {
      const m = manipulator();
      const probe = await m.manipulateAsync(uri, [], { compress: 1, format: m.SaveFormat.JPEG });
      const long = Math.max(probe.width, probe.height);
      if (long <= maxEdge)
        return m.manipulateAsync(uri, [], { compress: quality, format: m.SaveFormat.JPEG });
      const key = probe.width >= probe.height ? 'width' : 'height';
      return m.manipulateAsync(uri, [{ resize: { [key]: maxEdge } }], {
        compress: quality,
        format: m.SaveFormat.JPEG,
      });
    },
    readBytes: (uri) => new (files().File)(uri).bytes(),
    storeFile: async (bytes, name, type) => {
      const { File, Paths } = files();
      const file = new File(Paths.cache, name);
      file.create({ overwrite: true });
      await file.write(bytes);
      return assetToFile({ uri: file.uri, name, mimeType: type, size: bytes.length }, type);
    },
  };
}
