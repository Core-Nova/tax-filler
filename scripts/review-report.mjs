// RA05: validator for the review report (docs/engineering/review-report.schema.json). Implements the subset of JSON
// Schema the file uses, so no dependency is needed; the personal-data rules reuse scripts/test-quality.mjs.
// Used by scripts/review-report.test.mjs and scripts/review-run.mjs (/review).
import { readFileSync } from 'node:fs';
import { isAllowedDomain, isValidEgn } from './test-quality.mjs';

export const schema = JSON.parse(
  readFileSync(new URL('../docs/engineering/review-report.schema.json', import.meta.url), 'utf8'),
);

function resolveRef(ref) {
  return ref
    .replace('#/', '')
    .split('/')
    .reduce((node, key) => node[key], schema);
}

function typeOk(type, value) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'object')
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeof value === type;
}

function checkString(s, node, path, errors) {
  if (node.minLength !== undefined && s.length < node.minLength) errors.push(`${path}: too short`);
  if (node.maxLength !== undefined && s.length > node.maxLength) errors.push(`${path}: too long`);
  if (node.pattern && !new RegExp(node.pattern).test(s)) errors.push(`${path}: pattern`);
}

function checkObject(value, node, path, errors) {
  for (const key of node.required ?? [])
    if (!(key in value)) errors.push(`${path}.${key}: missing`);
  for (const [key, child] of Object.entries(value)) {
    if (node.properties?.[key]) validate(child, node.properties[key], `${path}.${key}`, errors);
    else if (node.additionalProperties === false) errors.push(`${path}.${key}: not allowed`);
  }
}

export function validate(value, node, path = '$', errors = []) {
  if (node.$ref) return validate(value, resolveRef(node.$ref), path, errors);
  if (node.enum) {
    if (!node.enum.includes(value)) errors.push(`${path}: not in enum`);
    return errors;
  }
  if (!typeOk(node.type, value)) {
    errors.push(`${path}: expected ${node.type}`);
    return errors;
  }
  if (node.type === 'string') checkString(value, node, path, errors);
  if (node.type === 'integer' && node.minimum !== undefined && value < node.minimum)
    errors.push(`${path}: below minimum`);
  if (node.type === 'object') checkObject(value, node, path, errors);
  if (node.type === 'array') {
    if (node.uniqueItems && new Set(value).size !== value.length)
      errors.push(`${path}: duplicates`);
    value.forEach((item, i) => validate(item, node.items, `${path}[${i}]`, errors));
  }
  return errors;
}

/** Personal-data-looking content in any string of the report: EGN-valid numbers, e-mail outside test domains. */
export function personalData(value, path = '$', out = []) {
  if (typeof value === 'string') {
    for (const m of value.matchAll(/(?<![\d.])\d{10}(?![\d.])/g))
      if (isValidEgn(m[0])) out.push(`${path}: EGN`);
    for (const m of value.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g))
      if (!isAllowedDomain(m[1])) out.push(`${path}: e-mail`);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value))
      personalData(v, Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`, out);
  }
  return out;
}
