import type { AccountingApi, DocumentApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import { partKey, refusal } from './bookCalls.js';
import { statementCall } from './firmBridges.js';
import type { ScreenOutcome } from './firmScreens.js';
import { getCall, slowCall } from './vatCalls.js';

type Accounting = AccountingApi.components['schemas'];
type FileStatement = DocumentApi.components['schemas']['FileStatement'];
type Transaction = DocumentApi.components['schemas']['BankTransaction'];
type Movement = Accounting['BankMovementInput'];

/** What accounting-service takes in one call. */
const PER_CALL = 1000;
/** A person looked at the file: it is reviewed, or booked already. */
const CONFIRMED = new Set(['reviewed', 'booked']);

export interface StatementRequest {
  entityId: string;
  accountId: string;
  fileId: string;
  iban?: string | undefined;
}

export interface StatementTaken {
  created: number;
  /** Of this statement, in the books already. */
  known: number;
  /** Entries of the statement without an amount: nothing to book. */
  withoutAmount: number;
}

interface FileRecord {
  status?: { key?: string };
  data?: { kind?: string | null; entityId?: string | null };
}

const isZero = (amount: string) => /^-?0*(\.0*)?$/.test(amount);

const movementOf = (t: Transaction, position: number): Movement => ({
  position,
  bookingDate: t.bookingDate,
  valueDate: t.valueDate ?? null,
  amount: t.amount,
  currency: t.currency,
  counterpartyName: t.counterpartyName ?? null,
  counterpartyIban: t.counterpartyIban ?? null,
  reference: t.reference ?? null,
  entryKey: t.entryKey ?? null,
});

/**
 * The movements of a file with their places in it. A place counts over every statement of the file, so it stays the same
 * whichever account of the file is asked for.
 */
function movementsOf(file: FileStatement, iban: string | undefined): Movement[] {
  return file.statements
    .flatMap((s) => s.transactions.map((t) => ({ iban: s.iban, t })))
    .map(({ iban: own, t }, position) => ({ own, movement: movementOf(t, position) }))
    .filter(({ own }) => iban === undefined || own === iban)
    .map(({ movement }) => movement);
}

/**
 * Hands the movements of a bank statement to the books (TX29): document-service has read the file, a person has reviewed
 * it, and accounting-service stores what it does not have yet. Nothing is matched or posted here, and nothing of a
 * statement is kept or logged.
 */
export class BookStatementService {
  constructor(private readonly upstream: RecordUpstream) {}

  async take(
    token: string,
    request: StatementRequest,
    key: string,
  ): Promise<ScreenOutcome<StatementTaken>> {
    const file = await this.upstream.call(
      'document',
      token,
      getCall(`/v1/files/${request.fileId}`),
    );
    if (file.status !== 200) return { ok: false, response: file };
    const problem = refusedFile(file.body as FileRecord, request.entityId);
    if (problem) return { ok: false, response: refusal(problem.status, problem.code) };
    const read = await this.upstream.call('document', token, statementCall(request.fileId));
    if (read.status !== 200) return { ok: false, response: read };
    const statement = read.body as FileStatement;
    const ibans = new Set(statement.statements.map((s) => s.iban));
    if (request.iban === undefined && ibans.size > 1)
      return { ok: false, response: refusal(422, 'statement_accounts_differ') };
    const all = movementsOf(statement, request.iban);
    const movements = all.filter((m) => !isZero(m.amount));
    if (movements.length === 0) return { ok: false, response: refusal(422, 'statement_empty') };
    return this.store(token, request, key, {
      movements,
      withoutAmount: all.length - movements.length,
    });
  }

  /** Sends the movements in parts; a retry after a part that failed adds only what is missing. */
  private async store(
    token: string,
    request: StatementRequest,
    key: string,
    found: { movements: Movement[]; withoutAmount: number },
  ): Promise<ScreenOutcome<StatementTaken>> {
    const taken = { created: 0, known: 0, withoutAmount: found.withoutAmount };
    const { movements } = found;
    for (let part = 0; part * PER_CALL < movements.length; part += 1) {
      const response = await this.upstream.call(
        'accounting',
        token,
        slowCall({
          method: 'POST',
          path: '/v1/books/bank-movements',
          body: {
            entityId: request.entityId,
            accountId: request.accountId,
            statementId: request.fileId,
            movements: movements.slice(part * PER_CALL, (part + 1) * PER_CALL),
          },
          headers: { 'idempotency-key': partKey(key, part) },
        }),
      );
      if (response.status !== 200) return { ok: false, response };
      const stored = response.body as Accounting['BankStatementImported'];
      taken.created += stored.created;
      taken.known += stored.known;
    }
    return { ok: true, value: taken };
  }
}

/** Why a file cannot be taken: another kind, another company, or nobody looked at it. */
function refusedFile(
  file: FileRecord,
  entityId: string,
): { status: number; code: string } | undefined {
  if (file.data?.kind !== 'bank_statements') return { status: 422, code: 'not_a_statement' };
  if (file.data.entityId !== entityId) return { status: 422, code: 'statement_other_company' };
  if (!CONFIRMED.has(file.status?.key ?? ''))
    return { status: 409, code: 'statement_not_reviewed' };
  return undefined;
}
