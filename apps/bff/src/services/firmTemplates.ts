import type { RecordUpstream } from '../clients/records.js';
import type { UpstreamResponse } from '../upstream.js';

export interface DraftMailRequest {
  jobId: string;
  templateId: string;
  version?: number | undefined;
  context?: Record<string, string> | undefined;
  to: string[];
  cc?: string[] | undefined;
  mailboxId?: string | undefined;
  idempotencyKey: string;
}

const problem = (status: number, code: string): UpstreamResponse => ({
  status,
  body: { type: 'about:blank', title: code, status, code },
});

/**
 * A message template made into a draft e-mail (AF38): work-service fills the template with the job (a message only;
 * anything else is 400 `not_a_message`), work-service names the job's client and entity, and conversation-service keeps
 * the draft with the filled subject and body (sealed there). Nothing is sent. Each step answers for itself: a refusal or
 * a missing job from either service goes back unchanged, so the member sees what the owning service decided.
 */
export async function draftMail(
  upstream: RecordUpstream,
  token: string,
  request: DraftMailRequest,
): Promise<UpstreamResponse> {
  const rendered = await upstream.call('work', token, {
    method: 'POST',
    path: `/v1/jobs/${request.jobId}/templates/${request.templateId}/render`,
    body: { version: request.version, context: request.context },
    headers: {},
  });
  const text = rendered.body as { kind?: string; subject?: string; body?: string } | undefined;
  if (rendered.status !== 200) return rendered;
  if (text?.kind !== 'message') return problem(400, 'not_a_message');
  const job = await upstream.call('work', token, {
    method: 'GET',
    path: `/v1/jobs/${request.jobId}`,
    headers: {},
  });
  if (job.status !== 200) return job;
  const data = (job.body as { data?: { clientId?: string; entityId?: string } }).data;
  if (!data?.clientId) return problem(502, 'bad_upstream');
  return upstream.call('conversation', token, {
    method: 'POST',
    path: '/v1/mail',
    body: {
      clientId: data.clientId,
      ...(data.entityId ? { entityId: data.entityId } : {}),
      ...(request.mailboxId ? { mailboxId: request.mailboxId } : {}),
      to: request.to,
      ...(request.cc ? { cc: request.cc } : {}),
      subject: text.subject,
      body: text.body,
    },
    headers: { 'idempotency-key': request.idempotencyKey },
  });
}
