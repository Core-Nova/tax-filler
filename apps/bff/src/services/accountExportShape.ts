import {
  EXPORT_PARTS,
  type ExportFile,
  type ExportPart,
  type PartResult,
} from '../models/account.js';
import { asObject } from './upstreamOutcome.js';

/** Where a prepared return's PDF is served by this BFF (needs the signed-in session). */
const pdfLink = (caseId: string, preparationId: string) =>
  `/api/v1/cases/${encodeURIComponent(caseId)}/preparations/${encodeURIComponent(preparationId)}/form.pdf`;

/**
 * submission-service names each PDF by its own path, which the browser cannot reach: the file points
 * at the BFF route instead. Everything else of the part stays as the service sent it.
 */
function submissionPart(body: unknown): unknown {
  const part = asObject(body);
  const list = Array.isArray(part.preparations) ? part.preparations : [];
  const preparations = list.map((raw) => {
    const rest = { ...asObject(raw) };
    delete rest.pdfPath;
    return typeof rest.id === 'string' && typeof rest.caseId === 'string'
      ? { ...rest, pdfLink: pdfLink(rest.caseId, rest.id) }
      : rest;
  });
  return { ...part, preparations };
}

/** Parts the BFF changes before they reach the file; every other part is the service's answer as it is. */
const RESHAPED: Partial<Record<ExportPart, (body: unknown) => unknown>> = {
  submission: submissionPart,
};

function sectionsOf(results: PartResult[]): Record<ExportPart, unknown> {
  const entries = EXPORT_PARTS.map((name) => {
    const body = results.find((r) => r.part === name)?.body;
    return [name, RESHAPED[name]?.(body) ?? body];
  });
  return Object.fromEntries(entries) as Record<ExportPart, unknown>;
}

/** The one JSON file: a section per service. A part that was not an object never gets here (the service rejects it). */
export function assembleExport(
  results: PartResult[],
  userId: string,
  generatedAt: string,
): ExportFile {
  return { exportVersion: 1, generatedAt, userId, ...sectionsOf(results) };
}
