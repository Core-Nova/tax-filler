# Everything a Mac needs to run and develop tax-filler: brew bundle   (then: corepack enable, pnpm vm:create, pnpm setup)
# Checked by pnpm setup:check. Docker, k3s and helm run in the Linux VM and are installed there (deploy/vm/README.md).
brew "git"
brew "node@22", link: true
brew "uv"             # Python for document-service
brew "tesseract"      # text recognition when document-service runs outside a container
brew "lima"           # the Linux VM
brew "kubernetes-cli" # optional: kubectl from the Mac
brew "jq"
brew "k6"             # optional: load tests
cask "temurin@21"     # JDK 21 for the Kotlin services
