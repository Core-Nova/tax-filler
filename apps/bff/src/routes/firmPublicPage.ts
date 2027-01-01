import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { SLUG_PATTERN } from '../models/publicPage.js';
import { IfMatch, RecordIdParams } from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const Texts = z
  .object({ bg: z.string().max(2000).optional(), en: z.string().max(2000).optional() })
  .strict();
const PrivacyTexts = z
  .object({ bg: z.string().max(8000).optional(), en: z.string().max(8000).optional() })
  .strict();
const Ids = z.array(uuid()).max(20);

/** `FirmPublicPageUpdate` of practice.yaml: the whole page; practice-service checks services, members and the slug. */
const PublicPageBody = z
  .object({
    enabled: z.boolean(),
    slug: z.string().regex(SLUG_PATTERN).nullable().optional(),
    intro: Texts.optional(),
    howItWorks: Texts.optional(),
    serviceIds: Ids.optional(),
    leadOwnerId: uuid().nullable().optional(),
    notifyMemberIds: Ids.optional(),
    poaWithProposal: z.boolean().optional(),
    // V47: the firm's privacy information; practice-service requires one of the two to open the page
    privacyUrl: z.string().max(500).startsWith('https://').nullable().optional(),
    privacyText: PrivacyTexts.optional(),
  })
  .strict();

/** `IndividualProposalRequest`: the tax year the proposal is for. */
const IndividualProposalBody = z.object({ year: z.number().int().min(2000).max(2100) }).strict();

/**
 * The firm's side of the individual journey (AF56, AF62; flag `portal.public_page` in practice-service, off: 404): the
 * public page settings (`firm.read` to read, `firm.manage` and `If-Match` to change; 409 `slug_taken`) and the fee
 * proposal drafted from the page's services for a person who came through it (`proposal.write`). Passed to
 * practice-service with the member's token; its problems and `ETag` come back unchanged.
 */
export function registerFirmPublicPageRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/settings/public-page', async (req, reply) =>
    upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, {
        method: 'GET',
        path: '/v1/public-page',
        headers: {},
      }),
    ),
  );

  app.put('/api/firm/v1/settings/public-page', async (req, reply) => {
    const body = PublicPageBody.safeParse(req.body);
    const header = req.headers['if-match'];
    const ifMatch = header === undefined ? undefined : IfMatch.safeParse(header);
    if (!body.success || ifMatch?.success === false) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, {
        method: 'PUT',
        path: '/v1/public-page',
        headers: ifMatch?.data ? { 'if-match': ifMatch.data } : {},
        body: body.data,
      }),
    );
  });

  app.post('/api/firm/v1/clients/:id/individual-proposal', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = IndividualProposalBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, {
        method: 'POST',
        path: `/v1/clients/${encodeURIComponent(params.data.id)}/individual-proposal`,
        headers: {},
        body: body.data,
      }),
    );
  });
}
