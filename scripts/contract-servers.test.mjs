// C17: the server stubs generator (scripts/contract-servers.mjs, scripts/lib/kotlin-server.mjs). Run by
// `pnpm contracts:check`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { collect as collectClients, differences } from './contract-clients.mjs';
import {
  clientShapes,
  collect,
  OUT_DIR,
  packageDir,
  render,
  routeProblems,
} from './contract-servers.mjs';
import { KotlinModel } from './lib/kotlin-model.mjs';
import { describeEndpoint, endpointText, returnType, unsupported } from './lib/kotlin-server.mjs';
import { loadCallMap } from './lib/service-calls.mjs';

const DOC = {
  paths: {
    '/v1/things/{id}': {
      parameters: [{ $ref: '#/components/parameters/Id' }],
      get: {
        operationId: 'getThing',
        parameters: [
          { name: 'day', in: 'query', schema: { type: 'string', format: 'date' } },
          {
            name: 'tags',
            in: 'query',
            required: true,
            schema: { type: 'array', items: { type: 'string' } },
          },
          { name: 'If-None-Match', in: 'header', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            headers: { ETag: { schema: { type: 'string' } } },
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Thing' } } },
          },
        },
      },
      patch: {
        operationId: 'editThing',
        requestBody: {
          required: true,
          content: {
            'application/merge-patch+json': { schema: { $ref: '#/components/schemas/Thing' } },
          },
        },
        responses: { 204: { description: 'done' } },
      },
    },
    '/v1/things': {
      post: {
        operationId: 'createThing',
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Thing' } } },
        },
        responses: {
          201: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Thing' } } },
          },
        },
      },
    },
    '/v1/things/{id}/pdf': {
      get: {
        operationId: 'thingPdf',
        responses: { 200: { content: { 'application/pdf': { schema: { type: 'string' } } } } },
      },
    },
  },
  components: {
    parameters: {
      Id: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
    },
    schemas: {
      Thing: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
    },
  },
};

function describeDemo(verb, path) {
  const model = new KotlinModel(DOC, 'demo.yaml');
  return describeEndpoint(model, DOC, { verb, path, item: DOC.paths[path], prefix: '/v1' });
}

test('an operation becomes an interface with the mapping, the bindings and the contract types', () => {
  const text = endpointText(describeDemo('GET', '/v1/things/{id}'), 'demo-service').join('\n');
  for (const line of [
    'interface GetThingEndpoint {',
    '    @GetMapping("/things/{id}")',
    '        @PathVariable("id") id: UUID,',
    '        @RequestParam("day", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) day: LocalDate?,',
    '        @RequestParam("tags") tags: List<String>,',
    '        @RequestHeader("If-None-Match", required = false) ifNoneMatch: String?,',
    '    ): ResponseEntity<Thing>',
  ])
    assert.ok(text.includes(line), `${line}\n${text}`);
});

test('the status of a single success answer is declared; a 204 answers nothing', () => {
  const create = describeDemo('POST', '/v1/things');
  assert.equal(create.body.required, false);
  const text = endpointText(create, 'demo-service').join('\n');
  assert.ok(text.includes('@ResponseStatus(HttpStatus.CREATED)'), text);
  assert.ok(text.includes('@RequestBody(required = false) request: Thing?,'), text);
  const edit = describeDemo('PATCH', '/v1/things/{id}');
  assert.equal(returnType(edit.answer), null);
  const editText = endpointText(edit, 'demo-service').join('\n');
  assert.ok(editText.includes('@ResponseStatus(HttpStatus.NO_CONTENT)'), editText);
  assert.ok(editText.includes('@RequestBody request: Thing,'), editText);
  assert.ok(editText.endsWith('    )\n}'), editText);
});

test('bodies that are not JSON are left to hand-written code', () => {
  const pdf = DOC.paths['/v1/things/{id}/pdf'];
  assert.equal(unsupported(DOC, pdf, pdf.get), 'answer application/pdf');
  const item = DOC.paths['/v1/things/{id}'];
  assert.equal(unsupported(DOC, item, item.get), null);
});

test('every Kotlin-served contract generates, sharing the classes of the typed clients', () => {
  const { targets } = collectClients(loadCallMap());
  const servers = collect();
  const { files, problems } = render(servers, targets);
  assert.deepEqual(problems, []);
  assert.ok(files.has('taxengine/TaxEngineServer.kt'));
  // Deadlines is a client class (filing-service calls getDeadlines): reused, never generated twice
  assert.ok(clientShapes(targets, 'tax-engine.yaml').classes.has('Deadlines'));
  assert.ok(!files.has('taxengine/Deadlines.kt'));
  assert.ok(files.has('taxengine/PackHeader.kt'));
  const engine = servers.find((s) => s.file === 'tax-engine.yaml');
  assert.ok(engine.operations.some((o) => o.interfaceName === 'GetPackHeaderEndpoint'));
  assert.ok(engine.skipped.every((s) => !s.path.startsWith('/v1/')));
});

/** Reads a contract; tax-engine's `PackUi` gets one more required field. */
function withExtraField(full) {
  const doc = parse(readFileSync(full, 'utf8'));
  if (full.endsWith('tax-engine.yaml')) {
    doc.components.schemas.PackUi.required.push('extra');
    doc.components.schemas.PackUi.properties.extra = { type: 'string' };
  }
  return doc;
}

test('a changed contract changes the generated stubs, and the check names the file', () => {
  const { targets } = collectClients(loadCallMap());
  const before = render(collect(), targets).files;
  const after = render(collect(undefined, withExtraField), targets).files;
  assert.deepEqual(differences(after, before, OUT_DIR), [
    `${OUT_DIR}/taxengine/PackUi.kt is out of date`,
  ]);
});

test('a controller that implements an endpoint must declare the same route', () => {
  const servers = [
    {
      file: 'demo.yaml',
      operations: [{ ...describeDemo('GET', '/v1/things/{id}') }],
    },
  ];
  const head =
    'import bg.taxfiller.contracts.demo.GetThingEndpoint\n@RestController\nclass C : GetThingEndpoint {\n';
  const good = `${head}    @GetMapping("/things/{thingId}")\n    @NoPermission("x")\n    override fun getThing() = 1\n}\n`;
  const bad = `${head}    @GetMapping("/thing/{id}")\n    @NoPermission("x")\n    override fun getThing() = 1\n}\n`;
  assert.equal(packageDir('tax-engine.yaml'), 'taxengine');
  assert.deepEqual(routeProblems(servers, [{ file: 'C.kt', text: good }]), []);
  assert.deepEqual(routeProblems(servers, [{ file: 'C.kt', text: bad }]), [
    'C.kt: implements GetThingEndpoint but does not declare GET /v1/things/{id}',
  ]);
});
