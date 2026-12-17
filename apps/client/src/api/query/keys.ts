/**
 * Query keys. One convention for the whole app: `[feature, kind, ...parameters]`, so `invalidateQueries({ queryKey:
 * [feature] })` reaches everything of a feature and a key never collides with another feature's. Keys are built here and
 * only here; a hook or a mutation never writes a key array by hand.
 */

export type QueryKey = readonly unknown[];

export interface KeyFactory {
  /** Every query of the feature. */
  all: readonly [string];
  /** A kind of resource of the feature, narrowed by parameters (`['home', 'view']`, `['cases', 'list']`, ...). */
  of: (kind: string, ...parameters: unknown[]) => QueryKey;
}

export function keyFactory(feature: string): KeyFactory {
  return {
    all: [feature],
    of: (kind, ...parameters) => [feature, kind, ...parameters],
  };
}

const session = keyFactory('session');
const jurisdictions = keyFactory('jurisdictions');
const cases = keyFactory('cases');
const home = keyFactory('home');
const workspaces = keyFactory('workspaces');
const account = keyFactory('account');
const delegations = keyFactory('delegations');
const documents = keyFactory('documents');

export const queryKeys = {
  /** Everything: for sign-out and a workspace switch. */
  root: [] as QueryKey,
  session: { all: session.all, me: () => session.of('me') },
  jurisdictions: { all: jurisdictions.all, list: () => jurisdictions.of('list') },
  cases: {
    all: cases.all,
    list: () => cases.of('list'),
    detail: (id: string) => cases.of('detail', id),
  },
  home: { all: home.all, view: () => home.of('view') },
  workspaces: { all: workspaces.all, list: () => workspaces.of('list') },
  account: {
    all: account.all,
    sessions: () => account.of('sessions'),
    consents: () => account.of('consents'),
    signInMethods: () => account.of('sign-in-methods'),
  },
  delegations: {
    all: delegations.all,
    mine: () => delegations.of('mine'),
    clients: () => delegations.of('clients'),
  },
  documents: { all: documents.all, list: (caseId: string) => documents.of('list', caseId) },
} as const;
