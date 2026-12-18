const FIRM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The firm id of the invitation link (`firm=`, AF27): a uuid, else nothing (the landing then shows no branding). */
export function firmFromParam(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && FIRM_ID.test(first) ? first.toLowerCase() : null;
}

/** The public read of a firm's branding (bff.yaml `publicPortalBranding`). */
export function brandingPath(firmId: string): string {
  return `/api/v1/portal-branding/${encodeURIComponent(firmId)}`;
}
