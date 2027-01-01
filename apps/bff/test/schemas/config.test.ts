// What the BFF accepts in its environment variables: defaults, numbers written as text, addresses.
import { describe, expect, it } from 'vitest';
import { loadConfig, type Config } from '../../src/config.js';

/** The read value of one variable, or `refused`. */
function read(key: keyof Config, value: string | undefined): unknown {
  let config: Config;
  try {
    config = loadConfig({ [key]: value });
  } catch {
    return 'refused';
  }
  return config[key];
}

describe('numbers', () => {
  it.each([
    [undefined, 8080],
    ['9000', 9000],
    [' 9000 ', 9000],
    ['1e3', 1000],
    ['', 0],
    ['-1', -1],
    ['9007199254740993', 9_007_199_254_740_992],
    ['1.5', 'refused'],
    ['Infinity', 'refused'],
    ['abc', 'refused'],
  ])('a whole number: %j is %s', (text, expected) => {
    expect(read('PORT', text)).toBe(expected);
  });

  it.each([
    [undefined, 30],
    ['5', 5],
    ['1e300', 1e300],
    ['0', 'refused'],
    ['', 'refused'],
    ['-5', 'refused'],
    ['1.5', 'refused'],
    ['Infinity', 'refused'],
  ])('a whole number above zero: %j is %s', (text, expected) => {
    expect(read('SESSION_IDLE_MINUTES', text)).toBe(expected);
  });

  it.each([
    [undefined, 0.1],
    ['0.25', 0.25],
    ['1', 1],
    ['1.1', 'refused'],
    ['NaN', 'refused'],
  ])('a ratio: %j is %s', (text, expected) => {
    expect(read('DOWNSTREAM_RETRY_BUDGET_RATIO', text)).toBe(expected);
  });
});

describe('texts', () => {
  it.each([
    [undefined, false],
    ['true', true],
    ['false', false],
    ['TRUE', 'refused'],
    ['', 'refused'],
  ])('a switch: %j is %s', (text, expected) => {
    expect(read('COOKIE_SECURE', text)).toBe(expected);
  });

  it.each([
    [undefined, []],
    ['', []],
    [' A.example.test,, b.example.test ', ['a.example.test', 'b.example.test']],
  ])('a list of hosts: %j is %j', (text, expected) => {
    expect(read('PAYMENT_ACTION_HOSTS', text)).toEqual(expected);
  });

  it.each([
    [undefined, 'dev'],
    ['', 'dev'],
    ['1.0.0', '1.0.0'],
  ])('a version: %j is %s', (text, expected) => {
    expect(read('TAXFILLER_VERSION', text)).toBe(expected);
  });

  it('refuses a proxy setting it cannot read', () => {
    expect(read('TRUST_PROXY', '2')).toMatchObject({ kind: 'hops', hops: 2 });
    expect(read('TRUST_PROXY', 'some')).toBe('refused');
  });
});

describe('addresses', () => {
  it.each([
    'localhost:8081',
    'http:id.example.test',
    'https:/id.example.test',
    ' https://id.example.test ',
    'https://id.example.test/a\tb',
    'https://ID.example.test',
    'redis://id.example.test',
  ])('%j is accepted and kept as written', (address) => {
    expect(read('ADMIN_URL', address)).toBe(address);
  });

  it.each(['id.example.test', '//id.example.test', 'https://', ''])('%j is refused', (address) => {
    expect(read('ADMIN_URL', address)).toBe('refused');
  });
});
