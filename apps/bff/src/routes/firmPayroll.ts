import type { FastifyInstance } from 'fastify';
import { RecordBody, RecordIdParams } from '../schemas/firm.js';
import {
  AbsenceListQuery,
  ContractListQuery,
  PayrollInputParams,
  PayrollLayoutQuery,
  PayrollMonthsQuery,
  PayrollPeriodParams,
  PayslipParams,
  PersonListQuery,
  RevisionQuery,
  RunListQuery,
} from '../schemas/firmPayroll.js';
import { PayrollMonthService } from '../services/payrollMonths.js';
import { passCall, withLabels, type RecordCall, type RecordProxy } from '../services/records.js';
import { getCall, payrollLayoutCall, slowCall } from '../services/vatCalls.js';
import {
  notFound,
  registerAccountingRecords,
  sendAccounting,
  sendComposed,
  versionOf,
} from './firmAccounting.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid } from './problem.js';

const BASE = '/api/firm/v1/payroll';
const runPath = (id: string) => `/v1/payroll/runs/${id}`;

function registerRecordLists(app: FastifyInstance, records: RecordProxy) {
  registerAccountingRecords(app, records, {
    path: '/v1/payroll/people',
    copy: 'payroll-people',
    listQuery: PersonListQuery,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/payroll/contracts',
    copy: 'payroll-contracts',
    listQuery: ContractListQuery,
    moves: false,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/payroll/absences',
    copy: 'payroll-absences',
    listQuery: AbsenceListQuery,
    moves: false,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/payroll/civil-payments',
    copy: 'payroll-civil-payments',
    listQuery: ContractListQuery,
    moves: false,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/payroll/runs',
    copy: 'payroll-runs',
    listQuery: RunListQuery,
    slowMoves: true,
    deletable: true,
  });
}

/** The agreement that changes a contract from a day on, the computation of a month and the numbers of one contract in it. */
function registerCommands(app: FastifyInstance, records: RecordProxy) {
  app.post(`${BASE}/contracts/:id/amendments`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    const headers = versionOf(req);
    if (!body.success || !headers) return invalid(req, reply);
    const path = `/v1/payroll/contracts/${params.data.id}/amendments`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers };
    return sendAccounting(req, reply, records, call, 'payroll-contracts');
  });

  app.post(`${BASE}/runs/:id/compute`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const headers = versionOf(req);
    if (!headers) return invalid(req, reply);
    const path = `${runPath(params.data.id)}/compute`;
    return sendAccounting(
      req,
      reply,
      records,
      slowCall({ method: 'POST', path, headers }),
      'payroll-runs',
    );
  });

  app.put(`${BASE}/runs/:id/inputs/:contractId`, async (req, reply) => {
    const params = PayrollInputParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    const headers = versionOf(req);
    if (!body.success || !headers) return invalid(req, reply);
    const path = `${runPath(params.data.id)}/inputs/${params.data.contractId}`;
    const call: RecordCall = { method: 'PUT', path, body: body.data, headers };
    return sendAccounting(req, reply, records, call, 'payroll-runs');
  });
}

/** What a month holds beside its record. Pay is in these answers: `no-store` like every answer of the BFF, and no log line. */
function registerMonthReads(app: FastifyInstance, records: RecordProxy) {
  app.get(`${BASE}/runs/:id/view`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, async () => {
      const caller = callerOf(req);
      const call = getCall(`${runPath(params.data.id)}/view`);
      const res = await passCall(records, 'accounting', caller.token, call);
      if (res.status !== 200) return res;
      const view = res.body as { run: unknown };
      const run = withLabels(view.run, 'payroll-runs', caller.language);
      return { ...res, body: { ...view, run } };
    });
  });

  for (const part of ['inputs', 'snapshots']) {
    app.get(`${BASE}/runs/:id/${part}`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      return sendAccounting(req, reply, records, getCall(`${runPath(params.data.id)}/${part}`));
    });
  }

  for (const part of ['payslips', 'declarations']) {
    app.get(`${BASE}/runs/:id/${part}`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const query = RevisionQuery.safeParse(req.query);
      if (!query.success) return invalid(req, reply);
      const call = getCall(`${runPath(params.data.id)}/${part}`, query.data);
      return sendAccounting(req, reply, records, call);
    });
  }

  app.get(`${BASE}/runs/:id/payslips/:ref`, async (req, reply) => {
    const params = PayslipParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = RevisionQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = `${runPath(params.data.id)}/payslips/${params.data.ref}`;
    return sendAccounting(req, reply, records, getCall(path, query.data));
  });
}

function registerComposedReads(app: FastifyInstance, records: RecordProxy) {
  const months = new PayrollMonthService(records.upstream);
  app.get(`${BASE}/layout`, async (req, reply) => {
    const query = PayrollLayoutQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const call = payrollLayoutCall(query.data.year);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'taxengine', callerOf(req).token, call),
    );
  });

  app.get(`${BASE}/due/:period`, async (req, reply) => {
    const params = PayrollPeriodParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { period } = params.data;
    const items = await months.due(callerOf(req).token, period);
    return reply.code(200).send({ period, items });
  });

  app.get(`${BASE}/months`, async (req, reply) => {
    const query = PayrollMonthsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendComposed(req, reply, () => months.ofEntity(callerOf(req), query.data));
  });

  app.get(`${BASE}/months/:period`, async (req, reply) => {
    const params = PayrollPeriodParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendComposed(req, reply, () => months.ofFirm(callerOf(req), params.data.period));
  });

  app.get(`${BASE}/runs/:id/comparison`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendComposed(req, reply, () => months.compare(callerOf(req), params.data.id));
  });
}

/**
 * Payroll of client employers (TX18, flag `firm.payroll`, decided by accounting-service: 404 while off): people,
 * contracts with their agreements, absences, civil payments and payroll months, passed on with the member's token, and
 * the composed reads of the screens. accounting-service decides `accounting.payroll.*` on every call and records who read
 * whose pay. No name, identifier, amount or payslip is logged, and nothing is sent to the revenue agency.
 */
export function registerFirmPayrollRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerRecordLists(app, records);
  registerCommands(app, records);
  registerMonthReads(app, records);
  registerComposedReads(app, records);
}
