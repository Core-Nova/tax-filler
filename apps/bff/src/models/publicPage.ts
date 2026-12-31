/**
 * A firm's public page and the sign-up from it (AF56): the page read without a session, and what a sign-up sends to
 * identity-service. Shapes and pure helpers only; the page holds no client data, and no typed address, name or password
 * is ever logged.
 */

/** A page address as practice-service takes it (`FirmPublicPage.slug`). */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/;

/** Reads of a public page per browser address (design: 60 a minute). */
export const PAGE_READS = { name: 'firm-page', limit: 60, windowSeconds: 60 } as const;
/** Sign-ups per browser address (design: 5 in 10 minutes). */
export const SIGNUPS_PER_ADDRESS = {
  name: 'firm-signup-ip',
  limit: 5,
  windowSeconds: 600,
} as const;
/** Sign-ups per typed address, hashed by the limiter (design: 3 a day); over it the answer is the same 202. */
export const SIGNUPS_PER_EMAIL = {
  name: 'firm-signup-email',
  limit: 3,
  windowSeconds: 86_400,
} as const;

/** Seconds the page may be kept by the browser and shared caches (practice-service keeps it public as long). */
export const PAGE_MAX_AGE = 60;

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** A firm text per language (`PageTexts`). */
type PageTexts = Record<string, string>;

interface PublicFirmService {
  key: string;
  name: string;
  description: string | null;
  recurrence: string | null;
  /** The catalogue default fee: a decimal string and its currency, never a float. */
  feeFrom: { amount: string; currency: string } | null;
  /** V47: the VAT in percent included in `feeFrom`; null: the firm is not VAT registered. */
  vatRate: string | null;
}

/** `PublicFirmPage` of bff.yaml: the page as practice-service serves it, field by field. */
export interface PublicFirmPage {
  firmId: string;
  name: string | null;
  logoUrl: string | null;
  accent: string | null;
  intro: PageTexts;
  howItWorks: PageTexts;
  services: PublicFirmService[];
  signUpOpen: boolean;
  pageVersion: number;
  /** V47: who the firm is in law. */
  trader: Trader;
  privacyUrl: string | null;
  privacyText: PageTexts;
}

/** `ConsumerTrader`: the firm's legal details as the page shows them. */
interface Trader {
  name: string;
  seat: string;
  address: string;
  phone: string;
  email: string;
  registerEntry: string;
  vatRegistered: boolean;
  vatNumber: string | null;
}

function textsOf(value: unknown): PageTexts {
  if (!isRow(value)) return {};
  const texts: PageTexts = {};
  for (const [lang, text] of Object.entries(value))
    if (typeof text === 'string') texts[lang] = text;
  return texts;
}

function feeOf(value: unknown): PublicFirmService['feeFrom'] {
  if (!isRow(value) || typeof value.currency !== 'string') return null;
  const amount = value.amount;
  if (typeof amount !== 'string' || !/^-?\d+(\.\d+)?$/.test(amount)) return null;
  return { amount, currency: value.currency };
}

function serviceOf(value: unknown): PublicFirmService | undefined {
  if (!isRow(value) || typeof value.key !== 'string' || typeof value.name !== 'string')
    return undefined;
  return {
    key: value.key,
    name: value.name,
    description: textOrNull(value.description),
    recurrence: textOrNull(value.recurrence),
    feeFrom: feeOf(value.feeFrom),
    vatRate: textOrNull(value.vatRate),
  };
}

const TRADER_TEXTS = ['name', 'seat', 'address', 'phone', 'email', 'registerEntry'] as const;

/** A page must say who the firm is; without it the answer is malformed. */
function traderOf(value: unknown): Trader | undefined {
  if (!isRow(value) || typeof value.vatRegistered !== 'boolean') return undefined;
  if (TRADER_TEXTS.some((key) => typeof value[key] !== 'string')) return undefined;
  const text = Object.fromEntries(TRADER_TEXTS.map((key) => [key, value[key]]));
  return {
    ...(text as Record<(typeof TRADER_TEXTS)[number], string>),
    vatRegistered: value.vatRegistered,
    vatNumber: textOrNull(value.vatNumber),
  };
}

/** The page fields the BFF passes on (anything else practice-service may add stays behind); undefined if malformed. */
export function publicPageOf(body: unknown): PublicFirmPage | undefined {
  if (!isRow(body) || typeof body.firmId !== 'string') return undefined;
  if (typeof body.pageVersion !== 'number') return undefined;
  const trader = traderOf(body.trader);
  if (!trader) return undefined;
  const services = Array.isArray(body.services) ? body.services : [];
  return {
    firmId: body.firmId,
    name: textOrNull(body.name),
    logoUrl: textOrNull(body.logoUrl),
    accent: textOrNull(body.accent),
    intro: textsOf(body.intro),
    howItWorks: textsOf(body.howItWorks),
    services: services.map(serviceOf).filter((s): s is PublicFirmService => s !== undefined),
    signUpOpen: body.signUpOpen === true,
    pageVersion: body.pageVersion,
    trader,
    privacyUrl: textOrNull(body.privacyUrl),
    privacyText: textsOf(body.privacyText),
  };
}

/** What she typed on the sign-up form of the page. */
export interface SignUpForm {
  email: string;
  password: string;
  displayName: string;
  acceptTerms: boolean;
  newsConsent?: boolean | undefined;
}

/** identity-service's `RegisterRequest` for a sign-up from this page (`origin` names the page and its version). */
export function registrationOf(
  form: SignUpForm,
  page: PublicFirmPage,
  slug: string,
  channel: 'web' | 'app',
) {
  return {
    email: form.email,
    password: form.password,
    acceptTerms: form.acceptTerms,
    channel,
    displayName: form.displayName,
    ...(form.newsConsent === undefined ? {} : { newsConsent: form.newsConsent }),
    origin: { kind: 'firm_page', firmId: page.firmId, pageVersion: page.pageVersion, slug },
  };
}
