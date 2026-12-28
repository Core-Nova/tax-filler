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
   (the first start builds the Kotlin services, a few minutes; `-- --e2e --no-build` reuses the last build).
   `--e2e` turns on the services' flags (their `*_FLAGS_ENABLED` variables) and has admin-service switch on, for
   everyone, every flag the web app and the BFF read from it (`client: true` in `flags/registry.yaml`: the firm
   workspace frame, the client portal, the accountant screens, help). New client flags are covered without an edit.
   Two stay off because they put something in front of every page: the cookie banner (`cookies.consent_banner`) and
   the "updated terms" screen (`account.consent_gate`). A flag that already has a value in the admin panel keeps it
   (the seed only fills in flags nobody has set; it is listed as `dev-seed` in the flag's history). The seed runs only
   in admin-service's `dev` profile and never for the environment `prod`
   ([services/admin-service/SKILL.md](../../services/admin-service/SKILL.md), "Development flags").
4. Optional, the staff admin panel: `pnpm --filter @taxfiller/admin dev`

**Or as containers, with nothing to build by hand:** `pnpm stack:up -- --e2e` instead of steps 2 to 4. It starts the data stores,
every service, the web app and the admin panel as Docker containers, waits until each is healthy and prints the addresses,
which are the same as below. The first time it builds the images (about 20 minutes, less later). Stop it with
`pnpm stack:down`; `pnpm stack:logs -- <name>` shows a service's output. Accounts and files are shared with `dev:stack`, but only
one of the two can run at a time. On a Mac, create the Linux VM first: [deploy/vm/README.md](../../deploy/vm/README.md).

Open **<http://localhost:8082>** once the web app says it is ready. Ctrl+C in the `dev:stack` terminal stops everything.
To check the start without clicking: `pnpm stack:smoke -- --keep` starts the same stack, waits for all 16 health
checks, runs the smoke tests and leaves the stack running.

The build uses the files in the folder as they are. If someone's unfinished work is in the folder and a service does
not start, run the stack from a clean copy of `main`: `git worktree add --detach ../tax-filler-main main`, then in that
folder `pnpm install` and `uv sync` in `services/document-service`, and start as above. Copy `dev-admins.env` into
that folder first: without it identity gives the staff accounts new passwords and writes them there.
Copy `services/document-service/tessdata` too (or run `pnpm ocr:data` there): it is git-ignored as well, and without it
no photo or scan can be read.

## Addresses

| What                                                       | Address                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| The app (taxpayer, accountant, firm)                       | <http://localhost:8082>                                    |
| Admin panel (staff)                                        | <http://localhost:8088>                                    |
| E-mails the app sends (sign-up codes, resets, invitations) | <http://localhost:8025> (Mailpit)                          |
| Uploaded files (S3 store)                                  | <http://localhost:8333>, `dev-s3-access` / `dev-s3-secret` |
| On a phone on the same network                             | `pnpm mobile:web` prints the address                       |

## Use it

- **Taxpayer:** Sign up on the start page. The confirmation code arrives in Mailpit (<http://localhost:8025>), not in a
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

## Individual client journey

A person with no accountant signs up on a firm's public page and is taken through her return with that firm. `pnpm dev:stack -- --e2e`
switches on the services' flags for it (`portal.public_page`, `portal.self_signup`, `portal.questionnaire`, `portal.return_documents`,
`portal.journey`, `portal.return_summary`, `portal.notices_page`, `billing.invoice_notice`, and `privacy.taxpayer_keys` in
filing-service for her sealed answers) and gives identity, practice-service and work-service the development secrets of their
machine clients. The client flags the web app and the BFF read from admin-service (the `portal.*` screens) are switched on
by the same `--e2e` start (step 3 above); the first start of the BFF picks them up within 30 s. Then:

1. As the firm partner (an approved accountant with a firm, see Firm above), open Settings, tab Portal (<http://localhost:8082/firm/settings/portal>), card Public page: choose the services, set an
   address (slug) and open the page.
2. In another browser profile open `http://localhost:8082/firms/<slug>`, sign up with a
   made-up address, and take the verification link from Mailpit (<http://localhost:8025>).
3. She lands in the firm's Onboarding as a lead "self sign-up (public page)"; draft the individual proposal on her client page (card Individual proposal) and send
   it. She signs it in her portal, answers the questionnaire and sees her steps on the Home.

Details, flag table and the API test of this walk: [packages/e2e/README.md](../../packages/e2e/README.md), "Individual client journey".

## Start again from empty

`pnpm infra:reset`, then `pnpm infra:up`: deletes every local account, return and uploaded file. On the next start
`dev:stack` runs identity with the `dev` profile, which creates admin@, support@ and `analyst@example.test` again with
new random passwords in `dev-admins.env` (delete that file to get new passwords for existing accounts).

## When something does not start

- A service never answers: read its log in `.dev-logs/<name>.log` (written when started with `--logs`, as
  `stack:smoke` does) or its lines in the `dev:stack` terminal.
- `localhost:5432` refused: the VM went to sleep; start step 1 again, then `pnpm infra:up`.
- A port is taken: another stack is running (`pnpm stack:smoke -- --keep` prints how to stop the one it started).
- More: README, "Troubleshooting".
