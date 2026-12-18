# Installed as /etc/systemd/system/act-runner.service by scripts/vm-ci-runner.sh (Y05). Runs as the unprivileged user
# @CI_USER@, which has no kubeconfig and no Docker rights on the VM's own engine: the jobs reach only that user's rootless Docker.
[Unit]
Description=Gitea act_runner for tax-filler (Y05)
After=network-online.target user@@CI_UID@.service
Wants=network-online.target
Requires=user@@CI_UID@.service

[Service]
User=@CI_USER@
WorkingDirectory=@CI_HOME@/act
Environment=DOCKER_HOST=unix:///run/user/@CI_UID@/docker.sock
Environment=XDG_RUNTIME_DIR=/run/user/@CI_UID@
ExecStartPre=+/usr/local/lib/taxfiller-ci/ensure-hosts
ExecStart=/usr/local/bin/act_runner daemon --config @CI_HOME@/act/config.yaml
Restart=on-failure
RestartSec=10
# a job in flight gets time to finish on a stop (shutdown_timeout in the config is shorter)
TimeoutStopSec=240
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
