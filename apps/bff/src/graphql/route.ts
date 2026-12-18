import { usePersistedOperations } from '@graphql-yoga/plugin-persisted-operations';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createSchema, createYoga } from 'graphql-yoga';
import { problem } from '../routes/problem.js';
import type { ClientFlagService } from '../services/flags.js';
import { PERSISTED_OPERATIONS, SCHEMA_SDL } from './generated.js';
import { requestError } from './limits.js';
import { limitsPlugin, operationPlugin } from './plugins.js';
import { type GraphqlServices, resolversFor } from './resolvers.js';
import { type GraphqlSettings, graphqlSettings } from './settings.js';

/** The pilot's flag (ADR 0003 names it `bff.graphql`; the to-do item called it `api.graphql`). */
export const GRAPHQL_FLAG = 'bff.graphql';
export const GRAPHQL_PATH = '/api/graphql';

/** The services the resolvers call and the flag client; the app's `Deps` fits as it is. */
export interface GraphqlDeps extends GraphqlServices {
  flags?: Pick<ClientFlagService, 'forSubject'> | undefined;
}

type ServerContext = { req: FastifyRequest; reply: FastifyReply };

/** Yoga with the schema of contracts/graphql, the allow list, the limits and the operation spans; no GraphiQL, no CORS of its own. */
export function buildYoga(services: GraphqlServices, settings: GraphqlSettings) {
  return createYoga<ServerContext>({
    schema: createSchema<ServerContext>({
      typeDefs: SCHEMA_SDL,
      resolvers: resolversFor(services),
    }),
    graphqlEndpoint: GRAPHQL_PATH,
    graphiql: false,
    landingPage: false,
    // the app answers CORS for the one web origin (app.ts); Yoga's default would allow any
    cors: false,
    // Yoga would log query text; plugins.ts logs the operation name and error codes only
    logging: false,
    maskedErrors: true,
    plugins: [
      usePersistedOperations({
        getPersistedOperation: (id) => PERSISTED_OPERATIONS[id]?.document ?? null,
        allowArbitraryOperations: !settings.persistedOnly,
        customErrors: {
          persistedQueryOnly: () =>
            requestError('Only persisted operations are served', 'persisted_query_required'),
          keyNotFound: () =>
            requestError('Only persisted operations are served', 'persisted_query_required'),
          notFound: () => requestError('Unknown operation', 'persisted_query_unknown'),
        },
      }),
      limitsPlugin(settings),
      operationPlugin(),
    ],
  });
}

/** The flag for this caller (anonymous: the everyone value); a flag service that fails counts as off. */
async function flagOn(flags: GraphqlDeps['flags'], req: FastifyRequest): Promise<boolean> {
  if (!flags) return false;
  const subject = req.auth ? { userId: req.auth.userId, roles: req.auth.roles } : null;
  try {
    return (await flags.forSubject(subject)).flags[GRAPHQL_FLAG] === true;
  } catch {
    return false;
  }
}

async function answer(
  yoga: ReturnType<typeof buildYoga>,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  const response = await yoga.handleNodeRequestAndResponse(req, reply, { req, reply });
  response.headers.forEach((value, key) => {
    if (key !== 'content-length') reply.header(key, value);
  });
  return reply.code(response.status).send(await response.text());
}

/**
 * `GET|POST /api/graphql` (GQ02): 404 while `bff.graphql` is off for the caller. After the app's authentication and
 * CSRF hook, as every REST route; read-only. The route's logger stays at warn, so the URL (a GET query string) is
 * never logged.
 */
export function registerGraphqlRoute(
  app: FastifyInstance,
  deps: GraphqlDeps,
  settings: GraphqlSettings = graphqlSettings(process.env),
): void {
  const yoga = buildYoga(deps, settings);
  app.route({
    method: ['GET', 'POST'],
    url: GRAPHQL_PATH,
    logLevel: 'warn',
    preHandler: async (req, reply) => {
      if (!(await flagOn(deps.flags, req)))
        return problem(req, reply, 404, 'not_found', 'Not found');
    },
    handler: (req, reply) => answer(yoga, req, reply),
  });
}
