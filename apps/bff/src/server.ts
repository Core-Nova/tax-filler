import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { HttpOidcClient } from './oidc.js';
import { buildClientFlagService } from './services/flags.js';
import { RedisSessionStore } from './session.js';
import { HttpDocumentClient, HttpFilingClient } from './upstream.js';

const config = loadConfig();
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, enableReadyCheck: true });
const flags = await buildClientFlagService(config, (message) => console.warn(message));
const app = await buildApp({
  config,
  store: new RedisSessionStore(redis),
  oidc: new HttpOidcClient(config),
  filing: new HttpFilingClient(config.FILING_URL),
  documents: new HttpDocumentClient(config.DOCUMENT_URL),
  flags,
});

const close = async () => {
  await app.close();
  redis.disconnect();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);

await app.listen({ port: config.PORT, host: config.HOST });
