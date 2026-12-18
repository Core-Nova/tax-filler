// Layer checks of the "client app" type (CE03): the rules are in
// scripts/lib/dependency-cruiser/client-app.cjs; today's violations are in
// .dependency-cruiser-known-violations.json. Run: pnpm --filter <this app> depcruise
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  extends: '../../scripts/lib/dependency-cruiser/client-app.cjs',
};
