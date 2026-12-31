import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bffEnv, javaOptions, mergeFlags, serviceEnv } from './lib/dev-stack-env.mjs';

test('mergeFlags keeps what the shell set and adds each flag once', () => {
  assert.equal(mergeFlags(undefined, ['a', 'b']), 'a,b');
  assert.equal(mergeFlags('x, a', ['a', 'b']), 'x,a,b');
});

test('without --e2e no service gets a flag, and services without machine clients get nothing', () => {
  assert.deepEqual(serviceEnv('billing', false), {});
  assert.equal(serviceEnv('work', false).WORK_FLAGS_ENABLED, undefined);
  assert.equal(serviceEnv('practice', false).PRACTICE_FLAGS_ENABLED, undefined);
});

test('identity always runs with the dev profile, so a fresh database gets the staff accounts', () => {
  assert.equal(serviceEnv('identity', false).SPRING_PROFILES_ACTIVE, 'dev');
  assert.equal(serviceEnv('identity', true).SPRING_PROFILES_ACTIVE, 'dev');
  assert.equal(
    serviceEnv('identity', false, { SPRING_PROFILES_ACTIVE: 'local' }).SPRING_PROFILES_ACTIVE,
    'local',
  );
  assert.equal(serviceEnv('filing', true).SPRING_PROFILES_ACTIVE, undefined);
});

test('--e2e turns on the flags the specs need', () => {
  assert.match(
    serviceEnv('identity', true).IDENTITY_FLAGS_ENABLED,
    /^identity\.phone_number,accountant\.slots/,
  );
  assert.match(serviceEnv('identity', true).IDENTITY_FLAGS_ENABLED, /(^|,)firm\.data_erasure(,|$)/);
  assert.equal(serviceEnv('identity', false).IDENTITY_FLAGS_ENABLED, undefined);
  assert.equal(serviceEnv('identity', true).TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT, '1000');
  assert.equal(
    serviceEnv('identity', true).TAXFILLER_IDENTITY_SIGNUPLIMITS_PERIPLIMIT,
    '100000',
    'all specs sign up from one address: the sign-up limit must not drop them',
  );
  assert.equal(serviceEnv('identity', false).TAXFILLER_IDENTITY_SIGNUPLIMITS_PERIPLIMIT, undefined);
  const identity = serviceEnv('identity', true);
  assert.equal(
    identity.TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_0,
    'http://localhost:8080/api/admin/auth/callback',
  );
  assert.equal(
    identity.TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_1,
    'http://localhost:8088/api/admin/auth/callback',
  );
  const own = { TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_1: 'http://admin.test/cb' };
  assert.equal(
    serviceEnv('identity', true, own).TAXFILLER_IDENTITY_CLIENTS_ADMIN_REDIRECTURIS_1,
    'http://admin.test/cb',
  );
  assert.equal(serviceEnv('identity', false).IDENTITY_FLAGS_ENABLED, undefined);
  const work = serviceEnv('work', true, { WORK_FLAGS_ENABLED: 'firm.work' }).WORK_FLAGS_ENABLED;
  assert.match(
    work,
    /^firm\.work,firm\.practice,firm\.crm,firm\.authorities,firm\.proposals,firm\.deadline_generation,/,
  );
  assert.match(work, /,firm\.portal_branding,portal\.return_documents,portal\.journey$/);
  const n = serviceEnv('notification', true);
  assert.equal(
    n.NOTIFICATION_FLAGS_ENABLED,
    'notifications.sms,admin.email_templates,email.accountant_network,portal.notices_page,firm.notifications,notifications.account_events',
  );
  assert.equal(n.NOTIFICATION_SMS_PROVIDER, 'http');
  assert.match(serviceEnv('practice', true).PRACTICE_FLAGS_ENABLED, /^firm\.practice,/);
  assert.equal(serviceEnv('practice', true).PRACTICE_ESIGN_CALLBACK_SECRET, 'e2e-esign-secret');
  assert.equal(
    serviceEnv('billing', true, { BILLING_PAYMENT_WEBHOOK_SECRET: 'mine' })
      .BILLING_PAYMENT_WEBHOOK_SECRET,
    'mine',
  );
  assert.match(serviceEnv('billing', true).BILLING_FLAGS_ENABLED, /(^|,)billing\.withdrawal(,|$)/);
  assert.match(serviceEnv('filing', true).FILING_FLAGS_ENABLED, /(^|,)consent\.health_data(,|$)/);
  assert.match(serviceEnv('filing', true).FILING_FLAGS_ENABLED, /(^|,)privacy\.draft_delete(,|$)/);
  assert.equal(serviceEnv('filing', false).FILING_FLAGS_ENABLED, undefined);
  assert.equal(
    serviceEnv('billing', true).TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_PRICE,
    '1.23',
  );
  assert.equal(
    serviceEnv('billing', false).TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_PRICE,
    undefined,
  );
  // V42: a plan without its texts or the trader's details would stop billing-service at start-up
  assert.equal(serviceEnv('billing', true).TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_TYPE, 'term');
  assert.ok(serviceEnv('billing', true).TAXFILLER_BILLING_PLANS_TRADER_ADDRESS);
  // V31: plan payments through the sandbox and its test page, only with --e2e; the shell wins
  assert.equal(serviceEnv('billing', true).BILLING_PLAN_PAYMENT_PROVIDER, 'sandbox');
  assert.equal(serviceEnv('billing', true).BILLING_SANDBOX_PAGES, 'true');
  assert.equal(
    serviceEnv('billing', true).BILLING_SANDBOX_CHECKOUT_URL,
    'http://localhost:8096/v1/sandbox/checkout',
  );
  assert.equal(
    serviceEnv('billing', true).BILLING_PLAN_RETURN_URL,
    'http://localhost:8082/account',
  );
  assert.equal(
    serviceEnv('billing', true, { BILLING_PLAN_PAYMENT_PROVIDER: '' })
      .BILLING_PLAN_PAYMENT_PROVIDER,
    '',
  );
  assert.equal(serviceEnv('billing', false).BILLING_PLAN_PAYMENT_PROVIDER, undefined);
  assert.match(serviceEnv('document', true).DOCUMENT_FLAGS_ENABLED, /^firm\.files,/);
  // AF41: bridges and journal import (tests/firm/bookkeeping-bridges.spec.ts); the import needs the other two
  const documentFlags = flagsOf('document', 'DOCUMENT_FLAGS_ENABLED');
  for (const flag of ['firm.files', 'firm.bookkeeping_bridges', 'firm.journal_import']) {
    assert.ok(documentFlags.includes(flag), `document ${flag}`);
  }
  assert.equal(serviceEnv('audit', true).AUDIT_FLAGS_ENABLED, undefined);
});

test('--e2e has admin-service switch on every client flag at start, in its dev profile only', () => {
  const admin = serviceEnv('admin', true);
  assert.equal(admin.SPRING_PROFILES_ACTIVE, 'dev');
  assert.equal(admin.ADMIN_DEV_FLAGS_ON, 'client');
  assert.deepEqual(admin.ADMIN_DEV_FLAGS_EXCEPT.split(','), [
    'cookies.consent_banner',
    'account.consent_gate',
  ]);
  // without --e2e admin-service runs as configured: no profile, nothing switched on
  assert.deepEqual(serviceEnv('admin', false), {});
  // the shell wins: its own keys are kept, its own exceptions replace the defaults
  const own = serviceEnv('admin', true, {
    ADMIN_DEV_FLAGS_ON: 'firm.proposals',
    ADMIN_DEV_FLAGS_EXCEPT: '',
    SPRING_PROFILES_ACTIVE: 'local',
  });
  assert.equal(own.ADMIN_DEV_FLAGS_ON, 'firm.proposals,client');
  assert.equal(own.ADMIN_DEV_FLAGS_EXCEPT, '');
  assert.equal(own.SPRING_PROFILES_ACTIVE, 'local');
});

test('the flags --e2e leaves off for admin-service are client flags of the registry', () => {
  const registry = readFileSync(new URL('../flags/registry.yaml', import.meta.url), 'utf8');
  for (const key of serviceEnv('admin', true).ADMIN_DEV_FLAGS_EXCEPT.split(',')) {
    const entry = registry.split(/\n {2}(?=[a-z0-9_.]+:\n)/).find((b) => b.startsWith(`${key}:`));
    assert.ok(entry, `${key} is in flags/registry.yaml`);
    assert.match(entry, /\n {4}client: true\n/, `${key} is a client flag`);
  }
});

/** The flags of one service in --e2e mode, as a list. */
const flagsOf = (name, variable) => (serviceEnv(name, true)[variable] ?? '').split(',');

test('--e2e turns on the flags of the individual client journey in each service that reads them', () => {
  const expected = {
    identity: ['IDENTITY_FLAGS_ENABLED', ['portal.self_signup', 'portal.questionnaire']],
    practice: [
      'PRACTICE_FLAGS_ENABLED',
      ['portal.public_page', 'portal.self_signup', 'portal.journey'],
    ],
    work: ['WORK_FLAGS_ENABLED', ['portal.return_documents', 'portal.journey']],
    conversation: ['CONVERSATION_FLAGS_ENABLED', ['portal.return_documents']],
    filing: [
      'FILING_FLAGS_ENABLED',
      ['portal.questionnaire', 'portal.return_summary', 'privacy.taxpayer_keys'],
    ],
    'tax-engine': [
      'ENGINE_FLAGS_ENABLED',
      ['portal.return_summary', 'portal.obligations', 'portal.advance_tax'],
    ],
    notification: [
      'NOTIFICATION_FLAGS_ENABLED',
      ['portal.notices_page', 'firm.notifications', 'notifications.account_events'],
    ],
    billing: ['BILLING_FLAGS_ENABLED', ['billing.invoice_notice']],
  };
  for (const [name, [variable, flags]] of Object.entries(expected)) {
    for (const flag of flags) assert.ok(flagsOf(name, variable).includes(flag), `${name} ${flag}`);
  }
  assert.equal(serviceEnv('tax-engine', false).ENGINE_FLAGS_ENABLED, undefined);
  // flags the shell set stay, each flag once
  const own = serviceEnv('filing', true, { FILING_FLAGS_ENABLED: 'portal.questionnaire,x.y' });
  assert.equal(
    own.FILING_FLAGS_ENABLED.split(',').filter((f) => f === 'portal.questionnaire').length,
    1,
  );
  assert.ok(own.FILING_FLAGS_ENABLED.startsWith('portal.questionnaire,x.y,'));
});

test('identity, practice-service and work-service share the development secrets of their machine clients, with or without --e2e', () => {
  for (const e2e of [false, true]) {
    const identity = serviceEnv('identity', e2e);
    const practice = serviceEnv('practice', e2e);
    const work = serviceEnv('work', e2e);
    assert.ok(identity.PRACTICE_SERVICE_CLIENT_SECRET);
    assert.equal(practice.PRACTICE_SERVICE_CLIENT_SECRET, identity.PRACTICE_SERVICE_CLIENT_SECRET);
    assert.ok(identity.WORK_SERVICE_CLIENT_SECRET);
    assert.equal(work.WORK_SERVICE_CLIENT_SECRET, identity.WORK_SERVICE_CLIENT_SECRET);
    assert.equal(practice.PRACTICE_SERVICE_CLIENT_ID, 'taxfiller-practice-service');
    assert.equal(practice.PRACTICE_TOKEN_URI, 'http://localhost:8081/oauth2/token');
    assert.equal(work.WORK_TOKEN_URL, 'http://localhost:8081/oauth2/token');
    assert.equal(work.FILING_URL, 'http://localhost:8084');
    assert.equal(serviceEnv('filing', e2e).FILING_IDENTITY_URL, 'http://localhost:8081');
  }
  const own = serviceEnv('identity', true, { WORK_SERVICE_CLIENT_SECRET: 'mine' });
  assert.equal(own.WORK_SERVICE_CLIENT_SECRET, 'mine');
  assert.equal(serviceEnv('billing', true).PRACTICE_SERVICE_CLIENT_SECRET, undefined);
});

test('the shell may override the SMS provider settings', () => {
  const n = serviceEnv('notification', true, { NOTIFICATION_SMS_URL: 'http://x/y' });
  assert.equal(n.NOTIFICATION_SMS_URL, 'http://x/y');
});

test('--e2e gives notification-service a development text-events secret, the shell wins, no --e2e gives none', () => {
  assert.equal(
    serviceEnv('notification', true).NOTIFICATION_TEXT_EVENTS_SECRET,
    'e2e-text-events-secret',
  );
  assert.equal(
    serviceEnv('notification', true, { NOTIFICATION_TEXT_EVENTS_SECRET: 'mine' })
      .NOTIFICATION_TEXT_EVENTS_SECRET,
    'mine',
  );
  assert.equal(serviceEnv('notification', false).NOTIFICATION_TEXT_EVENTS_SECRET, undefined);
  assert.equal(serviceEnv('identity', true).NOTIFICATION_TEXT_EVENTS_SECRET, undefined);
});

test('java options name the local host for JavaMail', () => {
  assert.ok(javaOptions().includes('-Dspring.mail.properties.mail.smtp.localhost=localhost'));
});

test('the BFF connect timeout is 3 s unless set', () => {
  assert.equal(bffEnv().DOWNSTREAM_CONNECT_TIMEOUT_MS, '3000');
  assert.equal(
    bffEnv({ DOWNSTREAM_CONNECT_TIMEOUT_MS: '500' }).DOWNSTREAM_CONNECT_TIMEOUT_MS,
    '500',
  );
});
