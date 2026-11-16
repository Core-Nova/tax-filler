// BFF layers (docs/engineering/code-guidelines.md section 1): routes -> services -> clients.
// The layers live in src/routes, src/services, src/clients, src/schemas, src/models and src/config.
// While src/ is still flat the rules match nothing; they start to bite as files move into folders.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'services-not-from-routes',
      comment: 'A service never imports a route (controller).',
      severity: 'error',
      from: { path: '^src/services/' },
      to: { path: '^src/routes/' },
    },
    {
      name: 'clients-not-from-routes-or-services-upward',
      comment: 'A client (upstream call) never imports a service or a route.',
      severity: 'error',
      from: { path: '^src/clients/' },
      to: { path: '^src/(services|routes)/' },
    },
    {
      name: 'routes-only-through-services',
      comment: 'A route calls services, never a client directly.',
      severity: 'error',
      from: { path: '^src/routes/' },
      to: { path: '^src/clients/' },
    },
    {
      name: 'schemas-and-models-are-leaves',
      comment: 'DTO schemas and domain models depend on no other layer.',
      severity: 'error',
      from: { path: '^src/(schemas|models)/' },
      to: { path: '^src/(routes|services|clients)/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
