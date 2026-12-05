# RelayForge v0.1.0

Release preparation: December 6, 2026, Asia/Kolkata (IST).
The December 5, 22:15 reference milestone is reconstructed and unverified.

## Included functionality

- Multi-tenant Express API with hashed bearer keys, creation/revocation, validation,
  destination management, event ingestion, and tenant-scoped operational queries.
- PostgreSQL-backed atomic event/job creation, canonical idempotency, short atomic
  claims, expiring leases, attempt budgets, stale-worker fencing, jittered retries,
  dead letters, and replay with original event identity and retained history.
- HMAC-SHA256 signatures, encrypted endpoint secrets, exact origin policy, vetted
  and pinned DNS destinations, redirect rejection, deadlines, response bounds,
  and process-local IP admission limits.
- React dashboard with authenticated polling, filters, keyset pagination, details,
  endpoint pause/resume, hourly volumes, latency and audit activity.
- Migration/provisioning tools, signed local receiver, demo/load harnesses,
  Docker/Compose definitions, GitHub Actions workflow, OpenAPI contract, and guides.

## Repository maintenance

The supplied snapshot is organized into 47 meaningful reconstruction commits.
At the user's explicit request, both author and committer dates on `main` span
November 6–December 5, 2026 in IST. These dates are reconstructed references,
not verified historical activity. The actual rewrite execution time is recorded
in commit trailers and [provenance](docs/reconstruction/PROVENANCE.md).

The previously published history is retained in a backup bundle and on
`codex/archive-before-dated-rewrite`. The existing annotated `v0.1.0` tag remains
unchanged on original release commit
`5636811fe630e067fa8af5c9db1cbe0d335b9a72`; it is not moved to rewritten `main`.
Feature branches identify the corresponding dated phases. No dependency, runtime
source, migration or test behavior changes in this operation.

The date rewrite is published only with the user's explicit authorization and
expected-ref lease guards. The external dated-rewrite report records actual
verification and push outcomes.

## Validation and limitations

Current local verification passed 6 unit tests, 17 integration tests against
PostgreSQL 14.24, TypeScript checking, production compilation, and the original
formatting check. See [validation](docs/VALIDATION.md) and the final maintainer
report for subsequent release checks and raw evidence.

Docker images, full container deployment, PostgreSQL 17 execution, browser flows,
and hosted GitHub Actions were not rerun as part of those local results.
The implementation does not guarantee ordering, exactly-once receiver effects,
tenant fairness, successful delivery, distributed rate limits, durable receiver
deduplication, or production readiness. It has no role-based access, secret
rotation, automated retention, or production SLA. Read [security](SECURITY.md)
and [operations](docs/OPERATIONS.md) before deployment.

## Getting started and upgrades

Use Node 24 and `npm ci`, then follow [the README](README.md) for generated local
credentials, PostgreSQL, migrations, seed data, and separate receiver/API/worker
processes. Never commit the generated `.env`. Existing baseline users retain the
same dependency graph, SQL migration bytes, API behavior, and runtime sources.
No data migration beyond the existing initial schema is introduced in this release.
