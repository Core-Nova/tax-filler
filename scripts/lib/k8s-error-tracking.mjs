// Assertions on the BUILT manifests (kubectl kustomize output) of an environment generated with `errorTracking: true`
// (OP01; `pnpm k8s:render -- --error-tracking`). They look at objects, not at generator strings.
import { parseAllDocuments } from 'yaml';

export const LABEL = 'taxfiller.io/error-reports';
const SECRET = 'app-credentials';

/** The objects of a multi-document YAML text. */
export function parseObjects(yaml) {
  return parseAllDocuments(yaml)
    .map((d) => d.toJS())
    .filter(Boolean);
}

const find = (objects, kind, name) =>
  objects.find((o) => o.kind === kind && o.metadata?.name === name);

/** The container of a Deployment: its env entries by name (a name more than once is a defect). */
function envOf(deployment) {
  return deployment?.spec?.template?.spec?.containers?.[0]?.env ?? [];
}

function checkEnvVar(deployment, name, expect, problems) {
  const found = envOf(deployment).filter((e) => e.name === name);
  const who = deployment.metadata.name;
  if (found.length !== 1) {
    problems.push(`${who}: ${name} appears ${found.length} times (expected once)`);
    return;
  }
  const [v] = found;
  if (expect.key) {
    const ref = v.valueFrom?.secretKeyRef;
    const ok = ref?.name === SECRET && ref.key === expect.key && ref.optional === true && !v.value;
    if (!ok) problems.push(`${who}: ${name} is not the optional key ${SECRET}/${expect.key}`);
  } else if (v.value !== expect.value) {
    problems.push(`${who}: ${name} is "${v.value}", expected "${expect.value}"`);
  }
}

function checkWorkload(objects, service, expectedDsnKey, envName, problems) {
  const d = find(objects, 'Deployment', service);
  if (!d) {
    problems.push(`${service}: no Deployment in the built manifests`);
    return null;
  }
  checkEnvVar(d, 'ERROR_TRACKING_DSN', { key: expectedDsnKey }, problems);
  checkEnvVar(d, 'ERROR_TRACKING_ENVIRONMENT', { value: envName }, problems);
  return d;
}

function checkKotlin(objects, service, flagsVar, ctx, problems) {
  const d = checkWorkload(objects, service, ctx.kotlinKey, ctx.envName, problems);
  if (!d) return;
  if (d.spec.template.metadata?.labels?.[LABEL] !== 'true') {
    problems.push(`${service}: pod label ${LABEL}=true missing`);
  }
  if (!flagsVar) return;
  const config = find(objects, 'ConfigMap', `${service}-config`);
  const flags = String(config?.data?.[flagsVar] ?? '')
    .split(',')
    .filter(Boolean);
  for (const want of ['ops.error_reporting', ...ctx.baseFlags(service, flagsVar)]) {
    if (!flags.includes(want))
      problems.push(`${service}: ${flagsVar} lacks ${want} (is "${flags}")`);
  }
  if (config?.data?.TAXFILLER_ENVIRONMENT !== ctx.envName) {
    problems.push(`${service}: TAXFILLER_ENVIRONMENT is not ${ctx.envName}`);
  }
}

/** Every patch target of the overlay's kustomization (an object with kind and name) must exist in the built output. */
export function checkPatchTargets(kustomization, objects) {
  const problems = [];
  for (const p of kustomization.patches ?? []) {
    const { kind, name } = p.target ?? {};
    if (!kind || !name) continue;
    if (!find(objects, kind, name))
      problems.push(`patch targets ${kind}/${name}, not in the built manifests`);
  }
  return problems;
}

/** Checks one built environment; `ctx` has envName, kotlin (service -> flags variable), workers, kotlinKey,
 *  bffKey, documentKey and baseFlags(service, var). Returns the list of problems (empty = fine). */
export function checkBuilt(objects, ctx) {
  const problems = [];
  // the BFF takes its environment name from FLAGS_ENVIRONMENT, so only its DSN is added
  const bff = find(objects, 'Deployment', 'bff');
  if (bff) checkEnvVar(bff, 'ERROR_TRACKING_DSN', { key: ctx.bffKey }, problems);
  else problems.push('bff: no Deployment in the built manifests');
  for (const w of ['document-service', ...ctx.workers]) {
    const d = checkWorkload(objects, w, ctx.documentKey, ctx.envName, problems);
    // the label GlitchTip's NetworkPolicy selects for these pods
    const labels = d?.spec.template.metadata?.labels ?? {};
    const selected =
      w === 'document-service' ? labels.app === w : 'taxfiller.io/scan-country' in labels;
    if (d && !selected) problems.push(`${w}: pod labels do not match GlitchTip's NetworkPolicy`);
  }
  if (bff && bff.spec.template.metadata?.labels?.app !== 'bff')
    problems.push('bff: pod label app=bff missing');
  for (const [service, flagsVar] of Object.entries(ctx.kotlin)) {
    checkKotlin(objects, service, flagsVar, ctx, problems);
  }
  return problems;
}
