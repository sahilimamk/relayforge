# Contributing

Use Node 24 and install with `npm ci`. Keep changes focused on an invariant or an observable product behavior. Explain the failure before the change and the behavior after it.

Before a pull request, run `npm run format:check`, `npm run typecheck`, `npm test`, `npm run test:integration` against a disposable database, and `npm run build`. The integration command requires `TEST_DATABASE_URL`; it resets the `public` schema, and refuses database names that do not end in `_test`.

Never edit an applied SQL migration. Add a numbered SQL file in `db/`. Migration checksums detect accidental changes. Keep secrets out of source, screenshots, fixtures, and issue reports.

For queue changes, test concurrent claims, expired leases, stale completion, exhaustion, and replay. For API changes, include another tenant in the test. Tests should establish behavior that could otherwise regress, rather than duplicate a function's implementation.

Include a design note for changes to transaction boundaries, delivery policy or
security controls. Describe any configuration or operational impact in the pull
request and update the relevant project documentation.
