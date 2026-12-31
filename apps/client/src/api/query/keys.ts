/**
 * Query keys. One convention for the whole app: `[feature, kind, ...parameters]`, so `invalidateQueries({ queryKey:
 * [feature] })` reaches everything of a feature and a key never collides with another feature's. Keys are built here and
 * only here; a hook or a mutation never writes a key array by hand.
 */

export type QueryKey = readonly unknown[];

export interface KeyFactory {
  /** Every query of the feature. */
  all: readonly [string];
  /** A kind of resource of the feature, narrowed by parameters (`['home', 'view']`, `['cases', 'list']`, ...). */
  of: (kind: string, ...parameters: unknown[]) => QueryKey;
}

export function keyFactory(feature: string): KeyFactory {
  return {
    all: [feature],
    of: (kind, ...parameters) => [feature, kind, ...parameters],
  };
}

const session = keyFactory('session');
const jurisdictions = keyFactory('jurisdictions');
const cases = keyFactory('cases');
const home = keyFactory('home');
const workspaces = keyFactory('workspaces');
const account = keyFactory('account');
const delegations = keyFactory('delegations');
const documents = keyFactory('documents');
const accountantWorkspace = keyFactory('accountantWorkspace');
const portal = keyFactory('portal');
const firmHandBack = keyFactory('firmHandBack');
const firmBilling = keyFactory('firmBilling');
const firmBranding = keyFactory('firmBranding');
const firmExport = keyFactory('firmExport');
const firmErasure = keyFactory('firmErasure');
const templateLibrary = keyFactory('templateLibrary');
const jobRequests = keyFactory('jobRequests');
const firmInbox = keyFactory('firmInbox');
const firmMail = keyFactory('firmMail');
const firmTime = keyFactory('firmTime');
const serviceCatalogue = keyFactory('serviceCatalogue');
const registrationTypes = keyFactory('registrationTypes');
const help = keyFactory('help');
const obligations = keyFactory('obligations');
const advanceTax = keyFactory('advanceTax');
const documentTypes = keyFactory('documentTypes');
const legalAcceptance = keyFactory('legalAcceptance');

export const queryKeys = {
  /** V46: what the firm accepted of the accountant documents, and the members to name who did. */
  legalAcceptance: {
    all: legalAcceptance.all,
    firm: () => legalAcceptance.of('firm'),
    members: () => legalAcceptance.of('members'),
  },
  /** Everything: for sign-out and a workspace switch. */
  root: [] as QueryKey,
  session: { all: session.all, me: () => session.of('me') },
  jurisdictions: { all: jurisdictions.all, list: () => jurisdictions.of('list') },
  cases: {
    all: cases.all,
    list: () => cases.of('list'),
    detail: (id: string) => cases.of('detail', id),
  },
  home: { all: home.all, view: () => home.of('view') },
  workspaces: { all: workspaces.all, list: () => workspaces.of('list') },
  account: {
    all: account.all,
    sessions: () => account.of('sessions'),
    consents: () => account.of('consents'),
    email: () => account.of('email'),
    signInMethods: () => account.of('sign-in-methods'),
    emailPreferences: () => account.of('email-preferences'),
    phone: () => account.of('phone'),
    textSettings: () => account.of('text-settings'),
    planPurchases: () => account.of('plan-purchases'),
    plans: () => account.of('plans'),
    planReturns: () => account.of('plan-returns'),
    planTerms: (key: string, version: string, lang: string) =>
      account.of('plan-terms', key, version, lang),
    planConfirmation: (id: string, lang: string) => account.of('plan-confirmation', id, lang),
    planClosing: () => account.of('plan-closing-check'),
  },
  delegations: {
    all: delegations.all,
    mine: () => delegations.of('mine'),
    clients: () => delegations.of('clients'),
  },
  documents: { all: documents.all, list: (caseId: string) => documents.of('list', caseId) },
  portal: {
    all: portal.all,
    /** The rating the contact is asked for (AF43). */
    feedback: () => portal.of('feedback'),
    /** Whether the contact the client deals with is away (AF05), per client group. */
    away: (client: string) => portal.of('away', client),
    /** The saved cards and mandates of the contact's client groups (AF40). */
    paymentMethods: () => portal.of('payment-methods'),
    /** The checklist of each document request of the contact (AF09), per client group ('' for all). */
    requests: (client: string) => portal.of('requests', client),
    /** AF32: the proposals sent to the contact (per client group, '' for all) and one of them. */
    proposals: (client: string) => portal.of('proposals', client),
    proposal: (id: string) => portal.of('proposal', id),
    /** The sent fee-change letter of a proposal, and the letters of a client group ('' for all). */
    feeLetter: (proposalId: string) => portal.of('fee-letter', proposalId),
    feeLetters: (client: string) => portal.of('fee-letters', client),
    /** The payments of one invoice with saved methods (AF40). */
    attempts: (invoiceId: string) => portal.of('attempts', invoiceId),
  },
  /** The document requests of one client group, for the jobs' cards (AF09). */
  jobRequests: {
    all: jobRequests.all,
    ofClient: (clientId: string) => jobRequests.of('client', clientId),
  },
  /** The firm's templates library (AF38). */
  templateLibrary: {
    all: templateLibrary.all,
    list: (kind: string, status: string) => templateLibrary.of('list', kind, status),
    detail: (id: string) => templateLibrary.of('detail', id),
    fields: () => templateLibrary.of('fields'),
    uses: (target: string) => templateLibrary.of('uses', target),
  },
  /** What the cover took of the member's tasks and inbox while they were away (AF05). */
  firmHandBack: { all: firmHandBack.all, summary: () => firmHandBack.of('summary') },
  /** The firm inbox tools (AF37): its settings, the canned replies and the internal notes of an item. */
  firmInbox: {
    all: firmInbox.all,
    settings: () => firmInbox.of('settings'),
    canned: () => firmInbox.of('canned'),
    /** A conversation thread with its states and its messages (AF13). */
    thread: (id: string) => firmInbox.of('thread', id),
    threadMessages: (id: string) => firmInbox.of('threadMessages', id),
  },
  /** The firm's billing settings (AF40: pause on overdue clients, direct-debit notice). */
  firmBilling: { all: firmBilling.all, settings: () => firmBilling.of('settings') },
  /** AF27: the firm's portal branding (name, colour, logo). */
  firmBranding: { all: firmBranding.all, settings: () => firmBranding.of('settings') },
  /** AF27: the firm-wide export of every client's files (the last 20, newest first). */
  firmExport: { all: firmExport.all, list: () => firmExport.of('list') },
  /** V48: the deletion requests of the firm and of its client groups. */
  firmErasure: { all: firmErasure.all, list: () => firmErasure.of('list') },
  /** The firm's e-mail address and custom domain (AF14), and the mailboxes mail may land in. */
  firmMail: {
    all: firmMail.all,
    settings: () => firmMail.of('settings'),
    mailboxes: () => firmMail.of('mailboxes'),
  },
  /** Time tracking (AF24): the member's timer and the firm's rounding and rates. */
  firmTime: {
    all: firmTime.all,
    timer: () => firmTime.of('timer'),
    settings: () => firmTime.of('settings'),
  },
  /** The ready-made services (TX16): the list, one of them, a client's suggestions and a job template's own data. */
  serviceCatalogue: {
    all: serviceCatalogue.all,
    list: () => serviceCatalogue.of('list'),
    detail: (key: string) => serviceCatalogue.of('detail', key),
    suggestions: (clientId: string) => serviceCatalogue.of('suggestions', clientId),
    template: (id: string) => serviceCatalogue.of('template', id),
  },
  /** The kinds of registrations and certificates (TX19). */
  registrationTypes: { all: registrationTypes.all, list: () => registrationTypes.of('list') },
  /** Help articles in one language and the person's own support requests (OP08). */
  help: {
    all: help.all,
    articles: (lang: string, q: string) => help.of('articles', lang, q),
    article: (slug: string, lang: string) => help.of('article', slug, lang),
    requests: () => help.of('requests'),
  },
  /** "My obligations" (TX20): the questions, the person's answers (in memory only) and what they mean. */
  obligations: {
    all: obligations.all,
    questions: (country: string, year: number) => obligations.of('questions', country, year),
    answers: (country: string, year: number) => obligations.of('answers', country, year),
    result: (country: string, year: number, request: unknown) =>
      obligations.of('result', country, year, request),
  },
  /** The quarterly advance tax (TX23): what the form asks, what the person typed (in memory only) and the result. */
  advanceTax: {
    all: advanceTax.all,
    layout: (country: string, year: number) => advanceTax.of('layout', country, year),
    draft: (country: string, year: number) => advanceTax.of('draft', country, year),
    result: (country: string, year: number, request: unknown) =>
      advanceTax.of('result', country, year, request),
    /** Whether something in this session said that the tax concerns the person. */
    applies: () => advanceTax.of('applies'),
  },
  /** The registry of document types (TX21), and what a return's rule pack does with one of them. */
  documentTypes: {
    all: documentTypes.all,
    registry: (audience: string) => documentTypes.of('registry', audience),
    returnUse: (caseId: string, docType: string) => documentTypes.of('return-use', caseId, docType),
  },
  accountantWorkspace: {
    all: accountantWorkspace.all,
    /** The managed clients of one workspace (AC06). */
    clients: (workspaceId: string) => accountantWorkspace.of('clients', workspaceId),
  },
} as const;
