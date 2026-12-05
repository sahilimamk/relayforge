# RelayForge v0.1.0

## Features

- Multi-tenant Express API with hashed bearer keys, key creation and revocation,
  validation, destination management, event ingestion and operational queries.
- PostgreSQL-backed atomic event and delivery creation, canonical idempotency,
  concurrent claims, expiring leases, attempt budgets, stale-worker fencing,
  jittered retries, dead letters and replay with retained event identity.
- HMAC-SHA256 signatures, encrypted endpoint secrets, exact destination origins,
  vetted DNS resolution, pinned connections, redirect rejection, request deadlines
  and response bounds.
- React operations console with authenticated polling, filters, keyset pagination,
  delivery details, endpoint pause/resume, hourly volumes, latency and activity.
- Checksummed migrations, tenant provisioning, seed fixtures, a signed example
  receiver, demo and load tools, Docker/Compose and GitHub Actions configuration.

## Requirements and setup

Use Node 24, npm and PostgreSQL. The included Compose configuration uses
PostgreSQL 17. Follow [the README](README.md) for local setup, migrations, seed data
and separate API, worker and receiver processes. Generate local credentials with
`npm run setup` and keep `.env` out of version control.

## Checks

```bash
npm run format:check
npm run typecheck
npm test
npm run test:integration
npm run build
```

Integration tests require `TEST_DATABASE_URL` pointing to a disposable database
whose name ends in `_test`; the suite resets its public schema.

## Known limitations

The service does not guarantee ordering, exactly-once receiver effects, successful
delivery or tenant fairness. Rate limits are process-local. The example receiver
deduplicates in memory. Role-based access, secret rotation, automated retention
and distributed quotas are not included. Review [security](SECURITY.md) and
[operations](docs/OPERATIONS.md) before deployment.
