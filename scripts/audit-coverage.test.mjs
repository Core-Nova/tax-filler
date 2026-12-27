// O02: every service publishes an audit event (decision record, `audit.decision.v1`) for each read or write of another
// person's data. This test reads the sources and holds every HTTP route to one of three shapes:
//   - `@Requires(...)`: the libs/web interceptor decides through `PermissionGuard`, which records every decision
//     (delegates, custodians, staff and services always; an owner's own reads are sampled);
//   - `@DecidedInService(...)`: each permission it names is decided in a source file of the service that records the
//     decision (`PermissionGuard` or `DecisionAudit`);
//   - `@NoPermission(...)`: listed below with the reason it reads no other person's data (anonymous proof tokens,
//     rule pack data, stateless computation on what the caller sends), or with the file that records the read itself
//     (`recordedIn`). A new `@NoPermission` route fails here until someone has looked at it.
// Besides the routes: a `PolicyDecider.decide` call outside a recording file would be a decision nobody sees, and a
// service that decides must wire a `DecisionRecorder` (its outbox). document-service (Python): every taxpayer
// document route goes through `_load` or `_require_scope`, which record, and the export through the auditor.
// Firm services are held to the same route rules; their records naming the firm is AF04 (firm-audit-coverage).
// The runtime side: each service's decision record tests (identity ContactPointsTest and AdminApiTest, filing
// TaxpayerAccessTest, document-service test_decision_records.py) and audit-service's AuditTrailTest (`/v1/audit/me`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kotlinEndpoints } from './kotlin-endpoints.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const ANONYMOUS =
  'anonymous: a one-time token or code sent to the account holder is the proof; no other person reads';
const SIGN_IN = 'sign-in pages and steps of the person signing in';
const RULE_PACK = 'rule pack or reference data: no personal data';
const STATELESS = 'computes on what the caller sends; nothing stored is read';
const OPS =
  'operational: development tooling or a provider webhook, no person reads another person';

/**
 * Every `@NoPermission` route of the services in scope, by `service METHOD path`, with why it is not an audited read
 * of another person's data. `recordedIn` names the file that records a decision itself (checked below).
 */
export const NO_PERMISSION = {
  'identity-service POST /v1/approval-links/open': ANONYMOUS,
  'identity-service POST /v1/approval-links/code': ANONYMOUS,
  'identity-service POST /v1/approval-links/verify': ANONYMOUS,
  'identity-service POST /v1/authz/check':
    "asks about the caller's own token; the answer is itself a recorded decision",
  'identity-service POST /v1/client-claims/accept': ANONYMOUS,
  'identity-service GET /v1/legal':
    'public legal texts (terms, privacy, cookies): no personal data, read before an account exists',
  'identity-service GET /v1/legal/{}':
    'public legal texts (terms, privacy, cookies): no personal data, read before an account exists',
  'identity-service GET /v1/internal/accounts/{}/contact-points': {
    reason:
      "notification-service reads one person's verified e-mail: one decision record per answer, owner = the account",
    recordedIn:
      'services/identity-service/src/main/kotlin/bg/taxfiller/identity/service/ContactPointService.kt',
  },
  'identity-service GET /v1/internal/self-signups/{}':
    "practice-service (scope signups:read) reads the name and address a person typed on a firm's public page for that firm, only until the sign-up is taken up",
  'identity-service GET /login/google/terms': SIGN_IN,
  'identity-service POST /login/google/terms': SIGN_IN,
  'identity-service POST /login/google/terms/cancel': SIGN_IN,
  'identity-service GET /login/google/link': SIGN_IN,
  'identity-service POST /login/google/link': SIGN_IN,
  'identity-service GET /login/google/confirm': SIGN_IN,
  'identity-service POST /login/google/confirm': SIGN_IN,
  'identity-service GET /login': SIGN_IN,
  'identity-service GET /logout': SIGN_IN,
  'identity-service GET /login/otp': SIGN_IN,
  'identity-service POST /login/otp': SIGN_IN,
  'identity-service GET /login/otp/enrol': SIGN_IN,
  'identity-service POST /login/otp/enrol': SIGN_IN,
  'identity-service POST /login/otp/done': SIGN_IN,
  'identity-service POST /v1/password-reset/requests': ANONYMOUS,
  'identity-service POST /v1/password-reset/confirm': ANONYMOUS,
  'identity-service POST /v1/users':
    'anonymous registration: creates an account, reads nothing stored',
  'identity-service POST /v1/users/verify': ANONYMOUS,
  'practice-service POST /v1/internal/contact-matches':
    "services only (@ServiceCall, contacts:match): conversation-service files a firm's own incoming mail to the one client whose contact wrote it; answers ids only, inside that firm",
  'practice-service GET /v1/internal/entities/{}/filing-authority':
    'services only (@ServiceCall, filers:read, AF33): work-service asks which members may file for an entity before a job is filed; answers member and power ids only, inside the firm named',
  'billing-service POST /v1/internal/accounts/{}/plan-purchases/{}/performance':
    "services only (@ServiceCall, plan-performance:write, V37): filing-service marks one account's plan performed; answers ids and times only, and the row keeps the calling client (performed_by) as its audit trail",
  'billing-service POST /v1/internal/accounts/{}/plan-purchases/performance':
    "services only (@ServiceCall, plan-performance:write, V40): filing-service says one account's return was prepared and billing marks the plans that cover it; answers ids and times only, no price, and each row keeps the calling client (performed_by) as its audit trail",
  'admin-service GET /v1/flags/snapshot':
    'services only (@ServiceCall): flag definitions, no personal data',
  'admin-service GET /v1/help/articles':
    'published help articles (OP08): reference text written by staff for every signed-in person, no personal data',
  'admin-service GET /v1/help/articles/{}':
    'published help articles (OP08): reference text written by staff for every signed-in person, no personal data',
  'notification-service GET /dev/templates': OPS,
  'notification-service GET /dev/templates/{}/{}': OPS,
  'notification-service POST /v1/webhooks/email-events': OPS,
  'notification-service POST /v1/webhooks/text-events': OPS,
  'notification-service GET /v1/email/unsubscribe/{}': ANONYMOUS,
  'notification-service POST /v1/email/unsubscribe/{}': ANONYMOUS,
  'tax-engine POST /v1/{}/{}/carryover': STATELESS,
  'tax-engine POST /v1/{}/{}/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/validate': STATELESS,
  'tax-engine POST /v1/{}/{}/missing': STATELESS,
  'tax-engine GET /v1/{}/{}/deadlines': RULE_PACK,
  'tax-engine GET /v1/{}/{}/deadlines/events/{}': RULE_PACK,
  'tax-engine GET /v1/{}/{}/obligation-questions': RULE_PACK,
  'tax-engine POST /v1/{}/{}/obligations': STATELESS,
  'tax-engine GET /v1/{}/{}/payment': RULE_PACK,
  'tax-engine GET /v1/{}/{}/vat/layout': RULE_PACK,
  'tax-engine POST /v1/{}/{}/vat/returns/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/vat/returns/files': STATELESS,
  'tax-engine POST /v1/{}/{}/vat/files/read': STATELESS,
  'tax-engine POST /v1/{}/{}/vat/postings/propose': STATELESS,
  'tax-engine GET /v1/{}/{}/payroll/layout': RULE_PACK,
  'tax-engine POST /v1/{}/{}/payroll/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/payroll/civil-contracts/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/payroll/declarations': STATELESS,
  'tax-engine GET /v1/{}/{}/corporate/layout': RULE_PACK,
  'tax-engine POST /v1/{}/{}/corporate/return/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/corporate/advances/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/corporate/withholding/compute': STATELESS,
  'tax-engine POST /v1/{}/{}/corporate/size/compute': STATELESS,
  'tax-engine GET /v1/{}/{}/advance-tax/layout': RULE_PACK,
  'tax-engine POST /v1/{}/{}/advance-tax/compute': STATELESS,
  // AF58: also a person's route (@DecidedInService document.read, decided and recorded in RequiredDocumentsService)
  'filing-service GET /v1/cases/{}/documents/required':
    "work-service (scope documents:required) reads which documents a firm's client's return needs (document types, counts and the pack's texts; no answers, no amounts), only for a case she opened for that firm under her grant; any other case is 403",
  'tax-engine POST /v1/estimate': 'anonymous estimate: ' + STATELESS,
  'tax-engine GET /v1/jurisdictions': RULE_PACK,
  'tax-engine POST /v1/{}/interview/next': STATELESS,
  'tax-engine POST /v1/{}/interview/validate': STATELESS,
  'tax-engine GET /v1/{}/questions': RULE_PACK,
  'tax-engine POST /v1/{}/documents/required': STATELESS,
  'tax-engine GET /v1/{}/documents/fields/{}': RULE_PACK,
  'tax-engine POST /v1/{}/compute': STATELESS,
  'tax-engine POST /v1/{}/validate': STATELESS,
  'tax-engine POST /v1/{}/missing': STATELESS,
  'tax-engine GET /v1/{}/deadlines': RULE_PACK,
  'tax-engine GET /v1/{}/{}/pack': RULE_PACK,
  'tax-engine GET /v1/{}/{}/details': RULE_PACK,
  'tax-engine GET /v1/{}/{}/ui': RULE_PACK,
  'tax-engine POST /v1/{}/{}/interview/next': STATELESS,
  'tax-engine POST /v1/{}/{}/interview/validate': STATELESS,
  'tax-engine GET /v1/{}/{}/questions': RULE_PACK,
  'tax-engine POST /v1/{}/{}/documents/required': STATELESS,
  'tax-engine GET /v1/{}/{}/documents/fields/{}': RULE_PACK,
};

function filesUnder(dir, suffix) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path, suffix));
    else if (name.endsWith(suffix)) out.push(path);
  }
  return out;
}

/** Source without comments (line and block), so a KDoc naming a type does not count. */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** `case.read` → `CASE_READ`, the generated `Permission` enum entry. */
export const enumName = (key) => key.replace(/[.-]/g, '_').toUpperCase();

/** A file that records what it decides: it goes through the guard (records every decision) or the audit itself. */
export const records = (text) => /\b(PermissionGuard|DecisionAudit)\b/.test(text);

/** The Kotlin services, each with its main sources (path → comment-free text). */
export function kotlinServices(root = ROOT) {
  const dir = join(root, 'services');
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, 'src', 'main', 'kotlin')))
    .sort()
    .map((name) => {
      const files = filesUnder(join(dir, name, 'src', 'main', 'kotlin'), '.kt').map((f) => {
        const raw = readFileSync(f, 'utf8');
        return { path: relative(root, f).replace(/\\/g, '/'), raw, text: code(raw) };
      });
      return { name, files };
    });
}

/** The annotations just above line [line] (1-based) of [raw]: the lines up to the previous blank or `}` line. */
function annotationsAbove(raw, line) {
  const lines = raw.split('\n');
  const block = [];
  for (let i = line - 2; i >= 0 && lines[i].trim() !== '' && !/^\s*[})]\s*$/.test(lines[i]); i -= 1)
    block.unshift(lines[i]);
  return block.join('\n');
}

/**
 * The kind of one endpoint: the scanner's, except that a permission named by a constant (`unreadable`) is
 * `requires` or `decided` by its annotation, and a route with only `@ServiceCall` is `service`.
 */
function kindOf(e, raw) {
  const above = annotationsAbove(raw, e.line);
  if (e.access.kind === 'unreadable')
    return /@Requires\(/.test(above) ? 'requires' : 'decided-constant';
  if (e.access.kind === 'missing' && /@ServiceCall\(/.test(above)) return 'service';
  return e.access.kind;
}

/** Every endpoint of [service] as `{key, kind, permissions, where}`. */
export function endpointsOf(service) {
  return service.files.flatMap((file) =>
    kotlinEndpoints(file.raw, file.path).map((e) => ({
      key: `${service.name} ${e.method} ${e.path}`,
      kind: kindOf(e, file.raw),
      permissions: e.access.permissions ?? [],
      names: /\bresource\s*=/.test(annotationsAbove(file.raw, e.line)),
      // a route that also takes a service's own token (@ServiceCall, people = true) besides a person's decided one
      serviceCall: /@ServiceCall\(/.test(annotationsAbove(file.raw, e.line)),
      where: `${e.file}:${e.line}`,
    })),
  );
}

/**
 * The files of [service] that record what they decide: those naming `PermissionGuard` or `DecisionAudit`, and those
 * naming a class declared in such a file (a service's own access helper, such as identity's ManagedClientAccess).
 */
export function recordingFiles(service) {
  const recording = new Set(service.files.filter((f) => records(f.text)));
  for (let grown = true; grown;) {
    grown = false;
    const classes = [...recording].flatMap((f) =>
      [...f.text.matchAll(/\bclass\s+([A-Z]\w*)/g)].map((m) => m[1]),
    );
    for (const f of service.files) {
      if (recording.has(f) || !classes.some((c) => new RegExp(`\\b${c}\\b`).test(f.text))) continue;
      recording.add(f);
      grown = true;
    }
  }
  return [...recording];
}

/**
 * A staff permission on accounts (`admin.users.*`) on a route naming one record: decided on the platform record its
 * decision record would have no owner, so the person would not see the staff member under "who saw my data".
 */
const staffOnOnePerson = (e) =>
  e.permissions.some((p) => p.startsWith('admin.users.')) && e.key.includes('{}') && !e.names;

/** The permissions of a `@DecidedInService` route that no recording file of its service decides. */
const unrecordedPermissions = (e, recorders) =>
  e.permissions
    .filter((p) => !recorders.some((f) => f.text.includes(`Permission.${enumName(p)}`)))
    .map((p) => `${e.key} (${e.where}): ${p} is decided in no file that records it`);

/** Problems of one service: routes without a recorded decision and decisions nobody records. */
export function problemsOf(service, noPermission = NO_PERMISSION, inScope = true) {
  const problems = [];
  const recorders = recordingFiles(service);
  const endpoints = endpointsOf(service);
  for (const e of endpoints) {
    if (e.kind === 'missing' || e.kind === 'conflict') {
      problems.push(`${e.key} (${e.where}): access ${e.kind}`);
    } else if (e.kind === 'decided' && inScope) {
      problems.push(...unrecordedPermissions(e, recorders));
    } else if ((e.kind === 'none' || e.kind === 'service') && inScope && !(e.key in noPermission)) {
      problems.push(
        `${e.key} (${e.where}): @NoPermission route not reviewed (add it to NO_PERMISSION with why)`,
      );
    } else if (e.kind === 'requires' && staffOnOnePerson(e)) {
      problems.push(
        `${e.key} (${e.where}): a staff route on one account decides on the platform; name the account`,
      );
    }
  }
  for (const f of service.files) {
    if (/\bPolicyDecider\b/.test(f.text) && /\.decide\(/.test(f.text) && !records(f.text))
      problems.push(`${f.path}: decides with PolicyDecider but records nothing`);
  }
  const decides = endpoints.some((e) =>
    ['requires', 'decided', 'decided-constant'].includes(e.kind),
  );
  if (decides && !service.files.some((f) => /\bDecisionRecorder\b/.test(f.text)))
    problems.push(`${service.name}: decides but wires no DecisionRecorder (records would be lost)`);
  return problems;
}

/** Firm services (AF04's test lists them): their NoPermission routes are reviewed there, not here. */
function firmServiceNames(services) {
  return new Set(
    services
      .filter((s) => s.files.some((f) => f.text.includes('AccessProjection(')))
      .map((s) => s.name),
  );
}

test('every route of every Kotlin service leaves a decision record or is a reviewed exemption', () => {
  const services = kotlinServices();
  const firms = firmServiceNames(services);
  const problems = services.flatMap((s) => problemsOf(s, NO_PERMISSION, !firms.has(s.name)));
  assert.deepEqual(problems, []);
});

test('every exemption still names a @NoPermission route, and a recording one records', () => {
  const services = kotlinServices();
  const none = new Set(
    services
      .flatMap(endpointsOf)
      .filter((e) => e.kind === 'none' || e.kind === 'service' || e.serviceCall)
      .map((e) => e.key),
  );
  const stale = Object.keys(NO_PERMISSION).filter((key) => !none.has(key));
  assert.deepEqual(stale, [], 'these exemptions name no @NoPermission route any more');
  for (const [key, entry] of Object.entries(NO_PERMISSION)) {
    if (typeof entry === 'string') continue;
    const text = code(readFileSync(join(ROOT, entry.recordedIn), 'utf8'));
    assert.ok(
      records(text) && /\.audit\(|\.decide\(|\.require\(/.test(text),
      `${key}: ${entry.recordedIn} records nothing`,
    );
  }
});

/**
 * Service-token routes of Python services (the NO_PERMISSION list is for the Kotlin services' @NoPermission routes).
 * Each is guarded by `service_call(scope)` (docscan.api.principal) and its decision is recorded in the file's history.
 */
export const PYTHON_SERVICE_CALLS = {
  'document-service POST /v1/internal/firm-files': {
    reason:
      "conversation-service files an e-mail attachment: scope files:ingest, audience document-service; the file's history line 'created' names the service client as actor, no personal data",
    handler: 'services/document-service/src/docscan/firm/ingest_controller.py',
  },
  'document-service POST /v1/internal/firm-files/{}/file': {
    reason:
      "conversation-service moves the files it ingested to the client its thread was filed to: same scope; only the ingesting service's own file moves; the history line 'edited' names the service client",
    handler: 'services/document-service/src/docscan/firm/ingest_controller.py',
  },
};

/** The `auth: service` hops of contracts/service-calls.yaml as `target METHOD path` keys (path variables as `{}`). */
export function serviceCallTargets(yamlText) {
  const blocks = yamlText
    .replace(/\r\n/g, '\n')
    .split(/\n\s*- id: /)
    .slice(1);
  return blocks
    .filter((b) => /\n\s*auth: service\b/.test(b))
    .map((b) => {
      const to = /\n\s*to: (\S+)/.exec(b)[1];
      const route = /\n\s*route: (\S+) (\S+)/.exec(b);
      return `${to} ${route[1]} ${route[2].replace(/\{[^}]+\}/g, '{}')}`;
    });
}

test("every service's own-token call to another service is reviewed, and a read of a person's data records it", () => {
  const targets = serviceCallTargets(
    readFileSync(join(ROOT, 'contracts', 'service-calls.yaml'), 'utf8'),
  );
  assert.ok(targets.length >= 2, 'no service calls found in contracts/service-calls.yaml');
  const unreviewed = targets.filter((t) => !(t in NO_PERMISSION) && !(t in PYTHON_SERVICE_CALLS));
  for (const [key, entry] of Object.entries(PYTHON_SERVICE_CALLS)) {
    const text = readFileSync(join(ROOT, entry.handler), 'utf8');
    assert.match(
      text,
      /service_call\(/,
      `${key}: ${entry.handler} does not guard with service_call`,
    );
  }
  assert.deepEqual(
    unreviewed,
    [],
    'service calls whose target route is not reviewed in NO_PERMISSION',
  );
  const contact = NO_PERMISSION['identity-service GET /v1/internal/accounts/{}/contact-points'];
  assert.equal(
    typeof contact,
    'object',
    'the contact points read must name the file that records it',
  );
});

// ------------------------------------------------------------------------------------------ document-service

/** The body of each method `def name(` in a Python class source, up to the next `def` at the same indentation. */
export function pythonMethods(source) {
  const text = source.replace(/\r\n/g, '\n');
  const methods = {};
  const pattern = /^( +)(?:async )?def (\w+)\(/gm;
  const starts = [...text.matchAll(pattern)];
  starts.forEach((m, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : text.length;
    methods[m[2]] = text.slice(m.index, end);
  });
  return methods;
}

/** The taxpayer document routes (api/documents.py; before the split of app.py they were in app.py): `{route, method}` with the DocumentService method each one calls. */
export function documentRoutes(appText) {
  const text = appText.replace(/\r\n/g, '\n');
  const end = text.indexOf('app.include_router(api)');
  const chunks = text
    .slice(0, end < 0 ? text.length : end)
    .split(/\n\s*(?=@(?:api|router)\.)/)
    .slice(1);
  return chunks.map((chunk) => {
    const route = /^@api\.(get|post|put|delete|patch)\("([^"]+)"/.exec(chunk);
    const call = /\bservice\.(\w+)\(/.exec(chunk);
    return {
      route: route ? `${route[1].toUpperCase()} ${route[2]}` : chunk.slice(0, 40),
      method: call ? call[1] : null,
    };
  });
}

/** Routes whose service method decides without recording (`_load` and `_require_scope` record every decision). */
export function unrecordedDocumentRoutes(appText, serviceText) {
  const methods = pythonMethods(serviceText);
  return documentRoutes(appText)
    .filter(
      ({ method }) => !method || !/self\.(_load|_require_scope)\b/.test(methods[method] ?? ''),
    )
    .map(({ route, method }) => `${route} → ${method ?? 'no DocumentService call'}`);
}

test("document-service's taxpayer document routes and export record their decisions", () => {
  const docscan = join(ROOT, 'services', 'document-service', 'src', 'docscan');
  const app = readFileSync(join(docscan, 'api', 'documents.py'), 'utf8');
  const service = readFileSync(join(docscan, 'services', 'documents.py'), 'utf8');
  assert.ok(
    documentRoutes(app).length >= 6,
    'the document routes were not found in api/documents.py',
  );
  assert.deepEqual(unrecordedDocumentRoutes(app, service), []);
  const auditor = /def _record\([\s\S]*?self\.audit\.record\(/.test(service);
  assert.ok(auditor, 'DocumentService._record no longer hands decisions to the auditor');
  const exportText = readFileSync(join(docscan, 'services', 'export.py'), 'utf8');
  assert.match(exportText, /\.record\(/, 'the export no longer records its decision');
});

// ------------------------------------------------------------------------------------------ self-tests

const svc = (name, sources) => ({
  name,
  files: Object.entries(sources).map(([path, raw]) => ({ path, raw, text: code(raw) })),
});

const CONTROLLER = (body) => `@RestController\nclass C(private val s: S) {\n${body}\n}\n`;

test('a route decided in the service without a record is reported', () => {
  const service = svc('x-service', {
    'C.kt': CONTROLLER(
      '    @GetMapping("/things")\n    @DecidedInService("case.read", reason = "a list")\n    fun list() = s.list()',
    ),
    'S.kt':
      'class S(private val decider: PolicyDecider) { fun list() = decider.decide(a, Permission.CASE_READ, r, c) }',
    'R.kt': 'class R : DecisionRecorder',
  });
  const problems = problemsOf(service, {});
  assert.ok(
    problems.some((p) => p.includes('case.read is decided in no file that records it')),
    problems.join('\n'),
  );
  assert.ok(
    problems.some((p) => p.includes('decides with PolicyDecider but records nothing')),
    problems.join('\n'),
  );
});

test('a route decided through the guard passes; an unreviewed @NoPermission route and a missing recorder do not', () => {
  const recorded = svc('x-service', {
    'C.kt': CONTROLLER(
      '    @GetMapping("/things")\n    @DecidedInService("case.read", reason = "a list")\n    fun list() = s.list()',
    ),
    'S.kt':
      'class S(private val guard: PermissionGuard) { fun list() = guard.require(p, Permission.CASE_READ, r) }',
    'R.kt': 'class R : DecisionRecorder',
  });
  assert.deepEqual(problemsOf(recorded, {}), []);
  const open = svc('y-service', {
    'C.kt': CONTROLLER(
      '    @GetMapping("/mine")\n    @Requires("account.manage", resource = ResourceTypes.SELF)\n    fun mine() = 1\n' +
        '    @GetMapping("/peek/{id}")\n    @NoPermission("trust me")\n    fun peek() = 2',
    ),
  });
  const problems = problemsOf(open, {});
  assert.ok(
    problems.some((p) => p.includes('y-service GET /v1/peek/{} ') && p.includes('not reviewed')),
    problems.join('\n'),
  );
  assert.ok(
    problems.some((p) => p.includes('wires no DecisionRecorder')),
    problems.join('\n'),
  );
  assert.deepEqual(
    problemsOf(open, { 'y-service GET /v1/peek/{}': 'reviewed' }).filter((p) => p.includes('peek')),
    [],
  );
});

test('a staff route on one account that decides on the platform is reported', () => {
  const service = svc('z-service', {
    'C.kt': CONTROLLER(
      '    @PostMapping("/admin/users/{id}/lock")\n    @Requires("admin.users.read")\n    fun lock() = 1\n' +
        '    @PostMapping("/admin/users/{id}/unlock")\n    @Requires("admin.users.read", resource = ResourceTypes.ACCOUNT)\n    fun unlock() = 2',
    ),
    'R.kt': 'class R : DecisionRecorder',
  });
  assert.deepEqual(problemsOf(service, {}), [
    'z-service POST /v1/admin/users/{}/lock (C.kt:5): a staff route on one account decides on the platform; name the account',
  ]);
});

test('a document route that skips the recording load is reported', () => {
  const app =
    '    api = APIRouter(prefix=API_PREFIX)\n' +
    '    @api.get("/documents/{document_id}")\n    def get_document(document_id: str, p: Auth) -> dict:\n        return c.service.get(p, document_id)\n\n' +
    '    @api.get("/documents/{document_id}/raw")\n    def raw(document_id: str, p: Auth) -> dict:\n        return c.service.raw(p, document_id)\n\n' +
    '    app.include_router(api)\n';
  const service =
    'class DocumentService:\n    def get(self, p, i):\n        return self._load(p, i, "documents:read")\n\n' +
    '    def raw(self, p, i):\n        return self.db.get_document(i)\n';
  assert.deepEqual(unrecordedDocumentRoutes(app, service), [
    'GET /documents/{document_id}/raw → raw',
  ]);
});
