# Images from GHCR: pull Secret and cache (S14)

CI pushes the images to `ghcr.io/core-nova/tax-filler/<name>`. The repository is private, so the cluster needs a login to
pull them. Two independent parts, both run by the owner. **Nothing here is installed.**

| File                                          | What                                                           |
| --------------------------------------------- | -------------------------------------------------------------- |
| `ghcr-pull.env.example`                       | template of the git-ignored `ghcr-pull.env`: account and token |
| `proxy-config.yml.tpl`                        | configuration of the cache; the script fills in the login      |
| `../../../scripts/vm-k8s-ghcr-pull-secret.sh` | Secret `ghcr-pull` in `taxfiller-<env>`                        |
| `../../../scripts/vm-ghcr-proxy.sh`           | the cache container and the k3s mirror setting                 |
| `../../../scripts/ghcr-pull.test.mjs`         | offline tests with fake commands and a made-up token           |

Steps: [runbook, section 14](../../../docs/operations/runbook.md#14-images-from-ghcr-pull-secret-and-cache-s14).

## The token: read:packages and nothing else

- A **classic** personal access token with the single scope `read:packages` and an expiry date. ghcr.io does not accept
  fine-grained tokens; the script refuses one. Do not add `repo` (it opens the source code) or `write:packages` (it could
  replace the images prod runs).
- A classic token reads every package its account can read. Use a machine account whose only access is read on the
  packages of this repository, not the owner's account.
- One token serves the three environments and the cache. For a token per environment, point `GHCR_ENV_FILE` at another file.
- The CI job token (`GITHUB_TOKEN`) ends with its job and cannot be used here.

The script reads the env file as text (it is not executed), prints only the account name, and hands the token to `kubectl`
in a file of mode 600 that is deleted on exit. It applies on the server side, because a client-side apply would keep a
second copy of the token in an annotation. The Secret has the type `kubernetes.io/dockerconfigjson`; the generated overlays
name it in `imagePullSecrets`. It is not part of the sealed Secrets (S13) yet.

## The cache

Today `taxfiller-registry` (`registry:2`, `localhost:5000`, started by `scripts/vm-k8s-install.sh`) holds the images built in
the VM. It must stay pushable, and a registry in proxy mode refuses pushes, so the cache is a second container:

|         | `taxfiller-registry`                     | `taxfiller-ghcr-proxy`                          |
| ------- | ---------------------------------------- | ----------------------------------------------- |
| Address | `localhost:5000`                         | `127.0.0.1:5001`                                |
| Content | what `docker-build-all.sh --push` pushes | copies of what was pulled from ghcr.io, 14 days |
| Push    | yes                                      | refused                                         |
| Image   | `registry:2`                             | `registry:3.1.5` by digest, for amd64 and arm64 |

`mirror-on` adds `ghcr.io` to `/etc/rancher/k3s/registries.yaml` and restarts k3s (running pods stay). Image names in the
manifests do not change. When the cache does not answer, containerd asks ghcr.io itself, with the pull Secret, so the Secret is
needed with the cache as well. `vm-k8s-install.sh` keeps the setting when it runs again.

What to know before switching it on:

- The cache logs in with its own token and then serves **without a password**: every pod of the node can use an image it holds,
  whether or not its namespace has `ghcr-pull`. It listens on the loopback address only. That is fine on this one-owner machine;
  do not publish the port.
- All images from ghcr.io go through it, also third-party ones (Headlamp, Renovate, CloudNativePG).
- The layers take disk space in the Docker volume `taxfiller-ghcr-proxy`, beside the copy k3s keeps.
- The login is in `/etc/taxfiller/ghcr-proxy/config.yml` on the Linux host, readable by root only.

## Unverified

The cache has not been started: [verify] that ghcr.io serves a private package through it, and that k3s falls back to ghcr.io
when it is stopped (runbook section 14, step 5).
