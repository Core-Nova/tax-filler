/**
 * AF27: the portal's entity switcher and the firm's branding. The switcher is a view filter only (the services have
 * already decided what the contact may read); the branding is the firm's public face from practice-service.
 */
import type { PortalBranding } from '../models/portal.js';

/** The client group and entity the contact chose in the portal header; absent: everything the services answered. */
export interface PortalView {
  client?: string | undefined;
  entity?: string | undefined;
}

type Row = Record<string, unknown>;
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null;

/** Whether a record (its `data.clientId` and `data.entityId`) belongs to the chosen client group and entity. */
export function inView(item: unknown, view: PortalView): boolean {
  const data = isObject(item) && isObject(item.data) ? item.data : {};
  if (view.client && data.clientId !== view.client) return false;
  if (view.entity && data.entityId !== undefined && data.entityId !== view.entity) return false;
  return true;
}

/** A record page with the items outside the view left out (`nextCursor` and the rest kept as they came). */
export function pageInView(body: unknown, view: PortalView): unknown {
  if (!view.client && !view.entity) return body;
  if (!isObject(body) || !Array.isArray(body.items)) return body;
  return { ...body, items: body.items.filter((item) => inView(item, view)) };
}

/** The firm's own fields of a file (document.yaml `FileData`), never sent to a portal contact (V22, V23). */
const FIRM_ONLY = new Set(['note', 'confidential', 'confidentialReason', 'sorting']);

/** The file record without the firm's own fields (anything else is kept as it came). */
function fileForContact(item: unknown): unknown {
  if (!isObject(item) || !isObject(item.data)) return item;
  if (!Object.keys(item.data).some((key) => FIRM_ONLY.has(key))) return item;
  const data = Object.fromEntries(Object.entries(item.data).filter(([key]) => !FIRM_ONLY.has(key)));
  return { ...item, data };
}

/** A file the firm marked confidential (V23); document-service already leaves it out for a contact. */
const isConfidential = (item: unknown): boolean =>
  isObject(item) && isObject(item.data) && item.data.confidential === true;

/**
 * No tipping-off (ЗМИП чл. 80 [verify]): a firm file's `note` is the firm's internal remark and a confidential file
 * (V23: marked by the firm, or evidence of an AML file) is not the client's to see. document-service already answers a
 * contact without them; the BFF drops them again so a contact never receives them, in a page or a single file.
 */
export function filesForContact(body: unknown): unknown {
  if (!isObject(body)) return body;
  if (Array.isArray(body.items)) {
    return {
      ...body,
      items: body.items.filter((item) => !isConfidential(item)).map(fileForContact),
    };
  }
  return fileForContact(body);
}

const HEX = /^#[0-9a-f]{6}$/;
const ON_COLOURS = new Set<string>(['#ffffff', '#111111']);

type OnColour = NonNullable<PortalBranding['onAccentColour']>;
const LOGO_TYPES = new Set(['image/png', 'image/jpeg']);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** The logo as a `data:` address the app can show (PNG or JPEG only); undefined for anything else. */
function logoOf(logo: unknown): string | undefined {
  if (!isObject(logo) || typeof logo.contentType !== 'string' || typeof logo.data !== 'string') {
    return undefined;
  }
  if (!LOGO_TYPES.has(logo.contentType) || !BASE64.test(logo.data)) return undefined;
  return `data:${logo.contentType};base64,${logo.data}`;
}

/**
 * practice-service's `Branding` as the portal shows it. The colour pair is kept only when both are well formed and the
 * text colour is one the service picks for AA contrast, so a stored value can never make the header unreadable.
 */
export function brandingOf(body: unknown): PortalBranding {
  const data = isObject(body) ? body : {};
  const branding: PortalBranding = {};
  if (typeof data.displayName === 'string' && data.displayName.trim() !== '') {
    branding.displayName = data.displayName.trim();
  }
  const accent = data.accentColour;
  const onAccent = data.onAccentColour;
  if (
    typeof accent === 'string' &&
    HEX.test(accent) &&
    typeof onAccent === 'string' &&
    ON_COLOURS.has(onAccent)
  ) {
    branding.accentColour = accent;
    branding.onAccentColour = onAccent as OnColour;
  }
  const logo = logoOf(data.logo);
  if (logo) branding.logo = logo;
  return branding;
}
