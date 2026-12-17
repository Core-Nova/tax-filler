import type { FastifyInstance } from 'fastify';

/**
 * Security headers of every BFF answer (P10, found by the OWASP ZAP baseline, docs/security/scanning.md).
 * The BFF only answers data (JSON, problem documents, the prepared PDF, page images): nothing here is a page, so the
 * policy is closed. The web app's own headers are set by its server (infra/docker/client-security-headers.conf).
 *  - CSP `default-src 'none'; frame-ancestors 'none'` on data; PDFs and images only get `frame-ancestors 'none'`
 *    because a `default-src 'none'` stops some browsers' built-in PDF viewer.
 *  - Cross-Origin-Resource-Policy `same-site`: the web app in development (another port of localhost) shows page
 *    images with a plain <img>, a no-cors load that `same-origin` would block; other sites still cannot embed them.
 *  - HSTS only when the cookies are Secure, that is when TLS ends at or before the gateway.
 */
const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
const HSTS = 'max-age=31536000; includeSubDomains';

function csp(contentType: string): string {
  const embeddable = /^(application\/pdf|image\/)/i.test(contentType);
  return embeddable ? "frame-ancestors 'none'" : "default-src 'none'; frame-ancestors 'none'";
}

export function registerSecurityHeaders(app: FastifyInstance, opts: { https: boolean }): void {
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    reply.header('content-security-policy', csp(String(reply.getHeader('content-type') ?? '')));
    reply.header('permissions-policy', PERMISSIONS_POLICY);
    reply.header('cross-origin-opener-policy', 'same-origin');
    reply.header('cross-origin-embedder-policy', 'require-corp');
    reply.header('cross-origin-resource-policy', 'same-site');
    if (opts.https) reply.header('strict-transport-security', HSTS);
  });
}
