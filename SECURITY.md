# Security model

RelayForge v0.1 is an educational portfolio implementation. It is suitable for local demonstrations and further engineering work. A public multi-user service needs the deployment and abuse controls described in [the operations guide](docs/OPERATIONS.md).

Workspace API keys grant full access to that workspace. Raw API keys are returned only at creation; PostgreSQL stores SHA-256 hashes of high-entropy tokens. The browser keeps a supplied token in component memory. There are no cookies, password accounts, or role restrictions. Treat a dashboard key as an administrator credential.

All API resource reads and writes are scoped to the authenticated tenant. Composite foreign keys enforce endpoint and event ownership at insertion. PostgreSQL row-level security is not enabled; a SQL bug can still break isolation, so adversarial API tests remain necessary.

Endpoint signing secrets are encrypted with AES-256-GCM under `MASTER_KEY`. The master key belongs in a secret manager in a hosted deployment and must be backed up independently. The implementation has no key rotation or key version envelope. Database payloads remain plaintext. Avoid personal or financial data in demos.

Outbound destinations require an exact operator-maintained origin allowlist. Outside explicit local mode, HTTPS is required and non-public address ranges are rejected. Every attempt resolves DNS again, checks all answers, and pins a checked answer into the connection lookup. HTTP redirects are not followed. A deadline covers resolution and the request; receiver responses are capped at 64 KiB. Network egress restrictions should also block private services and cloud metadata in a hosted environment.

Local mode permits private destinations to support the included receiver. Never carry `ALLOW_PRIVATE_DESTINATIONS=true` into an internet-facing service. The checked address policy is defense in depth, not a substitute for controlling network egress. DNS queries already in progress are not cancelled by the request deadline, although their result cannot start a late HTTP request.

HMAC signatures authenticate exact body bytes and include a timestamp. Receivers must check the timestamp window, use a timing-safe comparison, and deduplicate the event ID in a durable transaction. The in-memory receiver in `examples/` is a fixture, not a production inbox.

The API has a process-local IP rate limiter. There are no distributed quotas, per-tenant admission limits, billing controls, endpoint ownership verification, or automated abuse review. Do not accept arbitrary public signup with the current implementation.

For a vulnerability report, contact the maintainer privately through the contact method configured on the repository profile. Do not publish real keys, customer payloads, or internal URLs in a public issue. This repository has no dedicated security mailbox or response SLA.
