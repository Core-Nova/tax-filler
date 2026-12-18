import { GraphQLScalarType, valueFromASTUntyped } from 'graphql';
import type { ActingService } from '../services/delegation.js';
import type { FirmScreenService } from '../services/firmScreens.js';
import type { HomeService } from '../services/home.js';
import type { JurisdictionsService } from '../services/jurisdictions.js';
import type { PortalService } from '../services/portal.js';
import { tierOf } from '../services/tierClaims.js';
import { attempt, failureOf, isSuccess } from '../services/upstreamOutcome.js';
import type { FilingClient } from '../upstream.js';
import {
  type GraphqlContext,
  caseTokenOf,
  firmCallerOf,
  portalCallerOf,
  refusal,
  signedIn,
} from './guard.js';

/**
 * What the resolvers call: the same service objects the REST routes use (a structural subset of the app's `Deps`).
 * A missing one makes its field null with `not_available`, as the REST route would not exist.
 */
export interface GraphqlServices {
  filing: Pick<FilingClient, 'listCases'>;
  jurisdictions?: Pick<JurisdictionsService, 'withLanguages'> | undefined;
  finish?: { home?: HomeService | undefined } | undefined;
  delegation?: { acting: Pick<ActingService, 'tokenFor'> } | undefined;
  firm?: { screens: FirmScreenService } | undefined;
  portal?: PortalService | undefined;
}

const notAvailable = () => refusal({ status: 404, code: 'not_available' });

/** Any JSON value as the service sent it; never parsed from a query (no field takes arguments). */
const JsonScalar = new GraphQLScalarType({
  name: 'JSON',
  serialize: (value) => value,
  parseValue: (value) => value,
  parseLiteral: (ast) => valueFromASTUntyped(ast),
});

/** `GET /api/v1/me`: the same projection of the authenticated request. */
function me(ctx: GraphqlContext) {
  const auth = signedIn(ctx.req);
  return {
    id: auth.userId,
    roles: auth.roles,
    tier: tierOf(auth.token),
    via: auth.via,
    csrfToken: auth.session?.csrfToken ?? null,
  };
}

/** `GET /api/v1/home`: HomeService with the caller's own token, as the route calls it. */
async function home(services: GraphqlServices, ctx: GraphqlContext) {
  const auth = signedIn(ctx.req);
  const service = services.finish?.home;
  if (!service) throw notAvailable();
  const outcome = await service.home({ token: auth.token });
  if (!outcome.ok) throw refusal(outcome);
  return outcome.value;
}

/** `GET /api/v1/cases`: filing-service's list with the case token, then the pack languages filled in. */
async function cases(services: GraphqlServices, ctx: GraphqlContext) {
  const auth = signedIn(ctx.req);
  const token = await caseTokenOf(auth, services.delegation?.acting);
  const res = await attempt(() => services.filing.listCases(token));
  if (!isSuccess(res)) throw refusal(failureOf(res));
  if (!services.jurisdictions) return res.body;
  return services.jurisdictions.withLanguages(auth.userId, token, res.body);
}

/** `GET /api/portal/v1/home`: the portal gate, then PortalService.home. */
async function portalHome(services: GraphqlServices, ctx: GraphqlContext) {
  if (!services.portal) throw notAvailable();
  return services.portal.home(await portalCallerOf(ctx.req, services.portal));
}

/** `GET /api/firm/v1/today`: the firm gate, then FirmScreenService.today (fan-out with `partial`). */
async function firmToday(services: GraphqlServices, ctx: GraphqlContext) {
  if (!services.firm) throw notAvailable();
  const outcome = await services.firm.screens.today(firmCallerOf(ctx.req));
  if (!outcome.ok) throw refusal(failureOf(outcome.response));
  return outcome.value;
}

/** The resolver map of contracts/graphql/schema.graphql; every field is read-only. */
export function resolversFor(services: GraphqlServices) {
  return {
    JSON: JsonScalar,
    Query: {
      me: (_: unknown, _args: unknown, ctx: GraphqlContext) => me(ctx),
      home: (_: unknown, _args: unknown, ctx: GraphqlContext) => home(services, ctx),
      cases: (_: unknown, _args: unknown, ctx: GraphqlContext) => cases(services, ctx),
      portalHome: (_: unknown, _args: unknown, ctx: GraphqlContext) => portalHome(services, ctx),
      firmToday: (_: unknown, _args: unknown, ctx: GraphqlContext) => firmToday(services, ctx),
    },
  };
}
