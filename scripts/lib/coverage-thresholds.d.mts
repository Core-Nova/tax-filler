/** Types of scripts/lib/coverage-thresholds.mjs (hand-written; keep equal to the module's exports). */
export interface Thresholds {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

export function thresholdsFor(folder: string, text?: string): Thresholds & { type: string };

export function coverageFor(packageDir: string): {
  provider: 'v8';
  include: string[];
  reporter: string[];
  reportsDirectory: string;
  thresholds: Thresholds;
};
