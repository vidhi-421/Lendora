# Lendora private release checklist

This is a single Next.js service with Payload route handlers. Use the Node version pinned
in .mise.toml or a supported newer Node 24 patch, pnpm with the committed lockfile,
and Poppler (pdftoppm) on PATH for local OCR. Install from a reviewed checkout using
pnpm install --frozen-lockfile. Build with npm run build. Verify separately with
node node_modules/typescript/bin/tsc --noEmit --incremental false and npm run test:offline.

## Private repository

Review git status --short --untracked-files=all and git check-ignore .env.local
lendora-local.db lendora-reminders.db. Stage only reviewed source, configuration,
documentation and synthetic tests. Run a secret scanner on the staged content.
Never publish exports, customer documents, browser recordings, database snapshots
or .next. After owner approval create a private empty remote with restricted access,
verify the remote URL, then commit and push the reviewed main branch. Do not
publish generated builds as source or include any local environment files.

## Hosting

- Use one persistent Node process behind HTTPS. Build in a clean release directory
  on the host architecture using the locked installation. With pnpm 12 the tested
  install uses pnpm install --frozen-lockfile --ignore-scripts. Run npm run build,
  then node stage-runtime.mjs once. This prints the entry point for this build.
  Keep the entire release directory including its root node_modules in place.
  Launch the printed server.js with Node as an unprivileged service, with HOSTNAME
  set to 127.0.0.1, PORT set to 3000 and private configuration injected at runtime.
  The generated .next/standalone/node_modules alone omits worker dependencies.
  Stage each new version separately and keep the previous version for rollback.
  Test a synthetic scanned PDF after packaging. Limit container memory and isolate
  PDF processing from private volumes and outbound network access.
- Supply PAYLOAD_SECRET as a stable high-entropy server secret of at least 32
  characters. Set NEXT_PUBLIC_SITE_URL to the public HTTPS origin before build.
  Set LENDORA_SQLITE_URL to file:/persistent/lendora.db and LENDORA_REMINDER_DB
  to /persistent/reminders.db. Use separate databases and secrets in every environment.
  Persist media outside the web root. Keep TRUST_PROXY unset unless a trusted
  ingress strips client forwarding headers. Restrict admin access and raw CMS APIs.
- Never point development schema push or tests at production. Review and approve
  migrations on a backed-up staging copy before production. No production
  migration or data import is included. Verify restore of the account, reports,
  usage ledger, reminder DB and media together. Keep usage totals current after
  recovery. Do not deploy SQLite on ephemeral, multi-writer or sleeping hosts.
  For multiple instances plan a supported managed Payload adapter and shared
  scheduler and rate limiter before scaling.
- Keep LENDORA_OFFLINE=1, LENDORA_ALLOW_PAID=0, ENABLE_GEMINI=0,
  GNANI_ENABLE_EVON=0 and all three lifetime budget settings zero. See
  LENDORA-LOCAL.md. Keep the API key only in the secret store. Require verified
  provider billing rules before enabling paid services.
- The minute scheduler flags dates for in-app display without an open tab.
  One active schedule per account is supported. No push, email, SMS or calls.
  Check alerts after a restart. Revoking consent removes scheduled dates.
- Run HTTP and browser suites only on the disposable loopback service on port
  3101, pointing LENDORA_TEST_URL and LENDORA_URL there. Set separate
  LENDORA_SQLITE_URL and LENDORA_REMINDER_DB test paths. Budget tests use
  mock providers. The API suite creates several users, so allow the normal
  signup rate window to reset before running the additional privacy suite.

## Snapshot and recovery

Run node --env-file=.env.local backup.mjs under the service identity, with
writes paused and LENDORA_BACKUP_DIR pointing at private encrypted storage.
Schedule daily and before schema changes. On Windows restrict the directory
ACL to the service identity and administrators. The script creates a new dated
directory, opens both copies, checks integrity, foreign keys and required tables,
and writes SHA-256 checksums. A missing checksums.json means an incomplete copy.
Store a second encrypted copy off-host with restricted access and retention.

To restore, stop the writer and keep the original files aside, including WAL
and SHM sidecars. Verify hashes against the manifest. Restore both snapshots
to empty storage at the original paths. Recover the same signing secret and
database URL because reminder ownership depends on them. Restore media from
its matching backup. Keep all paid providers off until the usage ledger has
been reconciled. Verify login, report ownership, reminder dates and OCR on a
private recovery host before resuming traffic. Do not run schema push on a
production database. A fresh production deployment needs a separately reviewed
initial Payload schema and migration plan.

Risk monitoring saves a separate set of opt-in scenario dates per owner. The
minute scheduler flags those dates 30 days ahead in the report. EMI dates
use the existing three-day window. Saved snapshots do not track bank accounts.
Update the schedule after a budget change. Turning off the assistant or
deleting an account removes both schedules.

## Release checks

For low-cost private releases, run local checks first, with paid flags off.
Use separate test server processes for the HTTP and browser signup suites so
they do not compete for a shared signup quota. Capture tests/visual.mjs
--baseline before changes. Run tests/visual.mjs, tests/browser.mjs,
tests/privacy.mjs and tests/report-browser.mjs on the isolated release.
The visual comparison allows one level per channel for antialiasing.
Keep test-results and backups out of version control. Scan the staged diff
and release history with Gitleaks using full redaction.
