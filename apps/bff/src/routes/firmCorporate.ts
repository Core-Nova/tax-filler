import type { FastifyInstance } from 'fastify';
import {
  CorporateSnapshotParams,
  TaxYearQuery,
  VatPeriodListQuery,
} from '../schemas/firmAccounting.js';
import { RecordBody, RecordIdParams } from '../schemas/firm.js';
import { passCall, withLabels, type RecordCall, type RecordProxy } from '../services/records.js';
import {
  corporateCheckCall,
  corporateLayoutCall,
  getCall,
  slowCall,
} from '../services/vatCalls.js';
import {
  notFound,
  registerAccountingRecords,
  sendAccounting,
  versionOf,
} from './firmAccounting.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid } from './problem.js';

const YEARS = '/v1/corporate/years';
const yearPath = (id: string) => `${YEARS}/${id}`;

function registerYearReads(app: FastifyInstance, records: RecordProxy) {
  app.get(`/api/firm${YEARS}/:id/view`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, async () => {
      const caller = callerOf(req);
      const call = getCall(`${yearPath(params.data.id)}/view`);
      const res = await passCall(records, 'accounting', caller.token, call);
      if (res.status !== 200) return res;
      const view = res.body as { year: unknown };
      const year = withLabels(view.year, 'corporate-years', caller.language);
      return { ...res, body: { ...view, year } };
    });
  });

  app.get(`/api/firm${YEARS}/:id/snapshots`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendAccounting(req, reply, records, getCall(`${yearPath(params.data.id)}/snapshots`));
  });

  app.get(`/api/firm${YEARS}/:id/snapshots/:revision`, async (req, reply) => {
    const params = CorporateSnapshotParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { id, revision } = params.data;
    const call = getCall(`${yearPath(id)}/snapshots/${String(revision)}`);
    return sendAccounting(req, reply, records, call);
  });
}

/** Commands without a body on the version that was read: compute the year, take the registers of the year before. */
function registerYearCommands(app: FastifyInstance, records: RecordProxy) {
  for (const command of ['compute', 'carry']) {
    app.post(`/api/firm${YEARS}/:id/${command}`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const headers = versionOf(req);
      if (!headers) return invalid(req, reply);
      const path = `${yearPath(params.data.id)}/${command}`;
      const call: RecordCall = { method: 'POST', path, headers };
      return sendAccounting(req, reply, records, slowCall(call), 'corporate-years');
    });
  }
}

/** tax-engine's lists and stateless checks, with the member's token; nothing of the figures is stored or logged. */
function registerRuleRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/corporate/layout', async (req, reply) => {
    const query = TaxYearQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const call = corporateLayoutCall(query.data.year);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'taxengine', callerOf(req).token, call),
    );
  });

  for (const check of ['advances', 'withholding', 'size'] as const) {
    app.post(`/api/firm/v1/corporate/${check}`, async (req, reply) => {
      const query = TaxYearQuery.safeParse(req.query);
      const body = RecordBody.safeParse(req.body);
      if (!query.success || !body.success) return invalid(req, reply);
      const call = corporateCheckCall(check, query.data.year, body.data);
      return upstreamOr502(req, reply, () =>
        passCall(records, 'taxengine', callerOf(req).token, call),
      );
    });
  }
}

/**
 * The yearly company tax of client companies (TX13, TX19, flag `firm.corporate_tax`, decided by accounting-service: 404
 * while off): tax years with their figures, computation, moves and closes, passed on with the member's token, and three
 * checks of tax-engine that nobody stores. No file for the tax authority is made and nothing is sent to it.
 */
export function registerFirmCorporateRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerAccountingRecords(app, records, {
    path: YEARS,
    copy: 'corporate-years',
    listQuery: VatPeriodListQuery,
    slowMoves: true,
    deletable: true,
  });
  registerYearReads(app, records);
  registerYearCommands(app, records);
  registerRuleRoutes(app, records);
}
