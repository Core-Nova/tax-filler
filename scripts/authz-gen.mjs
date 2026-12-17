// Generates the Kotlin, TypeScript and Python copies of contracts/permissions/catalogue.yaml.
//   node scripts/authz-gen.mjs           validates the catalogue and writes the files (pnpm authz:gen)
//   node scripts/authz-gen.mjs --check   generates in memory and fails when a committed file differs
//                                        or the catalogue is invalid (pnpm authz:check, part of pnpm lint)
// Rules for the catalogue: contracts/permissions/README.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { parseDocument } from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'contracts/permissions/catalogue.yaml';
const TARGETS = {
  kotlin: 'libs/security/src/main/kotlin/bg/taxfiller/security/authz/Catalogue.kt',
  typescript: 'packages/authz/src/catalogue.generated.ts',
  python: 'services/document-service/src/docscan/authz/catalogue.py',
};
const NOTICE = `GENERATED from ${SOURCE} by scripts/authz-gen.mjs. Do not edit:`;
const NOTICE_2 = 'change the catalogue and run `pnpm authz:gen`.';
const MAX_DESCRIPTION = 80;
const PERMISSION_KEY = /^[a-z]+(\.[a-z]+)+$/;

// ---------- loading and validation ----------

/** Parses the catalogue text; throws on YAML errors and duplicate keys. */
export function parseCatalogue(text) {
  const doc = parseDocument(text, { uniqueKeys: true });
  if (doc.errors.length > 0) throw new Error(`${SOURCE}: ${doc.errors[0].message}`);
  return doc.toJS();
}

/** Upper snake case constant name of a catalogue key: `case.personal.reveal` -> CASE_PERSONAL_REVEAL. */
export function constName(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toUpperCase();
}

/** Every role, firm role and relationship bundle as [name, bundle] pairs. */
export function bundles(cat) {
  return [
    ...Object.entries(cat.roles ?? {}),
    ...Object.entries(cat.firmRoles ?? {}),
    ...Object.entries(cat.relationships ?? {}),
  ];
}

/** Keys of the deny reasons a state machine guard returns (`workflow: true`), not the decision function. */
export function workflowReasons(cat) {
  return Object.entries(cat.denyReasons)
    .filter(([, v]) => v.workflow === true)
    .map(([k]) => k);
}

/** Problems in one bundle: unknown permissions or conditions, unknown scope targets. */
function bundleProblems(cat, name, bundle) {
  const known = new Set(Object.keys(cat.permissions));
  const problems = (bundle.permissions ?? [])
    .filter((p) => !known.has(p))
    .map((p) => `${name}: unknown permission ${p}`);
  for (const [perm, condition] of Object.entries(bundle.conditional ?? {})) {
    if (!known.has(perm)) problems.push(`${name}: unknown conditional permission ${perm}`);
    if (!Object.hasOwn(cat.conditions, condition)) {
      problems.push(`${name}: unknown condition ${condition}`);
    }
  }
  for (const [scope, perm] of Object.entries(bundle.scopes ?? {})) {
    if (!known.has(perm)) {
      problems.push(`${name}: scope ${scope} maps to unknown permission ${perm}`);
    }
  }
  return problems;
}

/** Problems with descriptions: every entry has one line of at most MAX_DESCRIPTION characters. */
function descriptionProblems(cat) {
  const sections = ['permissions', 'conditions', 'roles', 'firmRoles', 'denyReasons'];
  const entries = sections.flatMap((s) => Object.entries(cat[s] ?? {}).map(([k, v]) => [k, v]));
  entries.push(...Object.entries(cat.relationships ?? {}));
  return entries
    .filter(([, v]) => typeof v?.description !== 'string' || v.description.length === 0)
    .map(([k]) => `${k}: description missing`)
    .concat(
      entries
        .filter(([, v]) => (v?.description ?? '').length > MAX_DESCRIPTION)
        .map(([k]) => `${k}: description longer than ${MAX_DESCRIPTION} characters`),
    );
}

/** All problems of a parsed catalogue; empty when it can be generated. */
export function validateCatalogue(cat) {
  const required = [
    'permissions',
    'conditions',
    'roles',
    'firmRoles',
    'relationships',
    'serviceSets',
  ];
  const missing = [...required, 'denyReasons'].filter((s) => !cat?.[s]);
  if (missing.length > 0) return missing.map((s) => `section ${s} missing`);
  const problems = Object.keys(cat.permissions)
    .filter((k) => !PERMISSION_KEY.test(k))
    .map((k) => `permission ${k} is not <resource>.<action>`);
  for (const [name, bundle] of bundles(cat)) problems.push(...bundleProblems(cat, name, bundle));
  for (const [name, set] of Object.entries(cat.serviceSets)) {
    problems.push(...bundleProblems(cat, name, { permissions: set.permissions }));
  }
  const clients = cat.staffClients;
  if (
    !Array.isArray(clients) ||
    clients.length === 0 ||
    clients.some((c) => typeof c !== 'string')
  ) {
    problems.push('staffClients must be a non-empty list of client ids');
  }
  const rels = cat.relationships;
  const needed = ['owner', 'member', 'contact', 'custodian', 'workspace', 'everyone'];
  if (!rels.delegate?.scopes || needed.some((name) => !rels[name])) {
    problems.push(
      'relationships need owner, delegate (with scopes), member, contact, custodian, workspace and everyone',
    );
  }
  return problems.concat(descriptionProblems(cat));
}

// ---------- Kotlin ----------

/** A Kotlin string literal. */
function ktString(value) {
  return JSON.stringify(value).replaceAll('$', '\\$');
}

/** `setOf(...)` of permission constants, wrapped as ktlint wants it, at `indent`. */
function ktPermissionSet(perms, indent) {
  if (perms.length === 0) return 'emptySet()';
  const items = perms.map((p) => `${indent}    Permission.${constName(p)},\n`).join('');
  return `setOf(\n${items}${indent})`;
}

/** `mapOf(...)` of permission to condition, at `indent`. */
function ktConditionMap(conditional, indent) {
  const entries = Object.entries(conditional ?? {});
  if (entries.length === 0) return 'emptyMap()';
  const items = entries
    .map(([p, c]) => `${indent}    Permission.${constName(p)} to Condition.${constName(c)},\n`)
    .join('');
  return `mapOf(\n${items}${indent})`;
}

/** A named-argument value: on the same line when short, on the next line when it spans lines. */
function ktWrapped(value, indent) {
  return value.includes('\n') ? `\n${indent}${value}` : ` ${value}`;
}

/** One `val NAME: Bundle = Bundle(...)` inside an object. */
function ktBundleVal(name, bundle) {
  const i = '                ';
  return `    /** ${bundle.description} */
    val ${constName(name)}: Bundle =
        Bundle(
            name = ${ktString(name)},
            permissions =${ktWrapped(ktPermissionSet(bundle.permissions ?? [], i), i)},
            conditional =${ktWrapped(ktConditionMap(bundle.conditional, i), i)},
        )
`;
}

function ktPermissions(cat) {
  const entries = Object.entries(cat.permissions)
    .map(
      ([key, p]) =>
        `    /** ${p.description} */\n    ${constName(key)}(${ktString(key)}, Audience.${constName(p.audience)}, ${p.inPerson === true}),\n`,
    )
    .join('\n');
  return `/**
 * Who a permission is for: people acting on their own or a client's data, platform staff, members of a firm (on the
 * firm's records), a client's portal contacts or accountants in a workspace (AC04).
 */
enum class Audience {
    USER,
    STAFF,
    FIRM,
    PORTAL,
    WORKSPACE,
}

/** Every permission of the catalogue. [inPerson]: only the owner in person (services are exempt). */
enum class Permission(
    val key: String,
    val audience: Audience,
    val inPerson: Boolean,
) {
${entries}    ;

    companion object {
        private val byKey = entries.associateBy { it.key }

        /** The permission with this catalogue key, or null when the key is unknown. */
        fun fromKey(key: String): Permission? = byKey[key]
    }
}
`;
}

/** A keyed enum (`NAME("key")`) with one KDoc line per entry. */
function ktKeyedEnum(doc, name, field, map) {
  const entries = Object.entries(map)
    .map(([key, v]) => `    /** ${v.description} */\n    ${constName(key)}(${ktString(key)}),\n`)
    .join('\n');
  return `/** ${doc} */
enum class ${name}(
    val ${field}: String,
) {
${entries}}
`;
}

function ktRoles(cat) {
  const entries = Object.entries(cat.roles)
    .map(([key, r]) => `    /** ${r.description} */\n    ${key}(RoleKind.${constName(r.kind)}),\n`)
    .join('\n');
  const names = Object.keys(cat.roles);
  const sqlList = names.map((n) => `'${n}'`).join(', ');
  return `/** User roles are held by people filing; staff roles need a second factor. */
enum class RoleKind {
    USER,
    STAFF,
}

/** The role names of the catalogue; must equal [bg.taxfiller.security.Role]. */
enum class CatalogueRole(
    val kind: RoleKind,
) {
${entries}}

/** Allowed role names for database checks (identity-service role column). */
object AllowedRoles {
    val NAMES: Set<String> = setOf(${names.map(ktString).join(', ')})

    /** The check expression the role column uses in migrations. */
    const val SQL_CHECK = "role in (${sqlList})"
}
`;
}

function ktFirmRoles(cat) {
  const entries = Object.entries(cat.firmRoles)
    .map(([key, r]) => `    /** ${r.description} */\n    ${constName(key)}(${ktString(key)}),\n`)
    .join('\n');
  const vals = Object.entries(cat.firmRoles).map(([n, b]) => ktBundleVal(n, b));
  const byRole = Object.keys(cat.firmRoles)
    .map((n) => `            FirmRole.${constName(n)} to ${constName(n)},\n`)
    .join('');
  return `/** Roles a person holds in the active firm (token \`ws_roles\`); [key] is the claim value. */
enum class FirmRole(
    val key: String,
) {
${entries}    ;

    companion object {
        private val byKey = entries.associateBy { it.key }

        /** The firm role with this claim value, or null when it is unknown. */
        fun fromKey(key: String): FirmRole? = byKey[key]
    }
}

/** What each firm role grants on the firm's records; tried in catalogue order. */
object FirmRoleBundles {
${vals.join('\n')}
    val BY_ROLE: Map<FirmRole, Bundle> =
        mapOf(
${byRole}        )
}
`;
}

function ktDenyReasons(cat) {
  const entries = Object.entries(cat.denyReasons)
    .map(
      ([key, v]) =>
        `    /** ${v.description} */\n    ${constName(key)}(${ktString(key)}, ${v.workflow === true}),\n`,
    )
    .join('\n');
  return `/**
 * Why a request was refused: for audit and logs, never shown to the client. [workflow]: returned by a record's state
 * machine guard, never by the decision function.
 */
enum class DenyReason(
    val code: String,
    val workflow: Boolean,
) {
${entries}}
`;
}

function ktBundles(cat) {
  const roleVals = Object.entries(cat.roles).map(([n, b]) => ktBundleVal(n, b));
  const relVals = Object.entries(cat.relationships).map(([n, b]) => ktBundleVal(n, b));
  const byRole = Object.keys(cat.roles)
    .map((n) => `            CatalogueRole.${n} to ${constName(n)},\n`)
    .join('');
  const scopes = Object.entries(cat.relationships.delegate.scopes)
    .map(([s, p]) => `            ${ktString(s)} to Permission.${constName(p)},\n`)
    .join('');
  return `/** A named set of permissions; [conditional] ones are held only while their [Condition] holds. */
data class Bundle(
    val name: String,
    val permissions: Set<Permission>,
    val conditional: Map<Permission, Condition>,
)

/** What each role grants by itself. */
object RoleBundles {
${roleVals.join('\n')}
    val BY_ROLE: Map<CatalogueRole, Bundle> =
        mapOf(
${byRole}        )
}

/**
 * Bundles that follow from whose data it is (owner), a grant (delegate), firm membership, portal access, custody of a
 * managed taxpayer, one's own workspace or nothing at all (everyone, platform reference data).
 */
object Relationships {
${relVals.join('\n')}
    /** Grant scope to the permission a delegate gets from it. */
    val DELEGATE_SCOPES: Map<String, Permission> =
        mapOf(
${scopes}        )
}
`;
}

function ktServiceSets(cat) {
  const i = '                ';
  const vals = Object.entries(cat.serviceSets)
    .map(
      ([name, s]) => `    val ${constName(name)}: ServiceSet =
        ServiceSet(
            service = ${ktString(name)},
            clientId = ${ktString(s.clientId)},
            registered = ${s.registered === true},
            permissions =${ktWrapped(ktPermissionSet(s.permissions, i), i)},
        )
`,
    )
    .join('\n');
  const all = Object.keys(cat.serviceSets).map(constName).join(', ');
  return `/** What a service may do with its own client token. [registered]: identity-service issues it today. */
data class ServiceSet(
    val service: String,
    val clientId: String,
    val registered: Boolean,
    val permissions: Set<Permission>,
)

/** The service sets of the catalogue. */
object ServiceSets {
${vals}
    val ALL: List<ServiceSet> = listOf(${all})
}
`;
}

function ktStaffClients(cat) {
  return `/** OAuth clients (\`azp\`) through which staff permissions may be used. */
object StaffClients {
    val ALL: Set<String> = setOf(${cat.staffClients.map(ktString).join(', ')})
}
`;
}

/** The whole Catalogue.kt. */
export function renderKotlin(cat) {
  const parts = [
    ktPermissions(cat),
    ktKeyedEnum(
      'Extra checks a bundle may attach to a permission.',
      'Condition',
      'key',
      cat.conditions,
    ),
    ktRoles(cat),
    ktFirmRoles(cat),
    ktBundles(cat),
    ktServiceSets(cat),
    ktStaffClients(cat),
    ktDenyReasons(cat),
  ];
  return `// ${NOTICE}
// ${NOTICE_2}
package bg.taxfiller.security.authz

${parts.join('\n')}`;
}

// ---------- TypeScript ----------

function tsUnion(name, keys) {
  return `export type ${name} = ${keys.map((k) => `'${k}'`).join(' | ')};`;
}

function tsBundle(b) {
  return {
    description: b.description,
    permissions: b.permissions ?? [],
    conditional: b.conditional ?? {},
  };
}

function tsRecord(map, pick) {
  return JSON.stringify(Object.fromEntries(Object.entries(map).map(([k, v]) => [k, pick(v)])));
}

/** A record of key to description. */
function tsDescribed(map) {
  return tsRecord(map, (v) => v.description);
}

function tsTypes(cat) {
  return `${tsUnion('Permission', Object.keys(cat.permissions))}
${tsUnion('Condition', Object.keys(cat.conditions))}
${tsUnion('RoleName', Object.keys(cat.roles))}
${tsUnion('FirmRoleName', Object.keys(cat.firmRoles))}
${tsUnion('ServiceName', Object.keys(cat.serviceSets))}
${tsUnion('RelationshipName', Object.keys(cat.relationships))}
${tsUnion('DenyReason', Object.keys(cat.denyReasons))}

export interface PermissionInfo {
  readonly description: string;
  readonly audience: 'user' | 'staff' | 'firm' | 'portal' | 'workspace';
  /** Only the owner in person, never a delegate or staff (services are exempt). */
  readonly inPerson: boolean;
}

/** A named set of permissions; \`conditional\` ones are held only while their condition holds. */
export interface Bundle {
  readonly description: string;
  readonly permissions: readonly Permission[];
  readonly conditional: Readonly<Partial<Record<Permission, Condition>>>;
}

export interface RoleBundle extends Bundle {
  readonly kind: 'user' | 'staff';
}

export interface ServiceSet {
  readonly clientId: string;
  /** Whether identity-service issues this client today. */
  readonly registered: boolean;
  readonly permissions: readonly Permission[];
}
`;
}

/** The whole catalogue.generated.ts, before formatting. */
export function renderTypeScriptRaw(cat) {
  const permissions = tsRecord(cat.permissions, (p) => ({
    description: p.description,
    audience: p.audience,
    inPerson: p.inPerson === true,
  }));
  const roles = tsRecord(cat.roles, (r) => ({ kind: r.kind, ...tsBundle(r) }));
  const rels = tsRecord(cat.relationships, tsBundle);
  const firmRoles = tsRecord(cat.firmRoles, tsBundle);
  const services = tsRecord(cat.serviceSets, (s) => ({
    clientId: s.clientId,
    registered: s.registered === true,
    permissions: s.permissions,
  }));
  return `// ${NOTICE}
// ${NOTICE_2}

${tsTypes(cat)}
export const PERMISSIONS: Readonly<Record<Permission, PermissionInfo>> = ${permissions};

export const CONDITIONS: Readonly<Record<Condition, string>> = ${tsDescribed(cat.conditions)};

export const ROLES: Readonly<Record<RoleName, RoleBundle>> = ${roles};

/** Firm roles (token \`ws_roles\`) and their bundles, in the order a member's roles are tried. */
export const FIRM_ROLES: Readonly<Record<FirmRoleName, Bundle>> = ${firmRoles};

export const RELATIONSHIPS: Readonly<Record<RelationshipName, Bundle>> = ${rels};

/** Grant scope to the permission a delegate gets from it. */
export const DELEGATE_SCOPES: Readonly<Record<string, Permission>> = ${JSON.stringify(cat.relationships.delegate.scopes)};

export const SERVICE_SETS: Readonly<Record<ServiceName, ServiceSet>> = ${services};

/** OAuth clients (\`azp\`) through which staff permissions may be used. */
export const STAFF_CLIENTS: readonly string[] = ${JSON.stringify(cat.staffClients)};

/** Why a request was refused: for audit and logs, never shown to the client. */
export const DENY_REASONS: Readonly<Record<DenyReason, string>> = ${tsDescribed(cat.denyReasons)};

/** Deny reasons returned by a record's state machine guard, never by the decision function. */
export const WORKFLOW_DENY_REASONS: readonly DenyReason[] = ${JSON.stringify(workflowReasons(cat))};
`;
}

/** The formatted catalogue.generated.ts (prettier with the repository settings). */
export async function renderTypeScript(cat) {
  const file = join(ROOT, TARGETS.typescript);
  const options = (await prettier.resolveConfig(file)) ?? {};
  return prettier.format(renderTypeScriptRaw(cat), { ...options, filepath: file });
}

// ---------- Python ----------

function pyBundle(name, b, indent) {
  const perms = (b.permissions ?? []).map((p) => JSON.stringify(p)).join(', ');
  const cond = Object.entries(b.conditional ?? {})
    .map(([p, c]) => `${JSON.stringify(p)}: ${JSON.stringify(c)}`)
    .join(', ');
  return `${indent}${JSON.stringify(name)}: Bundle(
${indent}    description=${JSON.stringify(b.description)},
${indent}    permissions=frozenset({${perms}}),
${indent}    conditional={${cond}},
${indent}),
`;
}

function pyPermissions(cat) {
  return Object.entries(cat.permissions)
    .map(
      ([key, p]) => `    ${JSON.stringify(key)}: Permission(
        key=${JSON.stringify(key)},
        description=${JSON.stringify(p.description)},
        audience=${JSON.stringify(p.audience)},
        in_person=${p.inPerson === true ? 'True' : 'False'},
    ),
`,
    )
    .join('');
}

function pyServiceSets(cat) {
  return Object.entries(cat.serviceSets)
    .map(
      ([name, s]) => `    ${JSON.stringify(name)}: ServiceSet(
        client_id=${JSON.stringify(s.clientId)},
        registered=${s.registered === true ? 'True' : 'False'},
        permissions=frozenset({${s.permissions.map((p) => JSON.stringify(p)).join(', ')}}),
    ),
`,
    )
    .join('');
}

function pyDescribed(map) {
  return Object.entries(map)
    .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v.description)},\n`)
    .join('');
}

const PY_TYPES = `@dataclass(frozen=True)
class Permission:
    """One permission; in_person: only the owner in person (services are exempt)."""

    key: str
    description: str
    audience: str
    in_person: bool


@dataclass(frozen=True)
class Bundle:
    """A named set of permissions; conditional ones hold only while their condition holds."""

    description: str
    permissions: frozenset[str]
    conditional: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class ServiceSet:
    """What a service may do with its own client token; registered: identity-service issues it."""

    client_id: str
    registered: bool
    permissions: frozenset[str]
`;

/** The whole catalogue.py. */
export function renderPython(cat) {
  const roles = Object.entries(cat.roles)
    .map(([n, b]) => pyBundle(n, b, '    '))
    .join('');
  const rels = Object.entries(cat.relationships)
    .map(([n, b]) => pyBundle(n, b, '    '))
    .join('');
  const firmRoles = Object.entries(cat.firmRoles)
    .map(([n, b]) => pyBundle(n, b, '    '))
    .join('');
  const workflow = workflowReasons(cat)
    .map((k) => JSON.stringify(k))
    .join(', ');
  const scopes = Object.entries(cat.relationships.delegate.scopes)
    .map(([s, p]) => `    ${JSON.stringify(s)}: ${JSON.stringify(p)},\n`)
    .join('');
  return `"""${NOTICE}
${NOTICE_2}
"""

# ruff: noqa: E501

from dataclasses import dataclass, field
from typing import Final


${PY_TYPES}

PERMISSIONS: Final[dict[str, Permission]] = {
${pyPermissions(cat)}}

CONDITIONS: Final[dict[str, str]] = {
${pyDescribed(cat.conditions)}}

ROLES: Final[dict[str, Bundle]] = {
${roles}}

ROLE_NAMES: Final[frozenset[str]] = frozenset(ROLES)

# Firm roles (token ws_roles) and their bundles, in the order a member's roles are tried.
FIRM_ROLES: Final[dict[str, Bundle]] = {
${firmRoles}}

RELATIONSHIPS: Final[dict[str, Bundle]] = {
${rels}}

DELEGATE_SCOPES: Final[dict[str, str]] = {
${scopes}}

SERVICE_SETS: Final[dict[str, ServiceSet]] = {
${pyServiceSets(cat)}}

# OAuth clients (azp) through which staff permissions may be used.
STAFF_CLIENTS: Final[frozenset[str]] = frozenset({${cat.staffClients.map((c) => JSON.stringify(c)).join(', ')}})

DENY_REASONS: Final[dict[str, str]] = {
${pyDescribed(cat.denyReasons)}}

# Deny reasons returned by a record's state machine guard, never by the decision function.
WORKFLOW_DENY_REASONS: Final[frozenset[str]] = frozenset({${workflow}})
`;
}

// ---------- main ----------

/** Every generated file: relative path to fresh content. */
export async function renderAll(cat) {
  return {
    [TARGETS.kotlin]: renderKotlin(cat),
    [TARGETS.typescript]: await renderTypeScript(cat),
    [TARGETS.python]: renderPython(cat),
  };
}

function committed(path) {
  try {
    return readFileSync(join(ROOT, path), 'utf8').replaceAll('\r\n', '\n');
  } catch {
    return null;
  }
}

function writeAll(files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(ROOT, path)), { recursive: true });
    writeFileSync(join(ROOT, path), content);
    console.log(`wrote ${path}`);
  }
}

async function main() {
  const cat = parseCatalogue(readFileSync(join(ROOT, SOURCE), 'utf8'));
  const problems = validateCatalogue(cat);
  if (problems.length > 0) {
    console.error(`${SOURCE} is invalid:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    process.exit(1);
  }
  const files = await renderAll(cat);
  if (!process.argv.includes('--check')) {
    writeAll(files);
    return;
  }
  const stale = Object.keys(files).filter((path) => committed(path) !== files[path]);
  if (stale.length > 0) {
    console.error(`out of date with ${SOURCE}: ${stale.join(', ')}. Run \`pnpm authz:gen\`.`);
    process.exit(1);
  }
  console.log('authz catalogue ok');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
