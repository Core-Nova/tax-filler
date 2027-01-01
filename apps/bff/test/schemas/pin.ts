import { expect, it } from 'vitest';
import { describeSchema, type Checked } from './probe.js';
import type { Samples } from './samples.js';

/**
 * One snapshot per schema of a module: what it accepts, rejects and changes (see `probe.ts`). The snapshots were written
 * with zod 3.25.76; a difference after an update of zod is a change of what the BFF accepts and is decided, not updated.
 */
export function pinSchemas<Module extends object>(module: Module, samples: Samples<Module>): void {
  it.each(Object.entries(samples))('%s', (name, sample) => {
    const schema = (module as Record<string, unknown>)[name] as Checked;
    expect(describeSchema(schema, sample)).toMatchSnapshot();
  });
}
