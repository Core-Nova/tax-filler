// Waits until Argo CD reports the release of an environment as deployed (S16, S21): the GitHub commit status
// argocd/taxfiller-<env>-apps, on the commit that changed deploy/k8s/releases/<env>.json or on a later one of main (Argo CD
// syncs the newest commit). Used by .github/workflows/environment-tests.yml; env: GITHUB_TOKEN, GITHUB_REPOSITORY.
//   node scripts/ci-wait-deployed.mjs <dev|staging> [--minutes 20]
// Output `deployed`: true, or false for dev when nobody synced it in time. staging fails then, and any failed sync does.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const POLL_SECONDS = 20;

/** The newest statement of the context in `statuses` ([{context, state, updated_at}] of all candidate commits). */
export function deployState(statuses, context) {
  const mine = statuses.filter((status) => status.context === context);
  mine.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  return mine[0]?.state ?? 'pending';
}

/** What a finished wait means: {deployed} for the workflow, or an error. */
export function verdict(env, state) {
  if (state === 'success') return { deployed: true };
  if (state === 'pending' && env === 'dev') return { deployed: false };
  if (state === 'pending') throw new Error(`Argo CD has not deployed ${env} in time`);
  throw new Error(`Argo CD reports ${state} for ${env}`);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** The commit of main that brought the release file, and the ones after it, newest first. */
function candidateCommits(env) {
  git('fetch', '--quiet', 'origin', 'main');
  const file = `deploy/k8s/releases/${env}.json`;
  // --first-parent: the merge commit of a release, not the commit on its branch
  const release = git('log', '-1', '--first-parent', '--format=%H', 'origin/main', '--', file);
  if (!release) throw new Error(`${file} does not exist: nothing was released to ${env}`);
  const later = git('rev-list', '--first-parent', `${release}..origin/main`).split('\n');
  return [...later.filter(Boolean), release];
}

async function statusesOf(commit) {
  const url = `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/commits/${commit}/status`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  });
  if (!response.ok) throw new Error(`commit status: HTTP ${response.status}`);
  return (await response.json()).statuses;
}

async function main([env, flag, value]) {
  if (!['dev', 'staging'].includes(env))
    throw new Error('usage: ci-wait-deployed.mjs <dev|staging> [--minutes 20]');
  const deadline = Date.now() + (flag === '--minutes' ? Number(value) : 20) * 60_000;
  let state = 'pending';
  while (state === 'pending' && Date.now() < deadline) {
    const statuses = await Promise.all(candidateCommits(env).slice(0, 30).map(statusesOf));
    state = deployState(statuses.flat(), `argocd/taxfiller-${env}-apps`);
    if (state === 'pending') await new Promise((done) => setTimeout(done, POLL_SECONDS * 1000));
  }
  const { deployed } = verdict(env, state);
  if (!deployed) console.log(`::notice::${env} was not synced in time; its tests are skipped`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `deployed=${deployed}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
