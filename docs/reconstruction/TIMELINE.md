# Reconstructed November–December Git timeline

**November 6–December 5, 2026. Timezone: Asia/Kolkata (IST, UTC+05:30).**
The dates below are applied to both author and committer fields of the 47
reconstructed commits on `main`, at the user's explicit request. They are
reconstructed reference dates, not verified historical activity. The actual
rewrite was executed on December 6, 2026 and is recorded separately in every
commit's `Reconstruction-Executed-At` trailer.

Each reconstruction step belongs to exactly one consecutive milestone group.
The first commit in each group uses the reference time. Additional commits in
that group follow at three-minute intervals, preserving dependency order.

| Reference date | First commit time (IST) | Milestone                                                   | Reconstruction steps |
| -------------- | ----------------------- | ----------------------------------------------------------- | -------------------- |
| 2026-11-06     | 19:24                   | Initialize project and lock dependencies                    | R01                  |
| 2026-11-07     | 11:42                   | TypeScript configuration and formatting                     | R02–R03              |
| 2026-11-08     | 16:35                   | Runtime configuration and secure local setup                | R04–R05              |
| 2026-11-09     | 21:18                   | PostgreSQL pool and transaction boundaries                  | R06                  |
| 2026-11-10     | 18:47                   | Cryptographic foundations: hashes, encryption and HMAC      | R07                  |
| 2026-11-11     | 20:12                   | Database schema and tenant ownership constraints            | R08                  |
| 2026-11-12     | 22:06                   | Checksummed database migrations                             | R09                  |
| 2026-11-13     | 19:38                   | Tenant provisioning and isolated demo data                  | R10–R11              |
| 2026-11-14     | 14:25                   | HTTP failure classification and exponential retry policy    | R12                  |
| 2026-11-15     | 17:52                   | Atomic event ingestion, idempotency and persistent queue    | R13                  |
| 2026-11-16     | 21:34                   | Atomic job claiming and expired-lease recovery              | R14                  |
| 2026-11-17     | 20:16                   | Fenced completion, retry scheduling and dead letters        | R15                  |
| 2026-11-18     | 23:08                   | Replay mechanism with preserved event history               | R16                  |
| 2026-11-19     | 19:43                   | Destination security and bounded HTTP transport             | R17                  |
| 2026-11-20     | 21:27                   | Unit tests for cryptography, retries and destination policy | R18                  |
| 2026-11-21     | 13:56                   | Express API foundation, health and error handling           | R19                  |
| 2026-11-22     | 18:32                   | API key authentication and webhook endpoint management      | R20–R21              |
| 2026-11-23     | 20:45                   | Request validation and event ingestion API                  | R22                  |
| 2026-11-24     | 22:14                   | Delivery history, replay API and dashboard statistics       | R23–R24              |
| 2026-11-25     | 19:28                   | API key management, rate limiting and server lifecycle      | R25–R27              |
| 2026-11-26     | 21:07                   | Concurrent worker, HMAC delivery and signed receiver        | R28–R30              |
| 2026-11-27     | 18:54                   | Integration tests for isolation, concurrency and recovery   | R31                  |
| 2026-11-28     | 15:36                   | React dashboard foundation and responsive styling           | R32–R33              |
| 2026-11-29     | 17:22                   | Dashboard API integration and operator workflows            | R34                  |
| 2026-11-30     | 22:41                   | Demo scenarios and duplicate-submission checks              | R35                  |
| 2026-12-01     | 20:18                   | Bounded load harness and ingestion measurements             | R36                  |
| 2026-12-02     | 19:56                   | Docker image and PostgreSQL Compose configuration           | R37–R38              |
| 2026-12-03     | 21:32                   | GitHub Actions CI                                           | R39                  |
| 2026-12-04     | 18:46                   | API contract, README, architecture and project guides       | R40–R46              |
| 2026-12-05     | 22:15                   | v0.1.0 release notes and validation preparation             | R47                  |

## Inspect the Git dates

```bash
git log main --reverse --format='%h %aI %cI %s'
git log main --grep='Reconstruction-Step: R14' --format=fuller
```

`%aI` shows the reconstructed author date and `%cI` the reconstructed committer
date. Each message includes the original reconstruction commit, the reference
date, the actual rewrite execution timestamp, and an explicit reconstruction
notice. Commit hashes change because dates, ancestry, and provenance messages are
part of Git commit objects.

## Dependencies and preserved history

The sequence follows shared foundations, PostgreSQL and cryptography, schema and
tenant tooling, delivery policy and queue transactions, destination controls,
API routes, workers and integration tests, dashboard, demo/load tooling,
containers, CI, documentation, and release preparation. The 47 steps are meaningful
source, test, tooling, or documentation changes; no empty commits are introduced.

The original published history remains on `codex/archive-before-dated-rewrite`.
The original `v0.1.0` annotated tag still points to
`5636811fe630e067fa8af5c9db1cbe0d335b9a72`; it has not been moved to rewritten
history. The feature branches now identify corresponding phases of the dated
reconstruction. See [provenance](PROVENANCE.md) for the authorization and evidence.
