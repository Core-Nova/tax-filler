/**
 * A request typed by the generated contract: the path and method decide the parameters, the body and the answer, all
 * read from `paths` in `@taxfiller/api-types`. Nothing here repeats a shape by hand; a path that is not in the contract,
 * a missing path parameter or a wrong body is a compile error.
 *
 * It sits on `Api.request` (client.ts), so the session cookie or bearer token, CSRF, `If-Match`, the problem
 * body and `ApiError` stay in one place. Reads for TanStack Query go through `apiGet`, which turns the layer's own repeats
 * off: the query client owns the retries of a read (`query/retryPolicy.ts`), so they are not repeated twice.
 */
import type { paths } from '@taxfiller/api-types';
import type { Api, RequestExtra } from './client';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** The operation of a path and method. */
type Operation<P extends keyof paths, M extends HttpMethod> = NonNullable<paths[P][M]>;

/** The paths of the contract that have this method. */
export type PathsOf<M extends HttpMethod> = {
  [P in keyof paths]: [NonNullable<paths[P][M]>] extends [never] ? never : P;
}[keyof paths];

type Success = 200 | 201 | 202 | 204;
type JsonOf<R> = R extends { content: { 'application/json': infer T } } ? T : void;

/** The body of the successful answer (void for 204 and for an answer without a body). */
export type ResponseOf<P extends keyof paths, M extends HttpMethod> =
  Operation<P, M> extends { responses: infer R }
    ? { [S in keyof R & Success]: JsonOf<R[S]> }[keyof R & Success]
    : never;

/** The JSON request body of the operation (never when it takes none). */
export type BodyOf<P extends keyof paths, M extends HttpMethod> =
  Operation<P, M> extends { requestBody?: infer RB }
    ? NonNullable<RB> extends { content: { 'application/json': infer B } }
      ? B
      : never
    : never;

type ParameterOf<Op, K extends 'path' | 'query'> = Op extends { parameters: infer Q }
  ? K extends keyof Q
    ? NonNullable<Q[K]>
    : never
  : never;

export type PathParamsOf<P extends keyof paths, M extends HttpMethod> = ParameterOf<
  Operation<P, M>,
  'path'
>;
export type QueryOf<P extends keyof paths, M extends HttpMethod> = ParameterOf<
  Operation<P, M>,
  'query'
>;

type WithParams<T> = [T] extends [never] ? { params?: undefined } : { params: T };
type WithQuery<T> = [T] extends [never] ? { query?: undefined } : { query?: T };
type WithBody<T> = [T] extends [never] ? { body?: undefined } : { body?: T };

/** What a call passes besides the path: path parameters, query, body and the per-call options of `Api`. */
export type CallInit<P extends keyof paths, M extends HttpMethod> = WithParams<PathParamsOf<P, M>> &
  WithQuery<QueryOf<P, M>> &
  WithBody<BodyOf<P, M>> & { extra?: RequestExtra };

type NeedsInit<P extends keyof paths, M extends HttpMethod> = [PathParamsOf<P, M>] extends [never]
  ? false
  : true;
type InitArgs<P extends keyof paths, M extends HttpMethod> =
  NeedsInit<P, M> extends true ? [init: CallInit<P, M>] : [init?: CallInit<P, M>];

/** The part of `Api` the request layer needs; tests pass a fake. */
export type Requester = Pick<Api, 'request'>;

type Scalar = string | number | boolean;

/** Fills `{name}` with the encoded parameter and appends the query (undefined values and empty lists are left out). */
export function buildPath(
  template: string,
  params?: Record<string, Scalar>,
  query?: Record<string, Scalar | Scalar[] | undefined>,
): string {
  const path = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params?.[name];
    if (value === undefined) throw new Error(`path parameter ${name} missing for ${template}`);
    return encodeURIComponent(String(value));
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) search.append(key, String(one));
  }
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

/** One call to a path of the contract; the answer is typed from the contract. */
export function apiRequest<M extends HttpMethod, P extends PathsOf<M> & keyof paths>(
  api: Requester,
  method: M,
  path: P,
  ...args: InitArgs<P, M>
): Promise<ResponseOf<P, M>> {
  const init = (args[0] ?? {}) as {
    params?: Record<string, Scalar>;
    query?: Record<string, Scalar | Scalar[] | undefined>;
    body?: unknown;
    extra?: RequestExtra;
  };
  return api.request<ResponseOf<P, M>>(
    method.toUpperCase(),
    buildPath(path, init.params, init.query),
    init.body,
    init.extra,
  );
}

/** A read for a query function: the query client repeats a failed read, so the layer's own repeats are off. */
export function apiGet<P extends PathsOf<'get'> & keyof paths>(
  api: Requester,
  path: P,
  ...args: InitArgs<P, 'get'>
): Promise<ResponseOf<P, 'get'>> {
  const init = (args[0] ?? {}) as CallInit<P, 'get'>;
  const extra = { ...(init.extra ?? {}), retries: 0 };
  return apiRequest(api, 'get', path, { ...init, extra } as never);
}
