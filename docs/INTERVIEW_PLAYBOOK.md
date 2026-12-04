# Turn the project into interview evidence

The goal is to understand, extend, and explain the service. Running generated code without being able to reason about it is weak evidence. Use this file as a practical ownership checklist, alongside your normal DSA preparation and off-campus applications.

## A five minute demo

1. **Problem, 30 seconds:** an order producer must notify a flaky warehouse without blocking checkout. Explain the difference between accepting work and completing delivery.
2. **Happy path, 45 seconds:** show the console, send one event to `/ok`, and inspect its attempt and signature verification at the receiver.
3. **Failure, 60 seconds:** send to `/flaky`. Open the attempts after recovery. Explain the retry budget and equal jitter. Then show `/fail` becoming a dead letter.
4. **Consistency, 60 seconds:** run the duplicate demo or the 25-request integration case. Show one event and one delivery. Explain the unique constraint and atomic transaction.
5. **Recovery, 60 seconds:** explain the stale-completion test. Draw the timeline of a lease expiring, a successor claiming, and an old worker returning. State why fencing does not provide exactly-once external effects.
6. **Tradeoff, 45 seconds:** explain why one PostgreSQL store made sense at this scale, what would force a queue redesign, and one limitation you measured or personally improved.

Prepare a short recording before applying so a reviewer can assess the project quickly. Keep credentials, keys, payload secrets, and unrelated browser tabs out of the recording.

## Answers you should be able to give

**Why not just use a cron job?** A scheduled scan is only one part of a delivery system. You still need durable states, concurrent ownership, recovery, retries, authorization, and observability. Here, polling is deliberately simple; the correctness is in the state transitions and transaction boundaries.

**Why PostgreSQL instead of Redis or Kafka?** One committed database transaction creates both event and work. This removes a separate publish failure window and keeps the local setup small. The cost is polling, queue-table contention, write amplification and shared database resources. A broker becomes attractive when measured scale, fan-out, retention or independent consumers justify it. Adding a broker would also require solving the database-to-broker handoff, such as an outbox.

**What does idempotent mean here?** A workspace's ingestion key and equivalent request map to the same original event and delivery. It does not mean every delivery happens once. A replay creates a new delivery, and receiver effects need their own durable deduplication by event ID.

**What if the receiver committed but its HTTP response was lost?** The sender cannot distinguish that from a failure before commit. It retries under the same event ID. The receiver's unique inbox record and business change should commit together, so a duplicate can be acknowledged safely.

**Why is a lease not enough?** An expired owner can wake up after another worker takes over. A unique lease token acts as a generation identifier in a conditional update. Database time must also show an unexpired lease. This prevents stale state writes, but cannot revoke a remote request already sent.

**Does SKIP LOCKED guarantee fairness or FIFO delivery?** No. It permits workers to skip locked rows while claiming. Retries, disabled endpoints, timing, concurrency and receiver latency all affect observed order. The implementation makes no ordering or tenant-fairness guarantee.

**How do you protect another workspace's data?** Authenticate a hashed high-entropy key, derive tenant ID from the key rather than request input, scope reads and writes, and enforce ownership relationships with composite foreign keys. Test foreign IDs on detail, replay, pause, and pagination routes. Row-level security would provide another layer; it is not enabled here.

**What does the p95 number mean?** Ninety-five percent of completed attempt durations in the last hour fall at or below that value, using PostgreSQL's continuous percentile calculation and rounding. It includes HTTP failures with a completed duration. It excludes queue delay and is not the final event-delivery latency.

## Personal ownership extensions

Choose one substantial feature. Write its design before coding, add tests against its failure mode, measure it, and record the tradeoff. These are not implemented in the supplied baseline.

| Extension              | Required behavior                                                               | Evidence to produce                                             |
| ---------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Durable receiver inbox | Unique event ID and business effect commit in one transaction; survives restart | Lost-ack test with one durable side effect                      |
| Queue age metric       | Report oldest eligible job age and end-to-end delivery latency by tenant        | Query plan, before/after load report, alert threshold rationale |
| Tenant fairness        | Busy workspace cannot consume all slots indefinitely                            | Two-tenant starvation test and documented throughput tradeoff   |
| Circuit breaker        | Repeated endpoint failures temporarily reduce attempts, then half-open safely   | Deterministic clock tests, concurrent half-open ownership test  |
| Secret rotation        | Version secrets; overlap verification windows; re-encrypt safely                | Rotation test covering old queued events and key rollback       |
| Retry-After support    | Bounded valid server hints affect retry scheduling                              | Numeric/date parsing and malformed-header tests                 |

## Resume wording

Use a factual baseline only after you can explain it:

“Built a TypeScript webhook delivery service with PostgreSQL-backed job claims, expiring leases, HMAC signatures, tenant-scoped API keys, and a React operations console; verified concurrency, replay, and crash recovery with integration tests.”

After running and recording your own workload, replace placeholders with actual results:

“Measured [N] accepted events at [C] concurrent clients on [hardware and database], with [p95] ingestion latency and [errors]; documented queue drain time using [W] worker slots.”

Do not claim production traffic, a company deployment, revenue, a large user count, zero failures, or personal authorship of decisions you cannot explain. Describe the AI assistance honestly if asked, and emphasize the changes, investigations, and measurements you personally performed.

## A practical six week track

| Week | Project ownership work                                                            | Finished evidence                                             |
| ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 1    | Run the system; trace one event; draw the schema without copying                  | Annotated request trace and a two minute explanation          |
| 2    | Reproduce duplicate ingestion and concurrent claims; study transaction boundaries | Explain one SQL query and one race test from memory           |
| 3    | Perform receiver-outage and lease-expiry drills; learn signature verification     | Failure timeline and a reproducible recording                 |
| 4    | Design and implement one extension                                                | Focused branch, tests, design note                            |
| 5    | Measure ingestion and delivery separately; inspect query plans                    | Honest benchmark report with limitations                      |
| 6    | Record the demo; tighten README; rehearse questions; review feedback              | Portfolio link, concise resume bullet, application-ready demo |

This is a suggested schedule, not a reason to delay applications. Maintain regular DSA practice, revise SQL/OS/networking, and apply to suitable internships and entry-level roles in parallel. Track each application and its eligibility requirements separately; sending applications or contacting recruiters is outside this project's automation.
