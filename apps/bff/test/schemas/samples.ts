/** Synthetic values of the schema samples; no personal data. */
export const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
export const ID2 = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
export const DAY = '2026-02-28';
export const INSTANT = '2026-02-28T10:00:00Z';
export const MAIL = 'ana@example.test';
export const HASH = 'ab'.repeat(32);

/** A schema's name in the snapshot, the schema and one body, query or path it accepts. */
export type Samples<Module> = Partial<Record<keyof Module, unknown>>;
