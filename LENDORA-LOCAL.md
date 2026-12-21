# Running Lendora locally

Use Node 24.22.1 or a newer supported release and the installed dependencies. Run
`npm run dev -- --webpack` in this directory and open http://localhost:3000/demo.
Keep the local server on loopback. For an offline verification session set
`$env:LENDORA_OFFLINE='1'` in PowerShell before starting it. This blocks paid
Gnani and Gemini requests. Browser speech and embedded third-party widgets can
still use their own networks.

## Local data

The ignored .env.local selects file:./lendora-local.db via LENDORA_SQLITE_URL.
Keep PAYLOAD_SECRET stable, private and unique. SQLite starts empty and Payload
creates the development schema on first use. No existing Figma data is imported.
Unset LENDORA_SQLITE_URL to use the original Figma configuration with its own
credentials. Production needs a durable database, a reviewed migration plan,
backups, HTTPS, a trusted ingress and verified email delivery. Only set TRUST_PROXY=1
behind a proxy that overwrites untrusted forwarding headers.

## Voice

Enter the private key only in .env.local as GNANI_API_KEY. Restart the server.
GET /app-api/autopilot/status returns gnani.configured for key presence and
gnani.enabled for the local policy gate. Neither verifies provider credentials.
Never expose provider keys through public environment variables.

Keep LENDORA_ALLOW_PAID unset and all three budget settings zero until the
account holder approves paid access. The following settings require review.

- GNANI_LIFETIME_CALLS limits combined attempted provider requests.
- GNANI_BUDGET_PAISE is a lifetime estimate in integer paise.
- GNANI_MAX_CALL_PAISE reserves a conservative amount per request. The minimum
  is 270 for 1500 TTS characters at the reviewed list price before tax. Include
  taxes, minimum charges and any changes in pricing when setting the reserve.
- The effective cap is the smaller of the call ceiling and budget divided by
  reserve rounded down. Keep the reserve stable. This is not invoice accounting.
- GNANI_DAILY_LIMIT_PER_USER and GNANI_DAILY_LIMIT_GLOBAL apply per UTC day.
- LENDORA_ALLOW_PAID must explicitly equal 1 and LENDORA_OFFLINE must not be 1.
  GNANI_ENABLE_EVON and ENABLE_GEMINI are additional separate opt-ins. Leave
  them unset until model costs and account access are known.

Usage lives in the Payload api-usage collection. Keep it across restores and
deployments. Routine cleanup excludes lifetime slots. Database replacement or
rollback can lose accounting. Cache and in-flight coalescing are process-local.
Keep the provider-side spending limit enabled where available.

## Verification

Use a separate server with LENDORA_SQLITE_URL=file:./lendora-audit.db and
LENDORA_OFFLINE=1 for tests. Point LENDORA_URL and LENDORA_TEST_URL at that
loopback instance only. The API tests create and remove test users.

```powershell
node --test --test-concurrency=1 tests/*.test.ts tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run build
```
