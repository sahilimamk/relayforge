# Validation record

## Authorized date rewrite: December 6, 2026 (IST)

Both Git date fields of the 47 reconstructed commits are assigned November
6–December 5 reference dates at the user's explicit request. These metadata dates
are not evidence of test execution or verified development at that time. The
actual rewrite execution time is recorded in commit trailers and provenance.
The original runtime sources, tests, lockfile and migration are unchanged. The
previous release checks below remain evidence for that unchanged implementation;
rewrite-specific checks and hosted CI status are reported separately in the
external dated-rewrite report. The old history and release tag are preserved.

## Repository reconstruction: December 6, 2026 (IST)

These results were obtained during the current repository-maintenance session.
The original December 4 record follows separately as supplied archive content;
its browser and document-rendering claims were not independently rerun here.

| Check                      | Current result              | Scope                                                                        |
| -------------------------- | --------------------------- | ---------------------------------------------------------------------------- |
| Dependency installation    | Passed                      | Exact unchanged lockfile; Node 24.16.0, npm 11.13.0                          |
| `npm run typecheck`        | Passed                      | Configured strict TypeScript check                                           |
| `npm test`                 | 6 passed, 0 failed          | Existing unit suite                                                          |
| `npm run test:integration` | 17 passed, 0 failed         | Isolated disposable PostgreSQL 14.24 database and real local HTTP fixtures   |
| `npm run build`            | Passed                      | Server compilation and Vite production output                                |
| `npm run format:check`     | Passed on original snapshot | Prettier is the configured formatting check; no separate lint command exists |

Initial sandbox attempts to run the test runner and PostgreSQL failed because
local sockets were prohibited. They are recorded as environment failures, not
failing assertions. Tests were then run successfully with local socket access.
Docker daemon access remains unavailable; image builds, full container deployment,
PostgreSQL 17 execution, hosted CI, and browser smoke flows are not established by
these results. The final maintainer report records final formatting, manifest,
secret scanning, tag, and push checks performed after documentation preparation.

## Original archive validation record (supplied claims)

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
