import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bffEnv, javaOptions, mergeFlags, serviceEnv } from './lib/dev-stack-env.mjs';

test('mergeFlags keeps what the shell set and adds each flag once', () => {
  assert.equal(mergeFlags(undefined, ['a', 'b']), 'a,b');
  assert.equal(mergeFlags('x, a', ['a', 'b']), 'x,a,b');
});

test('without --e2e no service gets extra environment', () => {
  assert.deepEqual(serviceEnv('work', false), {});
});

test('identity always runs with the dev profile, so a fresh database gets the staff accounts', () => {
  assert.deepEqual(serviceEnv('identity', false), { SPRING_PROFILES_ACTIVE: 'dev' });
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
  assert.equal(serviceEnv('identity', true).TAXFILLER_IDENTITY_PASSWORDRESET_PERIPLIMIT, '1000');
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
  assert.deepEqual(serviceEnv('identity', false), { SPRING_PROFILES_ACTIVE: 'dev' });
  assert.equal(
    serviceEnv('work', true, { WORK_FLAGS_ENABLED: 'firm.work' }).WORK_FLAGS_ENABLED,
    'firm.work,firm.practice,firm.crm,firm.authorities,firm.proposals,firm.deadline_generation,firm.penalty_risk,firm.document_requests,firm.templates,firm.conversation,firm.feedback,firm.reports,firm.time_tracking,firm.calendar,firm.booking,firm.inbox_tools,firm.thread_states,firm.mail,firm.live_chat,firm.absence_cover,firm.billing,firm.files,firm.document_sorting,firm.insights,firm.notifications,firm.recurring_work,firm.portal_branding',
  );
  const n = serviceEnv('notification', true);
  assert.equal(
    n.NOTIFICATION_FLAGS_ENABLED,
    'notifications.sms,admin.email_templates,email.accountant_network',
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
  assert.equal(
    serviceEnv('billing', true).TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_PRICE,
    '1.23',
  );
  assert.equal(
    serviceEnv('billing', false).TAXFILLER_BILLING_PLANS_CATALOGUE_TESTPLAN_PRICE,
    undefined,
  );
  assert.match(serviceEnv('document', true).DOCUMENT_FLAGS_ENABLED, /^firm\.files,/);
  assert.equal(serviceEnv('audit', true).AUDIT_FLAGS_ENABLED, undefined);
});

test('the shell may override the SMS provider settings', () => {
  const n = serviceEnv('notification', true, { NOTIFICATION_SMS_URL: 'http://x/y' });
  assert.equal(n.NOTIFICATION_SMS_URL, 'http://x/y');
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
