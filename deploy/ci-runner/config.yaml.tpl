# act_runner configuration (Y05). scripts/vm-ci-runner.sh fills the @...@ values and writes it to ~/act/config.yaml of
# the runner user. Reference: the config.example.yaml of the pinned act_runner version (act_runner generate-config).
log:
  level: info

runner:
  file: .runner # the registration (uuid and token of THIS runner); mode 0600, never leaves the VM
  capacity: 1 # one job at a time: Gradle alone can take 3 GB of the VM's memory
  timeout: 3h
  shutdown_timeout: 3m
  insecure: false
  fetch_timeout: 5s
  fetch_interval: 2s
  # caches on the volume taxfiller-ci-cache (mounted below), outside the workspace so a clean checkout keeps them
  envs:
    GRADLE_USER_HOME: /ci-cache/gradle
    npm_config_store_dir: /ci-cache/pnpm-store
    UV_CACHE_DIR: /ci-cache/uv
    npm_config_cache: /ci-cache/npm
    # where the rootless daemon sees its own socket: scripts that start sibling containers (vm-scan-image.sh) mount it
    DOCKER_SOCK: /run/user/@CI_UID@/docker.sock
  labels:
    - 'ubuntu-latest:docker://@IMAGE@'
    - 'ubuntu-24.04:docker://@IMAGE@'

cache:
  enabled: true # the actions/cache server; setup-node, setup-uv and setup-gradle use it
  dir: ''
  host: ''
  port: 0
  external_server: ''

container:
  # host network of the runner's rootless daemon: the tests read localhost ports that `docker compose up` publishes
  network: host
  privileged: false
  options: '-v taxfiller-ci-cache:/ci-cache'
  # the workspace is bound to the same path on the daemon's side, so `docker run -v "$PWD:/src"` in a step (the scan
  # scripts) mounts the real checkout
  workdir_parent: @CI_HOME@/act/work
  bind_workdir: true
  valid_volumes:
    - taxfiller-ci-cache
    - /run/user/@CI_UID@/docker.sock
  docker_host: automount # the job's docker CLI talks to the runner's rootless daemon, never to the VM's engine
  force_pull: false # the image exists only in the runner's daemon
  force_rebuild: false

host:
  workdir_parent:
