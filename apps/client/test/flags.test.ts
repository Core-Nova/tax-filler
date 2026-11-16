import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { Api } from '../src/api/client';
import { loadFlags } from '../src/features/flags/api/loadFlags';
import { FLAG_DEFINITIONS, type FlagKey } from '../src/features/flags/model/definitions';
import {
  flagValue,
  setFlagOverride,
  setRemoteFlags,
  subscribeToFlags,
} from '../src/features/flags/model/flagStore';
import { useFlag } from '../src/features/flags/useFlag';

afterEach(() => {
  setRemoteFlags({});
  setFlagOverride('questionnaire.guide', undefined);
  setFlagOverride('documents.qr_handoff', undefined);
});

function apiAnswering(answer: () => Response | Promise<Response>) {
  const calls: { url: string; method: string }[] = [];
  const fetchImpl = ((url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    return Promise.resolve(answer());
  }) as unknown as typeof fetch;
  return { calls, api: new Api({ baseUrl: 'http://bff.test', fetchImpl }) };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function Probe({ flag }: { flag: FlagKey }) {
  return createElement('span', null, useFlag(flag) ? 'on' : 'off');
}

describe('flag values', () => {
  it('start as the static defaults', () => {
    expect(flagValue('questionnaire.guide')).toBe(true);
    expect(flagValue('documents.qr_handoff')).toBe(false);
  });

  it('take the BFF values once they arrive and ignore unknown keys and non-booleans', () => {
    setRemoteFlags({
      'documents.qr_handoff': true,
      'questionnaire.guide': 'yes',
      'no.such_flag': true,
    });
    expect(flagValue('documents.qr_handoff')).toBe(true);
    expect(flagValue('questionnaire.guide')).toBe(true);
  });

  it('go back to the defaults when the BFF stops listing a flag', () => {
    setRemoteFlags({ 'questionnaire.guide': false });
    expect(flagValue('questionnaire.guide')).toBe(false);
    setRemoteFlags({});
    expect(flagValue('questionnaire.guide')).toBe(true);
  });

  it('a test override beats the BFF value', () => {
    setRemoteFlags({ 'questionnaire.guide': false });
    setFlagOverride('questionnaire.guide', true);
    expect(flagValue('questionnaire.guide')).toBe(true);
    setFlagOverride('questionnaire.guide', undefined);
    expect(flagValue('questionnaire.guide')).toBe(false);
  });

  it('tell subscribers when a value changes, and stop after unsubscribe', () => {
    let calls = 0;
    const unsubscribe = subscribeToFlags(() => calls++);
    setRemoteFlags({ 'documents.qr_handoff': true });
    setFlagOverride('questionnaire.guide', false);
    expect(calls).toBe(2);
    unsubscribe();
    setRemoteFlags({});
    expect(calls).toBe(2);
  });

  it('are what a component renders through useFlag', () => {
    expect(renderToStaticMarkup(createElement(Probe, { flag: 'documents.qr_handoff' }))).toContain(
      'off',
    );
    setRemoteFlags({ 'documents.qr_handoff': true });
    expect(renderToStaticMarkup(createElement(Probe, { flag: 'documents.qr_handoff' }))).toContain(
      'on',
    );
  });
});

describe('loading flags from the BFF', () => {
  it('asks GET /api/v1/flags and stores the answer', async () => {
    const { api, calls } = apiAnswering(() =>
      json({ flags: { 'documents.qr_handoff': true }, revision: 3 }),
    );
    expect(await loadFlags(api)).toBe(true);
    expect(calls).toEqual([{ url: 'http://bff.test/api/v1/flags', method: 'GET' }]);
    expect(flagValue('documents.qr_handoff')).toBe(true);
  });

  it('keeps the defaults when the BFF is unreachable', async () => {
    const { api } = apiAnswering(() => Promise.reject(new Error('offline')));
    expect(await loadFlags(api)).toBe(false);
    expect(flagValue('questionnaire.guide')).toBe(true);
    expect(flagValue('documents.qr_handoff')).toBe(false);
  });

  it('keeps the last answer when a later request fails', async () => {
    setRemoteFlags({ 'questionnaire.guide': false });
    const { api } = apiAnswering(() => json({ code: 'internal_error' }, 500));
    expect(await loadFlags(api)).toBe(false);
    expect(flagValue('questionnaire.guide')).toBe(false);
  });
});

describe('static defaults against flags/registry.yaml', () => {
  const registry = parse(
    readFileSync(new URL('../../../flags/registry.yaml', import.meta.url), 'utf8'),
  ) as { flags: Record<string, { default: boolean; client: boolean; removeBy: string }> };
  const clientFlags = Object.entries(registry.flags).filter(([, flag]) => flag.client);

  it('list exactly the registry flags marked client: true', () => {
    expect(Object.keys(FLAG_DEFINITIONS).sort()).toEqual(clientFlags.map(([key]) => key).sort());
  });

  it('have the registry default and removal date', () => {
    for (const [key, flag] of clientFlags) {
      const definition = FLAG_DEFINITIONS[key as FlagKey];
      expect(definition.default, `${key} default`).toBe(flag.default);
      expect(definition.removeBy, `${key} removeBy`).toBe(flag.removeBy);
    }
  });
});
