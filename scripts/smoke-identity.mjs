// Live check of a running identity-service: register, read the mail from Mailpit, verify.
// Usage: node scripts/smoke-identity.mjs   (needs `pnpm infra:up`, identity-service on :8081 and
// notification-service on :8086: identity asks it over NATS to send the mail, Mailpit then receives it)
const identity = process.env.IDENTITY_URL ?? 'http://localhost:8081';
const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';

const email = `smoke-${Date.now()}@example.test`;
const step = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};

const health = await fetch(`${identity}/actuator/health`).then((r) => r.json());
step('service is up', health.status === 'UP');

const discovery = await fetch(`${identity}/.well-known/openid-configuration`).then((r) => r.json());
step('discovery document', discovery.issuer === identity, discovery.authorization_endpoint);

const jwks = await fetch(`${identity}/oauth2/jwks`).then((r) => r.json());
step(
  'signing keys published',
  Array.isArray(jwks.keys) && jwks.keys.length > 0 && !('d' in jwks.keys[0]),
);

const reg = await fetch(`${identity}/v1/users`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password: 'correct horse battery' }),
});
step('register returns 202', reg.status === 202);
step('request id header present', Boolean(reg.headers.get('x-request-id')));

let token;
for (let i = 0; i < 40 && !token; i += 1) {
  const list = await fetch(
    `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
  ).then((r) => r.json());
  const id = list.messages?.[0]?.ID;
  if (id) {
    const msg = await fetch(`${mailpit}/api/v1/message/${id}`).then((r) => r.json());
    token = /token=([A-Za-z0-9_-]+)/.exec(msg.Text ?? '')?.[1];
  }
  if (!token) await new Promise((r) => setTimeout(r, 250));
}
step('verification mail arrived in Mailpit', Boolean(token));

const verify = await fetch(`${identity}/v1/users/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token }),
});
step('verify returns 204', verify.status === 204);

const again = await fetch(`${identity}/v1/users/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token }),
});
step('link cannot be used twice', again.status === 400);

const me = await fetch(`${identity}/v1/users/me`);
step('account endpoint refuses anonymous callers', me.status === 401);

const login = await fetch(`${identity}/login`);
step('sign-in page is served', login.status === 200 && (await login.text()).includes('password'));
