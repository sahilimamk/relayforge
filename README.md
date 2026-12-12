# RelayForge

**A durable webhook delivery platform with a live operations console.**

Accept an event once, deliver it to a partner, recover when a worker dies, and explain every attempt. Built with **TypeScript, Node.js, Express, PostgreSQL, and React**.

[**Watch the 57-second failure and replay demo**](https://sahilimamk.github.io/relayforge/demo/) - recorded from the real local application.

![RelayForge operations console](docs/assets/dashboard.png)

The API, delivery worker, React dashboard, signed example receiver, migrations,
test suites, and container configuration are included. See the
[architecture](docs/ARCHITECTURE.md), [operations guide](docs/OPERATIONS.md),
[API contract](docs/openapi.yaml), and [release notes](RELEASE_NOTES.md).

## The problem

An order service needs to tell a warehouse that an order exists. The warehouse is temporarily offline. Sending an HTTP request inside the checkout handler couples checkout availability to the warehouse. Silently dropping the failed request loses the notification. Retrying without an event identity can repeat a business side effect.

RelayForge accepts work durably before responding, delivers asynchronously, records failures, retries transient errors, and gives an operator a replayable dead-letter queue. Delivery attempts can happen more than once. The receiver must deduplicate by **event ID**. Successful delivery, ordering, and exactly-once side effects are not guaranteed.

## Why I chose this

I started with PostgreSQL as both the event store and the queue. An accepted event, its first delivery, and its audit entry commit together. Adding Redis for the queue would introduce a second system to operate and a handoff to make reliable. With an outbox I could make that handoff recoverable, but it would add a relay and duplicate-handling work. For this version, a short PostgreSQL claim transaction and an expiring lease give me a direct way to recover jobs and inspect every attempt.

As traffic grows, workers and the API compete for connections and disk writes. Idle workers keep polling, slow receivers tie up delivery slots, and a busy tenant can dominate the queue. I'd first measure queue age, pool wait, and the cost of retaining delivery history. Then I'd add per-tenant and per-destination budgets, set a retention policy, and tune worker concurrency. If the queue still becomes the bottleneck, I'd keep PostgreSQL as the durable source and use a transactional outbox to feed a separate broker.

## What works

- Atomic event and delivery creation; tenant-scoped idempotency keys; `409` for conflicting reuse.
- PostgreSQL job claims using `FOR UPDATE SKIP LOCKED`; configurable concurrent workers.
- Expiring leases, attempt history, bounded crash recovery, and lease-token fencing of stale completion.
- Exponential backoff with equal jitter; transient versus permanent HTTP failure classification.
- Dead-letter replay creates a new delivery while retaining the original event and history.
- HMAC SHA-256 signatures over exact bytes and a timestamp; example receiver verifies signatures.
- Hashed workspace API keys, creation and revocation, tenant-scoped authorization, encrypted signing secrets.
- Strict destination origins, DNS and IP checks, pinned connection lookup, no redirects, request deadlines, bounded response bodies.
- React console with real status counts, hourly acceptance volume, p95 attempt latency, filters, keyset pagination, endpoint pause/resume, payload inspection, and audit activity.
- Migration checksums and advisory locking, local demo fixtures, Docker configuration, GitHub Actions, and a load harness.

## Start locally

Requirements: Node.js **24**, npm, and Docker Compose for PostgreSQL. The default workflow runs the app and receiver on your host and only PostgreSQL in Docker. Start in the repository root.

```bash
npm ci
npm run setup
docker compose up -d db
npm run migrate
npm run seed
```

In one terminal:

```bash
npm run dev:receiver
```

In another:

```bash
npm run dev
```

Open [the local console](http://127.0.0.1:5173). Copy `DEMO_API_KEY` from your generated `.env` into the workspace key field. In a third terminal:

```bash
npm run demo
```

The seed creates three endpoints: `/ok` succeeds, `/flaky` fails twice then succeeds, and `/fail` keeps failing until its attempts are exhausted. The demo also repeats each ingestion request to exercise deduplication. With the defaults, dead letters appear within roughly 20 seconds; scheduling and local load affect the exact time.

The UI uses actual API data. It has no hardcoded delivery records. Its key stays in browser memory and is cleared on disconnect or reload. Reload requires entering the key again.

`npm run setup` never overwrites an existing `.env`. Rerunning `seed` does not rotate existing keys or secrets. If you change seed keys after seeding, existing database credentials remain unchanged. Use the key-management API or a fresh demo database instead.

If you already run PostgreSQL, set `DATABASE_URL` in `.env` and skip the Docker step. Configuration values are explained in [.env.example](.env.example) and [the operations guide](docs/OPERATIONS.md).

## Architecture

```mermaid
flowchart LR
  P[Producer] -->|API key and idempotency key| A[Express API]
  A -->|one transaction| DB[(PostgreSQL)]
  W[Concurrent worker slots] -->|claim with lease| DB
  W -->|signed HTTP request| R[Partner receiver]
  W -->|fenced result update| DB
  U[React operations console] -->|authenticated polling| A
```

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing: claim
  retry --> processing: due and claimed
  processing --> delivered: HTTP 2xx
  processing --> retry: transient error with budget
  processing --> dead: terminal error or exhausted budget
  processing --> retry: expired lease with budget
  processing --> dead: expired final lease
  dead --> pending: replay creates another delivery
```

The event row is also the durable source of outbound bytes. There is no separate Redis queue or publish step that can fail between two different stores. This is a deliberate database-backed queue design; the worker reads the same committed database as the API.

## Project structure

| File                        | Responsibility                                                   |
| --------------------------- | ---------------------------------------------------------------- |
| `db/001_initial.sql`        | Invariants, composite foreign keys, queue and feed indexes       |
| `src/core/queue.ts`         | Atomic ingestion, claims, recovery, fencing, replay              |
| `src/worker/process.ts`     | One attempt from claim through signed HTTP to completion         |
| `src/core/destination.ts`   | Outbound request policy and bounded network work                 |
| `src/core/crypto.ts`        | Token hashes, authenticated encryption, signatures               |
| `src/api/app.ts`            | Authenticated API boundaries, validation, pagination, statistics |
| `web/src/main.tsx`          | Real API state, refresh lifecycle, operator interactions         |
| `tests/integration.test.ts` | Concurrent and adversarial behavior against a real database      |

The [architecture document](docs/ARCHITECTURE.md) explains transaction boundaries,
leases, retries and security controls. The [operations guide](docs/OPERATIONS.md)
covers configuration, migrations, containers and failure diagnostics.

## API examples

Use an environment variable or your API client's secret store for the key. Avoid putting real keys in tracked HTTP files.

```http
POST /api/v1/events
Authorization: Bearer YOUR_WORKSPACE_KEY
Idempotency-Key: order-1042-created
Content-Type: application/json

{
  "endpoint_id": "30000000-0000-4000-8000-000000000001",
  "type": "order.created",
  "data": { "order_id": "ORD-1042", "amount": 2499, "currency": "INR" }
}
```

The first request returns `202` with an `event_id` and `delivery_id`. An equivalent request with the same key returns `200` and the original IDs, even if the endpoint was paused after acceptance. The same key with different content returns `409`. Keys are scoped to a workspace across all its endpoints. A paused endpoint rejects new events with `404` and holds queued deliveries until it resumes.

| Method     | Route                           | Purpose                                                     |
| ---------- | ------------------------------- | ----------------------------------------------------------- |
| GET        | `/healthz`, `/readyz`           | Process liveness and database readiness                     |
| GET        | `/api/v1/me`                    | Current workspace                                           |
| GET / POST | `/api/v1/endpoints`             | List or create destinations                                 |
| PATCH      | `/api/v1/endpoints/:id`         | Pause or resume new claims                                  |
| POST       | `/api/v1/events`                | Accept an idempotent event                                  |
| GET        | `/api/v1/deliveries`            | Filtered feed with cursor pagination                        |
| GET        | `/api/v1/deliveries/:id`        | Payload and attempt history                                 |
| POST       | `/api/v1/deliveries/:id/replay` | Replay a dead delivery                                      |
| GET        | `/api/v1/overview`              | Tenant counts, latency, hourly volume, recent audit actions |
| GET / POST | `/api/v1/keys`                  | List or create workspace API keys                           |
| DELETE     | `/api/v1/keys/:id`              | Revoke a key                                                |

New signing secrets and API keys are returned only at creation. Key management currently uses the API, not a dedicated console screen.

## Verification

```bash
npm run format:check
npm run typecheck
npm test
npm run build
```

For integration tests, create a dedicated disposable database first:

```bash
docker compose exec db createdb -U relayforge relayforge_test
TEST_DATABASE_URL=postgres://relayforge:local_only_change_me@127.0.0.1:55432/relayforge_test npm run test:integration
```

**The integration suite resets the database's `public` schema.** It requires an explicit `TEST_DATABASE_URL` and a database name ending in `_test`. Do not point it at a database you need. The fixture uses local port `4401`; keep that port free.

The unit suite covers canonicalization, encryption integrity, signatures, retry
policy and destination rules. Integration tests exercise tenant isolation,
idempotency, concurrent claims, lease recovery, fenced completion, HTTP delivery,
replay, API keys and pagination. CI runs the checks against PostgreSQL 17.

## Load testing

With the local demo running:

```bash
LOAD_COUNT=200 LOAD_CONCURRENCY=10 npm run load
```

The harness counts successful HTTP `202` responses and reports acceptance throughput and p95 acceptance latency. With `LOAD_WAIT_FOR_DRAIN=true`, it uses the local benchmark database in `DATABASE_URL` to track the deliveries created by that run and report drain time and completed delivery throughput. See the [measured laptop results and reproduction steps](docs/BENCHMARKS.md).

## Full container deployment

The [operations guide](docs/OPERATIONS.md) explains the app image, migrations, production configuration, and local receiver networking. The host-only receiver workflow above is the shortest demo path. Starting the worker container with `127.0.0.1` destination URLs will call that container itself; configure destinations reachable from containers before using full container mode.

## Roadmap and limitations

Potential extensions include a durable receiver inbox, shared quotas and tenant
fairness, endpoint circuit breakers, signing-secret rotation, retention policies,
and queue-age metrics. These capabilities are not implemented in this version.
Ordering and exactly-once receiver effects are not guaranteed. See
[security](SECURITY.md) and [operations](docs/OPERATIONS.md) before hosting publicly.

MIT licensed. See [LICENSE](LICENSE).
