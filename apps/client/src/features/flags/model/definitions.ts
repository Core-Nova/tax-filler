/**
 * The client flags and the value each has until the BFF has answered (loading, offline, BFF down).
 * They mirror the `client: true` entries of flags/registry.yaml; a test compares the two.
 */
export interface FlagDefinition {
  /** Value used until the flag values arrive from the BFF. */
  default: boolean;
  owner: string;
  description: string;
  /** ISO date after which the flag must be gone (tests fail past it). */
  removeBy: string;
}

export const FLAG_DEFINITIONS = {
  'questionnaire.guide': {
    default: true,
    owner: 'client',
    description: 'Mara the guide on the questionnaire (avatar, guide lines, greeting)',
    removeBy: '2027-03-31',
  },
  'questionnaire.question_urls': {
    default: true,
    owner: 'client',
    description: 'Every question has its own address, so Back and deep links work',
    removeBy: '2027-03-31',
  },
  'questionnaire.desktop_block_page': {
    default: true,
    owner: 'client',
    description:
      'On wide screens (desktop) the questionnaire shows a whole block of questions per page; off, one question per screen as on a phone',
    removeBy: '2027-06-30',
  },
  'privacy.draft_delete': {
    default: false,
    owner: 'filing',
    description: 'The person deletes one own draft return with its documents and prepared copies',
    removeBy: '2027-12-31',
  },
  'documents.qr_handoff': {
    default: false,
    owner: 'documents',
    description: 'Continue a document upload on the phone by scanning a QR code',
    removeBy: '2027-06-30',
  },
  'documents.recognized_text': {
    default: true,
    owner: 'documents',
    description:
      'Text and values read from any scanned page or photo are kept and offered while a document is checked or typed by hand',
    removeBy: '2027-12-31',
  },
  'documents.camera_scanner': {
    default: false,
    owner: 'documents',
    description:
      'On the phone, scan a document with the in-app camera (manual shutter, several pages, one upload) from the add-a-document sheet',
    removeBy: '2027-06-30',
  },
  'documents.camera_edge_detection': {
    default: false,
    owner: 'documents',
    description:
      'In the camera screen, find the page edges live and take the picture by itself when steady; needs checking on a real phone',
    removeBy: '2027-06-30',
  },
  'documents.broker_csv': {
    default: false,
    owner: 'documents',
    description:
      'Import trades from a broker statement as a CSV file in our own neutral layout (one broker_statement document per row) and confirm them all at once',
    removeBy: '2027-09-30',
  },
  'portal.entity_switcher': {
    default: false,
    owner: 'client',
    description:
      'The entity switcher in the client portal header; every portal screen follows the chosen entity',
    removeBy: '2027-12-31',
  },
  'firm.workspace_frame': {
    default: false,
    owner: 'client',
    description:
      'The firm workspace frame on the web from 1024 px: a grouped sidebar, a top bar with search and the main area; off, the plain side tab bar',
    removeBy: '2027-12-31',
  },
  'support.help_center': {
    default: false,
    owner: 'admin',
    description: 'In-app help articles and the support inbox, both managed from the admin panel',
    removeBy: '2027-12-31',
  },
  'ops.product_analytics': {
    default: false,
    owner: 'platform',
    description:
      'Cookieless page-view counts in the self-hosted Umami; the app reads it to know whether to send a route template',
    removeBy: '2027-12-31',
  },
  'identity.phone_number': {
    default: false,
    owner: 'identity',
    description:
      "The account's phone number, verified with a code by SMS, for SMS and Viber notices",
    removeBy: '2027-12-31',
  },
  'firm.service_catalogue': {
    default: false,
    owner: 'firm',
    description:
      'ready-made services, job templates and suggestions for a firm (practice-service, work-service)',
    removeBy: '2027-12-31',
  },
  'firm.registrations': {
    default: false,
    owner: 'firm',
    description: 'registrations and certificates of clients in work-service',
    removeBy: '2027-12-31',
  },
  'firm.deadline_generation': {
    default: false,
    owner: 'firm',
    description: "Deadlines made from the tax-engine rule packs' deadlines section (needs AX11)",
    removeBy: '2027-12-31',
  },
  'firm.bank_import': {
    default: false,
    owner: 'firm',
    description:
      "document-service imports bank statement files (camt.053, MT940) uploaded to a firm's bank statements folder into a reconciled statement model",
    removeBy: '2027-12-31',
  },
  'billing.statement_matching': {
    default: false,
    owner: 'firm',
    description:
      "billing-service proposes matches between the firm's own imported bank statement lines and its open invoices, to confirm as payments",
    removeBy: '2027-12-31',
  },
  'firm.bookkeeping_bridges': {
    default: false,
    owner: 'firm',
    description:
      "document-service exports bank statements and a client's documents index as neutral CSV for bookkeeping programs and checks which NRA SAF-T phase applies to an entity",
    removeBy: '2027-12-31',
  },
  'firm.journal_import': {
    default: false,
    owner: 'firm',
    description:
      'document-service imports journal entries from a neutral CSV file with a per-client account mapping, after a member confirms a preview',
    removeBy: '2027-12-31',
  },
  'firm.accounting': {
    default: false,
    owner: 'firm',
    description:
      'accounting-service (accounting profiles of client entities, VAT ledgers, months, returns and files) for firm members',
    removeBy: '2027-12-31',
  },
  'firm.payroll': {
    default: false,
    owner: 'firm',
    description:
      'payroll records of client employers in accounting-service (people, contracts, absences, payroll months, payslips, declarations 1 and 6 as data) for firm members',
    removeBy: '2027-12-31',
  },
  'firm.corporate_tax': {
    default: false,
    owner: 'firm',
    description:
      'the yearly company tax of client companies as a stored working paper (statements, adjustments, assets, losses, tax on expenses, second-person approval, registers carried on), and the checks of instalments, withholding tax and size; no file for the tax authority',
    removeBy: '2027-12-31',
  },
  'firm.bookkeeping': {
    default: false,
    owner: 'firm',
    description:
      'double-entry books of client companies in accounting-service (chart of accounts, journal, posting proposals, bank matching, fixed assets, month and year close) for firm members',
    removeBy: '2027-12-31',
  },
  'cookies.consent_banner': {
    default: false,
    owner: 'client',
    description:
      'Cookie consent banner on the web with equal Accept and Decline, settings per purpose, a stored decision and a footer link to change it (V09); off, nothing is shown or stored and no non-essential cookie or third-party request exists',
    removeBy: '2027-06-30',
  },
  'account.consent_gate': {
    default: false,
    owner: 'identity',
    description:
      'After sign-in, a blocking screen asks to accept a newer version of the terms or the privacy notice (D15)',
    removeBy: '2027-06-30',
  },
  'notifications.account_events': {
    default: false,
    owner: 'notifications',
    description:
      "In-app, push and e-mail notices to a person's own account from verification, document, approval and delegation events",
    removeBy: '2027-12-31',
  },
  'notifications.push': {
    default: false,
    owner: 'notifications',
    description:
      'Push notifications through Expo to the phone app (sending, receipts, the turn-on button in the app)',
    removeBy: '2027-12-31',
  },
  'accountant.network': {
    default: false,
    owner: 'accountant',
    description: 'Accountant network, find an accountant and invite one to a return',
    removeBy: '2027-09-30',
  },
  'accountant.workspace_clients': {
    default: false,
    owner: 'accountant',
    description:
      'Managed clients of an accountant workspace in the app (list, create, invite, switch, export)',
    removeBy: '2027-09-30',
  },
  'accountant.client_approval_link': {
    default: false,
    owner: 'accountant',
    description:
      'A managed client approves the prepared return by a one-time e-mailed link and code (AC07)',
    removeBy: '2027-09-30',
  },
  'security.biometric_unlock': {
    default: false,
    owner: 'client',
    description:
      'On the phone, offer to lock the app with the fingerprint, face or device code after it was in the background for a minute; sign-in again is always the way out',
    removeBy: '2027-06-30',
  },
  'security.screen_privacy': {
    default: true,
    owner: 'client',
    description:
      'On the phone, cover the app in the app switcher and block screenshots and screen recordings on screens with tax data, documents and client files',
    removeBy: '2027-06-30',
  },
  'consent.health_data': {
    default: false,
    owner: 'privacy',
    description:
      'Disability answers and details are asked for only after the separate health-data consent',
    removeBy: '2027-04-30',
  },
  'portal.questionnaire': {
    default: false,
    owner: 'client',
    description:
      "The individual client's questionnaire for a firm - firm-client cases, sealed answers, progress, submit and the answer lock",
    removeBy: '2027-12-31',
  },
  'portal.return_documents': {
    default: false,
    owner: 'client',
    description:
      'The individual client\'s return documents - "Ask about this" on a line, return requests, new line states',
    removeBy: '2027-12-31',
  },
  'portal.return_summary': {
    default: false,
    owner: 'client',
    description:
      "The individual client's return summary - result, payment details, her paid note and the notice after filing",
    removeBy: '2027-12-31',
  },
  'portal.public_page': {
    default: false,
    owner: 'client',
    description:
      "A firm's public page - its settings, the page read without a token and the individual proposal from its services",
    removeBy: '2027-12-31',
  },
  'portal.journey': {
    default: false,
    owner: 'client',
    description:
      "The individual client's journey - the stepper home, powers of attorney signed in the portal and the notices to sign",
    removeBy: '2027-12-31',
  },
  'portal.notices_page': {
    default: false,
    owner: 'notifications',
    description:
      'The portal Notifications page and its two routes in notification-service (sent list and catalogue texts)',
    removeBy: '2027-12-31',
  },
  'portal.advance_tax': {
    default: false,
    owner: 'client',
    description: "A person's quarterly advance tax (form 4001), computed by tax-engine",
    removeBy: '2027-12-31',
  },
  'documents.type_registry': {
    default: false,
    owner: 'documents',
    description:
      'The document types (what each document is, how long it is kept, what it feeds) and the picker that chooses one',
    removeBy: '2027-12-31',
  },
  'portal.obligations': {
    default: false,
    owner: 'client',
    description:
      'What a person must file and pay and when - the questions of the short profile and the obligations from the answers',
    removeBy: '2027-12-31',
  },
  'billing.withdrawal': {
    default: false,
    owner: 'billing',
    description:
      'Paid plans record the early-start request and acknowledgement, and the account page offers withdrawal from the contract online',
    removeBy: '2027-12-31',
  },
} as const satisfies Record<string, FlagDefinition>;

export type FlagKey = keyof typeof FLAG_DEFINITIONS;

export function isFlagKey(key: string): key is FlagKey {
  return Object.hasOwn(FLAG_DEFINITIONS, key);
}
