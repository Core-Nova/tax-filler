// Kubernetes and YAML lint (CE08), beside the kubeconform step of `pnpm k8s:render`:
//   yamllint on the YAML of deploy/, infra/, .github/, flags/, config/ and the compose file (config in .yamllint.yaml),
//   kube-linter on the base manifests (config in .kube-linter.yaml).
// Both run on the Linux host. Generated overlays (scripts/k8s-gen-overlays.mjs) are not edited here: their findings
// sit in the baselines until the generator is fixed. Usage: node scripts/lint-k8s.mjs [--update]   (pnpm lint:k8s)
import { quoteAll, runLint, trackedFiles } from './lib/file-lint.mjs';

export const isYaml = (f) =>
  /\.ya?ml$/.test(f) &&
  /^(deploy|infra|\.github|flags|config)\/|^docker-compose[\w.-]*\.ya?ml$/.test(f);

/** Manifests for kube-linter: the base tree, not kustomization files or Helm values. */
export const isManifest = (f) =>
  /^deploy\/k8s\/base\/.+\.ya?ml$/.test(f) && !/(^|\/)kustomization\.ya?ml$/.test(f);

/** yamllint -f parsable prints `file:line:col: [level] message (rule)`. */
export const yamlFileOf = (line) => /^(.+?):\d+:\d+: \[/.exec(line)?.[1] ?? null;

/** kube-linter --format plain prints `file: (object: ...) message (check: ..., remediation: ...)`. */
export const kubeFileOf = (line) => /^(.+?): \(object: /.exec(line)?.[1] ?? null;

export const yamlSpec = {
  name: 'yamllint',
  tool: 'yamllint',
  files: () => trackedFiles(isYaml),
  command: (files) => `yamllint -c .yamllint.yaml -f parsable ${quoteAll(files)}`,
  fileOf: yamlFileOf,
};

export const kubeSpec = {
  name: 'kube-linter',
  tool: 'kube-linter',
  files: () => trackedFiles(isManifest),
  command: (files) =>
    `kube-linter lint --config .kube-linter.yaml --format plain ${quoteAll(files)}`,
  fileOf: kubeFileOf,
  failOn: /^Error: /m,
};

if (process.argv[1]?.endsWith('lint-k8s.mjs')) {
  const argv = process.argv.slice(2);
  const codes = [runLint(yamlSpec, argv), runLint(kubeSpec, argv)];
  process.exit(Math.max(...codes));
}
