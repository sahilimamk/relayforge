# Project selection and hiring evidence

Research date: **4 December 2026**. Audience: Sahil, a 2027 CS undergraduate targeting off-campus backend and full-stack internships or junior SWE roles. This graduation year and stack came from existing local portfolio material; eligibility should still be checked against each application.

## Recommendation

Build and own **RelayForge**, a durable multi-tenant webhook delivery service. Its scope maps to your existing Node.js, Express, TypeScript, React, SQL, and Linux experience. The new depth is in consistency, failure handling, security, and operations. The recommendation is an engineering judgment from a small, targeted source sample. It is not a market-wide hiring study or an estimate of job probability.

## Evidence and interpretation

Amazon's official **SDE I Intern, University Talent Acquisition**, job 10541345, describes a six-month in-person India internship in 2027 and references distributed systems, scalability, and security. Its qualifications emphasize programming and CS fundamentals. This supports pairing a systems project with DSA preparation. It does not imply that this specific project earns an interview or that you meet every eligibility condition. See [the official role](https://www.amazon.jobs/en/jobs/10541345/sde-i-intern-amazon-university-talent-acquisition).

An official Cisco listing titled **Software Engineer Fullstack Nodejs Python React AWS PostgreSQL AI ML**, requisition 2012925, lists Bangalore and Gurgaon and describes end-to-end platform capabilities. The search-indexed employer description confirms overlap with React, Node.js, and PostgreSQL. The directly opened Workday page did not expose readable body text, so this source is used only as corroboration of stack relevance. It is not presented as a verified fresher vacancy. See [the employer listing](https://cisco.wd5.myworkdayjobs.com/en-US/Cisco_Careers/job/Bangalore-India/Software-Engineer---Fullstack--Nodejs--Python--React--AWS--PostgreSQL--AI-ML-_2012925-1).

Job listings can close or change. Verify their current status, graduation criteria, and availability before applying. No salary range or hiring probability is inferred from these examples.

## Alternatives considered

| Candidate                    | Stack fit | Main opportunity                                                       | Scope concern                                          |
| ---------------------------- | --------- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| Durable webhook platform     | Strong    | Transactions, concurrency, retries, security, explainable failure demo | Requires careful queue and network invariants          |
| Collaborative code workspace | Strong    | Real-time synchronization and editor experience                        | Sandboxed execution and operational scope become large |
| General commerce platform    | Strong    | Product breadth, data modeling, checkout flow                          | Differentiation needs a specific difficult constraint  |
| AI interview assistant       | Strong    | Evaluation, interaction design, model integration                      | Requires credible evaluation and external model access |

Webhook delivery offers the best ratio of achievable scope to inspectable backend depth for this portfolio. It also complements the real-time work already represented by DraftShot and the learning-tool work represented by DSA Buddy.

## Skills to evidence

| Skill                | Concrete repository evidence                                                          | Interview demonstration                                |
| -------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| SQL and consistency  | Atomic event/job transaction, composite ownership constraints                         | Race 25 duplicate submissions                          |
| Concurrency          | Row locks, SKIP LOCKED, expiring leases, fenced completion                            | Claim 12 jobs with 16 simultaneous claimers            |
| Reliability          | Durable states, retry budget, preserved replay history                                | Stop a worker and recover its expired claim            |
| Security             | Scoped auth, hashed API keys, authenticated encryption, HMAC and destination controls | Reject another tenant's ID and a forbidden destination |
| Product delivery     | React console and signed receiver                                                     | Follow an event through failure and recovery           |
| Engineering practice | Tests, migrations, locked dependencies, container and CI configuration                | Explain a failing test and the invariant it protects   |

## Technical source register

The implementation and guide explain the supplied code in original terms. These primary references verify the underlying mechanisms and provide deeper study:

- [PostgreSQL 17 SELECT](https://www.postgresql.org/docs/17/sql-select.html): locking clauses and SKIP LOCKED, which is appropriate for queue-like access and does not promise a general consistent view.
- [Node.js HTTP](https://nodejs.org/docs/latest-v24.x/api/http.html): client requests, lookup, signals, errors, and stream handling.
- [Node.js release policy](https://nodejs.org/en/about/previous-releases): Node 24 remains an LTS line on the research date; this repository targets the installed Node 24 runtime.
- [Stripe webhooks](https://docs.stripe.com/webhooks): real-world webhook consumers must account for retries, duplicate events, signature verification, and ordering limitations. RelayForge uses its own signature format; it is not a Stripe-compatible service.
- [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html): destination allowlisting, DNS/IP concerns, and redirect risk.
- [Express error handling](https://expressjs.com/en/guide/error-handling/): Express 5 forwards rejected async route promises to error handling.
- [Vite guide](https://vite.dev/guide/): development server and production frontend build.

## What would improve hiring evidence next

Recruiter value is a hypothesis until you use the project in applications. Make the evidence stronger by recording a short reproducible demo, writing one design decision in your own words, measuring a documented workload, and adding a feature without outsourcing its reasoning. Ask for feedback on the repository and adjust applications based on actual responses. Continue coding-round practice and CS revision while applying; project completion should not become a reason to postpone all applications.
