# Reconstructed development timeline

**Reference period: November 6–December 5, 2026. Timezone: Asia/Kolkata
(IST, UTC+05:30).** This is a revised, illustrative development schedule based on
the implemented code and the reconstructed commit sequence. These reference dates
are not verified dates of development and are not Git author or committer dates.

The milestone grouping has been adjusted at the user's request to follow the
actual dependency order of `R01`–`R47`. The original daily reference times are
retained. Each reconstruction commit belongs to exactly one consecutive group;
there are no repeated steps, gaps, or jumps backward in commit order.

## Milestone sequence

| Reference date | Time (IST) | Reconstructed development milestone                         | Commits                                                                                                                                         |
| -------------- | ---------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-06     | 19:24      | Initialize project and lock dependencies                    | [R01](https://github.com/sahilimamk/relayforge/commit/c3d9a9ad148d8695c0028ad26ad4ea0b90e2bb91)                                                 |
| 2026-11-07     | 11:42      | TypeScript configuration and formatting                     | [R02–R03](https://github.com/sahilimamk/relayforge/compare/c3d9a9ad148d8695c0028ad26ad4ea0b90e2bb91...031c2d823760bd33c9630355c09e173b41c94372) |
| 2026-11-08     | 16:35      | Runtime configuration and secure local setup                | [R04–R05](https://github.com/sahilimamk/relayforge/compare/031c2d823760bd33c9630355c09e173b41c94372...1d010705a70cfeb511475596eb4abbeeb3cd774b) |
| 2026-11-09     | 21:18      | PostgreSQL pool and transaction boundaries                  | [R06](https://github.com/sahilimamk/relayforge/commit/d9869ad060334e4e701552d3033310bed047fcf6)                                                 |
| 2026-11-10     | 18:47      | Cryptographic foundations: hashes, encryption and HMAC      | [R07](https://github.com/sahilimamk/relayforge/commit/2b04b00a291a66ea856ee6811d10b9b92e425c22)                                                 |
| 2026-11-11     | 20:12      | Database schema and tenant ownership constraints            | [R08](https://github.com/sahilimamk/relayforge/commit/e56a7711d1bca7456fbde403a08604860099b262)                                                 |
| 2026-11-12     | 22:06      | Checksummed database migrations                             | [R09](https://github.com/sahilimamk/relayforge/commit/4fd4b22f6afbc6c4da6abc3a0f6dd211ebddde27)                                                 |
| 2026-11-13     | 19:38      | Tenant provisioning and isolated demo data                  | [R10–R11](https://github.com/sahilimamk/relayforge/compare/4fd4b22f6afbc6c4da6abc3a0f6dd211ebddde27...abf0e516d6e7e56289df35a8e0558a22a805e909) |
| 2026-11-14     | 14:25      | HTTP failure classification and exponential retry policy    | [R12](https://github.com/sahilimamk/relayforge/commit/9a14d5375524cd2b28a356a731d06faff4b20865)                                                 |
| 2026-11-15     | 17:52      | Atomic event ingestion, idempotency and persistent queue    | [R13](https://github.com/sahilimamk/relayforge/commit/236cf80b807d57ca33cf48b0d6f769a0e462e5ca)                                                 |
| 2026-11-16     | 21:34      | Atomic job claiming and expired-lease recovery              | [R14](https://github.com/sahilimamk/relayforge/commit/778c810f54024318d0835bd5270cbfad55ea4a27)                                                 |
| 2026-11-17     | 20:16      | Fenced completion, retry scheduling and dead letters        | [R15](https://github.com/sahilimamk/relayforge/commit/7277e554c9317807edd56039bcc78648d46ccc91)                                                 |
| 2026-11-18     | 23:08      | Replay mechanism with preserved event history               | [R16](https://github.com/sahilimamk/relayforge/commit/3f3872d020633b09c57d00fe7c8eebed44f45db6)                                                 |
| 2026-11-19     | 19:43      | Destination security and bounded HTTP transport             | [R17](https://github.com/sahilimamk/relayforge/commit/6533b8f189cd542bc9d9eee2f2b4b916fd9e7850)                                                 |
| 2026-11-20     | 21:27      | Unit tests for cryptography, retries and destination policy | [R18](https://github.com/sahilimamk/relayforge/commit/8cddaa948163f8d4887d57c3965801946d6c4a5a)                                                 |
| 2026-11-21     | 13:56      | Express API foundation, health and error handling           | [R19](https://github.com/sahilimamk/relayforge/commit/afdc214c5f78daecd500ed1c44001a26f6480547)                                                 |
| 2026-11-22     | 18:32      | API key authentication and webhook endpoint management      | [R20–R21](https://github.com/sahilimamk/relayforge/compare/afdc214c5f78daecd500ed1c44001a26f6480547...ce601c946deed3566b390ff06011eedcf1e169bb) |
| 2026-11-23     | 20:45      | Request validation and event ingestion API                  | [R22](https://github.com/sahilimamk/relayforge/commit/1404220ba8f581c144f40e17ccde85bd103a7f9c)                                                 |
| 2026-11-24     | 22:14      | Delivery history, replay API and dashboard statistics       | [R23–R24](https://github.com/sahilimamk/relayforge/compare/1404220ba8f581c144f40e17ccde85bd103a7f9c...4d371a9444d344ee75fd7f6ae3d5dff674d8f5f2) |
| 2026-11-25     | 19:28      | API key management, rate limiting and server lifecycle      | [R25–R27](https://github.com/sahilimamk/relayforge/compare/4d371a9444d344ee75fd7f6ae3d5dff674d8f5f2...8d33e678a9f2a578445e4b3f40163d0e6c2712d7) |
| 2026-11-26     | 21:07      | Concurrent worker, HMAC delivery and signed receiver        | [R28–R30](https://github.com/sahilimamk/relayforge/compare/8d33e678a9f2a578445e4b3f40163d0e6c2712d7...4a5b20af949063c99bde465b6a25a2b84bdbf1c1) |
| 2026-11-27     | 18:54      | Integration tests for isolation, concurrency and recovery   | [R31](https://github.com/sahilimamk/relayforge/commit/e6d7e6b233d14fd7e3876c6221b8750dffb9b0e8)                                                 |
| 2026-11-28     | 15:36      | React dashboard foundation and responsive styling           | [R32–R33](https://github.com/sahilimamk/relayforge/compare/e6d7e6b233d14fd7e3876c6221b8750dffb9b0e8...23f8e8c742c841f56cb97dc381b29207cfe106b6) |
| 2026-11-29     | 17:22      | Dashboard API integration and operator workflows            | [R34](https://github.com/sahilimamk/relayforge/commit/9c8d386a12df03a0d40baf1370272ada28d1da89)                                                 |
| 2026-11-30     | 22:41      | Demo scenarios and duplicate-submission checks              | [R35](https://github.com/sahilimamk/relayforge/commit/2d71969887b7b5f98c47ecd0d66f73f52572ffad)                                                 |
| 2026-12-01     | 20:18      | Bounded load harness and ingestion measurements             | [R36](https://github.com/sahilimamk/relayforge/commit/40f54c121cfcf29589549b82efdc713e2c9d17a0)                                                 |
| 2026-12-02     | 19:56      | Docker image and PostgreSQL Compose configuration           | [R37–R38](https://github.com/sahilimamk/relayforge/compare/40f54c121cfcf29589549b82efdc713e2c9d17a0...56b0f2e1380cb86d8205abdd2ede356c2e0551a0) |
| 2026-12-03     | 21:32      | GitHub Actions CI                                           | [R39](https://github.com/sahilimamk/relayforge/commit/5225d56b726e397f15f0d7498c12a2b4acf062dc)                                                 |
| 2026-12-04     | 18:46      | API contract, README, architecture and project guides       | [R40–R46](https://github.com/sahilimamk/relayforge/compare/5225d56b726e397f15f0d7498c12a2b4acf062dc...f781b4ccaade07a373920db60cbaa2c74e9afd48) |
| 2026-12-05     | 22:15      | v0.1.0 release notes and validation preparation             | [R47](https://github.com/sahilimamk/relayforge/commit/606888491828c584f625a94778c3090365e08344)                                                 |

## Why this order

- Configuration, PostgreSQL access, cryptographic helpers, schema and migrations
  precede tenant provisioning and consumers that import them.
- Retry policy and durable queue primitives precede the API and worker. Ingestion,
  idempotency and original-job insertion share one transaction, so they form one
  atomic milestone. Lease recovery, fencing and dead-letter outcomes remain with
  the claim/completion code that implements them.
- HMAC helpers appear with cryptographic foundations; signed delivery is connected
  when the worker is introduced. Destination transport is ready before it is used.
- API authentication, endpoint control, event validation, operational queries and
  rate limiting build on those primitives. Worker and real HTTP integration tests
  precede the dashboard that displays their results.
- Dashboard integration precedes demo/load tooling, containers, CI, documentation
  and release preparation. The seven documentation steps share the December 4
  milestone because each is an independent, substantive document or guide import.

The implementation is preserved as supplied. The milestone grouping reflects
functional boundaries in that code; it does not split tightly coupled behavior
into invented changes just to assign a separate day to every original label.

## Actual Git history and release

The 47 reconstruction commits were actually created on **December 6, 2026,
17:18:31–17:18:33 IST**. Their commit messages and timestamps remain unchanged.
The earlier published baseline and the subsequent integration merge are also
preserved. The annotated `v0.1.0` tag continues to point to integrated commit
`5636811fe630e067fa8af5c9db1cbe0d335b9a72`; this documentation correction does not
move that published tag. Its actual creation time is December 6, 17:22:23 IST.

This revision is a new documentation commit made at its actual current time.
It changes the reference schedule, not the published ancestry. The five original
feature branches retain their phase tips; the correction is published on `main`.
See [provenance](PROVENANCE.md) for the archive evidence and reconstruction method.

Inspect the recorded dates and complete commit messages with:

```bash
git log --all --date=iso-strict --format=fuller
git log --all --grep='Reconstruction-Step: R14'
```

The reference schedule should always be presented as reconstructed milestones.
It does not establish a month of independently verified historical activity.
