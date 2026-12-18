// Layer checks for the "client app" type (docs/engineering/service-types.yaml, CE03). Both client apps
// (apps/client, apps/admin) extend this file from their .dependency-cruiser.cjs and cruise `src`.
// Layout (apps/client/SKILL.md): screens in src/app (and src/pages in the admin panel), features in
// src/features/<name>/{api,hooks,model,components}, shared code in src/{api,components,theme,i18n,platform}.
// Inside a feature: components -> hooks -> api -> model; model is a leaf. A feature uses another
// feature through its index.ts or its components only, never its api, hooks or model.
// Today's violations are listed in each app's .dependency-cruiser-known-violations.json and tolerated
// (`--ignore-known`); a new one fails. Regenerate the list only to remove entries:
// `pnpm --filter <app> depcruise:baseline`.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'Modules depend on each other in one direction only.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'feature-model-is-a-leaf',
      comment: 'A feature model (types, pure rules) never imports its api, hooks or components.',
      severity: 'error',
      from: { path: '^src/features/[^/]+/model/' },
      to: { path: '^src/features/[^/]+/(api|hooks|components)/' },
    },
    {
      name: 'feature-api-below-hooks',
      comment: 'A feature api (requests) never imports hooks or components.',
      severity: 'error',
      from: { path: '^src/features/[^/]+/api/' },
      to: { path: '^src/features/[^/]+/(hooks|components)/' },
    },
    {
      name: 'feature-hooks-below-components',
      comment: 'A hook never imports a component.',
      severity: 'error',
      from: { path: '^src/features/[^/]+/hooks/' },
      to: { path: '^src/features/[^/]+/components/' },
    },
    {
      name: 'feature-internals-are-private',
      comment:
        'A feature uses another feature through its index.ts or components, never its api, hooks or model.',
      severity: 'error',
      from: { path: '^src/features/([^/]+)/' },
      to: {
        path: '^src/features/[^/]+/(api|hooks|model)/',
        pathNot: '^src/features/$1/',
      },
    },
    {
      name: 'features-never-import-screens',
      comment: 'Screens (routes) compose features; a feature never imports a screen.',
      severity: 'error',
      from: { path: '^src/features/' },
      to: { path: '^src/(app|pages)/' },
    },
    {
      name: 'shared-code-never-imports-features',
      comment:
        'Shared code (api, components, theme, i18n, platform) sits below the features and screens.',
      severity: 'error',
      from: { path: '^src/(api|components|theme|i18n|platform)/' },
      to: { path: '^src/(features|app|pages)/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)__tests__/|\\.test\\.tsx?$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
