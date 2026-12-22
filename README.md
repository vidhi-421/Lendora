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

## System Architecture

Lendora runs as one Next.js application. The browser and server share the same
TypeScript loan calculations, so a borrower can model a loan, test a shock and
export a report with paid AI disabled.

```mermaid
flowchart TB
    UI["Lendora · React workspace<br/>Forms, voice and reports"]
    UI -->|Local calculation| Math
    UI <-->|Requests and results| API
    UI --> Explore["Banks and schemes<br/>Dated references"]

    API["Next.js route handlers<br/>Validation and rate limits"]
    API --> Agent["AI Autopilot<br/>Confirm terms"]
    API --> Auth["Payload authentication<br/>Owner checks"]
    API --> Guard["Voice safeguards<br/>Cache and budgets"]
    Agent --> Math["Financial engine<br/>EMI and cash flow"]
    Agent <-->|Review| Docs["PDF worker<br/>Text and OCR"]
    Auth --> Dates[("Schedule SQLite<br/>Opt-in dates")]
    Auth --> DB[("Payload SQLite<br/>Users and reports")]
    Guard -->|Usage| DB
    Guard -.-> Gnani["Gnani · pending<br/>Prisma STT · Timbre TTS"]
    Dates <--> Clock["Minute scheduler<br/>EMI and risk alerts"]

    Math --> Test["Loan Time Machine<br/>Life Priority Lock"]
    Test --> Alt["Alternative Solution Engine"]
    Math --> Report["Interactive reports<br/>Colour PDF export"]
    Alt --> Report

    classDef client fill:#DBEAFE,stroke:#2563EB,color:#172554,stroke-width:2px
    classDef finance fill:#CCFBF1,stroke:#0F766E,color:#134E4A
    classDef server fill:#EDE9FE,stroke:#7C3AED,color:#3B0764
    classDef store fill:#FEF3C7,stroke:#B45309,color:#78350F
    classDef optional fill:#FFE4E6,stroke:#BE123C,color:#881337,stroke-dasharray:5 3
    class UI,Explore,Report client
    class Math,Test,Alt finance
    class API,Agent,Docs,Auth,Guard,Clock server
    class DB,Dates store
    class Gnani optional
```

**Reading the diagram.** Blue marks browser features, teal marks shared calculations,
violet marks server work and gold marks persistent storage. The dashed rose path
requires separate provider activation. Solid paths describe implemented functionality
in the local release. Public hosting remains pending.

### Technology stack

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS 4 | Loan forms, regional-language prompts, browser speech fallback and interactive SVG charts |
| Backend | Next.js 16 App Router, Node.js 24, Payload CMS | Application routes under `/app-api`, sessions, account access and financial tools |
| Persistence | Payload SQLite adapter with libSQL, plus Node’s `node:sqlite` | One database for account records, calculations and API usage. A second file holds reminder and risk dates |
| Documents | Node worker threads, unpdf, Poppler and Tesseract.js | Text extraction and local English OCR for scans |
| Reports | SVG, Canvas and browser PDF generation | Scenario comparisons, monthly and yearly breakdowns, printing and colour export |

### From loan inputs to a decision

1. **Collect and confirm.** A borrower enters terms in a calculator or uses
   [Autopilot](src/lendora/lib/agent.ts). Autopilot parses the request, asks for
   missing inputs and confirms the figures before running its tools. Browser speech
   depends on device support and microphone permission.
2. **Read supporting documents.** The [PDF worker](src/lib/pdf-worker.mjs) tries the
   text layer first. For scans, Poppler renders pages and Tesseract recognises the text.
   The borrower reviews OCR results before analysis. **Promise vs Reality** compares
   terms across offers, agreements and statements and flags unclear differences.
3. **Calculate the baseline.** The [financial engine](src/lendora/lib/engine.ts) builds
   a repayment schedule from the principal, rate, term and repayment structure.
   It separates principal, interest and fees, then checks payments against income,
   expenses, existing EMIs and the requested cash buffer.
4. **Test the trade-offs.** **Loan Time Machine** projects monthly cash flow and savings
   under shocks such as a salary cut or delayed employment. **Life Priority Lock**
   protects selected commitments and reserves. The **Alternative Solution Engine**
   evaluates options such as a different term or down payment against those constraints.
   A smaller EMI can still leave a funding gap or increase total interest.
5. **Compare and report.** [Discovery](src/lendora/lib/discovery.ts) uses dated lender
   references and government scheme criteria, including Gujarat programmes. It links
   to official sources for confirmation. [Reports](src/lendora/screens/ReportDetail.tsx)
   recalculate scenarios from available inputs, compare earlier saved figures and
   [export a colour PDF](src/lendora/screens/report-export.ts) in the browser.

### Security and automation

- **Account isolation.** [Application authentication](src/lib/app-auth.ts) verifies a
  Payload user JWT from a secure, HTTP-only cookie and checks the user collection
  separately from CMS admins. [Calculation access](src/collections/Calculations.ts)
  scopes ordinary users to their own records. Guest reports stay in tab storage.
  Signing out clears account-specific Autopilot session state.
- **Voice and spending.** The [Gnani adapter](src/lib/gnani.ts) keeps credentials on
  the server. Prisma would transcribe audio and Timbre would speak replies. Evon
  has a separate opt-in for language assistance. Live Gnani authentication and playback
  remain unverified. Caller-specific caches and duplicate suppression reduce requests.
  [Persistent limits](src/lib/usage-limiter.ts) reserve per-user, global daily and
  lifetime capacity before paid calls. A failed reservation blocks the call.
  Provider errors do not trigger automatic paid retries.
- **Opt-in alerts.** A signed-in borrower can save EMI dates or projected shortfall
  dates. The [scheduler](src/lib/reminder-store.ts) runs every minute while the Node
  process is running. It flags EMIs three days ahead and projected shortfalls 30 days
  ahead using the India calendar. The schedule database stores an HMAC-derived owner
  identifier and dates without loan amounts. Alerts appear in the app. A changed
  scenario must be saved again to update the forecast.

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
