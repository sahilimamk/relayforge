# Validation record

Date: **4 December 2026**. This report describes local checks of the delivered v0.1. It is not a production-readiness certification or evidence of a cloud deployment.

| Check             | Result                         | What it establishes                                                                  |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| TypeScript check  | Passed                         | API, worker, frontend, examples and tests satisfy the configured types               |
| Production build  | Passed                         | Server compiles and Vite emits the production console                                |
| Unit suite        | 6 passed, 0 failed             | Canonicalization, encryption integrity, signatures, retry policy, IP and URL policy  |
| Integration suite | 17 passed, 0 failed            | Actual PostgreSQL transactions and actual local HTTP delivery across the cases below |
| Browser flows     | Passed, 0 uncaught page errors | Authentication, real mutations, status views and responsive rendering                |
| Guide rendering   | 12 pages reviewed              | Word layout, technical diagram, headings and page flow                               |

## Environment and reproducibility

Application checks used Node **24.16.0**, npm **11.13.0**, and PostgreSQL **14.24** on Linux. Browser checks used the bundled headless Chromium through Playwright. The guide was generated with the bundled Python document libraries and rendered with bundled LibreOffice and Poppler, using a local C-library compatibility loader because the host C library was older than those binaries require.

The dependency lock records exact resolved versions. The Docker and CI definitions target PostgreSQL 17. Docker's socket was unavailable to the sandbox during this session, so the database used for local verification was an isolated unprivileged PostgreSQL instance. The Docker image build, full Compose application deployment, PostgreSQL 17 execution, and hosted GitHub Actions run were **not performed** here. The supplied configuration is ready for those next environment checks.

## Integration cases

1. Twenty-five concurrent identical ingestion calls produce one event and one delivery; reordered object keys deduplicate and conflicting payloads are rejected.
2. API status behavior covers missing credentials, invalid input, new acceptance, duplicate acceptance, and database readiness.
3. Another tenant cannot access, replay, pause, list or reference the first tenant's resources; the SQL ownership constraint also rejects a foreign endpoint.
4. Sixteen simultaneous claimers claim twelve jobs without duplicate owners.
5. An expired lease is recovered, a successor gets a new token, and the stale worker's completion is rejected.
6. A worker disappearing on its final allowed claim results in a dead letter.
7. Real signed HTTP delivery fails twice and succeeds with unchanged event identity and body bytes.
8. A permanent HTTP 400 goes directly to dead letter.
9. A slow receiver exceeds the deadline and is recorded as retryable uncertainty.
10. A redirect is recorded and is not followed.
11. A real hostname connects successfully using the vetted DNS lookup callback.
12. A receiver response larger than 64 KiB is bounded and fails the attempt.
13. Concurrent replay calls create only one active direct replay and retain original attempts.
14. Pause stops claims and ingestion; resume restores eligibility.
15. A newly created API key authenticates, disappears from usable credentials after revocation, and is not exposed in lists.
16. Cursor pages have no overlap, and another tenant's cursor is rejected.
17. A forbidden destination is rejected and overview statistics stay tenant-scoped.

Lease-expiry tests manipulate stored time to make recovery deterministic. They do not claim to reproduce every operating-system crash or network partition. The in-process concurrency tests exercise database locking across independent connections, not a large cluster of hosts.

## Browser cases

The browser rejected an invalid key, connected with the generated workspace key, submitted an actual event, opened details, closed a native modal with Escape, filtered dead letters, replayed one, paused and resumed a destination, displayed the resulting audit activity, and rendered desktop and mobile views. No fake records were inserted into the frontend. The README screenshot comes from this local demo.

The mobile view intentionally allows horizontal scrolling for the delivery table. The browser check is a smoke test, not a full accessibility audit, cross-browser matrix, or visual-regression suite.

## Boundaries

No throughput result is claimed. `scripts/load.mjs` is a measurement tool; a benchmark report requires a recorded run and a separate queue-drain measurement. No production user count, reliability percentage, salary outcome, or hiring guarantee is inferred from these checks. Known product and deployment limits are recorded in SECURITY.md and OPERATIONS.md.
