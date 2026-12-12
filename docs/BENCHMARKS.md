# RelayForge local benchmark

Run on **12 December 2026** against [`e2d0e1a`](https://github.com/sahilimamk/relayforge/commit/e2d0e1a75e7f4a8615fa25f8cc8354579d4baafd). The table shows medians across three trials at each client concurrency.

| Concurrent clients | Accepted events/s | API p95 (ms) | Delivered events/s | Queue drain (s) | Delivery rate range (events/s) |
| -----------------: | ----------------: | -----------: | -----------------: | --------------: | -----------------------------: |
|                  1 |              89.2 |         19.4 |               88.3 |            0.11 |                     86.3–133.1 |
|                 10 |             483.8 |         30.3 |              244.4 |            2.03 |                    240.6–246.5 |
|                 40 |             483.7 |        121.9 |              234.0 |            2.21 |                    224.2–236.8 |

All **9,000 measured events** returned HTTP `202` and reached `delivered`. Every trial finished with zero dead deliveries, non-`202` ingestion responses, or drain timeouts. The [per-trial results](benchmark-results.json) include the raw harness output and environment.

At concurrency 10, the API accepted **483.8 events/s** at **30.3 ms p95**. End-to-end delivery completed at **244.4 events/s**, with **2.03 s** to drain after the last acceptance. At concurrency 40, acceptance volume changed little while p95 rose to **121.9 ms** and delivery throughput slipped. I would use concurrency 10 for this setup and measure queue age, database wait and receiver latency before increasing it.

## Setup

- Intel Core i5-8350U, 4 cores / 8 logical CPUs, 15.49 GiB visible RAM and NVMe storage with ext4.
- Linux Mint 21.3 (Linux 5.15.0-208-generic), Node.js 24.16.0 and PostgreSQL 14.24 with `fsync` and `synchronous_commit` enabled.
- One API, one worker process with four slots and a 250 ms idle poll, one signed `/ok` fixture receiver and one load process, all on the same laptop over loopback. The receiver verifies signatures, keeps local fixture state and returns HTTP `200`.
- Each trial starts with fresh service processes and an empty delivery queue. It warms up with 80 successful events at concurrency 10 and waits until those are delivered. The measured batch then sends 1,000 small events, each with a distinct key, from a single workspace. The 1,200 requests/minute API cap remains in place.

## What the numbers measure

- **Acceptance throughput** counts HTTP `202` responses divided by elapsed submission time. **API p95** is the nearest-rank 95th percentile for successful responses, measured through body read.
- **Queue drain** measures time from the last successful ingestion response to the first database observation that all accepted delivery IDs have reached a terminal state. A 100 ms poll interval and database query time limit precision.
- **Delivery throughput** counts rows that reached `delivered` divided by time from the start of submissions through that same terminal observation. Workers process events during submission. Only delivery IDs returned by this run are tracked.
- These are short, successful, single-tenant bursts with a loopback receiver. The figures describe this laptop and workload. An internet receiver, retries, a larger dataset and other tenants can change the result. The separate medians in each column can come from different trials.

## Reproduce

Use a disposable local database. Follow the [local setup](../README.md#start-locally) to migrate and seed it. Set the API, worker and measurement command to the same `DATABASE_URL`, set `WORKER_CONCURRENCY=4` and `POLL_MS=250`, and point `API_URL` at the local production API. Build once with `npm run build`. For each trial, start fresh API, worker and receiver processes with an empty queue using `npm start`, `npm run worker`, and `npm run dev:receiver` in separate terminals. A fresh API resets the local rate-limit window.

```bash
LOAD_WAIT_FOR_DRAIN=true LOAD_COUNT=80 LOAD_CONCURRENCY=10 npm run --silent load
LOAD_WAIT_FOR_DRAIN=true LOAD_COUNT=1000 LOAD_CONCURRENCY=10 npm run --silent load
```

Repeat the measured command with concurrency 1, 10 and 40 in separate trials. Save the JSON output, including response statuses and terminal delivery counts. A run exits nonzero if any request fails acceptance, any tracked delivery dies, or the drain times out.
