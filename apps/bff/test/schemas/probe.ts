/**
 * Describes what a request schema accepts, rejects and changes, from one valid sample: every place of the sample is
 * replaced by the same set of values, and the answers are written as a few lines of text for a snapshot. Two versions of
 * the validation library that give the same lines treat requests the same way.
 */

export interface Checked {
  safeParse(value: unknown): { success: boolean; data?: unknown };
}

type Path = readonly (string | number)[];
interface Place {
  schema: Checked;
  sample: unknown;
  path: Path;
}

const ABSENT = Symbol('absent');

/** Values tried in every place, by the name the snapshot shows. */
const VALUES: Record<string, unknown> = {
  missing: ABSENT,
  undefined: undefined,
  null: null,
  true: true,
  false: false,
  'text:true': 'true',
  'text:false': 'false',
  'text:empty': '',
  'text:blank': '   ',
  'text:padded': ' a1 ',
  'text:a': 'a',
  'text:AB': 'AB',
  'text:cyrillic': 'Тест',
  'text:newline': 'ab\n',
  'number:1.5': 1.5,
  'number:-0.01': -0.01,
  'number:infinity': Infinity,
  'number:nan': NaN,
  'text:infinity': 'Infinity',
  'text:1e3': '1e3',
  'text:0x10': '0x10',
  'text: 5 ': ' 5 ',
  'object:empty': {},
  'list:empty': [],
  'list:text': ['a'],
  'list:number': [5],
  'uuid:v4': '0f8fad5b-d9cb-469f-a165-70867728950e',
  'uuid:upper': '0F8FAD5B-D9CB-469F-A165-70867728950E',
  'uuid:v3': '5df41881-3aed-3515-88a7-2f4a814cf09e',
  'uuid:v5': '2ed6657d-e927-568b-95e1-2665a8aea6a2',
  'uuid:v7': '01890a5d-ac96-774b-bcce-b302099a8057',
  'uuid:nil': '00000000-0000-0000-0000-000000000000',
  'uuid:max': 'ffffffff-ffff-ffff-ffff-ffffffffffff',
  'uuid:version-0': '00000000-0000-0000-0000-000000000001',
  'uuid:version-9': '11111111-1111-9111-8111-111111111111',
  'uuid:other-variant': '11111111-1111-1111-1111-111111111111',
  'uuid:braces': '{0f8fad5b-d9cb-469f-a165-70867728950e}',
  'uuid:no-dashes': '0f8fad5bd9cb469fa16570867728950e',
  'uuid:newline': '0f8fad5b-d9cb-469f-a165-70867728950e\n',
  'date:day': '2026-02-28',
  'date:leap': '2024-02-29',
  'date:not-leap': '2026-02-29',
  'date:month-13': '2026-13-01',
  'date:short': '2026-2-8',
  'instant:z': '2026-02-28T10:00:00Z',
  'instant:ms': '2026-02-28T10:00:00.123456Z',
  'instant:no-seconds': '2026-02-28T10:00Z',
  'instant:no-offset': '2026-02-28T10:00:00',
  'instant:offset': '2026-02-28T10:00:00+02:00',
  'instant:offset-no-colon': '2026-02-28T10:00:00+0200',
  'instant:offset-hours': '2026-02-28T10:00:00+02',
  'instant:offset-99': '2026-02-28T10:00:00+99:99',
  'instant:offset-no-seconds': '2026-02-28T10:00+02:00',
  'instant:lower': '2026-02-28t10:00:00z',
  'instant:hour-24': '2026-02-28T24:00:00Z',
  'instant:bad-day': '2026-02-30T10:00:00Z',
  'email:plain': 'ana@example.test',
  'email:plus': "o'ana.b+tag@mail.example.test",
  'email:upper': 'ANA@EXAMPLE.TEST',
  'email:padded': ' ana@example.test ',
  'email:two-dots': 'ana..b@example.test',
  'email:dot-first': '.ana@example.test',
  'email:dot-last': 'ana.@example.test',
  'email:quote-last': "ana'@example.test",
  'email:no-tld': 'ana@localhost',
  'email:short-tld': 'ana@example.t',
  'email:cyrillic': 'ана@example.test',
  'email:cyrillic-domain': 'ana@пример.бг',
  'email:dash-domain': 'ana@-example.test',
  'email:dash-end': 'ana@example-.test',
  'email:address-literal': 'ana@[192.0.2.1]',
  'email:percent': 'ana%b@example.test',
  'decimal:0': '0',
  'decimal:12.5': '12.5',
  'decimal:12.345': '12.345',
  'decimal:-1.00': '-1.00',
  'decimal:.5': '.5',
  'decimal:1.': '1.',
  'decimal:comma': '1,50',
  'decimal:plus': '+1',
  'decimal:leading-zeros': '007.10',
};

const LENGTHS = [
  0, 1, 2, 3, 5, 6, 7, 9, 10, 12, 13, 14, 15, 16, 18, 19, 20, 21, 30, 31, 32, 33, 36, 37, 38, 39,
  40, 41, 46, 47, 48, 49, 59, 60, 61, 64, 65, 80, 81, 100, 101, 120, 121, 128, 129, 160, 161, 200,
  201, 254, 255, 256, 257, 300, 301, 320, 321, 400, 401, 500, 501, 1000, 1001, 1024, 1025, 2000,
  2001, 2048, 2049, 4000, 4001, 5000, 5001, 8000, 8001, 10_000, 10_001, 20_000, 20_001, 140_000,
  140_001, 1_048_576, 1_048_577,
];

const NUMBERS = [
  -1e300, -9_007_199_254_740_992, -366, -365, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 19,
  20, 21, 23, 24, 30, 31, 49, 50, 80, 81, 100, 101, 120, 121, 168, 169, 240, 241, 300, 365, 366,
  500, 501, 720, 721, 1439, 1440, 1441, 1989, 1990, 1999, 2000, 2019, 2020, 2100, 2101, 2999, 3000,
  3650, 3651, 10_000, 10_001, 10_080, 10_081, 100_000, 100_001, 1_000_000, 1_000_001, 20_971_520,
  20_971_521, 9_999_999_999, 10_000_000_000, 9_007_199_254_740_991, 9_007_199_254_740_992, 1e300,
];

/** List sizes around every limit in use, and one far over all of them. */
const COUNTS = [
  0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 20, 21, 28, 29, 40, 41, 50, 51, 100, 101, 200, 201, 500, 501,
  2000, 2001, 50_000,
];

/** Keys added to every object: unknown, badly shaped, numeric and the ones JavaScript gives a meaning. */
const KEYS = ['zz', 'Bad Key!', '', '7', '__proto__', 'constructor', 'hasOwnProperty'];

const isRow = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value as one line; JSON has no word for the values the schemas may let through. */
function textOf(value: unknown): string {
  if (value === ABSENT) return 'absent';
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value)))
    return String(value);
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner === undefined || inner === Infinity ? String(inner) : inner,
  );
}

/** An own key whatever its name is, as `JSON.parse` makes it. */
function setOwn(target: object, key: string | number, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

/** A copy of the sample with another value (or none) at the path. */
function replaced(sample: unknown, path: Path, value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value === ABSENT ? undefined : value;
  const copy: object = Array.isArray(sample)
    ? [...(sample as unknown[])]
    : { ...(sample as object) };
  const next = replaced((sample as Record<string | number, unknown>)[key], rest, value);
  if (rest.length === 0 && value === ABSENT) Reflect.deleteProperty(copy, key);
  else setOwn(copy, key, next);
  return copy;
}

function at(value: unknown, path: Path): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, key))
      return ABSENT;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

/** `undefined`: refused; else the value the schema put at the place. */
function outcome(place: Place, value: unknown): { at: unknown } | undefined {
  const result = place.schema.safeParse(replaced(place.sample, place.path, value));
  return result.success ? { at: at(result.data, place.path) } : undefined;
}

/** The accepted values of an ordered list as ranges, `1..100`; a run is broken by a refused value. */
function ranges(place: Place, candidates: readonly number[], toValue: (n: number) => unknown) {
  const runs: { first: number; last: number }[] = [];
  let open = false;
  for (const candidate of candidates) {
    const accepted = outcome(place, toValue(candidate)) !== undefined;
    const run = runs.at(-1);
    if (accepted && open && run) run.last = candidate;
    else if (accepted) runs.push({ first: candidate, last: candidate });
    open = accepted;
  }
  return runs
    .map(({ first, last }) => (first === last ? String(first) : [first, last].join('..')))
    .join(' ');
}

const isText = (name: string) => typeof VALUES[name] === 'string';

/** The accepted values by name; for a place that takes most texts, the texts it refuses instead. */
function valueLine(place: Place): string {
  const kept: string[] = [];
  const changed: string[] = [];
  const refused: string[] = [];
  for (const [name, value] of Object.entries(VALUES)) {
    const got = outcome(place, value);
    if (!got) refused.push(name);
    else if (textOf(got.at) === textOf(value)) kept.push(name);
    else changed.push(`${name} => ${textOf(got.at)}`);
  }
  const texts = kept.filter(isText);
  const refusedTexts = refused.filter(isText);
  if (texts.length <= refusedTexts.length) return [...kept, ...changed].join(', ');
  const except = refusedTexts.length > 0 ? ` except (${refusedTexts.join(', ')})` : '';
  return [`any text${except}`, ...kept.filter((name) => !isText(name)), ...changed].join(', ');
}

/** Sizes of text, numbers (also as text) and, for a list, of its items. */
function sizeLines(place: Place): string[] {
  const item = (at(place.sample, place.path) as unknown[] | undefined)?.[0];
  const measured: [string, string][] = [
    ['letters', ranges(place, LENGTHS, (n) => 'a'.repeat(n))],
    ['digits', ranges(place, LENGTHS, (n) => '1'.repeat(n))],
    ['padded letters', ranges(place, LENGTHS, (n) => ` ${'a'.repeat(n)} `)],
    ['email length', ranges(place, LENGTHS, (n) => `${'a'.repeat(n)}@b.test`.slice(-n))],
    ['numbers', ranges(place, NUMBERS, (n) => n)],
    ['numbers as text', ranges(place, NUMBERS, String)],
    ['items', ranges(place, COUNTS, (n) => new Array<unknown>(n).fill(item))],
  ];
  return measured.filter(([, text]) => text !== '').map(([name, text]) => `${name} ${text}`);
}

/** What happens to keys the sample does not have: kept, dropped or refused. */
function keyLine(place: Place, row: Record<string, unknown>): string {
  const some = Object.values(row)[0];
  return KEYS.map((key) => {
    const copy = { ...row };
    setOwn(copy, key, some);
    const got = outcome(place, copy);
    if (!got) return `${key || '(empty)'} refused`;
    return `${key || '(empty)'} ${at(got.at, [key]) === ABSENT ? 'dropped' : 'kept'}`;
  }).join(', ');
}

function manyKeys(place: Place, row: Record<string, unknown>): string {
  const some = Object.values(row)[0];
  return ranges(place, [0, 1, 20, 21, 100, 101, 1000], (n) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`k${'a'.repeat(Math.min(i, 49))}${String(i)}`, some]),
    ),
  );
}

/** The places inside a value: the first item of a list, every key of an object. */
function innerKeys(value: unknown): (string | number)[] {
  if (Array.isArray(value)) return [0];
  return isRow(value) ? Object.keys(value) : [];
}

function describePlace(place: Place): string[] {
  const value = at(place.sample, place.path);
  const name = place.path.length === 0 ? '(whole)' : place.path.join('.');
  const lines = [`${name}: ${valueLine(place) || 'nothing else'}`];
  for (const line of sizeLines(place)) lines.push(`  ${line}`);
  if (isRow(value)) {
    lines.push(`  keys ${keyLine(place, value)}`);
    const counts = manyKeys(place, value);
    if (counts) lines.push(`  key count ${counts}`);
  }
  for (const key of innerKeys(value))
    lines.push(...describePlace({ ...place, path: [...place.path, key] }));
  return lines;
}

/** The lines of one schema. Throws when the sample itself is refused: nothing would be pinned then. */
export function describeSchema(schema: Checked, sample: unknown): string {
  const result = schema.safeParse(sample);
  if (!result.success) throw new Error('the sample must be valid');
  const lines = describePlace({ schema, sample, path: [] });
  const output = textOf(result.data);
  return [`output ${output === textOf(sample) ? 'as sent' : output}`, ...lines].join('\n');
}
