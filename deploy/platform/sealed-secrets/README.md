# Sealed Secrets: environment Secrets from git (S13)

Bitnami Sealed Secrets controller 0.41.2 (Helm chart `sealed-secrets` 2.22.0). The env files of an environment
(`secrets.env`, `app-secrets.env`, `nats-secrets.env`, git-ignored) are encrypted with the controller's public certificate
into SealedSecret manifests that can be committed; only the controller in the cluster can turn them back into Secrets.
**Repository part built and tested offline; not installed, and switched off for every environment.** Until the owner
switches over, Secrets are still made by hand with `scripts/vm-k8s-env-secrets.sh` and `scripts/vm-k8s-apps.sh`. The
operation guide is [runbook section 5.6](../../../docs/operations/runbook.md#56-sealed-secrets-s13).

| File                                                        | What                                                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `values.yaml`                                               | chart values: one replica (10m CPU and 32 Mi requested, 128 Mi limit), restricted security context, key renewal 30 days |
| `namespace.yaml`, `kustomization.yaml`                      | namespace `sealed-secrets`, Pod Security `restricted`                                                                   |
| `pub-cert.pem`                                              | NOT YET: the controller's public certificate, written by `--cert` after the install (public, commit it)                 |
| `scripts/vm-k8s-sealed-secrets.sh`                          | owner: install the controller, install `kubeseal`, fetch the certificate, back up and restore the keys                  |
| `scripts/vm-k8s-seal-secrets.sh`                            | env files of one environment into SealedSecrets (offline with `--cert`)                                                 |
| `scripts/vm-k8s-secrets-compare.sh`                         | read-only: does each live Secret equal its env file (key names only in the output)                                      |
| `scripts/lib/sealed-secrets-map.sh`                         | which Secret comes from which env file and goes into which sealed file                                                  |
| `deploy/k8s/overlays/<env>/{data,apps}/sealed-secrets.yaml` | MADE BY THE SCRIPT, committed; listed by the overlay only with `sealedSecrets: true` (none today)                       |
| `deploy/k8s/overlays/local-vm/sealed-secrets.yaml`          | the same for local-vm (hand-kept overlay: replaces its `secretGenerator`, see the runbook)                              |

## What is sealed

One SealedSecret per Secret the current scripts create, same names, namespaces and keys (strict scope: a SealedSecret
decrypts only under its own name and namespace, so the namespaces are written into it and the overlay's namespace setting
does not change them):

| Secret             | From               | Namespaces (dev, staging, prod)              | local-vm                      |
| ------------------ | ------------------ | -------------------------------------------- | ----------------------------- |
| `data-credentials` | `secrets.env`      | `taxfiller-<env>-data` and `taxfiller-<env>` | `taxfiller-data`, `taxfiller` |
| `nats-credentials` | `nats-secrets.env` | `taxfiller-<env>-data` and `taxfiller-<env>` | `taxfiller-data`, `taxfiller` |
| `app-credentials`  | `app-secrets.env`  | `taxfiller-<env>`                            | `taxfiller`                   |

The env file is read the way `kubectl create secret --from-env-file` reads it (blank lines and `#` comments skipped). The
script refuses a line without `=` and a key given twice, as kubectl does. A Secret added to `vm-k8s-env-secrets.sh` must be
added to `scripts/lib/sealed-secrets-map.sh` too. The optional webhook Secrets (`billing-payments`, `conversation-inbound`,
`practice-esign`, runbook 5.1) are not created by any script today and are not sealed.

Each generated Secret carries two annotations through the SealedSecret's template:
`sealedsecrets.bitnami.com/managed: "true"` (later changes of the SealedSecret may replace it) and
`sealedsecrets.bitnami.com/skip-set-owner-references: "true"` (deleting a SealedSecret, by a roll-back or an Argo CD prune,
leaves its Secret in place; a Secret that should go is deleted by hand). The overlay gives every SealedSecret the Argo CD
sync wave -1, so it is decrypted before the first Deployment (wave 0). Argo CD's project keeps refusing plain `Secret`
objects (`deploy/argocd/apps/appproject.yaml`); `SealedSecret` (group `bitnami.com`) is allowed by it already.

## Safety of the sealing script

- The plain Secret exists only in a pipe into `kubeseal`; no value is printed, written to disk or passed as an argument.
- It writes a file only when every document of `kubeseal`'s output is a `SealedSecret` (the count must match) and no value
  of the env files (12 characters or longer) appears in it, plain or base64. Otherwise it stops and writes nothing.
- Missing env file: stops (it never invents values; run `vm-k8s-env-secrets.sh` first). A key the `.example` has and the
  file lacks is named as a warning.

## Pin the downloads (before the first install)

`scripts/vm-k8s-sealed-secrets.sh` checks the chart and the `kubeseal` archive by SHA-256 and refuses while the pins are
empty. They are not filled in yet because computing them means downloading the files; the owner does it once:

1. From the GitHub release `v0.41.2` of `bitnami-labs/sealed-secrets`, take the line for `kubeseal-0.41.2-linux-amd64.tar.gz`
   from `sealed-secrets_0.41.2_checksums.txt` (optionally verify the archive's `.sig` with the release's `cosign.pub`).
2. From the release `helm-v2.22.0`, download `sealed-secrets-2.22.0.tgz` and run `sha256sum` on it; compare with
   `helm pull sealed-secrets --repo https://bitnami-labs.github.io/sealed-secrets --version 2.22.0` (same file, same sum).
3. Write both into `CHART_SHA256` and `KUBESEAL_SHA256` in the script (or pass them as environment variables once).

## Checks without a cluster

```bash
node --test scripts/sealed-secrets.test.mjs   # argument handling, mapping env file -> Secret, refusals, compare, generator opt-in
pnpm lint:shell                               # after the scripts are tracked by git
```

The test seals made-up env files with a fake `kubeseal`; one more test seals with the real `kubeseal` against a throwaway
self-made certificate and is skipped (with the reason) where `kubeseal` is not installed, which is the case on the Windows
host and in the VM today. The generator's opt-in output was rendered with `kubectl kustomize` (prod, fake sealed files): the
five SealedSecrets keep their namespaces and get the wave -1 annotation and the environment label.

## Back up the keys

The private keys are Secrets in namespace `sealed-secrets` labelled `sealedsecrets.bitnami.com/sealed-secrets-key`. Without
them no SealedSecret in git can be decrypted again: every environment must then be re-sealed from its env files against
the new controller's certificate. The env files stay the source of the values; if they were lost too, the database
passwords and the field-encryption keys (and the data sealed with them) are gone. Keep both backed up. Back the keys up:

- right after the install,
- after every key renewal (a new key every 30 days, `keyrenewperiod: 720h`; old keys are kept and still decrypt),
- before any cluster rebuild (`pnpm k8s:down`, a new VM).

```bash
pnpm vm vm-k8s-sealed-secrets.sh --backup ~/sealed-secrets-keys-$(date +%Y%m%d).yaml   # outside the repository, mode 600
```

Then move the file into the password manager (as an attachment) and delete it from the VM. The script refuses a path inside
the repository and an existing file. Never paste it into chat, a ticket or a commit.

Restore (new cluster, or the key Secret was deleted): `pnpm vm vm-k8s-sealed-secrets.sh --restore <file>`; it applies the
keys and restarts the controller, which loads keys only at start. On a new cluster restore the keys before or right after
installing the controller and before Argo CD syncs the environments; a controller that started without them makes a new key
that cannot decrypt the committed files (restore, then the restart picks the old keys up).

## Not verified until the first live run

Nothing here has run in a cluster: the controller start under Pod Security `restricted` and the `taxfiller-platform`
priority class; that `skip-set-owner-references` and `managed` set through the template behave as described above (the
upstream documentation describes both); the takeover of an existing hand-made Secret; the Bitnami image location
`docker.io/bitnami/sealed-secrets-controller:0.41.2` (the chart default; Bitnami moved many images in 2025); and Kyverno:
the namespace `sealed-secrets` is not in `KYVERNO_EXTRA_AUDIT` of `scripts/k8s-gen-overlays.mjs` and the image is not in
`deploy/platform/kyverno/policy-src/image-registries.yaml`, so no policy covers the controller today (add both when it is
installed).
