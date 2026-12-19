import { z } from 'zod';
import { MAX_ROUTE_LENGTH, isRouteTemplate } from '../models/pageView.js';

/** `PageViewRequest` of bff.yaml (OP03): the route template and nothing else; another field is refused. */
export const PageViewBody = z
  .object({
    route: z.string().max(MAX_ROUTE_LENGTH).refine(isRouteTemplate),
  })
  .strict();

export type PageViewRequest = z.infer<typeof PageViewBody>;
