// Environment and JVM options dev-stack gives each child it starts (pure functions, tests in scripts/dev-stack-env.test.mjs).

/** Merges flag names into a comma-separated `*_FLAGS_ENABLED` value; flags the shell already set stay. */
export function mergeFlags(current, add) {
  const list = (current ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  for (const flag of add) if (!list.includes(flag)) list.push(flag);
  return list.join(',');
}

// --e2e: the flags and settings the Playwright specs need (packages/e2e/README.md), per service name of dev-stack.
// The firm worlds (tests/firm/world.ts) need the firm features on in every firm service, else their routes answer 404.
const FIRM = [
  'firm.practice',
  'firm.crm',
  'firm.authorities',
  'firm.proposals',
  'firm.work',
  'firm.deadline_generation',
  'firm.penalty_risk',
  'firm.document_requests',
  'firm.templates',
  'firm.conversation',
  'firm.feedback',
  'firm.reports',
  'firm.time_tracking',
  'firm.calendar',
  'firm.booking',
  'firm.inbox_tools',
  'firm.thread_states',
  'firm.mail',
  'firm.live_chat',
  'firm.absence_cover',
  'firm.billing',
  'firm.files',
  'firm.document_sorting',
  'firm.insights',
  'firm.notifications',
  'firm.recurring_work',
  'firm.service_catalogue',
  'firm.recurring_schedule',
  'firm.deadline_reminders',
  'firm.registrations',
  'firm.portal_branding',
];
const ACCOUNTANT = [
  'accountant.slots',
  'accountant.taxpayer_access',
  'identity.custodian_exchange',
  'identity.own_workspace_claim',
  'accountant.workspace_clients',
];
// Individual client journey (AF56 to AF62, tests/individual-journey.api.spec.ts): the flags each service reads, per
// service name of dev-stack (flags/registry.yaml says which service reads which). The BFF and the client read the
// `client: true` ones from admin-service's snapshot, not from the environment; specs pin them in the browser
// (`JOURNEY_CLIENT_FLAGS` in tests/individual/flags.ts) or switch them through the admin API.
const JOURNEY = {
  identity: ['portal.self_signup', 'portal.questionnaire'],
  practice: ['portal.public_page', 'portal.self_signup', 'portal.journey'],
  work: ['portal.return_documents', 'portal.journey'],
  conversation: ['portal.return_documents'],
  // privacy.taxpayer_keys: the questionnaire seals her answers with her own data key
  filing: ['portal.questionnaire', 'portal.return_summary', 'privacy.taxpayer_keys'],
  'tax-engine': ['portal.return_summary', 'portal.obligations', 'portal.advance_tax'],
  // firm.notifications: without it every notice command is refused (`flag_off`) and her notices page stays empty;
  // notifications.account_events: the notices to her own account (address verified, return waiting for approval)
  notification: ['portal.notices_page', 'firm.notifications', 'notifications.account_events'],
  billing: ['billing.invoice_notice'],
};
const E2E_FLAGS = {
  identity: [
    'IDENTITY_FLAGS_ENABLED',
    // firm.data_erasure (V48): tests/firm/firm-erasure.spec.ts asks for a deletion of its own new firm and cancels it
    ['identity.phone_number', ...ACCOUNTANT, ...JOURNEY.identity, 'firm.data_erasure'],
  ],
  notification: [
    'NOTIFICATION_FLAGS_ENABLED',
    [
      'notifications.sms',
      'admin.email_templates',
      'email.accountant_network',
      ...JOURNEY.notification,
    ],
  ],
  practice: ['PRACTICE_FLAGS_ENABLED', [...FIRM, ...JOURNEY.practice]],
  work: ['WORK_FLAGS_ENABLED', [...FIRM, ...JOURNEY.work]],
  conversation: ['CONVERSATION_FLAGS_ENABLED', [...FIRM, ...JOURNEY.conversation]],
  'tax-engine': ['ENGINE_FLAGS_ENABLED', JOURNEY['tax-engine']],
  // billing.withdrawal (V14, V31): paid plans with the right of withdrawal; the plan below gives /account/plans something to list
  billing: [
    'BILLING_FLAGS_ENABLED',
    [...FIRM, ...ACCOUNTANT, 'billing.saved_methods', 'billing.withdrawal', ...JOURNEY.billing],
  ],
  compliance: ['COMPLIANCE_FLAGS_ENABLED', ['firm.compliance']],
  accounting: [
    'ACCOUNTING_FLAGS_ENABLED',
    ['firm.accounting', 'firm.payroll', 'firm.bookkeeping', 'firm.corporate_tax'],
  ],
  insights: ['INSIGHTS_FLAGS_ENABLED', ['firm.insights']],
  // document-service (Python): dev-stack asks for the name 'document' for both the API and the worker
  // AF41 (tests/firm/bookkeeping-bridges.spec.ts): the SAF-T readiness check and the journal import need all three firm.* flags
  document: [
    'DOCUMENT_FLAGS_ENABLED',
    [
      'firm.files',
      'firm.bank_import',
      'firm.data_protection',
      'firm.bookkeeping_bridges',
      'firm.journal_import',
      'accountant.taxpayer_access',
      'documents.type_registry',
      'documents.more_types',
    ],
  ],
  // consent.health_data (V13, V38): filing refuses disability answers without the person's consent; the specs that answer
  // them give it first (children.spec.ts), and health-consent.spec.ts's delegate test needs the refusal
  // privacy.draft_delete (V49): "Delete this return", tests/delete-draft.spec.ts
  filing: [
    'FILING_FLAGS_ENABLED',
    [
      'accountant.taxpayer_access',
      'consent.health_data',
      'privacy.draft_delete',
      ...JOURNEY.filing,
    ],
  ],
};
// the development secrets tests/firm/world.ts signs its callbacks and webhooks with
const E2E_SECRETS = {
  practice: { PRACTICE_ESIGN_CALLBACK_SECRET: 'e2e-esign-secret' },
  conversation: { CONVERSATION_INBOUND_SECRET: 'e2e-inbound-secret' },
  billing: { BILLING_PAYMENT_WEBHOOK_SECRET: 'e2e-pay-secret' },
  // the signed STOP of tests/phone-texts.spec.ts; the spec falls back to the same literal
  notification: { NOTIFICATION_TEXT_EVENTS_SECRET: 'e2e-text-events-secret' },
};

// One clearly fictional plan of billing-service's catalogue (`taxfiller.billing.plans.catalogue`, V31) for
// tests/paid-plans.spec.ts: key `testplan`, a decimal price that is not a real price, the currency of the pack year
// (EUR since 2026, `currency-since`), 30 days, terms version of the draft texts. Env names bind as map key `testplan`
// (lower case letters and digits only: Spring's relaxed binding of environment variables) and the property names.
const E2E_TEST_PLAN = {
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_PRICE: '1.23',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_CURRENCY: 'EUR',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TERMDAYS: '30',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TERMSVERSION: '2026-12',
  // V42: what a buyer is told and who sells it; billing-service does not start with a plan that lacks any of these
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TYPE: 'term',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_RENEWAL: 'ends',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_BG_NAME: 'Измислен план testplan',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_BG_INCLUDES: 'Измислена услуга за тестове',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_BG_VATSTATEMENT:
    'Крайна цена с включени ДДС и всички такси.',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_BG_TERMSTATEMENT:
    'Планът е за 30 дни и не се подновява автоматично.',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_BG_TERMS: 'Измислени условия за тестове.',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_EN_NAME: 'Fictional plan testplan',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_EN_INCLUDES: 'A fictional service for tests',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_EN_VATSTATEMENT:
    'Final price, including VAT and all fees.',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_EN_TERMSTATEMENT:
    'The plan lasts 30 days and does not renew automatically.',
  TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TEXTS_EN_TERMS: 'Fictional terms for tests.',
  TAXFILLER_BILLING_PLANS_TRADER_NAME: 'Example Trader Ltd',
  TAXFILLER_BILLING_PLANS_TRADER_ADDRESS: '1 Example Street, Exampleville',
  TAXFILLER_BILLING_PLANS_TRADER_REGISTRATIONNUMBER: '000000000',
  TAXFILLER_BILLING_PLANS_TRADER_EMAIL: 'plans@example.test',
  TAXFILLER_BILLING_PLANS_TRADER_PHONE: '+359 2 000 0000',
};

// V31: plan purchases are paid through the in-process sandbox provider (no money moves, no card data anywhere), whose
// test checkout page billing serves itself on :8096; the provider sends the person back to the web app's account page.
// Firm checkouts stay on the `fake` provider (tests/firm/world.ts posts its notices to /webhooks/payments/fake).
const E2E_PLAN_PAYMENTS = {
  BILLING_PLAN_PAYMENT_PROVIDER: 'sandbox',
  BILLING_SANDBOX_PAGES: 'true',
  BILLING_SANDBOX_CHECKOUT_URL: 'http://localhost:8096/v1/sandbox/checkout',
  BILLING_PLAN_RETURN_URL: 'http://localhost:8082/account',
};

// The machine clients of the individual journey (AF56, AF58, AF59). identity registers `taxfiller-practice-service`
// and `taxfiller-work-service` only when their secrets are set, and the two services ask for a token only when theirs is
// set. Fixed development values (never a real secret), the same on both sides, also without --e2e; the shell wins.
const DEV_PRACTICE_CLIENT_SECRET = 'dev-practice-service-secret';
const DEV_WORK_CLIENT_SECRET = 'dev-work-service-secret';
const DEV_CLIENTS = {
  identity: {
    PRACTICE_SERVICE_CLIENT_SECRET: DEV_PRACTICE_CLIENT_SECRET,
    WORK_SERVICE_CLIENT_SECRET: DEV_WORK_CLIENT_SECRET,
  },
  practice: {
    PRACTICE_SERVICE_CLIENT_SECRET: DEV_PRACTICE_CLIENT_SECRET,
    PRACTICE_SERVICE_CLIENT_ID: 'taxfiller-practice-service',
    PRACTICE_TOKEN_URI: 'http://localhost:8081/oauth2/token',
  },
  work: {
    WORK_SERVICE_CLIENT_SECRET: DEV_WORK_CLIENT_SECRET,
    WORK_SERVICE_CLIENT_ID: 'taxfiller-work-service',
    WORK_TOKEN_URL: 'http://localhost:8081/oauth2/token',
    FILING_URL: 'http://localhost:8084',
  },
  // filing-service reads the taxpayer's grants to a firm from identity-service (AF57)
  filing: { FILING_IDENTITY_URL: 'http://localhost:8081' },
};

// --e2e is "everything on": the client flags (`client: true` in flags/registry.yaml, read by the BFF and the app from
// admin-service's snapshot, not from the environment) are switched on for everyone by admin-service itself at start
// (DevFlagSeedRunner, dev profile only): `client` means every boolean client flag of its registry, so a new flag needs no
// edit here. A flag that already has an override (set in the panel, or written back by a spec) keeps it. Left off: the
// two that put something in front of every page the specs do not expect; the specs that test them pin them in the browser.
const E2E_ADMIN = {
  ADMIN_DEV_FLAGS_ON: 'client',
  ADMIN_DEV_FLAGS_EXCEPT: [
    'cookies.consent_banner', // the cookie banner over every public page (privacy-no-tracking.spec.ts pins it off)
    'account.consent_gate', // a blocking "updated terms" screen after sign-in
  ].join(','),
};

const E2E_ADMIN_REDIRECTS = [
  'http://localhost:8080/api/admin/auth/callback',
  'http://localhost:8088/api/admin/auth/callback',
];

/** Extra environment of one Kotlin service. `base` is the environment the child inherits. */
export function serviceEnv(name, e2e, base = {}) {
  // identity's `dev` profile only runs DevSeedRunner: the admin, support and analyst accounts and the git-ignored
  // dev-admins.env with their passwords, which the admin panel and the staff e2e specs sign in with
  const seed =
    name === 'identity' ? { SPRING_PROFILES_ACTIVE: base.SPRING_PROFILES_ACTIVE ?? 'dev' } : {};
  for (const [key, value] of Object.entries(DEV_CLIENTS[name] ?? {}))
    seed[key] = base[key] ?? value;
  if (!e2e) return seed;
  const env = { ...seed };
  if (name === 'identity') {
    env.TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT = '1000';
    // every spec signs up from 127.0.0.1 while portal.self_signup is on: the default 20 sign-ups an hour per client
    // address (AF56) would silently drop the rest of a run's sign-ups, and their verification mails with them
    env.TAXFILLER_IDENTITY_SIGNUPLIMITS_PERIPLIMIT = '100000';
    // staff sign in through the BFF on :8080 (tests/firm/identity.ts) and through the admin panel on :8088
    // (tests/admin): both callbacks are registered, as the two entries of the admin client's list
    E2E_ADMIN_REDIRECTS.forEach((uri, i) => {
      const key = `TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_${i}`;
      env[key] = base[key] ?? uri;
    });
  }
  if (name === 'admin') {
    env.SPRING_PROFILES_ACTIVE = base.SPRING_PROFILES_ACTIVE ?? 'dev';
    env.ADMIN_DEV_FLAGS_ON = mergeFlags(base.ADMIN_DEV_FLAGS_ON, [E2E_ADMIN.ADMIN_DEV_FLAGS_ON]);
    env.ADMIN_DEV_FLAGS_EXCEPT = base.ADMIN_DEV_FLAGS_EXCEPT ?? E2E_ADMIN.ADMIN_DEV_FLAGS_EXCEPT;
  }
  for (const [key, value] of Object.entries(E2E_SECRETS[name] ?? {})) env[key] = base[key] ?? value;
  if (name === 'billing') {
    for (const [key, value] of Object.entries({ ...E2E_TEST_PLAN, ...E2E_PLAN_PAYMENTS })) {
      env[key] = base[key] ?? value;
    }
  }
  const entry = E2E_FLAGS[name];
  if (entry) env[entry[0]] = mergeFlags(base[entry[0]], entry[1]);
  if (name === 'notification') {
    // the specs play the text vendor on 127.0.0.1:18099 (packages/e2e/tests/text-sink.ts)
    env.NOTIFICATION_SMS_PROVIDER = base.NOTIFICATION_SMS_PROVIDER ?? 'http';
    env.NOTIFICATION_SMS_URL = base.NOTIFICATION_SMS_URL ?? 'http://127.0.0.1:18099/texts';
    env.NOTIFICATION_ADDRESS_HASH_KEY =
      base.NOTIFICATION_ADDRESS_HASH_KEY ?? 'dev-stack-address-hash-key';
  }
  return env;
}

/**
 * JVM options of a service. On some hosts the reverse lookup of the local host name takes about 5 s, and JavaMail
 * does it twice per mail and the health checks wait for it; naming the host avoids the lookup. Development only.
 */
export function javaOptions() {
  return [
    '-Dspring.mail.properties.mail.smtp.localhost=localhost',
    '-Dspring.mail.properties.mail.host=localhost',
    '-Dmail.smtp.localhost=localhost',
    '-Dmail.host=localhost',
  ];
}

/** Extra environment of the BFF: a cold JVM behind it needs more than the 1 s connect default for its first call. */
export function bffEnv(base = {}) {
  return { DOWNSTREAM_CONNECT_TIMEOUT_MS: base.DOWNSTREAM_CONNECT_TIMEOUT_MS ?? '3000' };
}
