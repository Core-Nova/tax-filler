import type { ExportFile, PartResult } from '../models/account.js';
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

const byName = (results: PartResult[], name: PartResult['part']) =>
  results.find((r) => r.part === name)?.body;

/** The one JSON file: a section per service. A part that was not an object never gets here (the service rejects it). */
export function assembleExport(
  results: PartResult[],
  userId: string,
  generatedAt: string,
): ExportFile {
  return {
    exportVersion: 1,
    generatedAt,
    userId,
    identity: byName(results, 'identity'),
    filing: byName(results, 'filing'),
    documents: byName(results, 'documents'),
    submission: submissionPart(byName(results, 'submission')),
    notifications: byName(results, 'notifications'),
  };
}
