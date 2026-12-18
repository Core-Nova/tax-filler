// Pure helpers of the Uptime Kuma loader (OP02): expand monitors.json into monitors and build the payloads for the
// Uptime Kuma socket API. No network, no file access, so the tests run without a server.

/** Every monitor of the file: one per environment and component, with the public flag of its component. */
export function expandMonitors(cfg) {
  const out = [];
  for (const env of cfg.environments) {
    for (const comp of cfg.components) {
      out.push({
        name: `${env.namePrefix}${comp.name}`,
        url: `https://${comp.hostPrefix}${env.host}${comp.path}`,
        environment: env.key,
        component: comp.key,
        enabled: env.enabled,
        public: comp.public,
      });
    }
  }
  return out;
}

/** The hosts the monitors call (for the pod's hostAliases). */
export function monitoredHosts(cfg) {
  return [...new Set(expandMonitors(cfg).map((m) => new URL(m.url).hostname))].sort();
}

/** The payload of the `add` / `editMonitor` socket events for an HTTP monitor. */
export function monitorPayload(monitor, defaults) {
  return {
    type: 'http',
    name: monitor.name,
    parent: null,
    url: monitor.url,
    method: 'GET',
    interval: defaults.intervalSeconds,
    retryInterval: defaults.retryIntervalSeconds,
    resendInterval: 0,
    maxretries: defaults.maxRetries,
    timeout: defaults.timeoutSeconds,
    maxredirects: 5,
    accepted_statuscodes: defaults.acceptedStatusCodes,
    ignoreTls: false,
    expiryNotification: false,
    upsideDown: false,
    notificationIDList: {},
    proxyId: null,
    body: null,
    headers: null,
    authMethod: null,
    dns_resolve_type: 'A',
    dns_resolve_server: '1.1.1.1',
    httpBodyEncoding: 'json',
    description: null,
    conditions: [],
  };
}

/** The public components of the status page's environment, in file order, as monitor names. */
export function statusPageMonitorNames(cfg) {
  return expandMonitors(cfg)
    .filter((m) => m.environment === cfg.statusPage.environment && m.public)
    .map((m) => m.name);
}

/** The `saveStatusPage` config object; the public group holds only coarse component names. */
export function statusPageConfig(cfg) {
  const sp = cfg.statusPage;
  return {
    slug: sp.slug,
    title: sp.title,
    description: sp.description,
    icon: '/icon.svg',
    theme: 'auto',
    published: true,
    showTags: false,
    domainNameList: [sp.host],
    customCSS: '',
    footerText: '',
    showPoweredBy: false,
    googleAnalyticsId: null,
    showCertificateExpiry: false,
  };
}

/** Checks the file's own consistency; returns a list of problems. */
export function validateConfig(cfg) {
  const problems = [];
  const names = expandMonitors(cfg).map((m) => m.name);
  if (new Set(names).size !== names.length) problems.push('monitor names are not unique');
  if (!cfg.environments.some((e) => e.key === cfg.statusPage.environment)) {
    problems.push('statusPage.environment is not an environment');
  }
  for (const n of statusPageMonitorNames(cfg)) {
    if (/localhost|\//.test(n)) problems.push(`public name looks like a host or path: ${n}`);
  }
  return problems;
}
