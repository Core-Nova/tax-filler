import { z } from 'zod';
import { uuid } from './formats.js';

/**
 * Shapes of the help and support routes (OP08). Only types and sizes are checked here; admin-service checks the values
 * (slug pattern, category list, lengths after trimming) and answers with its own codes.
 */
export const HelpLanguage = z.enum(['bg', 'en']);

export const HelpListQuery = z
  .object({ lang: HelpLanguage.optional(), q: z.string().max(100).optional() })
  .strict();

export const HelpLanguageQuery = z.object({ lang: HelpLanguage.optional() }).strict();

export const SlugParams = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(80),
  })
  .strict();

export const IdParams = z.object({ id: uuid() }).strict();

export const NewSupportRequestBody = z
  .object({ category: z.string().min(1).max(40), message: z.string().min(1).max(4000) })
  .strict();

export const SupportReplyBody = z.object({ message: z.string().min(1).max(4000) }).strict();

export const InboxQuery = z
  .object({ status: z.enum(['open', 'answered', 'closed']).optional() })
  .strict();

export const ArticleChangeBody = z
  .object({
    category: z.string().min(1).max(40),
    title: z.string().min(1).max(200),
    body: z.string().min(1).max(20000),
  })
  .strict();

export const NewArticleBody = ArticleChangeBody.extend({
  slug: z.string().min(1).max(80),
  language: HelpLanguage,
}).strict();

export type NewArticle = z.infer<typeof NewArticleBody>;
export type ArticleChange = z.infer<typeof ArticleChangeBody>;
export type NewSupportRequest = z.infer<typeof NewSupportRequestBody>;
