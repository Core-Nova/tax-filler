import { api } from './identity';
import { Caller, type Env, type Firm, PNG, SVC, idem, must } from './world';

/**
 * V30: what the firm documents spec needs besides the firm itself, all made through the services' APIs (no browser):
 * a client group, a firm file with real bytes (a 1 x 1 PNG, the store checks them on `complete`) and an
 * anti-money-laundering (AML) file of the client. Synthetic data only.
 */
export interface FirmRecord {
  id: string;
  version: number;
  data: Record<string, unknown>;
  status: { key: string; label?: string };
}

/** What the answer to registering a file carries besides the record: where to put the bytes. */
interface Created extends FirmRecord {
  upload: { uploadUrl: string; method?: string; headers?: Record<string, string> };
}

const BFF_FIRM = '/api/firm/v1';

/** The body of an answer the helper has just checked with `must`, as the record it is. */
const recordOf = (reply: Env): FirmRecord => reply.body as FirmRecord;

const tokenOf = (firm: Firm): string => firm.members.partner.tokens.accessToken;

/** The client group the firm files sit under; the name is made up. */
export async function makeClient(firm: Firm, name: string): Promise<FirmRecord> {
  const partner = new Caller(SVC.practice, tokenOf(firm));
  return recordOf(
    must(await partner.create('/v1/clients', { name, kind: 'family', since: 2026 }), name),
  );
}

/** The year the documents screen opens on: this year in Sofia; the real date is what the screen itself uses. */
export function thisYear(): number {
  // test-quality: allow-clock the documents screen opens on the current year of the real clock
  const now = new Date();
  return Number(
    new Intl.DateTimeFormat('en', { timeZone: 'Europe/Sofia', year: 'numeric' }).format(now),
  );
}

/** A firm file of the client: registered, its bytes put to the pre-signed address, completed. Returns the file. */
export async function makeFirmFile(
  firm: Firm,
  client: FirmRecord,
  name: string,
): Promise<FirmRecord> {
  const body = {
    clientId: client.id,
    year: thisYear(),
    kind: 'other',
    name,
    contentType: 'image/png',
    size: PNG.length,
  };
  const registered = await api(SVC.bff, tokenOf(firm), 'POST', `${BFF_FIRM}/files`, body, {
    'idempotency-key': idem(),
  });
  const created = must(registered, `file ${name}`).body as Created;
  const put = await fetch(created.upload.uploadUrl, {
    method: created.upload.method ?? 'PUT',
    headers: created.upload.headers ?? {},
    body: PNG,
  });
  if (!put.ok) throw new Error(`put ${name}: ${String(put.status)}`);
  const done = await api(
    SVC.bff,
    tokenOf(firm),
    'POST',
    `${BFF_FIRM}/files/${created.id}/complete`,
  );
  return recordOf(must(done, `complete ${name}`));
}

/** The AML file (draft) of the client; the screen offers it as a place for evidence. */
export async function makeAmlFile(firm: Firm, client: FirmRecord): Promise<FirmRecord> {
  const made = await api(
    SVC.bff,
    tokenOf(firm),
    'POST',
    `${BFF_FIRM}/aml-files`,
    { clientId: client.id },
    { 'idempotency-key': idem() },
  );
  return recordOf(must(made, 'aml file'));
}

/** The record as the service holds it now (version and data). */
export async function readRecord(firm: Firm, type: string, id: string): Promise<FirmRecord> {
  const read = await api(SVC.bff, tokenOf(firm), 'GET', `${BFF_FIRM}/${type}/${id}`);
  return recordOf(must(read, `${type} ${id}`));
}

/** The firm's own mark on a file, made behind the open page's back so that its copy of the file is out of date. */
export async function markConfidentialBehind(firm: Firm, file: FirmRecord): Promise<void> {
  const marked = await api(
    SVC.bff,
    tokenOf(firm),
    'POST',
    `${BFF_FIRM}/files/${file.id}/confidential`,
    { reason: 'firm' },
    { 'if-match': `"${String(file.version)}"` },
  );
  must(marked, 'mark behind the page');
}

/** Attaches the file to the AML file as evidence through the BFF (which marks it `aml_evidence` first). */
export async function attachEvidence(
  firm: Firm,
  aml: FirmRecord,
  file: FirmRecord,
  kind = 'other',
): Promise<void> {
  const attached = await api(
    SVC.bff,
    tokenOf(firm),
    'POST',
    `${BFF_FIRM}/aml-files/${aml.id}/documents`,
    { documentId: file.id, kind },
    { 'if-match': `"${String(aml.version)}"`, 'idempotency-key': idem() },
  );
  must(attached, 'attach evidence');
}
