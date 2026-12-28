// Types for linux-host.mjs, used from TypeScript (packages/e2e).
import type {
  ChildProcess,
  SpawnOptions,
  SpawnSyncOptions,
  SpawnSyncReturns,
} from 'node:child_process';

export const root: string;
export function target(): { kind: 'wsl' | 'orb' | 'lima' | 'local'; name: string };
export function repoPath(): string;
export function linuxArgv(argv: string[]): [string, string[]];
export function linuxSync(
  argv: string[],
  options?: SpawnSyncOptions,
): SpawnSyncReturns<string | Buffer>;
export function linuxSpawn(argv: string[], options?: SpawnOptions): ChildProcess;
export function linuxBash(
  cmd: string,
  options?: SpawnSyncOptions,
): SpawnSyncReturns<string | Buffer>;
export function linuxScript(
  text: string,
  options?: SpawnSyncOptions,
): SpawnSyncReturns<string | Buffer>;
export function runRepoScript(name: string, args?: string[], options?: SpawnSyncOptions): number;
export function keepAlive(): () => void;
export function dockerArgv(args: string[]): [string, string[]];
export function dockerPath(file: string): string;
