import { z } from 'zod';
import { mapOf, uuid, wholeNumber, wholeNumberText } from './formats.js';
import { IfMatch } from './firm.js';

const Uuid = uuid();

export { IfMatch };

/** The kinds of firm template (AF38). */
export const TemplateKind = z.enum(['task_list', 'checklist', 'message', 'request_list']);

const Text = z.string().max(10_000);

const TemplateItem = z
  .object({
    text: z.string().max(200).optional(),
    dueInDays: z.number().int().min(-365).max(365).optional(),
    priority: z.enum(['normal', 'urgent']).optional(),
  })
  .strict();

/** What a template holds, by kind; work-service checks the rest (fields, counts) and names the field it refuses. */
export const TemplateContent = z
  .object({
    subject: z.string().max(200).optional(),
    body: Text.optional(),
    title: z.string().max(200).optional(),
    dueInDays: z.number().int().min(-365).max(365).optional(),
    items: z.array(TemplateItem).max(50).optional(),
  })
  .strict();

/** Values of the context fields (names the caller knows); work-service ignores any other key. */
const Context = mapOf(z.string().max(60), z.string().max(200)).refine(
  (c) => Object.keys(c).length <= 20,
);

export const TemplateListQuery = z.object({
  kind: TemplateKind.optional(),
  status: z.enum(['active', 'archived']).optional(),
  q: z.string().max(100).optional(),
});

export const TemplateUsesQuery = z.object({ target: Uuid });

export const TemplateBody = z
  .object({ kind: TemplateKind, name: z.string().min(1).max(120), content: TemplateContent })
  .strict();

export const TemplateEditBody = z
  .object({ name: z.string().min(1).max(120), content: TemplateContent })
  .strict();

export const TemplatePreviewBody = z
  .object({ kind: TemplateKind, content: TemplateContent, context: Context.optional() })
  .strict();

export const TemplateUseBody = z
  .object({ version: wholeNumber().min(1).optional(), context: Context.optional() })
  .strict();

export const TemplateIdParams = z.object({ id: Uuid });
export const TemplateVersionParams = z.object({
  id: Uuid,
  version: wholeNumberText().min(1),
});
export const JobTemplateParams = z.object({ jobId: Uuid, templateId: Uuid });

/** A message template made into a draft e-mail of the job's client: the recipients and mailbox are the member's choice. */
export const DraftMailBody = z
  .object({
    version: wholeNumber().min(1).optional(),
    context: Context.optional(),
    to: z.array(z.email().max(320)).min(1).max(20),
    cc: z.array(z.email().max(320)).max(20).optional(),
    mailboxId: Uuid.optional(),
  })
  .strict();
