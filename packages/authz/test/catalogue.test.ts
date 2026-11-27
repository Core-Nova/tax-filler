import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  CONDITIONS,
  DELEGATE_SCOPES,
  DENY_REASONS,
  PERMISSIONS,
  RELATIONSHIPS,
  ROLES,
  SERVICE_SETS,
  type Bundle,
  bundlePermissions,
  conditionOf,
  isPermission,
  permissionForScope,
} from '../src/index.js';

const SOURCE = new URL('../../../contracts/permissions/catalogue.yaml', import.meta.url);
const yamlCatalogue = parse(readFileSync(SOURCE, 'utf8')) as Record<
  string,
  Record<string, unknown>
>;
const allBundles: [string, Bundle][] = [...Object.entries(ROLES), ...Object.entries(RELATIONSHIPS)];

describe('generated catalogue', () => {
  it('loads with the same keys as the YAML', () => {
    expect(Object.keys(PERMISSIONS)).toEqual(Object.keys(yamlCatalogue.permissions ?? {}));
    expect(Object.keys(ROLES)).toEqual(Object.keys(yamlCatalogue.roles ?? {}));
    expect(Object.keys(DENY_REASONS)).toEqual(Object.keys(yamlCatalogue.denyReasons ?? {}));
  });

  it.each(allBundles)('bundle %s names only existing permissions and conditions', (_, bundle) => {
    expect(bundlePermissions(bundle).filter((p) => !isPermission(p))).toEqual([]);
    const conditions = Object.values(bundle.conditional);
    expect(conditions.filter((c) => !Object.hasOwn(CONDITIONS, c))).toEqual([]);
  });

  it('service sets and delegate scopes name existing permissions', () => {
    const named = [
      ...Object.values(SERVICE_SETS).flatMap((s) => s.permissions),
      ...Object.values(DELEGATE_SCOPES),
    ];
    expect(named.filter((p) => !isPermission(p))).toEqual([]);
  });

  it('the owner holds every user permission and no staff permission', () => {
    const userPermissions = Object.entries(PERMISSIONS)
      .filter(([, info]) => info.audience === 'user')
      .map(([key]) => key);
    expect([...RELATIONSHIPS.owner.permissions].sort()).toEqual(userPermissions.sort());
  });
});

describe('helpers', () => {
  it('maps grant scopes to permissions', () => {
    expect(permissionForScope('documents:write')).toBe('document.upload');
    expect(permissionForScope('flags:read')).toBeUndefined();
  });

  it('reports the condition of a conditional permission', () => {
    expect(conditionOf(ROLES.ADMIN, 'admin.rulepacks.publish')).toBe('secondApprover');
    expect(conditionOf(ROLES.ADMIN, 'usage.read')).toBeUndefined();
  });
});
