import type { Config } from '../config.js';
import type { DownstreamDeps, DownstreamPolicy, DownstreamService } from './downstream.js';

/** `filing=4000,submission=15000` as a map; entries that are not a name and a positive number are ignored. */
export function parseServiceTimeouts(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.split(',')) {
    const [name, value] = part.split('=').map((p) => p.trim());
    const ms = Number(value);
    if (name && Number.isInteger(ms) && ms > 0) out[name] = ms;
  }
  return out;
}

/** The services the BFF calls, by the name used in logs and in `DOWNSTREAM_SERVICE_TIMEOUTS_MS`. */
function addresses(config: Config): Record<string, string | undefined> {
  return {
    identity: config.IDENTITY_INTERNAL_URL,
    filing: config.FILING_URL,
    document: config.DOCUMENT_URL,
    submission: config.SUBMISSION_URL,
    notification: config.NOTIFICATION_URL,
    audit: config.AUDIT_URL,
    practice: config.PRACTICE_URL,
    work: config.WORK_URL,
    conversation: config.CONVERSATION_URL,
    compliance: config.COMPLIANCE_URL,
    insights: config.INSIGHTS_URL,
    billing: config.BILLING_URL,
    accounting: config.ACCOUNTING_URL,
    taxengine: config.TAX_ENGINE_URL,
    admin: config.ADMIN_URL,
  };
}

/** Limits, per-service deadlines and logging for the shared downstream caller, from the environment. */
export function downstreamSettings(
  config: Config,
  log: (entry: Record<string, unknown>) => void,
): DownstreamDeps {
  const policy: Partial<DownstreamPolicy> = {
    connectTimeoutMs: config.DOWNSTREAM_CONNECT_TIMEOUT_MS,
    totalTimeoutMs: config.DOWNSTREAM_TIMEOUT_MS,
    maxAttempts: config.DOWNSTREAM_MAX_ATTEMPTS,
    retryBaseMs: config.DOWNSTREAM_RETRY_BASE_MS,
    retryMaxMs: config.DOWNSTREAM_RETRY_MAX_MS,
    retryAfterCapMs: config.DOWNSTREAM_RETRY_AFTER_CAP_MS,
  };
  const timeouts = parseServiceTimeouts(config.DOWNSTREAM_SERVICE_TIMEOUTS_MS);
  const services: Record<string, DownstreamService> = {};
  for (const [name, url] of Object.entries(addresses(config))) {
    if (!url) continue;
    const timeout = timeouts[name];
    services[new URL(url).origin] = {
      name,
      ...(timeout ? { policy: { totalTimeoutMs: timeout } } : {}),
    };
  }
  return { policy, services, budgetRatio: config.DOWNSTREAM_RETRY_BUDGET_RATIO, log };
}
