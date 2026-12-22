# Using the app on this computer

How to start the whole app on `localhost` and use it by hand: sign up, answer the interview, upload documents and
photos, and try the accountant and firm side. Everything runs on your machine; nothing needs Kubernetes, and the local
`prod`, `staging` and `dev` environments in the VM can stay parked (`pnpm k8s:park <env>`).

## Start

From the repository root, each in its own terminal:

1. Keep the Linux VM awake (Windows only; it shuts down about a minute after the last WSL command and takes the
   databases with it): `wsl -d Ubuntu-24.04 -- sleep infinity`
2. The data stores (PostgreSQL, Redis, NATS, the S3 store, Mailpit): `pnpm infra:up`
3. Every service, the BFF and the web app, with every feature switched on: `pnpm dev:stack -- --e2e`
   (the first start builds the Kotlin services, a few minutes; `-- --e2e --no-build` reuses the last build)
4. Optional, the staff admin panel: `pnpm --filter @taxfiller/admin dev`

Open **http://localhost:8082** once the web app says it is ready. Ctrl+C in the `dev:stack` terminal stops everything.
To check the start without clicking: `pnpm stack:smoke -- --keep` starts the same stack, waits for all 16 health
checks, runs the smoke tests and leaves the stack running.

The build uses the files in the folder as they are. If someone's unfinished work is in the folder and a service does
not start, run the stack from a clean copy of `main`: `git worktree add --detach ../tax-filler-main main`, then in that
folder `pnpm install` and `uv sync` in `services/document-service`, and start as above. Copy `dev-admins.env` into
that folder first: without it identity gives the staff accounts new passwords and writes them there.

## Addresses

| What                                                       | Address                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------- |
| The app (taxpayer, accountant, firm)                       | http://localhost:8082                                    |
| Admin panel (staff)                                        | http://localhost:8088                                    |
| E-mails the app sends (sign-up codes, resets, invitations) | http://localhost:8025 (Mailpit)                          |
| Uploaded files (S3 store)                                  | http://localhost:8333, `dev-s3-access` / `dev-s3-secret` |
| On a phone on the same network                             | `pnpm mobile:web` prints the address                     |

## Use it

- **Taxpayer:** Sign up on the start page. The confirmation code arrives in Mailpit (http://localhost:8025), not in a
  real mailbox. Then answer the interview, upload documents and review the prepared return.
- **Documents and photos:** PDF, JPEG or PNG, at most 20 MB each, up to 30 pages. Photos from a phone are fine (an
  iPhone browser sends JPEG). Other types (HEIC sent as a file, Word, ZIP, HTML) are refused. The scanner reads the
  text locally with Tesseract (Bulgarian and English); no file leaves the computer. A scan takes a few seconds; the
  document then shows its type and the values it found, each with how sure the reader is.
- **Accountant:** sign up a second account, ask for accountant access in the account screen, then approve it in the
  admin panel (staff sign-in from `dev-admins.env` in the repository root, git-ignored; the panel asks to set up a
  second factor on first sign-in).
- **Firm:** an approved accountant creates a firm and invites clients and staff; the invitations arrive in Mailpit.
  Firm files, the inbox, work, billing and reports are on in `--e2e` mode.
- **Text messages** go to a test receiver on port 18099 that only the end-to-end tests run; by hand they are not
  delivered anywhere.

## Start again from empty

`pnpm infra:reset`, then `pnpm infra:up`: deletes every local account, return and uploaded file. On the next start
`dev:stack` runs identity with the `dev` profile, which creates admin@, support@ and analyst@example.test again with
new random passwords in `dev-admins.env` (delete that file to get new passwords for existing accounts).

## When something does not start

- A service never answers: read its log in `.dev-logs/<name>.log` (written when started with `--logs`, as
  `stack:smoke` does) or its lines in the `dev:stack` terminal.
- `localhost:5432` refused: the VM went to sleep; start step 1 again, then `pnpm infra:up`.
- A port is taken: another stack is running (`pnpm stack:smoke -- --keep` prints how to stop the one it started).
- More: README, "Troubleshooting".
