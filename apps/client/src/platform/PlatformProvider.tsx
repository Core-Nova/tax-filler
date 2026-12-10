import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { createDefaultAdapters } from './defaultAdapters';
import type { PlatformAdapters } from './types';

const PlatformContext = createContext<PlatformAdapters | null>(null);

/** Tests pass `adapters` (see testing.ts); the app passes nothing and gets the real ones. */
export function PlatformProvider({
  adapters,
  children,
}: {
  adapters?: PlatformAdapters;
  children: ReactNode;
}) {
  const value = useMemo(() => adapters ?? createDefaultAdapters(), [adapters]);
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformAdapters {
  const v = useContext(PlatformContext);
  if (!v) throw new Error('PlatformProvider missing');
  return v;
}
