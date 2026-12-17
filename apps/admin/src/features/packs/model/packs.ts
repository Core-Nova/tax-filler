import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** The pack registry as `GET /api/admin/packs` returns it (contracts/openapi/bff.yaml, CY07). */
export type PackRegistry = components['schemas']['AdminPackRegistry'];
export type RegisteredPack = components['schemas']['AdminRegisteredPack'];
export type PackChange = components['schemas']['AdminPackChange'];
export type ReleasedVersion = components['schemas']['AdminReleasedVersion'];
export type PackStatus = components['schemas']['AdminPackStatus'];

/** The statuses a pack may be asked to change to (tax-engine checks the same table). */
const NEXT: Record<PackStatus, PackStatus[]> = {
  draft: ['open', 'retired'],
  open: ['closed', 'retired'],
  closed: ['open', 'retired'],
  retired: [],
};

export function nextStatuses(status: PackStatus): PackStatus[] {
  return NEXT[status];
}

const STATUS_LABELS: Record<PackStatus, string> = {
  draft: 'Draft (not served)',
  open: 'Open',
  closed: 'Closed (existing returns only)',
  retired: 'Retired',
};

export function statusLabel(status: PackStatus): string {
  return STATUS_LABELS[status];
}

/** What a change does, in words: "Publish BG 2026 version 2026.0.15" or "BG 2026 version 2026.0.17: open to closed". */
export function changeLabel(change: PackChange): string {
  const pack = `${change.country} ${change.taxYear} version ${change.packVersion}`;
  if (change.kind === 'publish') return `Publish ${pack}`;
  return `${pack}: ${change.fromStatus} to ${change.toStatus}`;
}

/** `2026-12-17 10:00 UTC`; an empty text for no date. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** The value of a `datetime-local` field as an instant (read as UTC); null when empty. */
export function instantOf(local: string): string | null {
  return local ? new Date(`${local}:00Z`).toISOString() : null;
}

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may manage rule packs.',
  second_admin_required: 'Another admin must approve your own request.',
  pack_change_pending: 'A change of this pack is already waiting for approval.',
  pack_change_not_pending: 'The request was already decided. Reload to see it.',
  pack_status_transition_invalid:
    'The pack cannot change to that status (or it changed meanwhile).',
  pack_version_exists: 'This version is registered already.',
  pack_version_not_released: 'There is no released snapshot of that version.',
  pack_checksum_mismatch: 'The released snapshot does not match its manifest checksum.',
  pack_bundle_invalid:
    'The file is not a rule pack (a zip with pack.yaml and questions.yaml at its root).',
  jurisdiction_not_supported: 'The engine has no adapter for that country and year.',
  pack_dates_invalid: 'The closing date must be after the opening date.',
  bundle_store_unavailable: 'The bundle store is not reachable. Try again shortly.',
  audit_unavailable: 'The audit trail is not reachable. Try again shortly.',
  validation_failed: 'Some fields are not valid.',
};

export function packsProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}

/** Base64 of a file's bytes, for the upload body. */
export async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Largest zip tax-engine accepts. */
export const MAX_BUNDLE_BYTES = 768 * 1024;
