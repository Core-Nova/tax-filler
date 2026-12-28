# The Linux machine

Docker Engine, the image builds and the local k3s cluster run in one Linux machine. On Windows that is WSL 2, on Linux this
computer, on a Mac the virtual machine described here. `scripts/lib/linux-host.mjs` finds it (variable `TAXFILLER_LINUX`), so
every command is the same on all three.

| File                                               | What it is                                                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `taxfiller.yaml`                                   | The Mac's VM for [Lima](https://lima-vm.io): Ubuntu 24.04, 8 CPUs, 20 GiB memory, 200 GiB disk  |
| [`vm-provision.sh`](../../scripts/vm-provision.sh) | What is installed in it: Docker Engine with Compose, JDK 21, Python, Tesseract; Intel, AMD, ARM |
| [`vm-create.mjs`](../../scripts/vm-create.mjs)     | `pnpm vm:create`, `vm:start`, `vm:stop`, `vm:status`                                            |
| [`Brewfile`](../../Brewfile)                       | What the Mac itself needs                                                                       |

## On a Mac

Written for a MacBook Pro with M3 Pro, 36 GB memory and a 1 TB disk; any Mac with Apple silicon and macOS 13.5 or newer has the
same steps. **Not yet run on a real Mac**: the commands follow the documentation of Lima 2.3, everything inside the machine
is used every day on Windows, and every image and tool has an ARM build (`scripts/service-setup.test.mjs`).

```bash
brew bundle            # Node, uv, JDK 21, Tesseract, Lima, kubectl (Brewfile)
corepack enable
pnpm install
pnpm vm:create         # makes and starts the VM, installs Docker in it, checks it
pnpm setup             # data stores, databases, language data, browser for the tests
pnpm stack:up          # everything as containers, or: pnpm dev:stack, or: pnpm k8s:up
```

The first image build and the first Gradle build download a lot; later ones use the caches in the VM.

**Memory (36 GB).** The VM may take up to 20 GB. The other 16 GB are for macOS, the editor, Gradle and the browser.

| What runs                                                | Memory it reserves in the VM | Fits 20 GB |
| -------------------------------------------------------- | ---------------------------- | ---------- |
| data stores only (`infra:up`, services as Mac processes) | under 2 GB                   | yes        |
| all containers (`stack:up`)                              | about 7 GB                   | yes        |
| one cluster environment (`k8s:up`)                       | 8.6 GB                       | yes        |
| cluster: local-vm and dev                                | 14.2 GB                      | yes        |
| cluster: local-vm and prod                               | 18.3 GB                      | just       |
| containers and a cluster environment at once             | about 16 GB                  | yes        |

The cluster figures are `pnpm k8s:budget`, which assumes 20 GB on a Mac (`TAXFILLER_VM_GB` for another size). Stop what you do
not use: `pnpm stack:down`, `pnpm k8s:park <env>`.

**Disk.** The VM's disk grows to at most 200 GB as it is used; all images, volumes and build caches live there.

**Another size:** `pnpm vm:create -- --cpus 6 --memory 16 --disk 100` when creating it; later `pnpm vm:stop`,
`limactl edit taxfiller`, `pnpm vm:start`.

**Good to know**

- Only this repository is shared with the VM, writable, at the same path. A second clone or a git worktree in another folder
  is not visible there; add it with `limactl edit taxfiller` (`mounts`).
- Every port of the VM appears on `localhost` of the Mac by itself, 80 and 443 included. macOS uses port 5000 for the AirPlay
  Receiver; the image registry in the VM has the same number, which is no problem, because only the VM uses it.
- The VM keeps running when no command does (unlike WSL) and stops with the Mac. Start it with `pnpm vm:start`; Docker and k3s
  start with it. To start it at login: `limactl autostart enable taxfiller`.
- Deleting the VM deletes the local databases and files in it: `limactl delete taxfiller`. No script here does that.

**OrbStack instead of Lima:** set `TAXFILLER_LINUX=orb:taxfiller` in your shell profile, `brew install --cask orbstack`, then
the same `pnpm vm:create`. It is faster with files; commercial use needs a paid licence, which is why Lima is the default.
With another Docker on the Mac (Colima, Docker Desktop) and no cluster, set `TAXFILLER_LINUX=local`: the containers and the
image builds then use the `docker` of the Mac.

## On Windows and Linux

Windows: `wsl --install -d Ubuntu-24.04`, systemd on in `/etc/wsl.conf`, then `pnpm vm vm-provision.sh`. Not Docker Desktop.
Linux (Ubuntu 24.04): `pnpm vm vm-provision.sh` installs the same on this computer.

Check any of them with `pnpm vm vm-check.sh` and `pnpm setup:check -- --k8s`.

Back to [deploy](../README.md) · index: [docs/README.md](../../docs/README.md).
