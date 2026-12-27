import type { FastifyRequest } from 'fastify';

/**
 * What the request log keeps of a request. Fastify's own version writes the whole address, and its query carries the
 * code and state of the sign-in callback, a client's name typed into a search or a user's e-mail address.
 */
export function loggedRequest(req: FastifyRequest) {
  const { remotePort } = req.socket;
  return {
    method: req.method,
    url: req.url.split('?')[0] ?? '',
    host: req.host,
    remoteAddress: req.ip,
    ...(remotePort === undefined ? {} : { remotePort }),
  };
}
