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
  'firm.portal_branding',
];
const ACCOUNTANT = [
  'accountant.slots',
  'accountant.taxpayer_access',
  'identity.custodian_exchange',
  'identity.own_workspace_claim',
  'accountant.workspace_clients',
];
const E2E_FLAGS = {
  identity: ['IDENTITY_FLAGS_ENABLED', ['identity.phone_number', ...ACCOUNTANT]],
  notification: [
    'NOTIFICATION_FLAGS_ENABLED',
    ['notifications.sms', 'admin.email_templates', 'email.accountant_network'],
  ],
  practice: ['PRACTICE_FLAGS_ENABLED', FIRM],
  work: ['WORK_FLAGS_ENABLED', FIRM],
  conversation: ['CONVERSATION_FLAGS_ENABLED', FIRM],
  // billing.withdrawal (V14, V31): paid plans with the right of withdrawal; the plan below gives /account/plans something to list
  billing: [
    'BILLING_FLAGS_ENABLED',
    [...FIRM, ...ACCOUNTANT, 'billing.saved_methods', 'billing.withdrawal'],
  ],
  compliance: ['COMPLIANCE_FLAGS_ENABLED', ['firm.compliance']],
  insights: ['INSIGHTS_FLAGS_ENABLED', ['firm.insights']],
  // document-service (Python): dev-stack asks for the name 'document' for both the API and the worker
  document: ['DOCUMENT_FLAGS_ENABLED', ['firm.files', 'accountant.taxpayer_access']],
  // consent.health_data (V13, V38): filing refuses disability answers without the person's consent; the specs that answer
  // them give it first (children.spec.ts), and health-consent.spec.ts's delegate test needs the refusal
  filing: ['FILING_FLAGS_ENABLED', ['accountant.taxpayer_access', 'consent.health_data']],
};
// the development secrets tests/firm/world.ts signs its callbacks and webhooks with
const E2E_SECRETS = {
  practice: { PRACTICE_ESIGN_CALLBACK_SECRET: 'e2e-esign-secret' },
  conversation: { CONVERSATION_INBOUND_SECRET: 'e2e-inbound-secret' },
  billing: { BILLING_PAYMENT_WEBHOOK_SECRET: 'e2e-pay-secret' },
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
  if (!e2e) return seed;
  const env = { ...seed };
  if (name === 'identity') {
    env.TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT = '1000';
    // staff sign in through the BFF on :8080 (tests/firm/identity.ts) and through the admin panel on :8088
    // (tests/admin): both callbacks are registered, as the two entries of the admin client's list
    E2E_ADMIN_REDIRECTS.forEach((uri, i) => {
      const key = `TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_${i}`;
      env[key] = base[key] ?? uri;
    });
  }
  for (const [key, value] of Object.entries(E2E_SECRETS[name] ?? {})) env[key] = base[key] ?? value;
  if (name === 'billing') {
    for (const [key, value] of Object.entries(E2E_TEST_PLAN)) env[key] = base[key] ?? value;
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
