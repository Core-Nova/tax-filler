# Configuration of the pull-through cache for ghcr.io (S14). scripts/vm-ghcr-proxy.sh fills in the @...@ marks and writes the
# result, readable by root only, to the Linux host; the filled-in file is never in the repository.
version: 0.1
log:
  level: warn
storage:
  filesystem:
    rootdirectory: /var/lib/registry
  delete:
    enabled: true
http:
  addr: :5000
  secret: '@HTTP_SECRET@'
proxy:
  remoteurl: https://ghcr.io
  username: '@USER@'
  password: '@TOKEN@'
  ttl: 336h
