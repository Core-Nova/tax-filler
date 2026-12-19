# ingress-nginx controller settings: response compression (GQ06, A-GZIP)

`controller-config.yaml` merges gzip and brotli settings into the `ingress-nginx-controller` ConfigMap. Applied by
`scripts/vm-k8s-install.sh` (idempotent, no controller restart). Checked offline by `scripts/ingress-compression.test.mjs`.

## Where compression happens

| Layer                             | Compresses? | Why                                                                                                                                                                   |
| --------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BFF (Fastify)                     | no          | `@fastify/compress` is not in the lockfile; adding a dependency for one hop is not worth it (A-GZIP)                                                                  |
| Kong OSS 3.8 (`api-gateway`)      | no          | OSS has no compression plugin                                                                                                                                         |
| ingress-nginx (every k3s env)     | yes         | gzip level 5 and brotli level 5 for JSON, `application/problem+json`, JavaScript, text, CSS, HTML and SVG, from 512 bytes; the client picks through `Accept-Encoding` |
| `pnpm dev:stack` (BFF on `:8080`) | no          | nothing fronts the BFF there: dev answers are uncompressed, by design                                                                                                 |

ingress-nginx has no per-Ingress switch, so the settings are global. Event streams stay unbuffered because
`text/event-stream` is not in `gzip-types` or `brotli-types` (and the `taxfiller-events` Ingress keeps
`proxy-buffering: off`). Binary bodies (PDF, images) are not listed either.

Expected effect: JSON compresses to about 20 to 30 % of its size on long lists and case data. The in-process GQ06 Home
body is small (about 6.4 kB with headers, 6.3 kB with a gzip body in the measurement), so the gain there is 2 % at
best; the win is on larger answers (case lists, firm tables, the jurisdiction pack).
