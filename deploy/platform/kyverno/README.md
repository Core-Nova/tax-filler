# Kyverno policies (Y11)

Admission policy for the cluster: what may run in the tax-filler namespaces. Kyverno 1.20.0 (Helm chart 3.10.0),
installed by a script the owner runs, never by Argo CD (like Gitea, Headlamp and the PriorityClasses). Nothing here is
installed in the running cluster yet: the policies were validated against the rendered manifests with the Kyverno CLI,
and the install was tried in a throwaway k3s container that was removed afterwards.

## What is checked

| Policy (file in `policy-src/`)                      | Rule                                                                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tf-disallow-latest-tag` (`image-tags`)             | every image has a tag other than `latest`, or a digest; init containers too; `localhost:5000/x` is untagged       |
| `tf-restrict-image-registries` (`image-registries`) | `localhost:5000/taxfiller/*`, our GHCR, or a named upstream image (list in the file; mirror it and drop it later) |
| `tf-require-resources` (`resources`)                | cpu and memory requests and a memory limit on every container (a CPU limit is not required: it only throttles)    |
| `tf-pod-security` (`pod-security`)                  | runAsNonRoot (pod or container), allowPrivilegeEscalation false, not privileged, readOnlyRootFilesystem, drop ALL |
| `tf-verify-image-signatures` (`verify-images`)      | cosign signature of every image of ours; **Audit everywhere** (see "Image signatures")                            |

Pod Security Admission (`restricted`, enforced in staging and prod) overlaps with the non-root, escalation and
capability rules; Kyverno adds the read-only root file system, the same set in dev (where PSA only warns), a message that
names the container, and a report per resource.

The policies are `policies.kyverno.io/v1` `ValidatingPolicy` (CEL). Kyverno 1.20 removed the legacy `kyverno.io/v1`
`ClusterPolicy`, so none is used. Ephemeral (debug) containers are not checked.

## Mode per environment

Policies are cluster-wide and the cluster is one k3s, so the environment is chosen by namespace. The generator
(`scripts/k8s-gen-overlays.mjs`, `policyMode` in its environment table, `pnpm k8s:gen`) turns each file in `policy-src/`
into `policies/<file>`: an Audit policy for `taxfiller-dev(-data)`, `taxfiller`, `taxfiller-data` (local-vm), `gitea` and
`headlamp`, and a policy `<name>-enforce` with `validationActions: [Deny]` for `taxfiller-staging(-data)` and
`taxfiller-prod(-data)`. The image-signature source is marked `# @@AUDIT_ONLY@@` and stays Audit in all of them.
Edit `policy-src/` and the generator, never `policies/` (`pnpm k8s:gen -- --check`, run by `k8s:check`, finds drift).
Audit results are PolicyReports: `kubectl get policyreport -A`, and the policy status in Headlamp.

Failure policy is `Ignore` and `forceFailurePolicyIgnore` is on (values.yaml): if Kyverno is down, pods still start
(fail open). One node, 15 GB: an outage is more likely than an attack that waits for it.

## Install

```bash
pnpm vm vm-k8s-kyverno.sh                  # helm (pinned, checked by SHA-256), Kyverno chart (pinned, SHA-256), then the policies
pnpm vm vm-k8s-kyverno.sh --policies-only  # only `kubectl apply -k deploy/platform/kyverno`
```

Applying to the cluster that runs prod starts denying non-compliant pods there at once. Run the offline check first.

## Checks without a cluster

```bash
pnpm k8s:policy:test    # kyverno test: tests/<policy>/ has good and bad Pods in the Deny namespace (taxfiller-prod),
                        # the Audit namespace (taxfiller-dev) and outside the scope (kube-system), and tests/exceptions/
pnpm k8s:policy:check   # kyverno apply: the policies against `kubectl kustomize` of dev, staging, prod, local-vm, gitea, headlamp
```

Both run the Kyverno CLI image `reg.kyverno.io/kyverno/kyverno-cli:v1.20.0` in the VM (Docker Engine, not Docker
Desktop). `check` exits 1 when a rendered workload violates a policy in any environment, whatever its mode: the
manifests are meant to pass everywhere. It leaves out `verify-images` (the CLI cannot resolve digests offline). Controllers
(Deployment, StatefulSet, Job, ...) are checked through Kyverno's autogeneration from the Pod rules.

## Exceptions

A `PolicyException` (`policies.kyverno.io/v1`, in namespace `kyverno`, the only one Kyverno honours: values.yaml) names the
policy, one workload and the reason; `spec.expiresAt` is the expiry (an expired exception stops applying). Shape in
`tests/exceptions/exception.yaml`. Put real ones in `exceptions/exceptions.yaml`, add `exceptions` to `kustomization.yaml`
(as a folder with its own kustomization) and every exception needs: the reason in the annotation `reason`, a name that
says what and why, an `expiresAt` date and an item on the to-do list that removes the cause. There are none today: every
workload in every rendered environment passes (see the Y11 report in the design document). Not in scope, so not excepted:
namespaces `kube-system`, `kyverno`, `argocd`, `cert-manager`, `ingress-nginx` (third-party pods we do not render or
own).

## Image signatures

`tf-verify-image-signatures` (ImageValidatingPolicy) is written and **Audit everywhere** because nothing signs images yet.
Signing needs:

1. A cosign key pair made once by the owner (`cosign generate-key-pair`); the private key stays out of git and in the
   build's secret store.
2. The build signs each pushed image by digest: `cosign sign --key cosign.key --allow-insecure-registry
localhost:5000/taxfiller/<name>@<digest>` (a step in `scripts/docker-build-all.sh --push`, plus the digest pins of
   `deploy/k8s/releases/prod.json`: signatures belong to digests, and the manifests name `:dev` tags).
3. The public key as ConfigMap `kyverno/cosign-public-key`, key `cosign.pub` (`kubectl -n kyverno create configmap
cosign-public-key --from-file=cosign.pub`).
4. Plain HTTP to the registry for the admission controller: `features.registryClient.allowInsecure` (set in values.yaml).
5. Then switch the policy on per environment: remove the `@@AUDIT_ONLY@@` marker so the generator writes the Deny copy for
   staging and prod too, and set `required` images to digests.

A local registry has no transparency log, so the policy checks the key only (`insecureIgnoreTlog`). Images of GHCR are signed
without a key by `.github/workflows/images.yml` once the repository variable `SIGN_IMAGES` is `keyless` (S07; off, because the
public log then names this private repository); the policy asks for a certificate of that workflow on `main`. The packages are
private, so Kyverno also needs a pull Secret in its own namespace, named in `spec.credentials.secrets` [verify]. Kyverno evaluates image
verification at admission only, so Audit results appear for pods created after the policy exists, not for running ones.
The CEL attestor key expression and registry access were not exercised against real signatures.
