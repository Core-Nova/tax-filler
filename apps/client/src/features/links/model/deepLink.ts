import { openableType } from '../../../api/openableTypes';

/**
 * Turns an address the app was opened with into one of its own routes (AX14, R03). Addresses come
 * from outside (a mail, a QR code, a notification, another app), so nothing is trusted: only the
 * paths listed here resolve, ids and codes must look like ids and codes, and the result is always an
 * app route that starts with "/", never an address elsewhere.
 *
 * Accepted forms, all with the same path: `taxfiller://firm/jobs/{id}`, `https://<host>/firm/jobs/{id}`
 * and the bare path `/firm/jobs/{id}` (what a notification carries).
 */

export const APP_SCHEME = 'taxfiller:';

const MAX_LENGTH = 2048;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
// One-time codes are random URL-safe base64, so the first character can be "-" or "_" too.
const CODE = /^[A-Za-z0-9_-][A-Za-z0-9_.~-]{5,199}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Parts {
  segments: string[];
  query: URLSearchParams;
}

function split(raw: string): Parts | null {
  const text = raw.trim();
  if (text.length === 0 || text.length > MAX_LENGTH) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(text)) return null;
  let rest: string;
  if (text.toLowerCase().startsWith(`${APP_SCHEME}//`)) {
    rest = text.slice(APP_SCHEME.length + 2);
  } else if (/^https?:\/\//i.test(text)) {
    const afterHost = text.replace(/^https?:\/\/[^/?#]*/i, '');
    rest = afterHost;
  } else if (text.startsWith('/') && !text.startsWith('//')) {
    rest = text.slice(1);
  } else {
    return null;
  }
  const [beforeHash = ''] = rest.split('#');
  const [path = '', ...queryParts] = beforeHash.split('?');
  let segments: string[];
  try {
    segments = path
      .split('/')
      .filter((s) => s.length > 0)
      .map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (segments.some((s) => s === '.' || s === '..' || s.includes('/'))) return null;
  return { segments, query: new URLSearchParams(queryParts.join('?')) };
}

const valid = (value: string | undefined, pattern: RegExp): value is string =>
  value !== undefined && pattern.test(value);

/**
 * The firm inbox and its conversations: `/firm/inbox` (optionally `?client=&thread=`) and `/firm/threads/{id}`, which
 * opens the conversation in the inbox. Only ids that look like uuids are kept (the inbox ignores anything else).
 */
function inboxRoute(area: string, id: string | undefined, query: URLSearchParams): string | null {
  if (area === 'threads') return valid(id, UUID) ? `/firm/inbox?thread=${id}` : null;
  if (id !== undefined) return null;
  const params = ['client', 'thread'].flatMap((name) => {
    const value = query.get(name) ?? undefined;
    return valid(value, UUID) ? [`${name}=${value}`] : [];
  });
  return params.length > 0 ? `/firm/inbox?${params.join('&')}` : '/firm/inbox';
}

function firmRoute(rest: string[], query: URLSearchParams): string | null {
  const [area, a, b, ...extra] = rest;
  if (extra.length > 0) return null;
  switch (area) {
    case undefined:
    case 'today':
      return a === undefined ? '/firm' : null;
    case 'jobs':
    case 'requests':
    case 'approvals':
    case 'proposals':
      // A record without a phone screen of its own leaves the person on the firm home.
      return valid(a, ID) && b === undefined
        ? openableType(area)
          ? `/firm/record/${area}/${a}`
          : '/firm'
        : null;
    case 'records':
      // /firm/records/{type}/{id} opens the record; a single {record} reference has no type, so home.
      if (valid(a, ID) && valid(b, ID)) return openableType(a) ? `/firm/record/${a}/${b}` : '/firm';
      return valid(a, ID) && b === undefined ? '/firm' : null;
    case 'clients':
      return valid(a, ID) && b === undefined ? `/firm/clients/${a}` : null;
    case 'time':
    case 'calendar':
    case 'registers':
    case 'settings': // V48: the notices about a deletion of the firm's data lead to Settings
      return a === undefined ? `/firm/${area}` : null;
    case 'inbox':
    case 'threads':
      return b === undefined ? inboxRoute(area, a, query) : null;
    case 'aml':
      return b === undefined && (a === undefined || valid(a, ID)) ? '/firm/aml' : null;
    case 'invoices':
      return b === undefined && (a === undefined || valid(a, ID)) ? '/firm/billing' : null;
    case 'invitations': {
      // A firm invitation: the person is not a member yet, so it opens its own page (not the gated firm area).
      const code = query.get('code');
      return a === 'accept' && b === undefined && valid(code ?? undefined, CODE)
        ? `/join-firm?code=${encodeURIComponent(code as string)}`
        : null;
    }
    default:
      return null;
  }
}

function portalRoute(rest: string[], query: URLSearchParams): string | null {
  if (rest[0] === 'invitations') {
    // A portal invitation: the person is no contact yet, so it opens its own page (not the gated portal area).
    // AF27: `firm` (a uuid) lets the landing show the firm's branding before the person signs in
    const code = query.get('code');
    const firm = query.get('firm');
    const branded = firm && UUID.test(firm) ? `&firm=${firm}` : '';
    return rest.length === 2 && rest[1] === 'accept' && valid(code ?? undefined, CODE)
      ? `/join-portal?code=${encodeURIComponent(code as string)}${branded}`
      : null;
  }
  const [area, id, ...extra] = rest;
  if (extra.length > 0 || (id !== undefined && !valid(id, ID))) return null;
  switch (area) {
    case undefined:
    case 'requests':
    case 'approvals':
      return '/portal';
    case 'messages':
      // the portal has one conversation with the firm, so a thread id opens the messages screen
      return '/portal/messages';
    case 'invoices':
    case 'proposals':
    case 'poas':
      return id === undefined ? `/portal/${area}` : `/portal/${area}/${id}`;
    case 'return':
    case 'documents':
    case 'notifications':
      return id === undefined ? `/portal/${area}` : null;
    default:
      return null;
  }
}

/** The links of the notices to a person's own account (O05, V42): the account, a confirmation, the settings. */
function accountRoute(rest: string[], query: URLSearchParams): string | null {
  if (rest.join('/') === 'notifications') return '/account/notifications';
  if (rest.length > 0) return null;
  const confirmation = query.get('confirmation');
  return confirmation && UUID.test(confirmation)
    ? `/account?confirmation=${confirmation}`
    : '/account';
}

/**
 * The app route for an address, or null when the address is not one of this app's. The accepted
 * paths: firm records and areas, portal areas, delegation invitations, firm and portal invitations
 * and the QR hand-off of a document upload.
 */
export function resolveLink(raw: string): string | null {
  const parts = split(raw);
  if (!parts) return null;
  const [first, ...rest] = parts.segments;
  const { query } = parts;
  switch (first) {
    case undefined:
      return '/';
    case 'firm':
      return firmRoute(rest, query);
    case 'portal':
      return portalRoute(rest, query);
    case 'accountant': {
      if (rest.join('/') === 'clients') return '/accountant/clients';
      // A delegation invitation: /accountant/invitations/accept?code=
      const code = query.get('code');
      return rest.join('/') === 'invitations/accept' && valid(code ?? undefined, CODE)
        ? `/accountant/invitations/accept?code=${encodeURIComponent(code as string)}`
        : null;
    }
    case 'account':
      return accountRoute(rest, query);
    case 'approval':
      return rest.length === 0 ? '/approval' : null;
    case 'return':
      // the person's own return (filed, tax to pay, refund due): its state is on the home screen
      return rest.length === 0 ? '/' : null;
    case 'delegations':
      return rest.length === 0 ? '/delegations' : null;
    case 'handoff':
    case 'documents': {
      // A document the person is asked to confirm: /documents/{id}/check
      if (first === 'documents' && rest.length === 2 && rest[1] === 'check') {
        return valid(rest[0], ID) ? `/documents/${rest[0]}/check` : null;
      }
      // The QR hand-off: the phone scans the code of an upload started on the web and continues it.
      if (first === 'documents' && rest.join('/') !== 'handoff') {
        return rest.length === 0 ? '/documents' : null;
      }
      if (rest.length > (first === 'documents' ? 1 : 0)) return null;
      const code = query.get('code');
      return valid(code ?? undefined, CODE)
        ? `/documents?handoff=${encodeURIComponent(code as string)}`
        : null;
    }
    default:
      return null;
  }
}

/** True when the address uses this app's own scheme. */
export const isAppScheme = (raw: string): boolean =>
  raw.trim().toLowerCase().startsWith(`${APP_SCHEME}//`);
