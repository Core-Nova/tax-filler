// Y15: argument handling of the rollout driver (run-rollout.mjs), kept apart so node:test can check it.
//   pnpm rollout:test [namespace] [--anonymous] [--probes-only] [--only bff,client] [--rounds 2] [--minutes 5] [--url https://...]
// Returns the namespace and the environment the walk and the restart script read. Throws Error on a bad argument.
const NAMESPACE = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

function intIn(name, value, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}, got "${value}"`);
  }
  return n;
}

export function parseRolloutArgs(argv, baseEnv = {}) {
  const env = {};
  let namespace;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      i += 1;
      return argv[i];
    };
    if (a === '--anonymous') env.E2E_ROLLOUT_ANONYMOUS = '1';
    else if (a === '--probes-only') env.E2E_ROLLOUT_PROBES_ONLY = '1';
    else if (a === '--only') {
      const names = value().split(',').filter(Boolean);
      if (names.length === 0 || !names.every((n) => NAMESPACE.test(n))) {
        throw new Error('--only takes Deployment names separated by commas');
      }
      env.ROLLOUT_ONLY = names.join(' ');
    } else if (a === '--rounds') env.ROLLOUT_ROUNDS = String(intIn('--rounds', value(), 1, 10));
    else if (a === '--minutes')
      env.E2E_ROLLOUT_MINUTES = String(intIn('--minutes', value(), 1, 120));
    else if (a === '--url') {
      const url = value();
      if (!/^https?:\/\/[^\s/]+\/?$/.test(url))
        throw new Error(`--url must be an http(s) origin, got "${url}"`);
      env.E2E_ROLLOUT_URL = url.replace(/\/$/, '');
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else if (namespace === undefined) namespace = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  namespace ??= 'taxfiller';
  if (!NAMESPACE.test(namespace))
    throw new Error(`"${namespace}" is not a Kubernetes namespace name`);
  // prod: the sign-up mail lands in the data namespace of that environment, and the URL is its own host
  const prod = /^taxfiller-(prod|staging|dev)$/.exec(namespace);
  if (prod) {
    env.E2E_MAILPIT_NS ??= baseEnv.E2E_MAILPIT_NS ?? `${namespace}-data`;
    env.E2E_ROLLOUT_URL ??= baseEnv.E2E_ROLLOUT_URL ?? `https://${prod[1]}.taxfiller.localhost`;
  }
  return { namespace, env };
}
