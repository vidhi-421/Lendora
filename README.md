# Lendora

Private Next.js and Payload loan planning application for INR calculations. Loan maths,
stress tests, report charts and PDF generation are deterministic. Saved calculations
belong to the signed-in account. Guest history stays in the current browser tab.

## Local development

Use Node and pnpm from .mise.toml. Install Poppler with pdftoppm on PATH. Run
pnpm install --frozen-lockfile. For a new checkout only, copy .env.example to
.env.local and provide a fresh PAYLOAD_SECRET. Keep the paid flags off. Do not
replace an existing environment or point development at production storage.

Run npm run dev and open http://127.0.0.1:3000/demo. Open an existing saved report
from Reports / History or save a calculation first. A saved Autopilot analysis with
income and expenses enables the full dashboard. Temporary simulations do not
overwrite the saved calculation. The PDF renders locally. Speech uses the browser
and may depend on OS voices and network availability.

## Verification

Run npm run test:offline, node node_modules/typescript/bin/tsc --noEmit --incremental false
and npm run build. For HTTP tests use a separate disposable database and set
LENDORA_TEST_URL and LENDORA_URL to http://127.0.0.1:3101 on the isolated server.
Run node --test --test-concurrency=1 tests/api.test.ts tests/api-access.test.mjs.
The browser scripts in tests use local Edge on this port and synthetic fixtures.
Never run integration tests against real customers or live AI services.

See [Deployment](DEPLOYMENT.md) for host requirements, storage and recovery.
