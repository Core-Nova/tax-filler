// PV15: contracts/events/versions.yaml against the catalogue (contracts/asyncapi/events.yaml). Every channel needs a
// version, every version a channel, and each message's x-schema-version must equal its channel's number.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export const VERSIONS = 'contracts/events/versions.yaml';
export const CATALOGUE = 'contracts/asyncapi/events.yaml';

/** Problems found when comparing a parsed versions file with a parsed AsyncAPI catalogue. */
export function eventVersionProblems(versions, catalogue) {
  const table = versions?.events ?? {};
  const messages = catalogue?.components?.messages ?? {};
  const problems = [];
  const addresses = new Set();
  for (const channel of Object.values(catalogue?.channels ?? {})) {
    const address = channel.address;
    addresses.add(address);
    const version = table[address];
    if (!Number.isInteger(version) || version < 1) {
      problems.push(`${VERSIONS}: ${address} has no version`);
      continue;
    }
    for (const ref of Object.values(channel.messages ?? {})) {
      const name = String(ref.$ref ?? '')
        .split('/')
        .pop();
      const declared = messages[name]?.['x-schema-version'];
      if (declared !== version) {
        problems.push(
          `${CATALOGUE}: message ${name} on ${address} has x-schema-version ${declared}, expected ${version}`,
        );
      }
    }
  }
  for (const address of Object.keys(table)) {
    if (!addresses.has(address))
      problems.push(`${VERSIONS}: ${address} is not a channel of the catalogue`);
  }
  return problems;
}

function readYaml(root, file) {
  return parse(readFileSync(join(root, file), 'utf8'));
}

export function checkEventVersions(root) {
  return eventVersionProblems(readYaml(root, VERSIONS), readYaml(root, CATALOGUE));
}
