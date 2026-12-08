import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { checkPermissions } from './check-contracts.mjs';
import {
  compareWithCode,
  contractPermissionProblems,
  renderMatrix,
} from './contract-permissions.mjs';
import { kotlinEndpoints, literals, maskKotlin, normalizePath } from './kotlin-endpoints.mjs';

const CATALOGUE = {
  permissions: {
    'case.read': { audience: 'user' },
    'case.write': { audience: 'user' },
    'account.delete': { audience: 'user', inPerson: true },
  },
  denyReasons: { not_found: {}, permission_missing: {} },
};
const COMPONENTS = `
components:
  responses:
    Problem: { description: error }
    Forbidden: { description: refused }
  schemas:
    DenyReason: { type: string, enum: [not_found, permission_missing] }
`;

function contract(operation) {
  return `openapi: 3.1.0\ninfo: { title: t, version: '1' }\npaths:\n  /cases/{caseId}:\n    get:\n${operation}${COMPONENTS}`;
}

const CONTROLLER = `
package x

/** A KDoc that names @Requires("case.write") must not count. */
@RestController
@RequestMapping("/cases")
class CaseController(private val s: S) {
    @GetMapping("/{id}")
    @Requires("case.read", resource = CaseResources.CASE)
    fun get(@PathVariable id: String): String = "/{x}" // @DeleteMapping("/no")

    @PostMapping(
        value = ["/{id}/notes"],
        produces = ["application/json"],
    )
    @org.example.DecidedInService("case.write", "case.read", reason = "a \\"quoted\\" reason, \${'$'}x")
    fun note(): String = """raw @GetMapping("/not") \${s.call("a")} text"""

    @RequestMapping(path = ["/{id}/old"], method = [RequestMethod.DELETE])
    @NoPermission(Reasons.NONE)
    fun old() {}

    @GetMapping
    fun list() = LoggerFactory.getLogger(CaseController::class.java)

    private fun helper() {}
}

data class Dto(@JsonProperty("a") val a: String)

@RestController
class Other {
    @PutMapping(Paths.CONSTANT)
    @Requires(Perms.READ)
    fun constant() {}
}

@Unversioned
@RestController
class Pages {
    @GetMapping("/login")
    @NoPermission(Reasons.PAGE)
    fun login() {}
}
`;

test('the real contracts and controllers agree and endpoints.md is current', () => {
  assert.deepEqual(checkPermissions(), []);
});

test('the Kotlin scanner reads mappings, prefixes and access annotations', () => {
  const found = kotlinEndpoints(CONTROLLER, 'C.kt').map((e) => ({
    key: `${e.method} ${e.path}`,
    kind: e.access.kind,
    permissions: e.access.permissions,
    problem: e.problem,
  }));
  assert.deepEqual(found, [
    { key: 'GET /v1/cases/{}', kind: 'requires', permissions: ['case.read'], problem: undefined },
    {
      key: 'POST /v1/cases/{}/notes',
      kind: 'decided',
      permissions: ['case.write', 'case.read'],
      problem: undefined,
    },
    { key: 'DELETE /v1/cases/{}/old', kind: 'none', permissions: [], problem: undefined },
    { key: 'GET /v1/cases', kind: 'missing', permissions: [], problem: undefined },
    {
      key: 'PUT null',
      kind: 'unreadable',
      permissions: [],
      problem: 'path is not a string literal',
    },
    { key: 'GET /login', kind: 'none', permissions: [], problem: undefined },
  ]);
});

test('comments and strings are masked, offsets kept', () => {
  const src = 'val a = "x @Get" // @Requires\n/* @A /* nested */ @B */ fun f()';
  const { code, skel } = maskKotlin(src);
  assert.equal(code.length, src.length);
  assert.ok(!skel.includes('@'));
  assert.ok(code.includes('"x @Get"'));
  assert.equal(code.split('\n').length, 2);
});

test('literal lists and paths', () => {
  assert.deepEqual(literals('["/a", "/b"]'), ['/a', '/b']);
  assert.deepEqual(literals('arrayOf("x")'), ['x']);
  assert.equal(literals('Paths.X'), null);
  assert.equal(normalizePath('/cases//{caseId}/'), '/cases/{}');
  assert.equal(normalizePath(''), '/');
});

/** Problems of a one-operation contract around the given operation text. */
function problems(op) {
  return contractPermissionProblems(contract(op), CATALOGUE);
}

test('an operation needs x-permission with known keys, and none needs a reason', () => {
  assert.deepEqual(
    problems("      x-permission: case.read\n      responses: { '200': { description: ok } }\n"),
    [],
  );
  assert.match(
    problems("      responses: { '200': { description: ok } }\n")[0],
    /needs `x-permission`/,
  );
  assert.match(
    problems('      x-permission: case.nope\n      responses: {}\n')[0],
    /not a permission/,
  );
  assert.match(
    problems('      x-permission: none\n      responses: {}\n')[0],
    /x-permission-reason/,
  );
  assert.deepEqual(
    problems(
      "      x-permission: none\n      x-permission-reason: 'public'\n      responses: {}\n",
    ),
    [],
  );
  assert.match(
    problems('      x-permission: [none, case.read]\n      responses: {}\n').join(),
    /cannot be combined/,
  );
});

test('retired annotations, retired codes, a generic 403 and a stale DenyReason are reported', () => {
  const op =
    "      x-permission: case.read\n      x-scopes: [case:read]\n      description: gets 403 `reveal_owner_only`\n      responses:\n        '403': { $ref: '#/components/responses/Problem' }\n";
  const problems = contractPermissionProblems(contract(op), CATALOGUE).join('\n');
  assert.match(problems, /`x-scopes` is retired/);
  assert.match(problems, /retired error code `reveal_owner_only`/);
  assert.match(problems, /Forbidden/);
  const stale = contract('      x-permission: case.read\n      responses: {}\n').replace(
    'enum: [not_found, permission_missing]',
    'enum: [not_found]',
  );
  assert.match(contractPermissionProblems(stale, CATALOGUE).join(), /DenyReason.enum/);
});

test('contract and controllers are compared both ways', () => {
  const doc = parse(contract('      x-permission: case.write\n      responses: {}\n'));
  doc.paths['/cases/{caseId}'].delete = { 'x-permission': 'case.read', responses: {} };
  doc.paths['/actuator/health'] = {
    get: { 'x-permission': 'none', 'x-permission-reason': 'probe' },
  };
  const endpoints = [
    {
      file: 'A.kt',
      line: 3,
      method: 'GET',
      path: '/cases/{}',
      access: { kind: 'requires', permissions: ['case.read'] },
    },
    {
      file: 'A.kt',
      line: 9,
      method: 'POST',
      path: '/other',
      access: { kind: 'none', permissions: [] },
    },
  ];
  const { problems } = compareWithCode(doc, endpoints);
  assert.equal(problems.length, 3);
  assert.match(
    problems[0],
    /GET \/cases\/\{\} \(A\.kt:3\): contract says `case.write`, controller declares @Requires\(case.read\)/,
  );
  assert.match(problems[1], /POST \/other .*missing from the contract/);
  assert.match(problems[2], /DELETE \/cases\/\{caseId\}: no controller endpoint/);
});

test('an operation under a pending prefix needs no controller yet and shows as pending', () => {
  const doc = parse(contract('      x-permission: case.read\n      responses: {}\n'));
  assert.equal(compareWithCode(doc, [], ['/cases']).problems.length, 0);
  assert.equal(compareWithCode(doc, [], ['/case']).problems.length, 1);
  const pendingKeys = new Set(['GET /cases/{}']);
  const text = renderMatrix([{ name: 'x.yaml', doc, seen: new Map(), pendingKeys }], CATALOGUE);
  assert.match(text, /\| pending \(not built yet\) \|/);
});

test('the matrix lists every operation with its permission and declaration', () => {
  const doc = parse(contract('      x-permission: account.delete\n      responses: {}\n'));
  const text = renderMatrix([{ name: 'x.yaml', doc, seen: new Map() }], CATALOGUE);
  assert.match(
    text,
    /\| GET \| `\/cases\/\{caseId\}` \| `account.delete` \(in person\) \| framework \(no controller\) \|/,
  );
  assert.match(text, /GENERATED/);
});
