import { describe, expect, it } from 'vitest';
import {
  NOT_FOUND,
  REDACTED,
  UNKNOWN,
  guardValue,
  looksPersonal,
  methodLabel,
  routeLabel,
  routeTemplate,
  statusLabel,
} from '../src/metricLabels.js';

// synthetic values only
const UUID = '0b9d6c0e-1111-4222-8333-444455556666';

describe('metric label guard (mirrors libs/web MetricTagGuard)', () => {
  it('recognises an e-mail address, a UUID and a run of six digits, and nothing shorter', () => {
    expect(looksPersonal('someone@example.test')).toBe(true);
    expect(looksPersonal(`x-${UUID}`)).toBe(true);
    expect(looksPersonal('1234567')).toBe(true);
    expect(looksPersonal('12345')).toBe(false);
    expect(looksPersonal('/api/v1/cases/:id')).toBe(false);
  });

  it('replaces a personal-looking value by redacted and keeps the rest', () => {
    expect(guardValue('someone@example.test')).toBe(REDACTED);
    expect(guardValue(UUID)).toBe(REDACTED);
    expect(guardValue('123456')).toBe(REDACTED);
    expect(guardValue('filing-service')).toBe('filing-service');
  });

  it('keeps a route template, with its placeholders and words', () => {
    expect(routeLabel('/api/v1/cases/:id/documents/:docId')).toBe(
      '/api/v1/cases/:id/documents/:docId',
    );
    expect(routeLabel('/api/v1/cases/:id/documents/:docId/pages/:n.png')).toBe(
      '/api/v1/cases/:id/documents/:docId/pages/:n.png',
    );
    expect(routeLabel('/.well-known/jwks.json')).toBe('/.well-known/jwks.json');
    expect(routeLabel('/api/v1/preparations/:preparationId/form.pdf')).toBe(
      '/api/v1/preparations/:preparationId/form.pdf',
    );
  });

  it('turns a literal segment that looks like an id into {}', () => {
    expect(routeTemplate(`/api/v1/cases/${UUID}`)).toBe('/api/v1/cases/{}');
    expect(routeTemplate('/x/9876543/y')).toBe('/x/{}/y');
    expect(routeLabel('/api/v1/users/someone@example.test')).toBe('/api/v1/users/{}');
  });

  it('collapses an unmatched request to NOT_FOUND and a non-path to UNKNOWN', () => {
    expect(routeLabel(undefined)).toBe(NOT_FOUND);
    expect(routeLabel('')).toBe(NOT_FOUND);
    expect(routeLabel('*')).toBe(NOT_FOUND);
    expect(routeLabel('not a path')).toBe(UNKNOWN);
  });

  it('allows the HTTP methods only', () => {
    expect(methodLabel('get')).toBe('GET');
    expect(methodLabel('PROPFIND')).toBe('OTHER');
    expect(methodLabel(UUID)).toBe('OTHER');
  });

  it('labels a status code, and anything else as UNKNOWN', () => {
    expect(statusLabel(204)).toBe('204');
    expect(statusLabel(0)).toBe(UNKNOWN);
    expect(statusLabel(1000)).toBe(UNKNOWN);
  });
});
