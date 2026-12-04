# RelayForge Engineering Guide

This guide teaches you to run, explain, debug, and extend the project supplied in this repository. It assumes basic JavaScript, a little TypeScript, HTTP, and simple SQL. You do not need prior distributed-systems experience. The goal is to become able to reason about the code and defend its tradeoffs in an interview.

The working baseline is a webhook delivery service: a producer submits an event, the service stores it, a worker sends it to a partner, and an operator can inspect failure and recovery. It uses the Node, React, TypeScript, SQL, and Linux skills already present in your portfolio. The difficult parts are ownership and failure boundaries. Understanding those parts provides useful interview evidence; the project cannot guarantee employment.

## 1 A learning map

Read the README and run the system before studying every file. Watch one successful event and one failed event in the console. Then read the schema and the queue module. Once you can trace a delivery, study network controls, authentication, the dashboard, and tests. Finally, perform the failure exercises and implement one extension yourself.

By the end, you should be able to explain why `202 Accepted` is different from “the partner processed the event,” why a database transaction cannot include an arbitrary receiver's business transaction, and why a lease token matters after ownership expires. You should also be able to identify the tenant boundary in each API query and distinguish a measured result from an architectural target.

### Vocabulary you will use

- **Producer:** the application reporting that a business event happened.
- **Webhook:** an HTTP request that notifies another service about an event.
- **Event:** an immutable accepted message with one stable ID and stored outbound bytes.
- **Delivery:** a bounded effort to deliver that event to one endpoint; a replay has another delivery ID.
- **Attempt:** one worker claim and the associated HTTP effort, or an abandoned claim with an unknown result.
- **Lease:** temporary database ownership of a delivery row.
- **Fencing token:** a unique claim identifier required when a worker tries to commit a result.
- **Idempotency key:** a producer-supplied identifier used to deduplicate ingestion within one workspace.
- **Dead letter:** a delivery that stopped automatic attempts because of a terminal result or exhausted budget.
- **Tenant:** a workspace whose data is isolated through authentication and scoped queries.

Checkpoint: explain event, delivery, and attempt using an order notification that fails twice and succeeds on the third attempt. There is one event, one delivery, and three attempts. Replaying a dead delivery adds another delivery while preserving the event ID.

## 2 Run the project and observe it

Use Node 24. In the repository root, run `npm ci`, `npm run setup`, `docker compose up -d db`, `npm run migrate`, and `npm run seed`. Setup generates random local credentials and refuses to overwrite an existing `.env`. The default database URL connects to the PostgreSQL container through host port 55432.

Start `npm run dev:receiver` in one terminal and `npm run dev` in another. The latter starts the API, worker, and frontend development server together. Open `http://127.0.0.1:5173`, copy the demo API key from `.env`, and connect. Run `npm run demo` in a third terminal.

The three seeded destinations are controlled experiments. `/ok` responds successfully. `/flaky` returns 503 for the first two requests for each event, then succeeds. `/fail` returns 503 until the delivery exhausts its budget. The fixture verifies the same HMAC signatures a real receiver would verify. Its deduplication state is in memory and disappears on restart.

Observe the difference between ingestion and delivery. The demo prints acceptance immediately. The worker may not have sent anything yet. The dashboard later shows processing, retry, delivered, or dead. Record the IDs from one acceptance response and locate the corresponding delivery and attempts.

If the UI cannot connect, check that the API is on port 4300 and inspect its terminal. If the API is up but delivery fails, check the receiver and worker separately. If you see a database connection error, verify the database health and URL. If an endpoint is rejected, compare its exact origin with `ALLOWED_DESTINATIONS`. Avoid changing several layers at once; isolate the first failing boundary.

Read `docs/OPERATIONS.md` before changing to containerized application processes. A loopback destination inside a worker container points to that container, not your host receiver.

Exercise: use `SECOND_API_KEY` to connect to the second seeded workspace. It should have no access to the first workspace's endpoints or deliveries. Switch back and confirm the original data still exists.

## 3 The complete request path

The producer sends `POST /api/v1/events` with a Bearer key, an `Idempotency-Key` header, an endpoint ID, an event type, and a JSON object called `data`. `src/api/app.ts` authenticates the key and derives the tenant ID from the database. The producer does not get to choose that tenant ID in the request body.

Validation checks the input shape, event-type characters, payload nesting, and header length. The body is capped at 64 KiB. These limits bound ordinary parsing and canonicalization work. The API then calls `enqueue` in `src/core/queue.ts`.

Inside one transaction, enqueue checks the endpoint belongs to the tenant and is enabled, inserts the event if its idempotency key is new, creates the delivery, and writes an audit entry. The event stores both JSON data and the exact outbound body string. A successful commit makes the work visible to workers before the API returns its acceptance response.

A worker slot calls `claim`. Claim recovery handles a small batch of expired jobs, selects eligible work, assigns a fresh token and deadline, increments the attempt count, and inserts an attempt record. It commits before any outbound request begins. `src/worker/process.ts` decrypts the endpoint secret, signs the stored bytes, performs HTTP delivery, and calls `finish`.

Finish checks that the worker still owns the current unexpired lease. It chooses a final, retry, or dead state and updates the attempt record in the same transaction. The React console reads the API every three seconds. It never updates PostgreSQL directly and does not infer success from a producer's acceptance response.

The process boundaries are deliberate: API and workers can restart independently. The database is the durable coordination point. The receiver is outside that transaction boundary, which is the source of the most interesting uncertainty in the system.

Checkpoint: draw four boxes for producer, API, database, and receiver. Add the worker. Mark each transaction boundary and the point at which the API can safely return 202. Explain what could happen if the worker crashes immediately after each arrow.

## 4 Read the database schema

Start with `db/001_initial.sql`. `tenants` stores workspaces. `api_keys` associates high-entropy token hashes with a workspace and optional revocation time. `endpoints` stores destination URLs, encrypted signing secrets, and pause state. None of those tables stores a user's password because this version has no password account system.

`events` stores the accepted business notification. The unique pair `(tenant_id, idempotency_key)` is the final authority for deduplication. `request_hash` records the canonical request's SHA-256 digest so conflicting reuse can be detected. `body` preserves outbound bytes across retries. `payload` is JSONB so the console can display structured data.

`deliveries` stores scheduling and ownership state: status, attempt count, maximum attempts, next eligible time, lease token, lease deadline, last result and replay ancestry. `attempts` records each claim. The unique pair `(delivery_id, attempt_no)` prevents two records from representing the same numbered claim. A claim can be recorded without a completed network duration if the worker disappears.

`audit_log` records important administrative or ingestion actions. It is not a complete append-only event store for every worker state change. Attempt history and worker logs provide delivery execution evidence. Do not describe the audit table as tamper-proof; database administrators can change it.

Composite foreign keys connect an event or delivery's tenant to the endpoint or event it references. Without them, a programming bug could insert an event whose tenant field says one workspace while its endpoint belongs to another. Foreign keys enforce the relationship when data is written. Reads still need tenant conditions.

The queue indexes are partial: waiting work is indexed separately from expired processing work. The feed index begins with tenant ID and then orders by creation time and ID. Indexes trade write cost and storage for faster access. They are chosen for known queries, not because every column deserves one.

Exercise: write a query that counts dead deliveries for one tenant and a query that lists attempts for one authorized delivery. Then inspect the API detail handler. Notice that it verifies delivery ownership before querying attempts by delivery ID.

## 5 Transactions and duplicate submissions

An in-memory “check whether this key exists, then insert” is unsafe under concurrency. Two requests can both observe absence and then create two jobs. A unique database constraint arbitrates the race even when requests arrive at different API processes.

Enqueue uses `INSERT ... ON CONFLICT DO NOTHING RETURNING id`. A newly inserted event leads to a new delivery in the same transaction. If another request already inserted that key, the loser reads the committed event and its original delivery. Matching content returns those IDs with `duplicate: true`. A different request hash causes HTTP 409.

The hash uses a canonical representation of the request. Object keys are recursively sorted, so `{a: 1, b: 2}` and the same object with reversed keys are equivalent. Array order remains significant. The endpoint and event type are included in the hashed input, so the same key cannot silently be reused for another destination or meaning. JavaScript JSON numbers and values define the accepted representation; this is not a universal cross-language canonical-JSON standard.

The event insert, delivery insert, and audit entry commit together. If delivery insertion fails, the event insertion rolls back too. That prevents a successful event row without its original work item. The API does not claim success until the transaction resolves.

This design has two different idempotency boundaries. Ingestion deduplicates a producer's request. Receiver processing deduplicates externally delivered events. A stable event ID connects repeated attempts, but RelayForge cannot force a partner's database to honor it.

The current behavior requires the endpoint to be enabled before even a duplicate ingestion request can be accepted. Pausing an endpoint therefore causes these resubmissions to return 404. This is documented behavior, and a useful possible API refinement: move duplicate resolution before the enabled check while preserving authorization and conflict detection.

Exercise: run the integration case that sends 25 identical requests concurrently. Explain why exactly one result is new and the rest are duplicates. Then change only `data.order` under the same key and explain the 409 without describing it as a server failure.

## 6 Concurrent claims and short locks

Two workers should not normally send the same job at the same time. In `claim`, the database selects due pending or retry rows joined to enabled endpoints. `FOR UPDATE OF d SKIP LOCKED` locks the chosen delivery row and skips rows another transaction already holds. One worker can claim useful work without waiting for another worker to finish its claim transaction.

The transaction writes status `processing`, a random UUID token, a database-time deadline, and an incremented attempt count. It also inserts the attempt record. These changes commit together. The row lock lasts for that short transaction, not for the entire HTTP request.

Holding a database lock while waiting on an external server would occupy a connection and block other work for a potentially long time. The lease is the replacement for that long lock. It expresses temporary ownership in stored data after the transaction ends.

Each worker process runs a configurable number of asynchronous slots. A slot claims and processes one job before asking for another. The slots can overlap network waits because Node's I/O is asynchronous. This is concurrency, not CPU-parallel JavaScript execution. CPU-heavy transforms would need another design, such as worker threads or a separate processing service.

The ordering clause prefers earlier eligible jobs. It does not promise strict FIFO delivery. Locked rows can be skipped, receiver calls finish at different times, retries have later eligibility, and disabled endpoints are omitted. There is also no per-tenant fair scheduler. One busy workspace can dominate available work.

The [PostgreSQL locking documentation](https://www.postgresql.org/docs/17/sql-select.html) explains the locking clause. In this project, judge correctness by the complete claim transaction and tests, not by the presence of one SQL keyword.

Checkpoint: explain the 16-claimers, 12-jobs integration test. Four calls should find no work, the other twelve should return distinct delivery IDs, and no claim should wait for an HTTP operation.

## 7 Crash recovery and fencing

A worker can crash after claiming, after sending, or after receiving a response but before recording it. The database cannot infer which network side effects happened. It only knows that the owner's deadline expired without a committed result.

Before selecting new work, claim recovery locks up to 100 expired processing rows. It marks each associated unfinished attempt `lease_expired`. If the attempt count already reached its maximum, the delivery becomes dead. Otherwise, it becomes retry and is immediately eligible. Lease fields are cleared so a new owner can be assigned.

Now consider a long pause rather than a crash. Worker A's lease expires. Worker B recovers the row and claims it with a different token. A wakes up and tries to record success. A plain update by delivery ID would overwrite B's work. Finish therefore requires the delivery ID, matching token, processing state and an unexpired deadline. A's conditional update affects zero rows and returns false.

This is fencing at the database state boundary. It prevents old owners from committing authoritative state after a successor takes over. It cannot retract an HTTP request, prevent a receiver from applying a request it already received, or make two independent databases transact atomically.

The lease is deliberately longer than the network deadline. Configuration requires more than a two-to-one ratio. That leaves room for normal scheduling and persistence, but a sufficiently long event-loop pause or database stall can still cause expiry. There is no heartbeat extension in v0.1. Treat lease duration as an operational choice to measure, not a magic constant that proves safety.

Attempt budgets count claims, including claims abandoned by a crash. This bounds automatic effort even if workers keep failing. A dead job can represent an unknown receiver outcome, not proof that the receiver never applied it.

Exercise: draw a timeline with A claiming at time zero, its lease expiring, B claiming, A completing, and B completing. Label which update is accepted and why. Then explain what the receiver must do if both A and B's requests reached it.

## 8 Retry policy and replay

`src/core/policy.ts` classifies a null network result, HTTP 408, 425, 429, and 5xx as retryable. HTTP 2xx is successful. Other statuses, including redirects and most 4xx responses, are terminal in this implementation. A terminal status can still reflect configuration that an operator can fix, such as a wrong secret causing 401; automatic repetition would not solve it.

For failed attempt number n, the retry cap doubles from the base interval and stops growing at one hour. Equal jitter selects a delay between half that cap and the full cap. With the default base of one second, the first failed attempt waits about 0.5 to 1 second, the second about 1 to 2 seconds, and the third about 2 to 4 seconds. The database stores the next eligible time.

Jitter spreads load when many destinations recover together. Without it, a large batch that fails at the same moment can retry in a synchronized wave. The current policy does not obey Retry-After response headers, implement circuit breakers, or impose shared destination limits. Those are meaningful extensions rather than hidden features.

Dead-letter replay creates another delivery for the same event. It does not erase or reset old attempts. The old dead row remains evidence. The replay gets a fresh attempt budget but retains the event ID and stored body, so a receiver can recognize that the business event is the same.

Replay locks the source delivery and checks for an already-active direct replay. That serializes concurrent clicks on the same source. An active replay prevents another with 409. Once it terminates, another replay is possible; a replay that itself dies can also be replayed. The system records ancestry, rather than claiming a global once-only replay policy.

Exercise: compare a new producer event, a repeated ingestion request, an automatic retry, and a manual replay. State which IDs are reused in each case. A new business event should use a new ingestion key; retrying a failed HTTP acknowledgment should not invent a new business identity.

## 9 Signatures and safe receiver effects

`src/core/crypto.ts` signs the exact outbound body with HMAC SHA-256. The signed message is the decimal timestamp, a dot, and the body bytes. The header carries `t=<timestamp>,v1=<hex digest>`. The same event body is stored at ingestion and reused on retries. Each attempt uses a current timestamp and signature.

Verification parses the expected header format, rejects timestamps outside a five-minute window, recomputes the digest, and compares fixed-length byte buffers with a timing-safe comparison. Changing whitespace in the body changes the signature. A receiver must read raw bytes before any middleware parses and reserializes JSON.

The timestamp limits replay of old signed requests; it does not replace event-ID deduplication. Two valid signatures for the same event within the allowed window can both pass authentication. A receiver should begin a database transaction, insert the event ID into a uniquely constrained inbox, apply its business change if the insert is new, and commit those actions together. It can acknowledge a known duplicate without repeating the effect.

The fixture's in-memory map demonstrates the concept during one process lifetime. It is intentionally inadequate for durable effects. Restarting the fixture clears its map. Its retention and resource behavior are also simplified. Building a PostgreSQL-backed receiver inbox is one of the strongest next ownership exercises.

Signing secrets are encrypted in RelayForge's database because the sender needs to recover the original secret to compute HMAC. API keys can instead be stored as one-way hashes because authentication only needs to compare a supplied high-entropy token. These different requirements explain the different storage choices.

The [Stripe webhook guide](https://docs.stripe.com/webhooks) provides a real-world reference for duplicate handling and verification. RelayForge defines its own event envelope and signature format. It does not claim compatibility with a payment provider or handle real payments.

Checkpoint: explain why hashing the endpoint signing secret would break this implementation, while hashing a random API key still allows authentication. Then explain why HMAC verification alone cannot stop duplicate business side effects.

## 10 Outbound network security

A service that sends requests to user-supplied URLs can be tricked into calling private services or cloud metadata endpoints. This is server-side request forgery. RelayForge limits who can select a destination and where requests can go.

The operator configures exact allowed origins, including scheme, hostname and port. A tenant may choose a path on those origins. URLs with credentials or fragments are rejected. Outside explicit local fixture mode, the destination must use HTTPS. The production policy rejects private, loopback, link-local, multicast and other non-public address ranges according to `ipaddr.js` classification.

For every attempt, the service resolves the host, checks every returned address, selects an approved address and pins it into the actual HTTP connection's lookup callback. Simply checking DNS and later letting the HTTP client resolve again leaves a DNS-rebinding window. The original hostname stays in the request URL, so Host and TLS identity checks retain the intended name.

The HTTP client does not follow redirects. Otherwise an allowed public endpoint could redirect to a forbidden internal URL. A single deadline covers DNS and the request lifecycle. An already-running DNS operation may finish later, but its late result cannot trigger the request after the deadline. Response data is discarded and bounded to 64 KiB rather than accumulated indefinitely.

Local mode explicitly permits the included loopback HTTP receiver. It is a development exception, not a safe hosted default. The code defaults the flag to false; `.env.example` sets it true for the documented local demo. A real deployment should also restrict network egress independently of application checks.

See [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) for the broader threat model. Application validation is one layer, and operator allowlists still require care about what each permitted service can do with supplied paths and query strings.

Exercise: test a different port, URL credentials, a private metadata address, and an allowed origin's redirect endpoint. Explain which check rejects each one. Then describe how an allowlisted service that internally proxies arbitrary query-string URLs could create another risk outside RelayForge's direct URL checks.

## 11 Authentication and authorization

Workspace API keys are random bearer credentials. Possession grants full control over that workspace in v0.1. Authentication hashes the submitted token and looks for an active row joined to its tenant. There is no cache of successful keys, so revocation affects later authenticated requests after the revocation commits.

Authorization begins with the derived tenant ID. Every user-facing resource lookup or modification must use it. A UUID is an identifier, not an access-control mechanism. Returning 404 for another tenant's resource avoids confirming that the foreign ID exists. The integration suite probes detail, replay, pause, feed and cursor boundaries with a second tenant.

API-key creation returns the raw token once. The key list omits both token and hash. Signing-secret creation likewise returns the secret once; later endpoint reads omit it. AES-256-GCM gives secret ciphertext confidentiality and authentication under the master key. Random nonces ensure equal secrets do not produce equal ciphertexts.

The browser keeps the supplied key in React memory. A reload requires re-entry. This reduces persistent token storage but does not prevent a malicious script in the same page from using the active session. Helmet provides baseline HTTP headers, and production frontend code is served from the same origin. There are no browser cookies and no cross-origin API permission configured by default.

The present key model has no roles, user identities, refresh sessions or endpoint ownership verification. The IP rate limiter is process-local and is not a shared tenant quota. These are clear limits on public deployment. More authentication machinery should answer a concrete product requirement, not be added only for a longer technology list.

Exercise: create a second key using the API, authenticate with it, revoke it using the original key, and verify the new key gets 401. Explain why revoking the last active key can lock an operator out and how an authorized server operator could recover through a deliberate administrative process.

## 12 Understand the React console

`web/src/main.tsx` is a compact client for the real API. It stores workspace credentials, filters, pagination state, endpoints, aggregate metrics, selected delivery details, form input, loading state and errors. It does not create simulated delivery rows to make a screenshot look busy.

The refresh operation fetches the workspace identity, overview, endpoints and delivery feed. Polling runs every three seconds and is cleaned up when its dependencies change or the component unmounts. Query parameters carry the selected status and cursor. A failed update displays a connection error; existing data is a previous snapshot, not proof of a current successful refresh.

The feed uses keyset pagination. The cursor identifies a previously visible row in the same tenant. The server compares `(created_at, id)` pairs below that row and uses the same ordering for the result. Including the ID breaks timestamp ties. This avoids offset drift when newer deliveries arrive, although a live row's status can change and therefore change filter membership between requests.

Inspecting a delivery opens its attempt history and payload. Details are a snapshot until the operator selects Update. Replaying a dead delivery returns a new delivery ID and opens its details. Pausing an endpoint updates server state; it does not merely hide UI rows. Keys can be managed through the API but do not have a separate console screen in this version.

The accepted count includes replay delivery rows, which is why the label says deliveries rather than unique business events. The p95 metric measures completed HTTP attempt duration during the last hour. It does not measure how long a business event waited in the queue. A correct label is part of correct engineering.

Exercise: make a browser request fail temporarily, observe the error state, then restore the API. Inspect the Network panel and explain which requests refresh and how the polling interval affects staleness. Do not infer WebSocket use from a “live” label; this console deliberately uses polling.

## 13 Tests that protect the design

The six unit tests cover canonicalization, authenticated encryption, byte-sensitive signature verification, retry classification and delay bounds, IP range policy, and exact-origin URL checks. These functions can be checked quickly without PostgreSQL.

The seventeen integration tests use a real database and local HTTP receiver. They check concurrent duplicate ingestion, API status behavior, tenant boundaries and database constraints, competing claims, expired leases and stale results, exhaustion after a crash, signed retry delivery, permanent errors, deadlines, redirects, vetted hostname lookup, oversized responses, replay races, pause and resume, key revocation, pagination and scoped statistics.

The integration suite requires an explicit disposable database whose name ends in `_test`. It resets the public schema. That is suitable for a controlled test database and dangerous for important data, which is why the command is guarded and documented. The tests do not use the application database or silently skip when setup is missing.

Testing an expired lease by moving its deadline into the past is a deterministic state-level check. It proves the recovery and fencing logic for that stored condition. It is different from physically killing an operating-system process during a remote transaction. Both are useful; make your validation claims precise.

The concurrent-ingestion test protects a cross-request invariant. The stale-worker test protects an interleaving. The redirect and timeout tests protect network behavior. These are stronger than checking only that a function returned the value its own implementation constructs.

Run `npm run typecheck`, `npm test`, the guarded integration command, and `npm run build`. The configured GitHub workflow repeats those checks with PostgreSQL 17. Local verification used PostgreSQL 14.24 because that was the installed server. No remote CI success is claimed until a real hosted run exists.

Exercise: temporarily remove the lease-token condition from finish in a separate local branch. Predict which test should fail, run that focused test, and restore the implementation. The exercise is complete when you can describe the bug independently of the assertion text.

## 14 Performance and operational reasoning

Measure ingestion and delivery separately. The load harness sends bounded concurrent requests to the local API and reports response statuses, completed request rate and p95 ingestion latency. It does not wait for the queue to drain and does not establish end-to-end throughput. A 429 response is rejected work and must not be counted as accepted capacity.

To measure delivery, record the number of successful attempts over time, backlog growth, oldest eligible job age, and the time until all accepted jobs reach a terminal state. Record worker slots, database connections, receiver latency, payload size, database version, hardware and errors. Change one variable per comparison and run enough repetitions to reveal normal variation.

A worker with four slots and a receiver that takes about 200 milliseconds per request has a rough network-capacity upper bound near twenty attempts per second before other overhead. This is a planning approximation, not a measured result. Retries consume capacity too, and a slow or failing endpoint can reduce throughput for other tenants.

The API and each worker process allow up to sixteen database connections. Scaling containers multiplies that budget. Idle slots poll the queue independently, so aggressive polling can add database work even when there are few events. A notification mechanism could reduce latency or empty polls, but notifications alone are not durable work storage.

PostgreSQL queue tables grow with historical deliveries and attempts. Production operation requires retention, archival, vacuum awareness, query-plan inspection and backup restoration. The current project provides none of these as an automated service. There is also no circuit breaker, fair scheduler, Prometheus exporter or alert routing.

Exercise: run the default 200-request workload, keep its raw JSON output, and separately measure queue drain. Repeat with one and four worker slots while holding the receiver behavior constant. Explain why faster ingestion does not necessarily make delivery faster. Use actual results in your resume only after recording the conditions.

## 15 Design decisions and the next extension

One durable store keeps the initial consistency boundary understandable. PostgreSQL is both the source of accepted work and the coordination point for claims. Adding Redis or Kafka might be justified by measured fan-out, retention, isolation or scale needs, but it would also introduce another failure boundary. The current design should first be evaluated against an explicit workload.

Polling keeps the UI and worker mechanisms easy to inspect. The console does not need subsecond updates for the current demo. A broker or push transport could improve specific latency requirements later; it would not replace database invariants, authorization, or delivery evidence.

The strongest next feature is a durable receiver inbox. Create a second service with its own PostgreSQL table containing a unique event ID. In one transaction, insert the inbox row and apply a small business effect such as incrementing an order notification count. Simulate a committed effect followed by a dropped acknowledgment. A repeated delivery should return success without incrementing again, even after receiver restart.

Other useful extensions include tenant fairness, queue-age and final-delivery latency metrics, bounded Retry-After handling, endpoint circuit breakers, secret versioning, and signing-key rotation. Pick one, define its observable behavior, write a design note, implement it, and test the failure it addresses. Do not list all of them as finished features.

Checkpoint: explain a limitation you chose to keep and the evidence that would make you revisit it. A reasoned boundary is more convincing than claiming every production capability already exists.

## 16 Prepare to explain the project

Read `docs/INTERVIEW_PLAYBOOK.md` and rehearse its five-minute demo. Start with the producer's problem, show successful and failed delivery, explain duplicate ingestion, then draw the expired-lease timeline. Finish with one tradeoff and one extension you personally implemented or measured.

For a deeper discussion, be ready to write the conditional completion update, explain why locks end before HTTP begins, distinguish ingestion keys from event IDs, and describe tenant isolation without relying on unpredictable UUIDs. Also be ready to explain that a timeout means uncertainty, not proof of no side effect.

Your first resume bullet should describe actual functionality and validation. Add scale numbers only after measurement. Do not claim a production deployment, customers, revenue, zero failures, or exactly-once delivery. Be honest about AI assistance and emphasize the investigations and changes you can personally defend.

Keep applications and coding-round preparation moving while learning the project. For backend roles, revise SQL joins and indexes, transactions, operating-system processes and threads, TCP and HTTP basics, and DSA. The source research supports this combined approach; it does not provide a guaranteed hiring formula. See `docs/RESEARCH.md` for dated evidence and its limits.

You own the project when you can reproduce its important failures, explain its database boundaries, make a tested change independently, and tell a reviewer what still needs work. Use that standard before deciding the repository is ready to represent you.

## 17 Source files and further reading

The README maps implementation files and commands. The operations guide explains configuration, containers, migrations and diagnostics. The OpenAPI file describes the HTTP contract. The security file states the implemented trust boundaries and deployment limits. The validation report records what was actually checked.

Primary references for study are [PostgreSQL SELECT and locks](https://www.postgresql.org/docs/17/sql-select.html), [Node 24 HTTP](https://nodejs.org/docs/latest-v24.x/api/http.html), [Node release policy](https://nodejs.org/en/about/previous-releases), [Express error handling](https://expressjs.com/en/guide/error-handling/), [Stripe webhook guidance](https://docs.stripe.com/webhooks), [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), and [Vite's guide](https://vite.dev/guide/). These references explain the underlying tools; the repository and tests are the authority for RelayForge's particular behavior.
