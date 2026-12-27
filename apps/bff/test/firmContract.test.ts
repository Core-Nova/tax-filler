// The firm and portal routes the BFF serves match contracts/openapi/bff-firm.yaml (AX13): every operation of the
// contract is served, and the BFF serves no firm or portal route the contract does not describe.
import { readFileSync } from 'node:fs';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { RecordUpstream } from '../src/clients/records.js';
import { registerFirmDocumentTypeRoute } from '../src/routes/documentTypes.js';
import { DocumentTypesService } from '../src/services/documentTypes.js';
import { registerFirmRoutes } from '../src/routes/firm.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { RecordProxy } from '../src/services/records.js';
import { MemoryPortalAccessStore } from '../src/clients/portalAccessStore.js';
import { registerPortalRoutes } from '../src/routes/portal.js';
import { ChatStateService } from '../src/services/chatState.js';
import { ClientAccessCheck, PortalChatAccess } from '../src/services/eventAccess.js';
import { FirmEventHub } from '../src/services/firmEvents.js';
import { PortalService } from '../src/services/portal.js';
import { registerQuestionnaireRoutes } from '../src/routes/questionnaire.js';
import { QuestionnaireService } from '../src/services/questionnaire.js';
import { registerJourneyRoutes } from '../src/routes/journey.js';
import { JourneyService } from '../src/services/journey.js';
import { PortalNoticeService } from '../src/services/portalNotices.js';
import { registerReturnPortalRoutes } from '../src/routes/returnPortal.js';
import { ReturnPortalService } from '../src/services/returnPortal.js';

const CONTRACT = new URL('../../../contracts/openapi/bff-firm.yaml', import.meta.url);

/** Operations of the contract not built yet (none since AX13 slice B). */
const PENDING = new Set<string>();

/** `METHOD /path` of every operation under `paths:`, read line by line (paths at 2 spaces, methods at 4). */
function contractOperations(yaml: string): string[] {
  const ops: string[] = [];
  let path: string | undefined;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^\S/.test(line) && !line.startsWith('paths:')) path = undefined;
    const pathMatch = /^ {2}(\/\S*):\s*$/.exec(line);
    if (pathMatch) path = pathMatch[1];
    const method = /^ {4}(get|put|post|patch|delete):\s*$/.exec(line)?.[1];
    if (path && method) ops.push(`${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`);
  }
  return ops;
}

const unused = {} as RecordUpstream;

async function servedFirmRoutes(): Promise<string[]> {
  const app = Fastify();
  const routes: string[] = [];
  app.addHook('onRoute', (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const m of methods) if (m !== 'HEAD') routes.push(`${m} ${route.url}`);
  });
  registerFirmRoutes(app, {
    records: new RecordProxy(unused),
    screens: new FirmScreenService(unused, { timeoutMs: 1 }),
    account: new FirmAccountService(unused, 1),
    events: {
      hub: new FirmEventHub(new ClientAccessCheck(unused, { timeoutMs: 1, ttlMs: 1 }), {
        bufferSize: 1,
        bufferMs: 1,
      }),
    },
  });
  registerPortalRoutes(
    app,
    new PortalService(unused, new MemoryPortalAccessStore(), { timeoutMs: 1 }),
    {
      chat: new ChatStateService(unused, 1),
      events: {
        hub: new FirmEventHub(new PortalChatAccess(), { bufferSize: 1, bufferMs: 1 }),
      },
    },
  );
  registerQuestionnaireRoutes(
    app,
    new QuestionnaireService(
      unused,
      { exchange: () => Promise.resolve({ status: 400, body: {} }) },
      { enabled: () => Promise.resolve(false) },
    ),
  );
  registerJourneyRoutes(app, {
    journey: new JourneyService(
      unused,
      { progress: () => Promise.reject(new Error('unused')) },
      {
        timeoutMs: 1,
        enabled: () => Promise.resolve(false),
      },
    ),
    notices: new PortalNoticeService(unused, { timeoutMs: 1 }),
  });
  registerReturnPortalRoutes(app, {
    returns: new ReturnPortalService(unused, { timeoutMs: 1 }),
    enabled: () => Promise.resolve(false),
  });
  registerFirmDocumentTypeRoute(
    app,
    new DocumentTypesService(
      { registry: () => Promise.resolve({ status: 404, body: undefined }) },
      0,
    ),
  );
  await app.ready();
  await app.close();
  return routes;
}

describe('firm and portal routes match bff-firm.yaml', () => {
  const contract = contractOperations(readFileSync(CONTRACT, 'utf8')).filter(
    (op) => op.includes(' /api/firm/') || op.includes(' /api/portal/'),
  );

  it('reads the contract', () => {
    expect(contract).toContain('GET /api/firm/v1/:records');
    expect(contract).toContain('PATCH /api/firm/v1/firm');
    expect(contract).toContain('GET /api/firm/v1/events');
    expect(contract).toContain('POST /api/portal/v1/invoices/:id/pay');
    expect(contract.length).toBeGreaterThan(15);
  });

  it('serves every firm and portal operation of the contract and nothing else', async () => {
    const served = await servedFirmRoutes();
    const expected = contract.filter((op) => !PENDING.has(op)).sort();
    expect([...served].sort()).toEqual(expected);
  });

  it('pending operations are still in the contract (drop them here once built)', () => {
    for (const op of PENDING) expect(contract).toContain(op);
  });
});
