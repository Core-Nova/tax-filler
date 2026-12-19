// Checks real responses of the built BFF against the response schemas of contracts/openapi/*.yaml (TP04d).
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { parse } from 'yaml';
import { expect } from 'vitest';

export type Json = Record<string, unknown>;

/** ajv-formats is CommonJS: under Node's ES module loader the function is the default export's `default`. */
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ??
  addFormatsModule) as (ajv: Ajv2020) => void;

export const escapePointer = (part: string) => part.replace(/~/g, '~0').replace(/\//g, '~1');

/** The part of a response the check needs: status, content type header, parsed body. */
export interface Answer {
  statusCode: number;
  headers: Record<string, unknown>;
  body: string;
}

export class OpenApiContract {
  protected doc: Json;
  protected ajv: Ajv2020;
  protected id: string;

  constructor(file: string) {
    this.id = `urn:contract:${file}`;
    this.doc = parse(
      readFileSync(new URL(`../../../../contracts/openapi/${file}`, import.meta.url), 'utf8'),
    );
    this.ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
    addFormats(this.ajv);
    this.ajv.addSchema({ ...this.doc, $id: this.id });
  }

  /** The node at a JSON pointer of the document, following `$ref`s on the way. */
  protected at(pointer: string): { node: unknown; pointer: string } {
    let current = pointer;
    for (let hops = 0; hops < 10; hops += 1) {
      let node: unknown = this.doc;
      for (const raw of current.split('/').slice(1)) {
        const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
        node = (node as Json | undefined)?.[key];
      }
      const ref = (node as { $ref?: string } | undefined)?.$ref;
      if (typeof ref !== 'string' || !ref.startsWith('#/')) return { node, pointer: current };
      current = ref.slice(1);
    }
    throw new Error(`reference loop at ${pointer}`);
  }

  /** Statuses the contract lists for an operation (`default` is not a status). */
  statuses(method: string, path: string): string[] {
    const responses = this.at(
      `/paths/${escapePointer(path)}/${method.toLowerCase()}/responses`,
    ).node;
    return Object.keys((responses as Json | undefined) ?? {});
  }

  /** Throws unless `answer` is a response the contract lists for the operation, with a body that fits its schema. */
  check(method: string, path: string, answer: Answer): void {
    const operation = `${method.toUpperCase()} ${path}`;
    const base = `/paths/${escapePointer(path)}/${method.toLowerCase()}/responses`;
    const listed = this.statuses(method, path);
    expect(listed, `${operation} lists ${answer.statusCode}`).toContain(String(answer.statusCode));
    const response = this.at(`${base}/${answer.statusCode}`);
    const content = (response.node as { content?: Record<string, { schema?: unknown }> }).content;
    if (!content) {
      expect(answer.body, `${operation} ${answer.statusCode} has no body in the contract`).toBe('');
      return;
    }
    const type = String(answer.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim();
    expect(Object.keys(content), `${operation} ${answer.statusCode} content type`).toContain(type);
    if (!content[type]?.schema) return;
    const schemaPointer = this.at(
      `${response.pointer}/content/${escapePointer(type)}/schema`,
    ).pointer;
    const validate = this.ajv.compile({ $ref: `${this.id}#${schemaPointer}` });
    const value: unknown = type.includes('json') ? JSON.parse(answer.body) : answer.body;
    const ok = validate(value);
    expect(ok, `${operation} ${answer.statusCode}: ${this.ajv.errorsText(validate.errors)}`).toBe(
      true,
    );
  }
}
