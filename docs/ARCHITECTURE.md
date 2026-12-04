# RelayForge architecture

RelayForge v0.1.0 accepts tenant-scoped events and attempts asynchronous webhook
delivery using PostgreSQL as its durable store and queue. The implementation is
preserved from the supplied archive. This document describes the inspected code.

## Components and dependencies

| Component          | Source                                         | Responsibility                                                                         |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Configuration      | `src/core/config.ts`                           | Validate configuration and destination origins; enforce lease/deadline ratio           |
| Database           | `src/core/db.ts`, `db/001_initial.sql`         | Connection pool, transactions, ownership constraints, queue indexes                    |
| Cryptography       | `src/core/crypto.ts`                           | Hash API keys, encrypt signing secrets, canonicalize ingestion input, sign exact bytes |
| Delivery policy    | `src/core/policy.ts`                           | Retry classification, equal jitter, HTTP errors                                        |
| Queue              | `src/core/queue.ts`                            | Atomic ingestion, claims, expiry recovery, fenced completion, replay                   |
| Outbound transport | `src/core/destination.ts`                      | Origin policy, DNS/IP checks, pinned lookup, bounded HTTP work                         |
| API                | `src/api/app.ts`, `src/api/index.ts`           | Authentication, validation, tenant authorization, administrative and query routes      |
| Worker             | `src/worker/process.ts`, `src/worker/index.ts` | Concurrent delivery slots, signing, result persistence, shutdown                       |
| Dashboard          | `web/src/main.tsx`, `web/src/style.css`        | In-memory credential, three-second polling, filters, details, endpoint controls        |
| Tooling            | `src/scripts/`, `scripts/`, `examples/`        | Checksummed migrations, provisioning, fixtures, demo and ingestion load                |

```mermaid
flowchart LR
  Producer -->|Bearer key + idempotency key| API[Express API]
  Browser[React dashboard] -->|Authenticated polling| API
  API -->|Atomic event + delivery + audit| DB[(PostgreSQL)]
  Worker -->|Short claim transaction| DB
  Worker -->|HMAC signed stored bytes| Receiver
  Worker -->|Fenced completion transaction| DB
```

The core modules precede their consumers in the reconstructed commit sequence.
Cryptographic helpers and destination policy appear before API and worker code
that imports them, even when their conceptual reference milestones occur later.
Queue and API monoliths are introduced in functional sections. Final source bytes
match the archive; the reconstruction does not introduce an application refactor.

## Data and transaction boundaries

`tenants` owns `api_keys` and `endpoints`. `events` preserves accepted payloads,
canonical request hashes, and outbound body bytes. `deliveries` records scheduling,
attempt budgets, ownership tokens, deadlines, status, and replay ancestry.
`attempts` records each claim, including abandoned claims. `audit_log` records
ingestion and administrative actions; it is not an immutable security ledger.

Composite tenant foreign keys prevent cross-tenant endpoint and event references.
Every customer-facing query still needs tenant scope: row-level security is not
enabled. The tenant ID comes from a hashed active API key, not producer input.

Ingestion commits event, original delivery, and audit entry together. The unique
`(tenant_id, idempotency_key)` constraint arbitrates concurrent submissions.
Canonical request hashing ignores object key order but preserves array order.
Equivalent reuse returns the original IDs; conflicting reuse returns `409`.
The endpoint must currently be enabled, including for duplicate submissions.

Claims lock due work with `FOR UPDATE OF d SKIP LOCKED`, assign a fresh UUID lease
token and deadline, increment the attempt count, and insert an attempt record.
The transaction commits before network I/O. Expired claims are recovered in
batches of up to 100 before new work is selected. Claims count toward the budget
even when a worker disappears before sending.

Completion updates require the matching delivery ID and lease token, a processing
state, and an unexpired lease according to database time. Delivery and attempt
updates commit together. A stale completion returns false. Fencing protects the
database result; it cannot undo an HTTP side effect at the receiver.

## Delivery lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing: claim
  retry --> processing: due claim
  processing --> delivered: HTTP 2xx
  processing --> retry: transient failure with budget
  processing --> dead: terminal failure or exhausted budget
  processing --> retry: expired lease with budget
  processing --> dead: expired final lease
```

A null network result, HTTP 408, 425, 429, and 5xx are retryable. Other non-2xx
statuses are terminal. Equal-jitter exponential delays cap at one hour. Dead-letter
replay creates a new delivery with a fresh budget, the original event ID and body,
and a `replay_of` link; it preserves the old history. Locking the source serializes
concurrent requests and prevents more than one active direct replay of that source.

Accepted work does not guarantee successful processing. Attempts and external
effects may repeat; there is no strict ordering, exactly-once effect, tenant
fairness, or distributed transaction with a receiver. A production receiver needs
a durable event inbox committed with its business effect. The example receiver
deduplicates only in memory.

## Security and operational boundaries

API keys are high-entropy bearer credentials stored as SHA-256 hashes. They grant
full workspace access. Signing secrets use AES-256-GCM under an external master
key. HMAC-SHA256 binds the timestamp and exact body bytes; receiver verification
uses a five-minute window and timing-safe digest comparison.

Allowed destinations match exact origins. Outside explicit local mode, HTTPS and
public IP ranges are required. Each attempt checks every DNS answer and pins a
checked IP while retaining hostname/TLS identity. Redirects are not followed.
A shared DNS/request deadline and 64 KiB response limit bound outbound work.
The API also bounds JSON size and nesting. Its IP rate limiter is process-local.

The API and each worker process have a pool maximum of 16 connections. Idle slots
poll independently. The worker lease is fixed, without heartbeat extension.
The dashboard polls every three seconds; p95 is completed HTTP attempt duration,
not queue wait or final delivery latency. Accepted counts include replay rows.

Docker uses Node 24 and an unprivileged runtime user. Compose and CI target
PostgreSQL 17; this reconstruction's integration tests used installed PostgreSQL
14.24. No Docker image build or hosted deployment is established by local tests.
See [operations](OPERATIONS.md), [security](../SECURITY.md), and
[validation](VALIDATION.md) for supported commands and limits.
