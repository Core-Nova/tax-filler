import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { JsonLineLogger } from '../src/logging/logger.js';
import { telemetrySettings } from '../src/telemetry.js';

describe('JsonLineLogger', () => {
  it('writes one JSON line per entry with the entry fields unchanged', () => {
    const lines: string[] = [];
    const logger = new JsonLineLogger({
      write: (chunk: string | Uint8Array) => {
        lines.push(String(chunk));
        return true;
      },
    });
    logger.warn({ msg: 'nats unavailable', err: 'Error' });
    logger.warn({ msg: 'second' });
    expect(lines).toEqual(['{"msg":"nats unavailable","err":"Error"}\n', '{"msg":"second"}\n']);
  });
});

describe('build and tracing variables are read by the config', () => {
  it('defaults the build to dev and unknown, also for empty values', () => {
    const expected = {
      TAXFILLER_VERSION: 'dev',
      TAXFILLER_COMMIT: 'unknown',
      TAXFILLER_BUILT_AT: 'unknown',
    };
    expect(loadConfig({})).toMatchObject(expected);
    expect(loadConfig({ TAXFILLER_VERSION: '', TAXFILLER_COMMIT: '' })).toMatchObject(expected);
  });

  it('hands the OpenTelemetry variables on to the tracing settings', () => {
    expect(telemetrySettings(loadConfig({}))).toBeUndefined();
    expect(
      telemetrySettings(
        loadConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'https://c:4318/', OTEL_SERVICE_NAME: 'x' }),
      ),
    ).toEqual({ endpoint: 'https://c:4318/v1/traces', sampleRatio: 1, serviceName: 'x' });
  });
});
