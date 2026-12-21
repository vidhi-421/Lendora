# Lendora

Lendora is a private Next.js and Payload application for planning loans in Indian rupees.
Its financial calculations, charts and PDF export run without paid AI calls.

## Features

- Decode a loan’s EMI, fees, interest and total repayment. Compare offers and education
  repayment strategies. Test income shocks, prepayments and protected expenses.
- Save calculations to an authenticated account or use a temporary guest tab.
  Autopilot conversations are scoped to the account and cleared at sign-out.
- Open **Reports / History**, choose a saved calculation and select **Report**.
  Explore the allocation and cost charts, change the repayment period, compare
  earlier reports and test new scenarios. Only available inputs are shown.
  Confirm a budget to explore cash flow. Temporary scenarios leave the saved record intact.
- Use **Download PDF** for a local, paginated colour export with charts. Use **Print**
  for the browser print dialog. Colour and background settings depend on the print driver.
- Compare document terms, review local OCR output and follow official bank and
  government scheme references. Autopilot supports regional-language prompts
  and browser speech where available.
- Opt into in-app EMI reminders and projected shortfall alerts. The scheduler
  stores dates separately from the Payload database.

## Install and run locally

1. Install the Node and pnpm versions pinned in [.mise.toml](.mise.toml).
   Install Poppler and check that `pdftoppm -v` works on PATH.
2. Clone this private repository with your authorised GitHub account.

   ```sh
   git clone https://github.com/vidhi-421/Lendora.git
   cd Lendora
   pnpm install --frozen-lockfile
   ```

   With pnpm 12, the verified clean install used `pnpm install --frozen-lockfile --ignore-scripts`.
3. On a fresh checkout only, copy `.env.example` to `.env.local`.
   Set `PAYLOAD_SECRET` privately using at least 32 random bytes from a password
   manager. Keep the same secret across restarts. Keep both SQLite paths local
   and writable. Leave paid providers disabled and the budget at zero.
   Never replace an existing environment or point development at production data.
4. Run `npm run dev`. Visit [the demo](http://127.0.0.1:3000/demo) or
   [sign in](http://127.0.0.1:3000/sign-in). Create a new account to test saved
   reports. No Gnani key is needed for local calculations.

## Verification and packaging

```sh
npm run test:offline
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run build
node stage-runtime.mjs
```

The staging command prints a server entry point. Run it with Node from the release
installation. Keep the locked dependencies beside the release directory because
OCR workers load additional modules at runtime. The build and type check are separate.

For HTTP tests use a disposable offline instance and set `LENDORA_TEST_URL` and
`LENDORA_URL` to its loopback origin. Then run
`node --test --test-concurrency=1 tests/api.test.ts tests/api-access.test.mjs`.
The Edge browser scripts use a second isolated instance on port 3101 with synthetic
fixtures. See [Deployment](DEPLOYMENT.md) for browser checks, backups and recovery.
Never run test suites against live accounts.

## Known limitations and release status

- External hosting and HTTPS deployment are pending. A single persistent Node
  process, two durable SQLite files and backups are required. A PostgreSQL host
  would require a separately verified migration of both stores.
- Live Gnani authentication and audible Prisma/Timbre testing are pending.
  The paid request guard is incompatible with the current ₹1 total test ceiling.
  Browser speech availability depends on installed voices, permissions and connectivity.
- Bank and scheme references are dated snapshots. Confirm current terms and eligibility
  directly with the listed sources. Calculations are estimates.
- Local English OCR accepts up to three scanned pages per file. Review recognised
  text manually. PDF uploads are limited to 5 MB. Exported PDF pages are raster images.
- Alerts are in-app only. They use saved schedules and scenarios, with no live bank feed.
- The production build emits a Payload file-type tracing warning. The last dependency
  audit reported four moderate transitive advisories involving glob and minimatch.
